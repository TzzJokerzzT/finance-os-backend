import type { AuditLogRepository } from '../../../../shared/application/ports/audit-log.port.js';
import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { Money } from '../../../../shared/domain/money.js';
import { ledgerKindForAccountType } from '../../../accounts/domain/entities/account.js';
import type { AccountRepository } from '../../../accounts/domain/ports/account.repository.js';
import type { LedgerRepository } from '../../../ledger/domain/ports/ledger.repository.js';
import { deriveAccountBalance } from '../../../ledger/domain/services/net-worth.service.js';
import { PostingService } from '../../../ledger/domain/services/posting.service.js';
import { ZeroAdjustmentDeltaError } from '../../domain/errors/transaction.errors.js';
import type { TransactionRepository } from '../../domain/ports/transaction.repository.js';
import { type TransactionView, toTransactionView } from '../dto/transaction.dto.js';
import { requireActiveWorkspaceAccount } from '../services/transaction-posting.helper.js';

export class AdjustAccountBalanceUseCase {
  constructor(
    private readonly transactions: TransactionRepository,
    private readonly accounts: AccountRepository,
    private readonly ledger: LedgerRepository,
    private readonly auditLogs: AuditLogRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: {
    workspaceId: string;
    actorUserId: string;
    accountId: string;
    targetBalance: number;
    reason: string;
    occurredAt?: Date;
    idempotencyKey?: string | null;
    ipAddress: string | null;
    userAgent: string | null;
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

    const account = await requireActiveWorkspaceAccount(
      this.accounts,
      input.workspaceId,
      input.accountId,
    );

    const targetMoney = Money.fromMinor(input.targetBalance, account.currency);
    const sums = await this.ledger.getAccountJournalSums(input.workspaceId);
    const derived = deriveAccountBalance(account, sums.get(account.ledgerAccountId));
    const delta = targetMoney.amountMinor - derived.balance;

    if (delta === 0n) {
      throw new ZeroAdjustmentDeltaError();
    }

    const adjustmentAccount = await this.ledger.ensureSystemLedgerAccount({
      workspaceId: input.workspaceId,
      code: 'EQUITY:ADJUSTMENT',
      name: 'Ajustes de saldo',
      kind: 'EQUITY',
      currency: account.currency,
    });

    const lines = PostingService.buildAdjustmentLines({
      accountLedgerAccountId: account.ledgerAccountId,
      accountKind: ledgerKindForAccountType(account.type),
      adjustmentLedgerAccountId: adjustmentAccount.id,
      delta,
      currency: account.currency,
    });

    const absDelta = delta < 0n ? -delta : delta;
    const now = this.clock.now();
    const trimmedReason = input.reason.trim();

    const created = await this.transactions.createAtomic({
      workspaceId: input.workspaceId,
      type: 'ADJUSTMENT',
      status: 'POSTED',
      accountId: account.id,
      destinationAccountId: null,
      categoryId: null,
      amount: absDelta,
      currency: account.currency,
      occurredAt: input.occurredAt ?? now,
      postedAt: now,
      description: `Ajuste de saldo: ${trimmedReason}`,
      notes: `Saldo anterior ${derived.balance.toString()} -> Saldo objetivo ${targetMoney.amountMinor.toString()}`,
      reason: trimmedReason,
      installments: null,
      idempotencyKey: input.idempotencyKey?.trim() || null,
      createdByUserId: input.actorUserId,
      tags: [],
      journalLines: lines,
    });

    await this.auditLogs.recordEvent({
      actorUserId: input.actorUserId,
      workspaceId: input.workspaceId,
      action: 'BALANCE_ADJUSTMENT',
      resource: `account:${account.id}`,
      reason: trimmedReason,
      ipAddress: input.ipAddress,
      userAgent: input.userAgent,
    });

    return toTransactionView(created);
  }
}
