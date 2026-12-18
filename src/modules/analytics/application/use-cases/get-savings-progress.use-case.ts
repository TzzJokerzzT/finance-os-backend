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
  SavingsGoalProgressItemView,
  SavingsProgressCurrencyView,
  SavingsProgressSeriesView,
  SavingsTimelinePointView,
} from '../dto/analytics.dto.js';

export interface GetSavingsProgressInput {
  workspaceId: string;
  timezone: string;
  preset?: PeriodPreset;
  from?: string;
  to?: string;
  currency?: string;
}

const round2 = (v: number): number => Math.round(v * 100) / 100;

function buildMonthKeys(start: LocalCalendarDate, end: LocalCalendarDate): string[] {
  const keys: string[] = [];
  let y = start.year;
  let m = start.month;
  while (y < end.year || (y === end.year && m <= end.month)) {
    keys.push(formatYearMonth(y, m));
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return keys;
}

export class GetSavingsProgressUseCase {
  constructor(
    private readonly analytics: AnalyticsRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: GetSavingsProgressInput): Promise<SavingsProgressSeriesView> {
    const period = PeriodResolverService.resolve({
      preset: input.preset,
      from: input.from,
      to: input.to,
      timezone: input.timezone,
      now: this.clock.now(),
    });

    const { goals, movements } = await this.analytics.getSavingsGoalsWithMovements({
      workspaceId: input.workspaceId,
      asOf: period.to,
      currency: input.currency,
    });

    const accumulatedByGoal = new Map<string, bigint>();
    const priorNetByCurrency = new Map<string, bigint>();
    const monthlyByCurrency = new Map<
      string,
      Map<string, { contributed: bigint; withdrawn: bigint }>
    >();
    const periodFromMs = period.from.getTime();

    for (const mv of movements) {
      const signed = mv.kind === 'CONTRIBUTION' ? mv.amount : -mv.amount;
      accumulatedByGoal.set(mv.goalId, (accumulatedByGoal.get(mv.goalId) ?? 0n) + signed);
      if (mv.occurredAt.getTime() < periodFromMs) {
        priorNetByCurrency.set(mv.currency, (priorNetByCurrency.get(mv.currency) ?? 0n) + signed);
        continue;
      }
      const parts = getZonedParts(mv.occurredAt, period.timezone);
      const mk = formatYearMonth(parts.year, parts.month);
      const mm = monthlyByCurrency.get(mv.currency) ?? new Map();
      const b = mm.get(mk) ?? { contributed: 0n, withdrawn: 0n };
      if (mv.kind === 'CONTRIBUTION') {
        b.contributed += mv.amount;
      } else {
        b.withdrawn += mv.amount;
      }
      mm.set(mk, b);
      monthlyByCurrency.set(mv.currency, mm);
    }

    const goalsByCurrency = new Map<string, typeof goals>();
    for (const g of goals) {
      const list = goalsByCurrency.get(g.currency) ?? [];
      list.push(g);
      goalsByCurrency.set(g.currency, list);
    }

    const monthKeys = buildMonthKeys(period.startLocal, period.endLocal);
    const currencies = Array.from(goalsByCurrency.keys()).sort((a, b) => a.localeCompare(b));

    const byCurrency: SavingsProgressCurrencyView[] = currencies.map((currency) => {
      const cGoals = goalsByCurrency.get(currency) ?? [];
      let totalTarget = 0n;
      let totalAccumulated = 0n;

      const goalViews: SavingsGoalProgressItemView[] = cGoals.map((g) => {
        const acc = accumulatedByGoal.get(g.id) ?? 0n;
        const rem = g.targetAmount > acc ? g.targetAmount - acc : 0n;
        const pct = g.targetAmount > 0n ? round2((Number(acc) / Number(g.targetAmount)) * 100) : 0;
        totalTarget += g.targetAmount;
        totalAccumulated += acc;
        return {
          id: g.id,
          name: g.name,
          targetAmount: bigintToSafeNumber(g.targetAmount),
          accumulatedAmount: bigintToSafeNumber(acc),
          remainingAmount: bigintToSafeNumber(rem),
          progressPercent: pct,
          targetDate: g.targetDate ? g.targetDate.toISOString() : null,
          priority: g.priority,
          status: g.status,
        };
      });

      const mm = monthlyByCurrency.get(currency);
      let cumulative = priorNetByCurrency.get(currency) ?? 0n;
      const timeline: SavingsTimelinePointView[] = monthKeys.map((month) => {
        const b = mm?.get(month) ?? { contributed: 0n, withdrawn: 0n };
        const net = b.contributed - b.withdrawn;
        cumulative += net;
        return {
          month,
          contributed: bigintToSafeNumber(b.contributed),
          withdrawn: bigintToSafeNumber(b.withdrawn),
          net: bigintToSafeNumber(net),
          cumulative: bigintToSafeNumber(cumulative),
        };
      });

      return {
        currency,
        totalTarget: bigintToSafeNumber(totalTarget),
        totalAccumulated: bigintToSafeNumber(totalAccumulated),
        overallProgressPercent:
          totalTarget > 0n ? round2((Number(totalAccumulated) / Number(totalTarget)) * 100) : 0,
        goals: goalViews,
        timeline,
      };
    });

    return { period: PeriodResolverService.toView(period), byCurrency };
  }
}
