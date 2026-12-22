import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import {
  type LocalCalendarDate,
  type PeriodPreset,
  PeriodResolverService,
} from '../../../../shared/domain/period-resolver.js';
import { formatYearMonth, getZonedParts } from '../../../../shared/domain/zoned-date.js';
import type { AnalyticsRepository } from '../../domain/ports/analytics.repository.js';
import type {
  MonthlyFlowCurrencySeriesView,
  MonthlyFlowPointView,
  MonthlyFlowSeriesView,
} from '../dto/analytics.dto.js';

export interface GetMonthlyFlowSeriesInput {
  workspaceId: string;
  timezone: string;
  preset?: PeriodPreset;
  from?: string;
  to?: string;
  currency?: string;
}

function buildMonthKeys(start: LocalCalendarDate, end: LocalCalendarDate): string[] {
  const keys: string[] = [];
  let year = start.year;
  let month = start.month;

  while (year < end.year || (year === end.year && month <= end.month)) {
    keys.push(formatYearMonth(year, month));
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }

  return keys;
}

export class GetMonthlyFlowSeriesUseCase {
  constructor(
    private readonly analytics: AnalyticsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: GetMonthlyFlowSeriesInput): Promise<MonthlyFlowSeriesView> {
    const period = PeriodResolverService.resolve({
      preset: input.preset,
      from: input.from,
      to: input.to,
      timezone: input.timezone,
      now: this.clock.now(),
    });

    const events = await this.analytics.getFlowEvents({
      workspaceId: input.workspaceId,
      from: period.from,
      to: period.to,
      currency: input.currency,
    });

    const monthKeys = buildMonthKeys(period.startLocal, period.endLocal);
    const bucketsByCurrency = new Map<string, Map<string, { income: bigint; expenses: bigint }>>();

    for (const event of events) {
      const parts = getZonedParts(event.occurredAt, period.timezone);
      const monthKey = formatYearMonth(parts.year, parts.month);

      let monthMap = bucketsByCurrency.get(event.currency);
      if (!monthMap) {
        monthMap = new Map();
        bucketsByCurrency.set(event.currency, monthMap);
      }

      const bucket = monthMap.get(monthKey) ?? { income: 0n, expenses: 0n };
      if (event.kind === 'INCOME') {
        bucket.income += event.credit - event.debit;
      } else {
        bucket.expenses += event.debit - event.credit;
      }
      monthMap.set(monthKey, bucket);
    }

    const currencies = Array.from(bucketsByCurrency.keys()).sort((a, b) => a.localeCompare(b));
    const byCurrency: MonthlyFlowCurrencySeriesView[] = currencies.map((currency) => {
      const monthMap = bucketsByCurrency.get(currency);
      let totalIncome = 0n;
      let totalExpenses = 0n;

      const points: MonthlyFlowPointView[] = monthKeys.map((month) => {
        const bucket = monthMap?.get(month) ?? { income: 0n, expenses: 0n };
        const netFlow = bucket.income - bucket.expenses;
        totalIncome += bucket.income;
        totalExpenses += bucket.expenses;

        return {
          month,
          income: bigintToSafeNumber(bucket.income),
          expenses: bigintToSafeNumber(bucket.expenses),
          netFlow: bigintToSafeNumber(netFlow),
        };
      });

      return {
        currency,
        points,
        totals: {
          income: bigintToSafeNumber(totalIncome),
          expenses: bigintToSafeNumber(totalExpenses),
          netFlow: bigintToSafeNumber(totalIncome - totalExpenses),
        },
      };
    });

    return {
      period: PeriodResolverService.toView(period),
      byCurrency,
    };
  }
}
