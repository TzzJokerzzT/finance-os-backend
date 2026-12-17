import type {
  LocalCalendarDate,
  ResolvedPeriod,
} from '../../../../shared/domain/period-resolver.js';
import {
  addCalendarDays,
  addCalendarMonths,
  daysInMonth,
  diffLocalCalendarDays,
  endOfLocalDay,
  formatLocalDate,
  startOfLocalDay,
} from '../../../../shared/domain/zoned-date.js';

export const COMPARISON_MODES = ['PREVIOUS_PERIOD', 'MONTH_OVER_MONTH', 'YEAR_OVER_YEAR'] as const;
export type ComparisonMode = (typeof COMPARISON_MODES)[number];

export type DeltaDirection = 'UP' | 'DOWN' | 'FLAT';

export interface MetricDelta {
  current: bigint;
  previous: bigint;
  absoluteDelta: bigint;
  percentageDelta: number | null;
  direction: DeltaDirection;
}

export interface CurrencyFlowSnapshot {
  currency: string;
  income: bigint;
  expenses: bigint;
  netFlow: bigint;
  netWorthEnd: bigint;
}

export interface CurrencyFlowComparison {
  currency: string;
  income: MetricDelta;
  expenses: MetricDelta;
  netFlow: MetricDelta;
  netWorthEnd: MetricDelta;
}

export interface CategorySpendSnapshot {
  categoryId: string;
  categoryName: string;
  currency: string;
  totalAmount: bigint;
}

export interface CategorySpendComparison {
  categoryId: string;
  categoryName: string;
  currency: string;
  delta: MetricDelta;
}

function isFullSingleMonth(start: LocalCalendarDate, end: LocalCalendarDate): boolean {
  return (
    start.year === end.year &&
    start.month === end.month &&
    start.day === 1 &&
    end.day === daysInMonth(end.year, end.month)
  );
}

function isFullCalendarYear(start: LocalCalendarDate, end: LocalCalendarDate): boolean {
  return (
    start.year === end.year &&
    start.month === 1 &&
    start.day === 1 &&
    end.month === 12 &&
    end.day === 31
  );
}

function isFullCalendarQuarter(start: LocalCalendarDate, end: LocalCalendarDate): boolean {
  const quarterStarts = [1, 4, 7, 10];
  return (
    start.year === end.year &&
    quarterStarts.includes(start.month) &&
    start.day === 1 &&
    end.month === start.month + 2 &&
    end.day === daysInMonth(end.year, end.month)
  );
}

function shiftMonthFull(
  start: LocalCalendarDate,
  monthsDelta: number,
): {
  startLocal: LocalCalendarDate;
  endLocal: LocalCalendarDate;
} {
  const shifted = addCalendarMonths(
    { year: start.year, month: start.month, day: 1, hour: 0, minute: 0, second: 0 },
    monthsDelta,
  );
  return {
    startLocal: { year: shifted.year, month: shifted.month, day: 1 },
    endLocal: {
      year: shifted.year,
      month: shifted.month,
      day: daysInMonth(shifted.year, shifted.month),
    },
  };
}

function buildMirrorPeriod(
  timezone: string,
  startLocal: LocalCalendarDate,
  endLocal: LocalCalendarDate,
): ResolvedPeriod {
  return {
    preset: 'CUSTOM',
    timezone,
    from: startOfLocalDay(startLocal.year, startLocal.month, startLocal.day, timezone),
    to: endOfLocalDay(endLocal.year, endLocal.month, endLocal.day, timezone),
    fromLocalDate: formatLocalDate(startLocal.year, startLocal.month, startLocal.day),
    toLocalDate: formatLocalDate(endLocal.year, endLocal.month, endLocal.day),
    startLocal,
    endLocal,
    daysCount: diffLocalCalendarDays(startLocal, endLocal),
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Pure domain service for mirror-period resolution and multi-currency metric deltas.
 * Never mixes different currencies without an explicit recorded conversion.
 */
export const PeriodComparisonService = {
  resolvePreviousPeriod(
    current: ResolvedPeriod,
    mode: ComparisonMode = 'PREVIOUS_PERIOD',
  ): ResolvedPeriod {
    const { startLocal, endLocal, timezone } = current;

    if (mode === 'MONTH_OVER_MONTH') {
      if (isFullSingleMonth(startLocal, endLocal)) {
        const prev = shiftMonthFull(startLocal, -1);
        return buildMirrorPeriod(timezone, prev.startLocal, prev.endLocal);
      }

      const shiftedStart = addCalendarMonths({ ...startLocal, hour: 0, minute: 0, second: 0 }, -1);
      const shiftedEnd = addCalendarMonths({ ...endLocal, hour: 0, minute: 0, second: 0 }, -1);
      return buildMirrorPeriod(
        timezone,
        { year: shiftedStart.year, month: shiftedStart.month, day: shiftedStart.day },
        { year: shiftedEnd.year, month: shiftedEnd.month, day: shiftedEnd.day },
      );
    }

    if (mode === 'YEAR_OVER_YEAR') {
      if (isFullCalendarYear(startLocal, endLocal)) {
        return buildMirrorPeriod(
          timezone,
          { year: startLocal.year - 1, month: 1, day: 1 },
          { year: startLocal.year - 1, month: 12, day: 31 },
        );
      }

      if (isFullSingleMonth(startLocal, endLocal)) {
        const prev = shiftMonthFull(startLocal, -12);
        return buildMirrorPeriod(timezone, prev.startLocal, prev.endLocal);
      }

      const shiftedStart = addCalendarMonths({ ...startLocal, hour: 0, minute: 0, second: 0 }, -12);
      const shiftedEnd = addCalendarMonths({ ...endLocal, hour: 0, minute: 0, second: 0 }, -12);
      return buildMirrorPeriod(
        timezone,
        { year: shiftedStart.year, month: shiftedStart.month, day: shiftedStart.day },
        { year: shiftedEnd.year, month: shiftedEnd.month, day: shiftedEnd.day },
      );
    }

    // PREVIOUS_PERIOD (mirror period)
    if (isFullSingleMonth(startLocal, endLocal)) {
      const prev = shiftMonthFull(startLocal, -1);
      return buildMirrorPeriod(timezone, prev.startLocal, prev.endLocal);
    }

    if (isFullCalendarQuarter(startLocal, endLocal)) {
      const prevStart = addCalendarMonths(
        { year: startLocal.year, month: startLocal.month, day: 1, hour: 0, minute: 0, second: 0 },
        -3,
      );
      const prevEndMonth = prevStart.month + 2;
      return buildMirrorPeriod(
        timezone,
        { year: prevStart.year, month: prevStart.month, day: 1 },
        {
          year: prevStart.year,
          month: prevEndMonth,
          day: daysInMonth(prevStart.year, prevEndMonth),
        },
      );
    }

    if (isFullCalendarYear(startLocal, endLocal)) {
      return buildMirrorPeriod(
        timezone,
        { year: startLocal.year - 1, month: 1, day: 1 },
        { year: startLocal.year - 1, month: 12, day: 31 },
      );
    }

    const prevEnd = addCalendarDays({ ...startLocal, hour: 0, minute: 0, second: 0 }, -1);
    const prevStart = addCalendarDays(prevEnd, -(current.daysCount - 1));
    return buildMirrorPeriod(
      timezone,
      { year: prevStart.year, month: prevStart.month, day: prevStart.day },
      { year: prevEnd.year, month: prevEnd.month, day: prevEnd.day },
    );
  },

  computeDelta(current: bigint, previous: bigint): MetricDelta {
    const absoluteDelta = current - previous;
    let percentageDelta: number | null;
    if (previous === 0n) {
      percentageDelta = current === 0n ? 0 : null;
    } else {
      const denominator = Math.abs(Number(previous));
      percentageDelta = round2((Number(absoluteDelta) / denominator) * 100);
    }

    const direction: DeltaDirection =
      absoluteDelta > 0n ? 'UP' : absoluteDelta < 0n ? 'DOWN' : 'FLAT';

    return {
      current,
      previous,
      absoluteDelta,
      percentageDelta,
      direction,
    };
  },

  compareFlowsByCurrency(
    current: readonly CurrencyFlowSnapshot[],
    previous: readonly CurrencyFlowSnapshot[],
  ): CurrencyFlowComparison[] {
    const currentByCurrency = new Map(current.map((item) => [item.currency, item]));
    const previousByCurrency = new Map(previous.map((item) => [item.currency, item]));
    const currencies = Array.from(
      new Set([...currentByCurrency.keys(), ...previousByCurrency.keys()]),
    ).sort((a, b) => a.localeCompare(b));

    return currencies.map((currency) => {
      const cur = currentByCurrency.get(currency);
      const prev = previousByCurrency.get(currency);
      return {
        currency,
        income: PeriodComparisonService.computeDelta(cur?.income ?? 0n, prev?.income ?? 0n),
        expenses: PeriodComparisonService.computeDelta(cur?.expenses ?? 0n, prev?.expenses ?? 0n),
        netFlow: PeriodComparisonService.computeDelta(cur?.netFlow ?? 0n, prev?.netFlow ?? 0n),
        netWorthEnd: PeriodComparisonService.computeDelta(
          cur?.netWorthEnd ?? 0n,
          prev?.netWorthEnd ?? 0n,
        ),
      };
    });
  },

  compareCategories(
    current: readonly CategorySpendSnapshot[],
    previous: readonly CategorySpendSnapshot[],
  ): CategorySpendComparison[] {
    const makeKey = (categoryId: string, currency: string): string => `${categoryId}::${currency}`;
    const curMap = new Map(current.map((item) => [makeKey(item.categoryId, item.currency), item]));
    const prevMap = new Map(
      previous.map((item) => [makeKey(item.categoryId, item.currency), item]),
    );
    const keys = Array.from(new Set([...curMap.keys(), ...prevMap.keys()]));

    return keys
      .map((key) => {
        const cur = curMap.get(key);
        const prev = prevMap.get(key);
        const ref = cur ?? prev;
        if (!ref) {
          return null;
        }
        return {
          categoryId: ref.categoryId,
          categoryName: ref.categoryName,
          currency: ref.currency,
          delta: PeriodComparisonService.computeDelta(
            cur?.totalAmount ?? 0n,
            prev?.totalAmount ?? 0n,
          ),
        };
      })
      .filter((item): item is CategorySpendComparison => item !== null)
      .sort((a, b) => {
        if (a.currency !== b.currency) {
          return a.currency.localeCompare(b.currency);
        }
        if (b.delta.current !== a.delta.current) {
          return b.delta.current > a.delta.current ? 1 : -1;
        }
        return a.categoryName.localeCompare(b.categoryName);
      });
  },
} as const;
