import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import {
  type PeriodPreset,
  PeriodResolverService,
} from '../../../../shared/domain/period-resolver.js';
import { addCalendarDays, startOfLocalDay } from '../../../../shared/domain/zoned-date.js';
import type { AnalyticsRepository } from '../../domain/ports/analytics.repository.js';
import { PeriodComparisonService } from '../../domain/services/period-comparison.service.js';
import { SpendingStatsService } from '../../domain/services/spending-stats.service.js';
import type { AnomaliesReportView } from '../dto/analytics.dto.js';

export interface GetSpendingAnomaliesInput {
  workspaceId: string;
  timezone: string;
  preset?: PeriodPreset;
  from?: string;
  to?: string;
  currency?: string;
  categoryId?: string;
  stdDevMultiplier: number;
  minSampleSize: number;
  minRatioToMean: number;
  baselineDays: number;
  limit: number;
  offset: number;
}

export class GetSpendingAnomaliesUseCase {
  constructor(
    private readonly analytics: AnalyticsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: GetSpendingAnomaliesInput): Promise<AnomaliesReportView> {
    const period = PeriodResolverService.resolve({
      preset: input.preset,
      from: input.from,
      to: input.to,
      timezone: input.timezone,
      now: this.clock.now(),
    });

    const baselineStartParts = addCalendarDays(
      { ...period.startLocal, hour: 0, minute: 0, second: 0 },
      -input.baselineDays,
    );
    const baselineFrom = startOfLocalDay(
      baselineStartParts.year,
      baselineStartParts.month,
      baselineStartParts.day,
      period.timezone,
    );

    const previousPeriod = PeriodComparisonService.resolvePreviousPeriod(period, 'PREVIOUS_PERIOD');

    const targetObservations = await this.analytics.getExpenseObservations({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      currency: input.currency,
      categoryId: input.categoryId,
    });

    const baselineObservations = await this.analytics.getExpenseObservations({
      workspaceId: input.workspaceId,
      from: baselineFrom,
      to: period.to,
      currency: input.currency,
      categoryId: input.categoryId,
    });

    const currentBreakdown = await this.analytics.getCategoryBreakdown({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      type: 'EXPENSE',
      currency: input.currency,
    });

    const previousBreakdown = await this.analytics.getCategoryBreakdown({
      workspaceId: input.workspaceId,
      from: previousPeriod.from,
      to: previousPeriod.to,
      type: 'EXPENSE',
      currency: input.currency,
    });

    const filterCategory = <T extends { categoryId: string }>(items: readonly T[]): T[] =>
      input.categoryId ? items.filter((item) => item.categoryId === input.categoryId) : [...items];

    const categoryStats = SpendingStatsService.computeCategoryStats(baselineObservations);
    const trends = SpendingStatsService.computeCategoryTrends({
      currentTotals: filterCategory(currentBreakdown).map((item) => ({
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        currency: item.currency,
        totalAmount: item.amount,
      })),
      previousPeriodTotals: filterCategory(previousBreakdown).map((item) => ({
        categoryId: item.categoryId,
        categoryName: item.categoryName,
        currency: item.currency,
        totalAmount: item.amount,
      })),
    });

    const allAnomalies = SpendingStatsService.detectUnusualExpenses({
      targetObservations,
      baselineObservations,
      config: {
        stdDevMultiplier: input.stdDevMultiplier,
        minSampleSize: input.minSampleSize,
        minRatioToMean: input.minRatioToMean,
      },
    });

    const total = allAnomalies.length;
    const anomalies = allAnomalies.slice(input.offset, input.offset + input.limit);

    return {
      period: PeriodResolverService.toView(period),
      config: {
        stdDevMultiplier: input.stdDevMultiplier,
        minSampleSize: input.minSampleSize,
        minRatioToMean: input.minRatioToMean,
        baselineDays: input.baselineDays,
      },
      pagination: {
        total,
        limit: input.limit,
        offset: input.offset,
        hasMore: input.offset + anomalies.length < total,
      },
      categoryStats,
      trends,
      anomalies,
    };
  }
}
