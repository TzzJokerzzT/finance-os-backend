import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { InvalidMoneyAmountError, Money } from '../../../../shared/domain/money.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { CategoryRepository } from '../../../categories/domain/ports/category.repository.js';
import { PostingService } from '../../../ledger/domain/services/posting.service.js';
import {
  InvalidTransactionTransitionError,
  TransactionAlreadyReversedError,
  TransactionNotFoundError,
} from '../../domain/errors/transaction.errors.js';
import type {
  CreateTransactionRepoInput,
  TransactionRepository,
} from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';
import {
  buildCoreJournalLines,
  normalizeTags,
  requireActiveWorkspaceAccount,
} from '../services/transaction-posting.helper.js';

export interface ReplacementTransactionInput {
  type: 'INCOME' | 'EXPENSE' | 'TRANSFER';
  accountId: string;
  destinationAccountId?: string | null;
  categoryId?: string | null;
  amount: number;
  occurredAt: Date;
  description: string;
  notes?: string | null;
  tags?: readonly string[];
}

export class ReverseTransactionUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly accounts: AccountRepository,
    private readonly categories: CategoryRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workspaceId: string;
    actorUserId: string;
    transactionId: string;
    reason: string;
    idempotencyKey?: string | null;
    replacement?: ReplacementTransactionInput;
  }): Promise<{ reversal: TransactionView; replacement: TransactionView | null }> {
    const trimmedReason = input.reason.trim();

    if (trimmedReason.length === 0) {
      throw new InvalidTransactionTransitionError('La reversión exige un motivo.');
    }

    if (input.idempotencyKey) {
      const existingReversal = await this.transactions.findByIdempotencyKey(
        input.workspaceId,
        input.idempotencyKey,
      );

      if (existingReversal) {
        const original = await this.transactions.findByIdInWorkspace(
          input.workspaceId,
          input.transactionId,
        );
        const replacement = original?.replacedById
          ? await this.transactions.findByIdInWorkspace(input.workspaceId, original.replacedById)
          : null;

        return {
          reversal: toTransactionView(existingReversal),
          replacement: replacement ? toTransactionView(replacement) : null,
        };
      }
    }

    const original = await this.transactions.findByIdInWorkspace(
      input.workspaceId,
      input.transactionId,
    );

    if (!original) {
      throw new TransactionNotFoundError();
    }

    if (original.status !== 'POSTED') {
      throw new InvalidTransactionTransitionError(
        'Solo se pueden revertir transacciones publicadas (POSTED).',
      );
    }

    if (original.reversedAt !== null) {
      throw new TransactionAlreadyReversedError();
    }

    if (original.type === 'REVERSAL') {
      throw new InvalidTransactionTransitionError(
        'No se puede revertir una transacción de reversión.',
      );
    }

    const reversalLines = PostingService.buildReversalLines(
      original.journalEntries.map((entry) => ({
        ledgerAccountId: entry.ledgerAccountId,
        debit: entry.debit,
        credit: entry.credit,
        currency: entry.currency,
      })),
    );

    const now = this.clock.now();

    let replacementTx: CreateTransactionRepoInput | undefined;

    if (input.replacement) {
      const repAccount = await requireActiveWorkspaceAccount(
        this.accounts,
        input.workspaceId,
        input.replacement.accountId,
      );
      const repAmount = Money.fromMinor(input.replacement.amount, repAccount.currency);

      if (!repAmount.isPositive()) {
        throw new InvalidMoneyAmountError('El monto de reemplazo debe ser mayor que cero.');
      }

      const posting = await buildCoreJournalLines({
        workspaceId: input.workspaceId,
        type: input.replacement.type,
        account: repAccount,
        destinationAccountId: input.replacement.destinationAccountId ?? null,
        categoryId: input.replacement.categoryId ?? null,
        amount: repAmount.amountMinor,
        accounts: this.accounts,
        categories: this.categories,
      });

      replacementTx = {
        workspaceId: input.workspaceId,
        type: input.replacement.type,
        status: 'POSTED',
        accountId: repAccount.id,
        destinationAccountId: posting.destinationAccount?.id ?? null,
        categoryId: posting.category?.id ?? null,
        amount: repAmount.amountMinor,
        currency: posting.currency,
        occurredAt: input.replacement.occurredAt,
        postedAt: now,
        description: input.replacement.description.trim(),
        notes: input.replacement.notes?.trim() || null,
        reason: null,
        installments: null,
        idempotencyKey: null,
        createdByUserId: input.actorUserId,
        tags: normalizeTags(input.replacement.tags),
        journalLines: posting.journalLines,
      };
    }

    const result = await this.transactions.reverseAtomic({
      workspaceId: input.workspaceId,
      originalId: original.id,
      reversalTx: {
        workspaceId: input.workspaceId,
        type: 'REVERSAL',
        status: 'POSTED',
        accountId: original.accountId,
        destinationAccountId: null,
        categoryId: original.categoryId,
        amount: original.amount,
        currency: original.currency,
        occurredAt: now,
        postedAt: now,
        description: `Reversión: ${original.description}`,
        notes: original.notes,
        reason: trimmedReason,
        installments: null,
        idempotencyKey: input.idempotencyKey?.trim() || null,
        reversalOfId: original.id,
        createdByUserId: input.actorUserId,
        tags: [],
        journalLines: reversalLines,
      },
      replacementTx,
    });

    return {
      reversal: toTransactionView(result.reversal),
      replacement: result.replacement ? toTransactionView(result.replacement) : null,
    };
  }
}
