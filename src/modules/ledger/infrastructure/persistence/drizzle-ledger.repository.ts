import { Inject, Injectable } from '@nestjs/common';
import { and, eq, lte, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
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
import type { LedgerAccountSum } from '../../domain/services/net-worth.service.js';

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
