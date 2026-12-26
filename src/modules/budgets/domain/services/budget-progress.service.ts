import {
  addCalendarMonths,
  daysInMonth,
  endOfLocalDay,
  getZonedParts,
  isValidTimeZone,
  startOfLocalDay,
} from '../../../../shared/domain/zoned-date.js';
import type { BudgetPeriodType } from '../entities/budget.js';

export type BudgetHealthStatus = 'ON_TRACK' | 'WARNING' | 'EXCEEDED';

export interface BudgetProgressResult {
  limitAmount: bigint;
  rolloverAmount: bigint;
  effectiveLimit: bigint;
  spentAmount: bigint;
  remainingAmount: bigint;
  usagePercent: number;
  projectedSpent: bigint;
  healthStatus: BudgetHealthStatus;
  triggeredThresholds: number[];
}

export const BudgetProgressService = {
  compute(input: {
    limitAmount: bigint;
    rolloverAmount: bigint;
    spentAmount: bigint;
    startDate: Date;
    endDate: Date;
    now: Date;
    alertThresholds: readonly number[];
  }): BudgetProgressResult {
    const effectiveLimit = input.limitAmount + input.rolloverAmount;
    const remainingAmount = effectiveLimit - input.spentAmount;

    let usagePercent = 0;
    if (effectiveLimit <= 0n) {
      usagePercent = input.spentAmount > 0n ? 100 : 0;
    } else {
      const bps = (input.spentAmount * 10_000n) / effectiveLimit;
      usagePercent = Number(bps) / 100;
    }

    const totalMs = BigInt(Math.max(1, input.endDate.getTime() - input.startDate.getTime()));
    let projectedSpent = input.spentAmount;

    if (
      input.now.getTime() > input.startDate.getTime() &&
      input.now.getTime() < input.endDate.getTime() &&
      input.spentAmount > 0n
    ) {
      const elapsedMs = BigInt(input.now.getTime() - input.startDate.getTime());
      projectedSpent = (input.spentAmount * totalMs) / elapsedMs;
    }

    let healthStatus: BudgetHealthStatus = 'ON_TRACK';
    if (input.spentAmount > effectiveLimit || (effectiveLimit <= 0n && input.spentAmount > 0n)) {
      healthStatus = 'EXCEEDED';
    } else if (usagePercent >= 70) {
      healthStatus = 'WARNING';
    }

    const sortedThresholds = [...input.alertThresholds].sort((a, b) => a - b);
    const triggeredThresholds = sortedThresholds.filter((threshold) => usagePercent >= threshold);

    return {
      limitAmount: input.limitAmount,
      rolloverAmount: input.rolloverAmount,
      effectiveLimit,
      spentAmount: input.spentAmount,
      remainingAmount,
      usagePercent,
      projectedSpent,
      healthStatus,
      triggeredThresholds,
    };
  },
};

export const BudgetRolloverService = {
  computeCarry(input: {
    effectiveLimit: bigint;
    spentAmount: bigint;
    allowNegativeRollover: boolean;
  }): bigint {
    const diff = input.effectiveLimit - input.spentAmount;

    if (diff >= 0n) {
      return diff;
    }

    return input.allowNegativeRollover ? diff : 0n;
  },

  nextPeriodBounds(input: {
    periodType: BudgetPeriodType;
    startDate: Date;
    endDate: Date;
    timezone?: string;
  }): {
    startDate: Date;
    endDate: Date;
  } {
    if (input.periodType === 'MONTHLY') {
      const candidateZones: string[] = [];
      if (input.timezone && isValidTimeZone(input.timezone)) {
        candidateZones.push(input.timezone);
      }
      // Compatibilidad con presupuestos mensuales previos a KAN-294 guardados en medianoche UTC:
      // evita huecos o solapamientos mientras corre la migración de datos históricos.
      if (!candidateZones.includes('UTC')) {
        candidateZones.push('UTC');
      }

      for (const zone of candidateZones) {
        if (input.startDate.getUTCMilliseconds() !== 0) {
          break;
        }
        const startParts = getZonedParts(input.startDate, zone);
        if (
          startParts.day === 1 &&
          startParts.hour === 0 &&
          startParts.minute === 0 &&
          startParts.second === 0
        ) {
          const nextMonth = addCalendarMonths(
            {
              year: startParts.year,
              month: startParts.month,
              day: 1,
              hour: 0,
              minute: 0,
              second: 0,
            },
            1,
          );
          const nextStart = startOfLocalDay(nextMonth.year, nextMonth.month, 1, zone);
          const nextEnd = endOfLocalDay(
            nextMonth.year,
            nextMonth.month,
            daysInMonth(nextMonth.year, nextMonth.month),
            zone,
          );

          return { startDate: nextStart, endDate: nextEnd };
        }
      }
    }

    const durationMs = Math.max(1, input.endDate.getTime() - input.startDate.getTime());
    const nextStart = new Date(input.endDate.getTime() + 1);
    const nextEnd = new Date(nextStart.getTime() + durationMs);

    return { startDate: nextStart, endDate: nextEnd };
  },
};
