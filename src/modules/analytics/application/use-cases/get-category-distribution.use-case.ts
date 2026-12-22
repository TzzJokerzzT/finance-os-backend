import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import {
  type PeriodPreset,
  PeriodResolverService,
} from '../../../../shared/domain/period-resolver.js';
import type { AnalyticsRepository } from '../../domain/ports/analytics.repository.js';
import type {
  CategoryDistributionCurrencyView,
  CategoryDistributionSeriesView,
  CategoryDistributionType,
} from '../dto/analytics.dto.js';

export interface GetCategoryDistributionInput {
  workspaceId: string;
  timezone: string;
  preset?: PeriodPreset;
  from?: string;
  to?: string;
  currency?: string;
  type: CategoryDistributionType;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export class GetCategoryDistributionUseCase {
  constructor(
    private readonly analytics: AnalyticsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: GetCategoryDistributionInput): Promise<CategoryDistributionSeriesView> {
    const period = PeriodResolverService.resolve({
      preset: input.preset,
      from: input.from,
      to: input.to,
      timezone: input.timezone,
      now: this.clock.now(),
    });

    const rows = await this.analytics.getCategoryBreakdown({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      type: input.type,
      currency: input.currency,
    });

    const grouped = new Map<string, typeof rows>();
    for (const row of rows) {
      const list = grouped.get(row.currency) ?? [];
      list.push(row);
      grouped.set(row.currency, list);
    }

    const currencies = Array.from(grouped.keys()).sort((a, b) => a.localeCompare(b));
    const byCurrency: CategoryDistributionCurrencyView[] = currencies.map((currency) => {
      const items = grouped.get(currency) ?? [];
      const totalBigInt = items.reduce((acc, item) => acc + item.amount, 0n);
      const totalAmount = bigintToSafeNumber(totalBigInt);

      return {
        currency,
        totalAmount,
        items: items.map((item) => {
          const amount = bigintToSafeNumber(item.amount);
          const percentage = totalAmount > 0 ? round2((amount / totalAmount) * 100) : 0;
          return {
            categoryId: item.categoryId,
            categoryName: item.categoryName,
            parentId: item.parentId,
            amount,
            percentage,
            transactionCount: item.transactionCount,
          };
        }),
      };
    });

    return {
      period: PeriodResolverService.toView(period),
      type: input.type,
      byCurrency,
    };
  }
}
