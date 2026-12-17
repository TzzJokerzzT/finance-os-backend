import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { InvalidMoneyAmountError, Money } from '../../../../shared/domain/money.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { CategoryRepository } from '../../../categories/domain/ports/category.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { deriveAccountBalance } from '../../../ledger/domain/services/net-worth.service.js';
import { PostingService } from '../../../ledger/domain/services/posting.service.js';
import type { TransactionStatus } from '../../domain/entities/transaction.js';
import {
  CreditLimitExceededError,
  NotACreditCardError,
} from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';
import {
  normalizeTags,
  requireActiveWorkspaceAccount,
  requireActiveWorkspaceCategory,
} from '../services/transaction-posting.helper.js';

export class CreditCardPurchaseUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly accounts: AccountRepository,
    private readonly categories: CategoryRepository,
    private readonly ledger: LedgerRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workspaceId: string;
    actorUserId: string;
    accountId: string;
    categoryId: string;
    amount: number;
    installments?: number | null;
    occurredAt: Date;
    description: string;
    notes?: string | null;
    tags?: readonly string[];
    status?: TransactionStatus;
    idempotencyKey?: string | null;
  }): Promise<TransactionView> {
    if (input.idempotencyKey) {
      const existing = await this.transactions.findByIdempotencyKey(
        input.workspaceId,
        input.idempotencyKey,
      );

      if (existing) {
        return toTransactionView(existing);
      }
    }

    const card = await requireActiveWorkspaceAccount(
      this.accounts,
      input.workspaceId,
      input.accountId,
    );

    if (card.type !== 'CREDIT_CARD') {
      throw new NotACreditCardError();
    }

    const amountMoney = Money.fromMinor(input.amount, card.currency);

    if (!amountMoney.isPositive()) {
      throw new InvalidMoneyAmountError('El monto de la compra debe ser mayor que cero.');
    }

    const category = await requireActiveWorkspaceCategory(
      this.categories,
      input.workspaceId,
      input.categoryId,
      'EXPENSE',
    );

    const status = input.status ?? 'POSTED';

    if (status === 'POSTED' && card.creditLimit !== null) {
      const sums = await this.ledger.getAccountJournalSums(input.workspaceId);
      const derived = deriveAccountBalance(card, sums.get(card.ledgerAccountId));

      if (derived.balance + amountMoney.amountMinor > card.creditLimit) {
        throw new CreditLimitExceededError();
      }
    }

    const lines =
      status === 'POSTED'
        ? PostingService.buildCreditCardPurchaseLines({
            expenseLedgerAccountId: category.ledgerAccountId,
            liabilityLedgerAccountId: card.ledgerAccountId,
            amount: amountMoney.amountMinor,
            currency: card.currency,
          })
        : [];

    const now = this.clock.now();

    const created = await this.transactions.createAtomic({
      workspaceId: input.workspaceId,
      type: 'CREDIT_CARD_PURCHASE',
      status,
      accountId: card.id,
      destinationAccountId: null,
      categoryId: category.id,
      amount: amountMoney.amountMinor,
      currency: card.currency,
      occurredAt: input.occurredAt,
      postedAt: status === 'POSTED' ? now : null,
      description: input.description.trim(),
      notes: input.notes?.trim() || null,
      reason: null,
      installments: input.installments ?? 1,
      idempotencyKey: input.idempotencyKey?.trim() || null,
      createdByUserId: input.actorUserId,
      tags: normalizeTags(input.tags),
      journalLines: lines,
    });

    return toTransactionView(created);
  }
}
