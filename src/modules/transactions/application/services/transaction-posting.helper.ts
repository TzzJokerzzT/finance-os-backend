import { CurrencyMismatchError } from '../../../../shared/domain/money.js';
import type { AccountRecord } from '../../../accounts/domain/entities/account.js';
import {
  AccountForbiddenError,
  AccountInactiveError,
  InvalidAccountConfigError,
} from '../../../accounts/domain/errors/account.errors.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { CategoryRecord } from '../../../categories/domain/entities/category.js';
import {
  CategoryInactiveError,
  CategoryNotFoundError,
  CategoryTypeMismatchError,
} from '../../../categories/domain/errors/category.errors.js';
import type { CategoryRepository } from '../../../categories/domain/ports/category.repository.js';
import {
  type JournalLineDraft,
  PostingService,
} from '../../../ledger/domain/services/posting.service.js';
import { SameAccountTransferError } from '../../domain/errors/transaction.errors.js';

export function normalizeTags(tags: readonly string[] | undefined): string[] {
  if (!tags || tags.length === 0) {
    return [];
  }

  return Array.from(
    new Set(tags.map((tag) => tag.trim().toLowerCase()).filter((tag) => tag.length > 0)),
  );
}

export async function requireActiveWorkspaceAccount(
  accounts: AccountRepository,
  workspaceId: string,
  accountId: string,
): Promise<AccountRecord> {
  const account = await accounts.findByIdInWorkspace(workspaceId, accountId);

  if (!account) {
    throw new AccountForbiddenError();
  }

  if (!account.isActive) {
    throw new AccountInactiveError();
  }

  return account;
}

export async function requireActiveWorkspaceCategory(
  categories: CategoryRepository,
  workspaceId: string,
  categoryId: string,
  expectedType: 'INCOME' | 'EXPENSE',
): Promise<CategoryRecord> {
  const category = await categories.findByIdInWorkspace(workspaceId, categoryId);

  if (!category) {
    throw new CategoryNotFoundError();
  }

  if (category.type !== expectedType) {
    throw new CategoryTypeMismatchError();
  }

  if (!category.isActive) {
    throw new CategoryInactiveError();
  }

  return category;
}

export async function buildCoreJournalLines(input: {
  workspaceId: string;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  account: AccountRecord;
  destinationAccountId: string | null;
  categoryId: string | null;
  amount: bigint;
  accounts: AccountRepository;
  categories: CategoryRepository;
}): Promise<{
  currency: string;
  destinationAccount: AccountRecord | null;
  category: CategoryRecord | null;
  journalLines: JournalLineDraft[];
}> {
  const { workspaceId, type, account, destinationAccountId, categoryId, amount } = input;

  if (account.type === 'CREDIT_CARD') {
    throw new InvalidAccountConfigError(
      'Las tarjetas de crédito deben operarse mediante compra o pago de tarjeta.',
    );
  }

  if (type === 'INCOME') {
    if (!categoryId) {
      throw new CategoryNotFoundError();
    }

    const category = await requireActiveWorkspaceCategory(
      input.categories,
      workspaceId,
      categoryId,
      'INCOME',
    );

    return {
      currency: account.currency,
      destinationAccount: null,
      category,
      journalLines: PostingService.buildIncomeLines({
        assetLedgerAccountId: account.ledgerAccountId,
        incomeLedgerAccountId: category.ledgerAccountId,
        amount,
        currency: account.currency,
      }),
    };
  }

  if (type === 'EXPENSE') {
    if (!categoryId) {
      throw new CategoryNotFoundError();
    }

    const category = await requireActiveWorkspaceCategory(
      input.categories,
      workspaceId,
      categoryId,
      'EXPENSE',
    );

    return {
      currency: account.currency,
      destinationAccount: null,
      category,
      journalLines: PostingService.buildExpenseLines({
        expenseLedgerAccountId: category.ledgerAccountId,
        assetLedgerAccountId: account.ledgerAccountId,
        amount,
        currency: account.currency,
      }),
    };
  }

  // TRANSFER
  if (!destinationAccountId || destinationAccountId === account.id) {
    throw new SameAccountTransferError();
  }

  const destinationAccount = await requireActiveWorkspaceAccount(
    input.accounts,
    workspaceId,
    destinationAccountId,
  );

  if (destinationAccount.type === 'CREDIT_CARD') {
    throw new InvalidAccountConfigError(
      'Para pagar una tarjeta de crédito utiliza la operación de pago de tarjeta.',
    );
  }

  if (destinationAccount.currency !== account.currency) {
    throw new CurrencyMismatchError(account.currency, destinationAccount.currency);
  }

  return {
    currency: account.currency,
    destinationAccount,
    category: null,
    journalLines: PostingService.buildTransferLines({
      sourceLedgerAccountId: account.ledgerAccountId,
      destinationLedgerAccountId: destinationAccount.ledgerAccountId,
      amount,
      currency: account.currency,
    }),
  };
}
