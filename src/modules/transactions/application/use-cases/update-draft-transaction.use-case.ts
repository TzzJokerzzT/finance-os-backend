import { InvalidMoneyAmountError, Money } from '../../../../shared/domain/money.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { CategoryRepository } from '../../../categories/domain/ports/category.repository.js';
import {
  TransactionImmutableError,
  TransactionNotFoundError,
} from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';
import {
  buildCoreJournalLines,
  normalizeTags,
  requireActiveWorkspaceAccount,
} from '../services/transaction-posting.helper.js';

export class UpdateDraftTransactionUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly accounts: AccountRepository,
    private readonly categories: CategoryRepository,
  ) {}

  async execute(input: {
    workspaceId: string;
    transactionId: string;
    accountId?: string;
    destinationAccountId?: string | null;
    categoryId?: string | null;
    amount?: number;
    occurredAt?: Date;
    description?: string;
    notes?: string | null;
    tags?: readonly string[];
  }): Promise<TransactionView> {
    const existing = await this.transactions.findByIdInWorkspace(
      input.workspaceId,
      input.transactionId,
    );

    if (!existing) {
      throw new TransactionNotFoundError();
    }

    if (existing.status !== 'DRAFT') {
      throw new TransactionImmutableError();
    }

    if (existing.type !== 'INCOME' && existing.type !== 'EXPENSE' && existing.type !== 'TRANSFER') {
      throw new TransactionImmutableError();
    }

    const nextAccountId = input.accountId ?? existing.accountId;
    const nextDestId =
      input.destinationAccountId !== undefined
        ? input.destinationAccountId
        : existing.destinationAccountId;
    const nextCategoryId = input.categoryId !== undefined ? input.categoryId : existing.categoryId;

    const account = await requireActiveWorkspaceAccount(
      this.accounts,
      input.workspaceId,
      nextAccountId,
    );

    const nextAmount =
      input.amount !== undefined
        ? Money.fromMinor(input.amount, account.currency).amountMinor
        : existing.amount;

    if (nextAmount <= 0n) {
      throw new InvalidMoneyAmountError('El monto de la transacción debe ser mayor que cero.');
    }

    // Revalida las reglas de negocio completas del borrador antes de persistir.
    await buildCoreJournalLines({
      workspaceId: input.workspaceId,
      type: existing.type,
      account,
      destinationAccountId: nextDestId,
      categoryId: nextCategoryId,
      amount: nextAmount,
      accounts: this.accounts,
      categories: this.categories,
    });

    const updated = await this.transactions.updateDraftAtomic({
      workspaceId: input.workspaceId,
      transactionId: existing.id,
      accountId: input.accountId !== undefined ? account.id : undefined,
      destinationAccountId: input.destinationAccountId,
      categoryId: input.categoryId,
      amount: input.amount !== undefined ? nextAmount : undefined,
      occurredAt: input.occurredAt,
      description: input.description?.trim(),
      notes: input.notes !== undefined ? input.notes?.trim() || null : undefined,
      tags: input.tags !== undefined ? normalizeTags(input.tags) : undefined,
    });

    if (!updated) {
      throw new TransactionNotFoundError();
    }

    return toTransactionView(updated);
  }
}
