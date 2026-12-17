import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { InvalidMoneyAmountError, Money } from '../../../../shared/domain/money.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { CategoryRepository } from '../../../categories/domain/ports/category.repository.js';
import type { TransactionStatus } from '../../domain/entities/transaction.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';
import {
  buildCoreJournalLines,
  normalizeTags,
  requireActiveWorkspaceAccount,
} from '../services/transaction-posting.helper.js';

export interface CreateCoreTransactionInput {
  workspaceId: string;
  actorUserId: string;
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  status?: TransactionStatus;
  accountId: string;
  destinationAccountId?: string | null;
  categoryId?: string | null;
  amount: number;
  occurredAt: Date;
  description: string;
  notes?: string | null;
  tags?: readonly string[];
  idempotencyKey?: string | null;
}

export class CreateTransactionUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly accounts: AccountRepository,
    private readonly categories: CategoryRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: CreateCoreTransactionInput): Promise<TransactionView> {
    if (input.idempotencyKey) {
      const existing = await this.transactions.findByIdempotencyKey(
        input.workspaceId,
        input.idempotencyKey,
      );

      if (existing) {
        return toTransactionView(existing);
      }
    }

    const account = await requireActiveWorkspaceAccount(
      this.accounts,
      input.workspaceId,
      input.accountId,
    );

    const amountMoney = Money.fromMinor(input.amount, account.currency);

    if (!amountMoney.isPositive()) {
      throw new InvalidMoneyAmountError('El monto de la transacción debe ser mayor que cero.');
    }

    const posting = await buildCoreJournalLines({
      workspaceId: input.workspaceId,
      type: input.type,
      account,
      destinationAccountId: input.destinationAccountId ?? null,
      categoryId: input.categoryId ?? null,
      amount: amountMoney.amountMinor,
      accounts: this.accounts,
      categories: this.categories,
    });

    const status = input.status ?? 'POSTED';
    const now = this.clock.now();

    const created = await this.transactions.createAtomic({
      workspaceId: input.workspaceId,
      type: input.type,
      status,
      accountId: account.id,
      destinationAccountId: posting.destinationAccount?.id ?? null,
      categoryId: posting.category?.id ?? null,
      amount: amountMoney.amountMinor,
      currency: posting.currency,
      occurredAt: input.occurredAt,
      postedAt: status === 'POSTED' ? now : null,
      description: input.description.trim(),
      notes: input.notes?.trim() || null,
      reason: null,
      installments: null,
      idempotencyKey: input.idempotencyKey?.trim() || null,
      createdByUserId: input.actorUserId,
      tags: normalizeTags(input.tags),
      journalLines: status === 'POSTED' ? posting.journalLines : [],
    });

    return toTransactionView(created);
  }
}
