import type { TransactionType } from '../../../../shared/infrastructure/database/schema/index.js';
import type { NotificationRecord } from '../../../notifications/domain/entities/notification.js';
import type { ExpenseObservation } from '../services/spending-stats.service.js';

export interface CurrencyFlowTotalsRow {
  currency: string;
  income: bigint;
  expenses: bigint;
}

export interface FlowEventRow {
  occurredAt: Date;
  currency: string;
  kind: 'INCOME' | 'EXPENSE';
  debit: bigint;
  credit: bigint;
}

export interface CategoryBreakdownRow {
  categoryId: string;
  categoryName: string;
  parentId: string | null;
  currency: string;
  amount: bigint;
  transactionCount: number;
}

export interface AccountJournalEventRow {
  ledgerAccountId: string;
  occurredAt: Date;
  debit: bigint;
  credit: bigint;
}

export interface SavingsGoalSummaryRow {
  id: string;
  name: string;
  currency: string;
  targetAmount: bigint;
  targetDate: Date | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'ACTIVE' | 'COMPLETED' | 'PAUSED' | 'CANCELLED';
}

export interface SavingsGoalMovementRow {
  goalId: string;
  currency: string;
  kind: 'CONTRIBUTION' | 'WITHDRAWAL';
  amount: bigint;
  occurredAt: Date;
}

export interface RecentTransactionRow {
  id: string;
  type: TransactionType;
  accountId: string;
  accountName: string;
  categoryId: string | null;
  categoryName: string | null;
  amount: bigint;
  currency: string;
  occurredAt: Date;
  description: string;
}

export interface AnalyticsAlertsOverview {
  activeCount: number;
  unreadCount: number;
  items: NotificationRecord[];
}

export interface AnalyticsRepository {
  getFlowTotalsByCurrency(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
  }): Promise<CurrencyFlowTotalsRow[]>;

  getFlowEvents(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
  }): Promise<FlowEventRow[]>;

  getCategoryBreakdown(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    type: 'EXPENSE' | 'INCOME';
    currency?: string;
  }): Promise<CategoryBreakdownRow[]>;

  getAccountJournalEventsUpTo(input: {
    workspaceId: string;
    ledgerAccountIds: readonly string[];
    asOf: Date;
  }): Promise<AccountJournalEventRow[]>;

  getActiveDebtPrincipalByCurrency(input: {
    workspaceId: string;
    asOf: Date;
    currency?: string;
  }): Promise<Map<string, bigint>>;

  getAccumulatedSavingsByCurrency(input: {
    workspaceId: string;
    asOf: Date;
    currency?: string;
  }): Promise<Map<string, bigint>>;

  getSavingsGoalsWithMovements(input: {
    workspaceId: string;
    asOf: Date;
    currency?: string;
  }): Promise<{
    goals: SavingsGoalSummaryRow[];
    movements: SavingsGoalMovementRow[];
  }>;

  getRecentTransactions(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
    limit: number;
  }): Promise<RecentTransactionRow[]>;

  countPostedTransactionsInPeriod(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
  }): Promise<number>;

  getAlertsOverview(input: {
    workspaceId: string;
    limit: number;
  }): Promise<AnalyticsAlertsOverview>;

  getExpenseObservations(input: {
    workspaceId: string;
    from: Date;
    to: Date;
    currency?: string;
    categoryId?: string;
  }): Promise<ExpenseObservation[]>;
}

export const ANALYTICS_REPOSITORY = Symbol('ANALYTICS_REPOSITORY');
