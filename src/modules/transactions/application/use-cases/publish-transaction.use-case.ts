import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { CategoryRepository } from '../../../categories/domain/ports/category.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { deriveAccountBalance } from '../../../ledger/domain/services/net-worth.service.js';
import {
  type JournalLineDraft,
  PostingService,
} from '../../../ledger/domain/services/posting.service.js';
import {
  CreditLimitExceededError,
  InvalidTransactionTransitionError,
  TransactionNotFoundError,
} from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';
import {
  buildCoreJournalLines,
  requireActiveWorkspaceAccount,
  requireActiveWorkspaceCategory,
} from '../services/transaction-posting.helper.js';

export class PublishTransactionUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly accounts: AccountRepository,
    private readonly categories: CategoryRepository,
    private readonly ledger: LedgerRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: { workspaceId: string; transactionId: string }): Promise<TransactionView> {
    const existing = await this.transactions.findByIdInWorkspace(
      input.workspaceId,
      input.transactionId,
    );

    if (!existing) {
      throw new TransactionNotFoundError();
    }

    if (existing.status === 'POSTED') {
      return toTransactionView(existing);
    }

    const account = await requireActiveWorkspaceAccount(
      this.accounts,
      input.workspaceId,
      existing.accountId,
    );

    let journalLines: JournalLineDraft[];

    if (existing.type === 'INCOME' || existing.type === 'EXPENSE' || existing.type === 'TRANSFER') {
      const built = await buildCoreJournalLines({
        workspaceId: input.workspaceId,
        type: existing.type,
        account,
        destinationAccountId: existing.destinationAccountId,
        categoryId: existing.categoryId,
        amount: existing.amount,
        accounts: this.accounts,
        categories: this.categories,
      });
      journalLines = built.journalLines;
    } else if (existing.type === 'CREDIT_CARD_PURCHASE') {
      if (!existing.categoryId) {
        throw new InvalidTransactionTransitionError();
      }
      const category = await requireActiveWorkspaceCategory(
        this.categories,
        input.workspaceId,
        existing.categoryId,
        'EXPENSE',
      );
      const sums = await this.ledger.getAccountJournalSums(input.workspaceId);
      const derived = deriveAccountBalance(account, sums.get(account.ledgerAccountId));

      if (account.creditLimit !== null && derived.balance + existing.amount > account.creditLimit) {
        throw new CreditLimitExceededError();
      }

      journalLines = PostingService.buildCreditCardPurchaseLines({
        expenseLedgerAccountId: category.ledgerAccountId,
        liabilityLedgerAccountId: account.ledgerAccountId,
        amount: existing.amount,
        currency: account.currency,
      });
    } else {
      throw new InvalidTransactionTransitionError(
        `El tipo de transacción ${existing.type} no admite publicación diferida.`,
      );
    }

    const published = await this.transactions.publishDraftAtomic({
      workspaceId: input.workspaceId,
      transactionId: existing.id,
      postedAt: this.clock.now(),
      journalLines,
    });

    return toTransactionView(published);
  }
}
