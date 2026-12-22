import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import {
  CurrencyMismatchError,
  InvalidMoneyAmountError,
  Money,
} from '../../../../shared/domain/money.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { deriveAccountBalance } from '../../../ledger/domain/services/net-worth.service.js';
import { PostingService } from '../../../ledger/domain/services/posting.service.js';
import {
  CreditCardSourceNotAllowedError,
  CreditPaymentExceedsDebtError,
  NotACreditCardError,
} from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';
import { requireActiveWorkspaceAccount } from '../services/transaction-posting.helper.js';

export class CreditCardPaymentUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workspaceId: string;
    actorUserId: string;
    creditCardAccountId: string;
    sourceAccountId: string;
    amount: number;
    occurredAt: Date;
    description: string;
    notes?: string | null;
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
      input.creditCardAccountId,
    );

    if (card.type !== 'CREDIT_CARD') {
      throw new NotACreditCardError();
    }

    const sourceAccount = await requireActiveWorkspaceAccount(
      this.accounts,
      input.workspaceId,
      input.sourceAccountId,
    );

    if (sourceAccount.type === 'CREDIT_CARD') {
      throw new CreditCardSourceNotAllowedError();
    }

    if (sourceAccount.currency !== card.currency) {
      throw new CurrencyMismatchError(card.currency, sourceAccount.currency);
    }

    const amountMoney = Money.fromMinor(input.amount, card.currency);

    if (!amountMoney.isPositive()) {
      throw new InvalidMoneyAmountError('El monto del pago debe ser mayor que cero.');
    }

    const sums = await this.ledger.getAccountJournalSums(input.workspaceId);
    const derived = deriveAccountBalance(card, sums.get(card.ledgerAccountId));

    if (amountMoney.amountMinor > derived.balance) {
      throw new CreditPaymentExceedsDebtError();
    }

    const lines = PostingService.buildCreditCardPaymentLines({
      liabilityLedgerAccountId: card.ledgerAccountId,
      sourceAssetLedgerAccountId: sourceAccount.ledgerAccountId,
      amount: amountMoney.amountMinor,
      currency: card.currency,
    });

    const now = this.clock.now();

    const created = await this.transactions.createAtomic({
      workspaceId: input.workspaceId,
      type: 'CREDIT_CARD_PAYMENT',
      status: 'POSTED',
      accountId: card.id,
      destinationAccountId: sourceAccount.id,
      categoryId: null,
      amount: amountMoney.amountMinor,
      currency: card.currency,
      occurredAt: input.occurredAt,
      postedAt: now,
      description: input.description.trim(),
      notes: input.notes?.trim() || null,
      reason: null,
      installments: null,
      idempotencyKey: input.idempotencyKey?.trim() || null,
      createdByUserId: input.actorUserId,
      tags: [],
      journalLines: lines,
    });

    return toTransactionView(created);
  }
}
