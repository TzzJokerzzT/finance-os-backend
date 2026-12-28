import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lte, ne, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  accounts,
  categories,
  debtPayments,
  debts,
  goalContributions,
  journalEntries,
  ledgerAccounts,
  notifications,
  savingsGoals,
  transactions,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type { NotificationRecord } from '../../../notifications/domain/entities/notification.js';
import type {
  AccountJournalEventRow,
  AnalyticsAlertsOverview,
  AnalyticsRepository,
  CategoryBreakdownRow,
  CurrencyFlowTotalsRow,
  FlowEventRow,
  RecentTransactionRow,
  SavingsGoalMovementRow,
  SavingsGoalSummaryRow,
} from '../../domain/ports/analytics.repository.js';
import type { ExpenseObservation } from '../../domain/services/spending-stats.service.js';

const NOTIFICATION_COLUMNS = {
  id: notifications.id,
  workspaceId: notifications.workspaceId,
  userId: notifications.userId,
  type: notifications.type,
  severity: notifications.severity,
  referenceType: notifications.referenceType,
  referenceId: notifications.referenceId,
  dedupeKey: notifications.dedupeKey,
  title: notifications.title,
  message: notifications.message,
  metadata: notifications.metadata,
  readAt: notifications.readAt,
  resolvedAt: notifications.resolvedAt,
  createdAt: notifications.createdAt,
  updatedAt: notifications.updatedAt,
};

@Injectable()
export class DrizzleAnalyticsRepository implements AnalyticsRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async getFlowTotalsByCurrency(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
  }): Promise<CurrencyFlowTotalsRow[]> {
    const conditions = [
      eq(journalEntries.workspaceId, input.workspaceId),
      inArray(ledgerAccounts.kind, ['INCOME', 'EXPENSE']),
      eq(transactions.status, 'POSTED'),
      ne(transactions.type, 'REVERSAL'),
      isNull(transactions.reversedAt),
      gte(transactions.occurredAt, input.from),
      lte(transactions.occurredAt, input.to),
    ];

    if (input.currency) {
      conditions.push(eq(journalEntries.currency, input.currency));
    }

    const rows = await this.db
      .select({
        currency: journalEntries.currency,
        income: sql<string>`coalesce(sum(case when ${ledgerAccounts.kind} = 'INCOME' then ${journalEntries.credit} - ${journalEntries.debit} else 0 end), 0)::text`,
        expenses: sql<string>`coalesce(sum(case when ${ledgerAccounts.kind} = 'EXPENSE' then ${journalEntries.debit} - ${journalEntries.credit} else 0 end), 0)::text`,
      })
      .from(journalEntries)
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, journalEntries.ledgerAccountId))
      .innerJoin(transactions, eq(transactions.id, journalEntries.transactionId))
      .where(and(...conditions))
      .groupBy(journalEntries.currency)
      .orderBy(asc(journalEntries.currency));

    return rows.map((row) => ({
      currency: row.currency,
      income: BigInt(row.income),
      expenses: BigInt(row.expenses),
    }));
  }

  async getFlowEvents(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
  }): Promise<FlowEventRow[]> {
    const conditions = [
      eq(journalEntries.workspaceId, input.workspaceId),
      inArray(ledgerAccounts.kind, ['INCOME', 'EXPENSE']),
      eq(transactions.status, 'POSTED'),
      ne(transactions.type, 'REVERSAL'),
      isNull(transactions.reversedAt),
      gte(transactions.occurredAt, input.from),
      lte(transactions.occurredAt, input.to),
    ];

    if (input.currency) {
      conditions.push(eq(journalEntries.currency, input.currency));
    }

    const rows = await this.db
      .select({
        occurredAt: transactions.occurredAt,
        currency: journalEntries.currency,
        kind: ledgerAccounts.kind,
        debit: journalEntries.debit,
        credit: journalEntries.credit,
      })
      .from(journalEntries)
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, journalEntries.ledgerAccountId))
      .innerJoin(transactions, eq(transactions.id, journalEntries.transactionId))
      .where(and(...conditions))
      .orderBy(asc(transactions.occurredAt));

    return rows.map((row) => ({
      occurredAt: row.occurredAt,
      currency: row.currency,
      kind: row.kind as 'INCOME' | 'EXPENSE',
      debit: row.debit,
      credit: row.credit,
    }));
  }

  async getCategoryBreakdown(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    type: 'EXPENSE' | 'INCOME';
    currency?: string;
  }): Promise<CategoryBreakdownRow[]> {
    const conditions = [
      eq(journalEntries.workspaceId, input.workspaceId),
      eq(ledgerAccounts.kind, input.type),
      eq(transactions.status, 'POSTED'),
      ne(transactions.type, 'REVERSAL'),
      isNull(transactions.reversedAt),
      gte(transactions.occurredAt, input.from),
      lte(transactions.occurredAt, input.to),
    ];

    if (input.currency) {
      conditions.push(eq(journalEntries.currency, input.currency));
    }

    const amountExpr =
      input.type === 'EXPENSE'
        ? sql<string>`coalesce(sum(${journalEntries.debit} - ${journalEntries.credit}), 0)::text`
        : sql<string>`coalesce(sum(${journalEntries.credit} - ${journalEntries.debit}), 0)::text`;

    // Usa LEFT JOIN a `categories` sobre cuentas contables de ingreso/gasto para incluir
    // también cuentas de sistema como Intereses, Seguros y Comisiones de deuda (KAN-300).
    const rows = await this.db
      .select({
        categoryId: sql<string>`coalesce(${categories.id}::text, ${ledgerAccounts.id}::text)`,
        categoryName: sql<string>`coalesce(${categories.name}, ${ledgerAccounts.name})`,
        parentId: categories.parentId,
        currency: journalEntries.currency,
        amount: amountExpr,
        transactionCount: sql<string>`count(distinct ${transactions.id})::text`,
      })
      .from(journalEntries)
      .innerJoin(ledgerAccounts, eq(ledgerAccounts.id, journalEntries.ledgerAccountId))
      .innerJoin(transactions, eq(transactions.id, journalEntries.transactionId))
      .leftJoin(
        categories,
        and(
          eq(categories.workspaceId, input.workspaceId),
          eq(categories.ledgerAccountId, journalEntries.ledgerAccountId),
        ),
      )
      .where(and(...conditions))
      .groupBy(
        categories.id,
        categories.name,
        categories.parentId,
        ledgerAccounts.id,
        ledgerAccounts.name,
        journalEntries.currency,
      );

    return rows
      .map((row) => ({
        categoryId: row.categoryId,
        categoryName: row.categoryName,
        parentId: row.parentId,
        currency: row.currency,
        amount: BigInt(row.amount),
        transactionCount: Number(row.transactionCount),
      }))
      .filter((row) => row.amount > 0n)
      .sort((a, b) => {
        if (a.currency !== b.currency) {
          return a.currency.localeCompare(b.currency);
        }
        if (b.amount !== a.amount) {
          return b.amount > a.amount ? 1 : -1;
        }
        return a.categoryName.localeCompare(b.categoryName);
      });
  }

  async getAccountJournalEventsUpTo(input: {
    workspaceId: string;
    ledgerAccountIds: readonly string[];
    asOf: Date;
  }): Promise<AccountJournalEventRow[]> {
    if (input.ledgerAccountIds.length === 0) {
      return [];
    }

    return this.db
      .select({
        ledgerAccountId: journalEntries.ledgerAccountId,
        occurredAt: transactions.occurredAt,
        debit: journalEntries.debit,
        credit: journalEntries.credit,
      })
      .from(journalEntries)
      .innerJoin(transactions, eq(transactions.id, journalEntries.transactionId))
      .where(
        and(
          eq(journalEntries.workspaceId, input.workspaceId),
          inArray(journalEntries.ledgerAccountId, [...input.ledgerAccountIds]),
          eq(transactions.status, 'POSTED'),
          lte(transactions.occurredAt, input.asOf),
        ),
      )
      .orderBy(asc(transactions.occurredAt), asc(journalEntries.id));
  }

  async getActiveDebtPrincipalByCurrency(input: {
    workspaceId: string;
    asOf: Date;
    currency?: string;
  }): Promise<Map<string, bigint>> {
    const debtConditions = [
      eq(debts.workspaceId, input.workspaceId),
      inArray(debts.status, ['ACTIVE', 'PAID_OFF']),
      lte(debts.startDate, input.asOf),
    ];
    if (input.currency) {
      debtConditions.push(eq(debts.currency, input.currency));
    }

    const activeDebts = await this.db
      .select({
        id: debts.id,
        currency: debts.currency,
        initialPrincipal: debts.initialPrincipal,
      })
      .from(debts)
      .where(and(...debtConditions));

    if (activeDebts.length === 0) {
      return new Map();
    }

    const debtIds = activeDebts.map((debt) => debt.id);
    const paymentRows = await this.db
      .select({
        debtId: debtPayments.debtId,
        paidPrincipal: sql<string>`coalesce(sum(${debtPayments.principalAmount}), 0)::text`,
      })
      .from(debtPayments)
      .where(
        and(
          eq(debtPayments.workspaceId, input.workspaceId),
          inArray(debtPayments.debtId, debtIds),
          lte(debtPayments.occurredAt, input.asOf),
        ),
      )
      .groupBy(debtPayments.debtId);

    const paidByDebt = new Map<string, bigint>();
    for (const row of paymentRows) {
      paidByDebt.set(row.debtId, BigInt(row.paidPrincipal));
    }

    const principalByCurrency = new Map<string, bigint>();
    for (const debt of activeDebts) {
      const paid = paidByDebt.get(debt.id) ?? 0n;
      const remaining = debt.initialPrincipal > paid ? debt.initialPrincipal - paid : 0n;
      principalByCurrency.set(
        debt.currency,
        (principalByCurrency.get(debt.currency) ?? 0n) + remaining,
      );
    }

    return principalByCurrency;
  }

  async getAccumulatedSavingsByCurrency(input: {
    workspaceId: string;
    asOf: Date;
    currency?: string;
  }): Promise<Map<string, bigint>> {
    const conditions = [
      eq(goalContributions.workspaceId, input.workspaceId),
      ne(savingsGoals.status, 'CANCELLED'),
      lte(goalContributions.occurredAt, input.asOf),
    ];

    if (input.currency) {
      conditions.push(eq(savingsGoals.currency, input.currency));
    }

    const rows = await this.db
      .select({
        currency: savingsGoals.currency,
        accumulated: sql<string>`coalesce(sum(case when ${goalContributions.kind} = 'CONTRIBUTION' then ${goalContributions.amount} else -${goalContributions.amount} end), 0)::text`,
      })
      .from(goalContributions)
      .innerJoin(savingsGoals, eq(savingsGoals.id, goalContributions.goalId))
      .where(and(...conditions))
      .groupBy(savingsGoals.currency);

    const map = new Map<string, bigint>();
    for (const row of rows) {
      map.set(row.currency, BigInt(row.accumulated));
    }

    return map;
  }

  async getSavingsGoalsWithMovements(input: {
    workspaceId: string;
    asOf: Date;
    currency?: string;
  }): Promise<{
    goals: SavingsGoalSummaryRow[];
    movements: SavingsGoalMovementRow[];
  }> {
    const goalConditions = [
      eq(savingsGoals.workspaceId, input.workspaceId),
      ne(savingsGoals.status, 'CANCELLED'),
    ];
    if (input.currency) {
      goalConditions.push(eq(savingsGoals.currency, input.currency));
    }

    const goalRows = await this.db
      .select({
        id: savingsGoals.id,
        name: savingsGoals.name,
        currency: savingsGoals.currency,
        targetAmount: savingsGoals.targetAmount,
        targetDate: savingsGoals.targetDate,
        priority: savingsGoals.priority,
        status: savingsGoals.status,
      })
      .from(savingsGoals)
      .where(and(...goalConditions))
      .orderBy(
        asc(savingsGoals.currency),
        desc(savingsGoals.priority),
        asc(savingsGoals.createdAt),
      );

    if (goalRows.length === 0) {
      return { goals: [], movements: [] };
    }

    const goalIds = goalRows.map((goal) => goal.id);
    const movementRows = await this.db
      .select({
        goalId: goalContributions.goalId,
        currency: savingsGoals.currency,
        kind: goalContributions.kind,
        amount: goalContributions.amount,
        occurredAt: goalContributions.occurredAt,
      })
      .from(goalContributions)
      .innerJoin(savingsGoals, eq(savingsGoals.id, goalContributions.goalId))
      .where(
        and(
          eq(goalContributions.workspaceId, input.workspaceId),
          inArray(goalContributions.goalId, goalIds),
          lte(goalContributions.occurredAt, input.asOf),
        ),
      )
      .orderBy(asc(goalContributions.occurredAt));

    return {
      goals: goalRows,
      movements: movementRows,
    };
  }

  async getRecentTransactions(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
    limit: number;
  }): Promise<RecentTransactionRow[]> {
    const conditions = [
      eq(transactions.workspaceId, input.workspaceId),
      eq(transactions.status, 'POSTED'),
      ne(transactions.type, 'REVERSAL'),
      isNull(transactions.reversedAt),
      gte(transactions.occurredAt, input.from),
      lte(transactions.occurredAt, input.to),
    ];

    if (input.currency) {
      conditions.push(eq(transactions.currency, input.currency));
    }

    return this.db
      .select({
        id: transactions.id,
        type: transactions.type,
        accountId: transactions.accountId,
        accountName: accounts.name,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        amount: transactions.amount,
        currency: transactions.currency,
        occurredAt: transactions.occurredAt,
        description: transactions.description,
      })
      .from(transactions)
      .innerJoin(accounts, eq(accounts.id, transactions.accountId))
      .leftJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(...conditions))
      .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt))
      .limit(input.limit);
  }

  async countPostedTransactionsInPeriod(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
  }): Promise<number> {
    const conditions = [
      eq(transactions.workspaceId, input.workspaceId),
      eq(transactions.status, 'POSTED'),
      ne(transactions.type, 'REVERSAL'),
      isNull(transactions.reversedAt),
      gte(transactions.occurredAt, input.from),
      lte(transactions.occurredAt, input.to),
    ];

    if (input.currency) {
      conditions.push(eq(transactions.currency, input.currency));
    }

    const rows = await this.db
      .select({ count: sql<string>`count(*)::text` })
      .from(transactions)
      .where(and(...conditions));

    return Number(rows[0]?.count ?? 0);
  }

  async getAlertsOverview(input: {
    workspaceId: string;
    limit: number;
  }): Promise<AnalyticsAlertsOverview> {
    const countRows = await this.db
      .select({
        activeCount: sql<string>`count(*)::text`,
        unreadCount: sql<string>`count(*) filter (where ${notifications.readAt} is null)::text`,
      })
      .from(notifications)
      .where(
        and(eq(notifications.workspaceId, input.workspaceId), isNull(notifications.resolvedAt)),
      );

    const severityRank = sql<number>`case when ${notifications.severity} = 'CRITICAL' then 1 when ${notifications.severity} = 'WARNING' then 2 else 3 end`;

    const items = await this.db
      .select(NOTIFICATION_COLUMNS)
      .from(notifications)
      .where(
        and(eq(notifications.workspaceId, input.workspaceId), isNull(notifications.resolvedAt)),
      )
      .orderBy(asc(severityRank), desc(notifications.createdAt))
      .limit(input.limit);

    return {
      activeCount: Number(countRows[0]?.activeCount ?? 0),
      unreadCount: Number(countRows[0]?.unreadCount ?? 0),
      items: items as NotificationRecord[],
    };
  }

  async getExpenseObservations(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
    categoryId?: string;
  }): Promise<ExpenseObservation[]> {
    const conditions = [
      eq(transactions.workspaceId, input.workspaceId),
      eq(transactions.status, 'POSTED'),
      inArray(transactions.type, ['EXPENSE', 'CREDIT_CARD_PURCHASE']),
      isNull(transactions.reversedAt),
      isNotNull(transactions.categoryId),
      gte(transactions.occurredAt, input.from),
      lte(transactions.occurredAt, input.to),
    ];

    if (input.currency) {
      conditions.push(eq(transactions.currency, input.currency));
    }
    if (input.categoryId) {
      conditions.push(eq(transactions.categoryId, input.categoryId));
    }

    return this.db
      .select({
        transactionId: transactions.id,
        categoryId: categories.id,
        categoryName: categories.name,
        accountId: transactions.accountId,
        currency: transactions.currency,
        amount: transactions.amount,
        occurredAt: transactions.occurredAt,
        description: transactions.description,
      })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .where(and(...conditions))
      .orderBy(desc(transactions.occurredAt));
  }
}
