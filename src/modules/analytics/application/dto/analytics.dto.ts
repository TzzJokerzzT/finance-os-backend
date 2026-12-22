import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type { ResolvedPeriodView } from '../../../../shared/domain/period-resolver.js';
import type { TransactionType } from '../../../../shared/infrastructure/database/schema/index.js';
import type { NotificationView } from '../../../notifications/domain/entities/notification.js';
import type {
  ComparisonMode,
  DeltaDirection,
  MetricDelta,
} from '../../domain/services/period-comparison.service.js';
import type {
  CategoryStatsResult,
  CategoryTrendResult,
  DetectedSpendingAnomaly,
} from '../../domain/services/spending-stats.service.js';

export const NET_WORTH_GRANULARITIES = ['AUTO', 'DAY', 'WEEK', 'MONTH'] as const;
export type NetWorthGranularity = (typeof NET_WORTH_GRANULARITIES)[number];
export type NetWorthEffectiveGranularity = 'DAY' | 'WEEK' | 'MONTH';

export const CATEGORY_DISTRIBUTION_TYPES = ['EXPENSE', 'INCOME'] as const;
export type CategoryDistributionType = (typeof CATEGORY_DISTRIBUTION_TYPES)[number];

export interface EmptyStateView {
  code: 'NO_FINANCIAL_DATA' | 'NO_DATA_IN_PERIOD';
  message: string;
}

export interface CurrencyKpiView {
  currency: string;
  netWorth: number;
  totalAssets: number;
  availableBalance: number;
  totalLiabilities: number;
  creditCardDebt: number;
  activeDebtPrincipal: number;
  totalDebt: number;
  income: number;
  expenses: number;
  netFlow: number;
  accumulatedSavings: number;
}

export interface RecentTransactionView {
  id: string;
  type: TransactionType;
  accountId: string;
  accountName: string;
  categoryId: string | null;
  categoryName: string | null;
  amount: number;
  currency: string;
  occurredAt: string;
  description: string;
}

export interface AnalyticsAlertsSummaryView {
  unreadCount: number;
  activeCount: number;
  items: NotificationView[];
}

export interface AnalyticsOverviewView {
  period: ResolvedPeriodView;
  baseCurrency: string;
  isEmpty: boolean;
  hasDataInPeriod: boolean;
  emptyState: EmptyStateView | null;
  kpisByCurrency: CurrencyKpiView[];
  recentTransactions: RecentTransactionView[];
  alerts: AnalyticsAlertsSummaryView;
}

export interface MonthlyFlowPointView {
  month: string;
  income: number;
  expenses: number;
  netFlow: number;
}

export interface MonthlyFlowCurrencySeriesView {
  currency: string;
  points: MonthlyFlowPointView[];
  totals: {
    income: number;
    expenses: number;
    netFlow: number;
  };
}

export interface MonthlyFlowSeriesView {
  period: ResolvedPeriodView;
  byCurrency: MonthlyFlowCurrencySeriesView[];
}

export interface CategoryDistributionItemView {
  categoryId: string;
  categoryName: string;
  parentId: string | null;
  amount: number;
  percentage: number;
  transactionCount: number;
}

export interface CategoryDistributionCurrencyView {
  currency: string;
  totalAmount: number;
  items: CategoryDistributionItemView[];
}

export interface CategoryDistributionSeriesView {
  period: ResolvedPeriodView;
  type: CategoryDistributionType;
  byCurrency: CategoryDistributionCurrencyView[];
}

export interface NetWorthEvolutionPointView {
  date: string;
  asOf: string;
  totalAssets: number;
  totalLiabilities: number;
  netWorth: number;
}

export interface NetWorthEvolutionCurrencyView {
  currency: string;
  points: NetWorthEvolutionPointView[];
}

export interface NetWorthEvolutionSeriesView {
  period: ResolvedPeriodView;
  granularity: NetWorthEffectiveGranularity;
  byCurrency: NetWorthEvolutionCurrencyView[];
}

export interface SavingsGoalProgressItemView {
  id: string;
  name: string;
  targetAmount: number;
  accumulatedAmount: number;
  remainingAmount: number;
  progressPercent: number;
  targetDate: string | null;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  status: 'ACTIVE' | 'COMPLETED' | 'PAUSED' | 'CANCELLED';
}

export interface SavingsTimelinePointView {
  month: string;
  contributed: number;
  withdrawn: number;
  net: number;
  cumulative: number;
}

export interface SavingsProgressCurrencyView {
  currency: string;
  totalTarget: number;
  totalAccumulated: number;
  overallProgressPercent: number;
  goals: SavingsGoalProgressItemView[];
  timeline: SavingsTimelinePointView[];
}

export interface SavingsProgressSeriesView {
  period: ResolvedPeriodView;
  byCurrency: SavingsProgressCurrencyView[];
}

export interface MetricDeltaView {
  current: number;
  previous: number;
  absoluteDelta: number;
  percentageDelta: number | null;
  direction: DeltaDirection;
}

export interface CurrencyFlowComparisonView {
  currency: string;
  income: MetricDeltaView;
  expenses: MetricDeltaView;
  netFlow: MetricDeltaView;
  netWorthEnd: MetricDeltaView;
}

export interface CategorySpendComparisonView {
  categoryId: string;
  categoryName: string;
  currency: string;
  delta: MetricDeltaView;
}

export interface PeriodComparisonView {
  mode: ComparisonMode;
  currentPeriod: ResolvedPeriodView;
  previousPeriod: ResolvedPeriodView;
  byCurrency: CurrencyFlowComparisonView[];
  byCategory: CategorySpendComparisonView[];
}

export interface AnomaliesReportView {
  period: ResolvedPeriodView;
  config: {
    stdDevMultiplier: number;
    minSampleSize: number;
    minRatioToMean: number;
    baselineDays: number;
  };
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
  categoryStats: CategoryStatsResult[];
  trends: CategoryTrendResult[];
  anomalies: DetectedSpendingAnomaly[];
}

export function toMetricDeltaView(delta: MetricDelta): MetricDeltaView {
  return {
    current: bigintToSafeNumber(delta.current),
    previous: bigintToSafeNumber(delta.previous),
    absoluteDelta: bigintToSafeNumber(delta.absoluteDelta),
    percentageDelta: delta.percentageDelta,
    direction: delta.direction,
  };
}
