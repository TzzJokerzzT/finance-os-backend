import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray, lte, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  debtPayments,
  debts,
  journalEntries,
  ledgerAccounts,
  transactions,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type {
  GlobalBalanceCheckResult,
  LedgerAccountKind,
  LedgerRepository,
  SystemLedgerAccountRecord,
} from '../../domain/ports/ledger.repository.js';
import {
  type ActiveDebtSeed,
  type DebtPrincipalPaymentEvent,
  deriveDebtPrincipalByCurrency,
  type LedgerAccountSum,
} from '../../domain/services/net-worth.service.js';

@Injectable()
export class DrizzleLedgerRepository implements LedgerRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async ensureSystemLedgerAccount(input: {
    workspaceId: string;
    code: string;
    name: string;
    kind: LedgerAccountKind;
    currency: string;
  }): Promise<SystemLedgerAccountRecord> {
    const existing = await this.db
      .select({
        id: ledgerAccounts.id,
        workspaceId: ledgerAccounts.workspaceId,
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        kind: ledgerAccounts.kind,
        currency: ledgerAccounts.currency,
      })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, input.workspaceId),
          eq(ledgerAccounts.code, input.code),
          eq(ledgerAccounts.currency, input.currency),
        ),
      )
      .limit(1);

    if (existing[0]) {
      return existing[0];
    }

    const inserted = await this.db
      .insert(ledgerAccounts)
      .values({
        workspaceId: input.workspaceId,
        code: input.code,
        name: input.name,
        kind: input.kind,
        currency: input.currency,
        isSystem: true,
      })
      .onConflictDoNothing()
      .returning({
        id: ledgerAccounts.id,
        workspaceId: ledgerAccounts.workspaceId,
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        kind: ledgerAccounts.kind,
        currency: ledgerAccounts.currency,
      });

    if (inserted[0]) {
      return inserted[0];
    }

    const retried = await this.db
      .select({
        id: ledgerAccounts.id,
        workspaceId: ledgerAccounts.workspaceId,
        code: ledgerAccounts.code,
        name: ledgerAccounts.name,
        kind: ledgerAccounts.kind,
        currency: ledgerAccounts.currency,
      })
      .from(ledgerAccounts)
      .where(
        and(
          eq(ledgerAccounts.workspaceId, input.workspaceId),
          eq(ledgerAccounts.code, input.code),
          eq(ledgerAccounts.currency, input.currency),
        ),
      )
      .limit(1);

    return retried[0] as SystemLedgerAccountRecord;
  }

  async getAccountJournalSums(
    workspaceId: string,
    asOf?: Date,
  ): Promise<Map<string, LedgerAccountSum>> {
    const conditions = [
      eq(journalEntries.workspaceId, workspaceId),
      eq(transactions.status, 'POSTED'),
    ];

    if (asOf) {
      conditions.push(lte(transactions.occurredAt, asOf));
    }

    const rows = await this.db
      .select({
        ledgerAccountId: journalEntries.ledgerAccountId,
        debitSum: sql<string>`coalesce(sum(${journalEntries.debit}), 0)::text`,
        creditSum: sql<string>`coalesce(sum(${journalEntries.credit}), 0)::text`,
      })
      .from(journalEntries)
      .innerJoin(transactions, eq(transactions.id, journalEntries.transactionId))
      .where(and(...conditions))
      .groupBy(journalEntries.ledgerAccountId);

    const map = new Map<string, LedgerAccountSum>();

    for (const row of rows) {
      map.set(row.ledgerAccountId, {
        debitSum: BigInt(row.debitSum),
        creditSum: BigInt(row.creditSum),
      });
    }

    return map;
  }

  async getActiveDebtPrincipalByCurrency(
    workspaceId: string,
    asOf?: Date,
    currency?: string,
  ): Promise<Map<string, bigint>> {
    const debtConditions = [
      eq(debts.workspaceId, workspaceId),
      inArray(debts.status, ['ACTIVE', 'PAID_OFF']),
    ];
    if (currency) {
      debtConditions.push(eq(debts.currency, currency));
    }
    if (asOf) {
      debtConditions.push(lte(debts.startDate, asOf));
    }

    const activeDebts: ActiveDebtSeed[] = await this.db
      .select({
        id: debts.id,
        currency: debts.currency,
        initialPrincipal: debts.initialPrincipal,
        startDate: debts.startDate,
      })
      .from(debts)
      .where(and(...debtConditions));

    if (activeDebts.length === 0) {
      return new Map();
    }

    const debtIds = activeDebts.map((debt) => debt.id);
    const paymentConditions = [
      eq(debtPayments.workspaceId, workspaceId),
      inArray(debtPayments.debtId, debtIds),
    ];
    if (asOf) {
      paymentConditions.push(lte(debtPayments.occurredAt, asOf));
    }

    const paymentRows = await this.db
      .select({
        debtId: debtPayments.debtId,
        paidPrincipal: sql<string>`coalesce(sum(${debtPayments.principalAmount}), 0)::text`,
      })
      .from(debtPayments)
      .where(and(...paymentConditions))
      .groupBy(debtPayments.debtId);

    const paidByDebt = new Map<string, bigint>();
    for (const row of paymentRows) {
      paidByDebt.set(row.debtId, BigInt(row.paidPrincipal));
    }

    return deriveDebtPrincipalByCurrency(activeDebts, paidByDebt, asOf);
  }

  async getActiveDebtTimelineUpTo(
    workspaceId: string,
    asOf: Date,
    currency?: string,
  ): Promise<{
    debts: ActiveDebtSeed[];
    payments: DebtPrincipalPaymentEvent[];
  }> {
    const debtConditions = [
      eq(debts.workspaceId, workspaceId),
      inArray(debts.status, ['ACTIVE', 'PAID_OFF']),
      lte(debts.startDate, asOf),
    ];
    if (currency) {
      debtConditions.push(eq(debts.currency, currency));
    }

    const activeDebts: ActiveDebtSeed[] = await this.db
      .select({
        id: debts.id,
        currency: debts.currency,
        initialPrincipal: debts.initialPrincipal,
        startDate: debts.startDate,
      })
      .from(debts)
      .where(and(...debtConditions));

    if (activeDebts.length === 0) {
      return { debts: [], payments: [] };
    }

    const debtIds = activeDebts.map((debt) => debt.id);
    const payments: DebtPrincipalPaymentEvent[] = await this.db
      .select({
        debtId: debtPayments.debtId,
        principalAmount: debtPayments.principalAmount,
        occurredAt: debtPayments.occurredAt,
      })
      .from(debtPayments)
      .where(
        and(
          eq(debtPayments.workspaceId, workspaceId),
          inArray(debtPayments.debtId, debtIds),
          lte(debtPayments.occurredAt, asOf),
        ),
      )
      .orderBy(asc(debtPayments.occurredAt));

    return { debts: activeDebts, payments };
  }

  async verifyGlobalBalanceInvariant(workspaceId?: string): Promise<GlobalBalanceCheckResult> {
    const whereClause = workspaceId ? eq(journalEntries.workspaceId, workspaceId) : undefined;

    const perTransaction = await this.db
      .select({
        transactionId: journalEntries.transactionId,
        lineCount: sql<string>`count(*)::text`,
        debitSum: sql<string>`coalesce(sum(${journalEntries.debit}), 0)::text`,
        creditSum: sql<string>`coalesce(sum(${journalEntries.credit}), 0)::text`,
      })
      .from(journalEntries)
      .where(whereClause)
      .groupBy(journalEntries.transactionId);

    let totalDebit = 0n;
    let totalCredit = 0n;
    let totalEntriesChecked = 0;
    const unbalancedTransactionIds: string[] = [];

    for (const row of perTransaction) {
      const debit = BigInt(row.debitSum);
      const credit = BigInt(row.creditSum);
      totalDebit += debit;
      totalCredit += credit;
      totalEntriesChecked += Number(row.lineCount);

      if (debit !== credit) {
        unbalancedTransactionIds.push(row.transactionId);
      }
    }

    return {
      totalTransactionsChecked: perTransaction.length,
      totalEntriesChecked,
      totalDebit,
      totalCredit,
      unbalancedTransactionIds,
    };
  }
}
