import { bigintToSafeNumber } from '../../../../shared/domain/money.js';

export interface ExpenseObservation {
  transactionId: string;
  categoryId: string;
  categoryName: string;
  accountId: string;
  currency: string;
  amount: bigint;
  occurredAt: Date;
  description: string;
}

export interface CategoryStatsResult {
  categoryId: string;
  categoryName: string;
  currency: string;
  sampleSize: number;
  totalAmount: number;
  mean: number;
  median: number;
  stdDev: number;
  minAmount: number;
  maxAmount: number;
}

export type TrendDirection = 'INCREASING' | 'DECREASING' | 'STABLE' | 'NEW';

export interface CategoryTrendResult {
  categoryId: string;
  categoryName: string;
  currency: string;
  currentPeriodTotal: number;
  baselinePeriodAverage: number;
  changeAmount: number;
  changePercent: number | null;
  direction: TrendDirection;
}

export interface AnomalyDetectionConfig {
  /** Number of standard deviations above the mean required to flag an expense. Default: 2. */
  stdDevMultiplier?: number;
  /** Minimum number of peer observations in the same category and currency. Default: 3. */
  minSampleSize?: number;
  /** Floor ratio vs mean (prevents false positives when stdDev is near 0). Default: 1.5. */
  minRatioToMean?: number;
}

export interface DetectedSpendingAnomaly {
  transactionId: string;
  categoryId: string;
  categoryName: string;
  accountId: string;
  currency: string;
  amount: number;
  occurredAt: string;
  description: string;
  severity: 'WARNING' | 'CRITICAL';
  explanation: {
    sampleSize: number;
    mean: number;
    median: number;
    stdDev: number;
    thresholdAmount: number;
    stdDevMultiplier: number;
    minRatioToMean: number;
    deviationAmount: number;
    deviationMultiple: number;
    zScore: number | null;
    summary: string;
  };
}

export const DEFAULT_ANOMALY_CONFIG: Required<AnomalyDetectionConfig> = {
  stdDevMultiplier: 2,
  minSampleSize: 3,
  minRatioToMean: 1.5,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function computeNumericStats(values: readonly number[]): {
  count: number;
  sum: number;
  mean: number;
  median: number;
  stdDev: number;
  min: number;
  max: number;
} {
  if (values.length === 0) {
    return { count: 0, sum: 0, mean: 0, median: 0, stdDev: 0, min: 0, max: 0 };
  }

  const sorted = [...values].sort((a, b) => a - b);
  const count = sorted.length;
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const mean = sum / count;
  const mid = Math.floor(count / 2);
  const median =
    count % 2 === 1
      ? (sorted[mid] as number)
      : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;

  const variance = sorted.reduce((acc, v) => acc + (v - mean) ** 2, 0) / count;
  const stdDev = Math.sqrt(variance);

  return {
    count,
    sum,
    mean: round2(mean),
    median: round2(median),
    stdDev: round2(stdDev),
    min: sorted[0] as number,
    max: sorted[count - 1] as number,
  };
}

function groupKey(categoryId: string, currency: string): string {
  return `${categoryId}::${currency}`;
}

/**
 * Pure domain service for category spending statistics, trend evaluation,
 * and explainable unusual-expense detection. Never mixes currencies or mutates data.
 */
export const SpendingStatsService = {
  computeCategoryStats(observations: readonly ExpenseObservation[]): CategoryStatsResult[] {
    const groups = new Map<
      string,
      { categoryId: string; categoryName: string; currency: string; amounts: number[] }
    >();

    for (const obs of observations) {
      const key = groupKey(obs.categoryId, obs.currency);
      const current = groups.get(key) ?? {
        categoryId: obs.categoryId,
        categoryName: obs.categoryName,
        currency: obs.currency,
        amounts: [],
      };
      current.amounts.push(bigintToSafeNumber(obs.amount));
      groups.set(key, current);
    }

    return Array.from(groups.values())
      .map((group) => {
        const stats = computeNumericStats(group.amounts);
        return {
          categoryId: group.categoryId,
          categoryName: group.categoryName,
          currency: group.currency,
          sampleSize: stats.count,
          totalAmount: stats.sum,
          mean: stats.mean,
          median: stats.median,
          stdDev: stats.stdDev,
          minAmount: stats.min,
          maxAmount: stats.max,
        };
      })
      .sort((a, b) => {
        if (a.currency !== b.currency) {
          return a.currency.localeCompare(b.currency);
        }
        if (b.totalAmount !== a.totalAmount) {
          return b.totalAmount - a.totalAmount;
        }
        return a.categoryName.localeCompare(b.categoryName);
      });
  },

  detectUnusualExpenses(input: {
    targetObservations: readonly ExpenseObservation[];
    baselineObservations: readonly ExpenseObservation[];
    config?: AnomalyDetectionConfig;
  }): DetectedSpendingAnomaly[] {
    const stdDevMultiplier =
      input.config?.stdDevMultiplier ?? DEFAULT_ANOMALY_CONFIG.stdDevMultiplier;
    const minSampleSize = input.config?.minSampleSize ?? DEFAULT_ANOMALY_CONFIG.minSampleSize;
    const minRatioToMean = input.config?.minRatioToMean ?? DEFAULT_ANOMALY_CONFIG.minRatioToMean;

    const baselineByGroup = new Map<string, Map<string, number>>();
    for (const obs of input.baselineObservations) {
      const key = groupKey(obs.categoryId, obs.currency);
      let byTx = baselineByGroup.get(key);
      if (!byTx) {
        byTx = new Map<string, number>();
        baselineByGroup.set(key, byTx);
      }
      byTx.set(obs.transactionId, bigintToSafeNumber(obs.amount));
    }

    const anomalies: DetectedSpendingAnomaly[] = [];

    for (const candidate of input.targetObservations) {
      const key = groupKey(candidate.categoryId, candidate.currency);
      const groupMap = baselineByGroup.get(key);
      if (!groupMap) {
        continue;
      }

      const peerAmounts: number[] = [];
      for (const [txId, amount] of groupMap.entries()) {
        if (txId !== candidate.transactionId) {
          peerAmounts.push(amount);
        }
      }

      if (peerAmounts.length < minSampleSize) {
        continue;
      }

      const stats = computeNumericStats(peerAmounts);
      if (stats.mean <= 0) {
        continue;
      }

      const statThreshold = stats.mean + stdDevMultiplier * stats.stdDev;
      const ratioFloor = stats.mean * minRatioToMean;
      const thresholdAmount = Math.round(Math.max(statThreshold, ratioFloor));
      const candidateAmount = bigintToSafeNumber(candidate.amount);

      if (candidateAmount <= thresholdAmount) {
        continue;
      }

      const deviationAmount = round2(candidateAmount - stats.mean);
      const deviationMultiple = round2(candidateAmount / stats.mean);
      const zScore =
        stats.stdDev > 0 ? round2((candidateAmount - stats.mean) / stats.stdDev) : null;
      const isCritical =
        (zScore !== null && zScore >= stdDevMultiplier + 1) ||
        deviationMultiple >= Math.max(minRatioToMean * 1.5, 2.5);

      anomalies.push({
        transactionId: candidate.transactionId,
        categoryId: candidate.categoryId,
        categoryName: candidate.categoryName,
        accountId: candidate.accountId,
        currency: candidate.currency,
        amount: candidateAmount,
        occurredAt: candidate.occurredAt.toISOString(),
        description: candidate.description,
        severity: isCritical ? 'CRITICAL' : 'WARNING',
        explanation: {
          sampleSize: stats.count,
          mean: stats.mean,
          median: stats.median,
          stdDev: stats.stdDev,
          thresholdAmount,
          stdDevMultiplier,
          minRatioToMean,
          deviationAmount,
          deviationMultiple,
          zScore,
          summary: `Gasto ${deviationMultiple}x por encima del promedio histórico de "${candidate.categoryName}" (umbral ${thresholdAmount}, media ${stats.mean}, muestra ${stats.count}).`,
        },
      });
    }

    return anomalies.sort((a, b) => {
      const timeDiff = new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime();
      if (timeDiff !== 0) {
        return timeDiff;
      }
      return b.amount - a.amount;
    });
  },

  computeCategoryTrends(input: {
    currentTotals: readonly {
      categoryId: string;
      categoryName: string;
      currency: string;
      totalAmount: bigint;
    }[];
    previousPeriodTotals: readonly {
      categoryId: string;
      categoryName: string;
      currency: string;
      totalAmount: bigint;
    }[];
  }): CategoryTrendResult[] {
    const curMap = new Map(
      input.currentTotals.map((item) => [groupKey(item.categoryId, item.currency), item]),
    );
    const prevMap = new Map(
      input.previousPeriodTotals.map((item) => [groupKey(item.categoryId, item.currency), item]),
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

        const currentAmount = bigintToSafeNumber(cur?.totalAmount ?? 0n);
        const baselineAmount = bigintToSafeNumber(prev?.totalAmount ?? 0n);
        const changeAmount = currentAmount - baselineAmount;
        const changePercent =
          baselineAmount === 0
            ? currentAmount === 0
              ? 0
              : null
            : round2((changeAmount / baselineAmount) * 100);

        let direction: TrendDirection;
        if (baselineAmount === 0 && currentAmount > 0) {
          direction = 'NEW';
        } else if (changePercent !== null && Math.abs(changePercent) < 5) {
          direction = 'STABLE';
        } else if (changeAmount > 0) {
          direction = 'INCREASING';
        } else if (changeAmount < 0) {
          direction = 'DECREASING';
        } else {
          direction = 'STABLE';
        }

        return {
          categoryId: ref.categoryId,
          categoryName: ref.categoryName,
          currency: ref.currency,
          currentPeriodTotal: currentAmount,
          baselinePeriodAverage: baselineAmount,
          changeAmount,
          changePercent,
          direction,
        };
      })
      .filter((item): item is CategoryTrendResult => item !== null)
      .sort((a, b) => {
        if (a.currency !== b.currency) {
          return a.currency.localeCompare(b.currency);
        }
        return Math.abs(b.changeAmount) - Math.abs(a.changeAmount);
      });
  },
} as const;
