import { describe, expect, it } from 'vitest';
import {
  computeNumericStats,
  type ExpenseObservation,
  SpendingStatsService,
} from '../../src/modules/analytics/domain/services/spending-stats.service.js';

function obs(
  overrides: Partial<ExpenseObservation> & { transactionId: string; amount: bigint },
): ExpenseObservation {
  return {
    categoryId: 'cat-food',
    categoryName: 'Alimentacion',
    accountId: 'acc-1',
    currency: 'COP',
    occurredAt: new Date('2026-12-10T12:00:00.000Z'),
    description: 'Compra',
    ...overrides,
  };
}

describe('SpendingStatsService', () => {
  it('calcula media, mediana y desviacion estandar en series cortas y pares', () => {
    expect(computeNumericStats([])).toEqual({
      count: 0,
      sum: 0,
      mean: 0,
      median: 0,
      stdDev: 0,
      min: 0,
      max: 0,
    });

    const single = computeNumericStats([50000]);
    expect(single).toMatchObject({ count: 1, mean: 50000, median: 50000, stdDev: 0 });

    const even = computeNumericStats([10000, 20000, 30000, 40000]);
    expect(even.mean).toBe(25000);
    expect(even.median).toBe(25000);
    expect(even.stdDev).toBeCloseTo(11180.34, 2);
  });

  it('evita falsos positivos en categorias nuevas con muestra insuficiente', () => {
    const observations = [
      obs({
        transactionId: 'tx-1',
        categoryId: 'cat-new',
        categoryName: 'Viajes',
        amount: 200000n,
      }),
      obs({
        transactionId: 'tx-2',
        categoryId: 'cat-new',
        categoryName: 'Viajes',
        amount: 2500000n,
      }),
    ];

    const anomalies = SpendingStatsService.detectUnusualExpenses({
      targetObservations: observations,
      baselineObservations: observations,
      config: { minSampleSize: 3 },
    });

    expect(anomalies).toEqual([]);
  });

  it('detecta un gasto inusual con metadatos explicables y respeta umbral configurable', () => {
    const baseline = [
      obs({ transactionId: 'tx-1', amount: 40000n }),
      obs({ transactionId: 'tx-2', amount: 42000n }),
      obs({ transactionId: 'tx-3', amount: 38000n }),
      obs({ transactionId: 'tx-4', amount: 41000n }),
      obs({ transactionId: 'tx-5', amount: 39000n }),
      obs({ transactionId: 'tx-outlier', amount: 150000n, description: 'Cena extraordinaria' }),
    ];

    const strict = SpendingStatsService.detectUnusualExpenses({
      targetObservations: baseline,
      baselineObservations: baseline,
      config: { stdDevMultiplier: 2, minSampleSize: 3, minRatioToMean: 1.5 },
    });

    expect(strict).toHaveLength(1);
    expect(strict[0]?.transactionId).toBe('tx-outlier');
    expect(strict[0]?.severity).toBe('CRITICAL');
    expect(strict[0]?.explanation.mean).toBe(40000);
    expect(strict[0]?.explanation.median).toBe(40000);
    expect(strict[0]?.explanation.sampleSize).toBe(5);
    expect(strict[0]?.explanation.deviationMultiple).toBe(3.75);
    expect(strict[0]?.explanation.summary).toContain('Alimentacion');

    const relaxed = SpendingStatsService.detectUnusualExpenses({
      targetObservations: baseline,
      baselineObservations: baseline,
      config: { stdDevMultiplier: 100, minSampleSize: 3, minRatioToMean: 5 },
    });
    expect(relaxed).toHaveLength(0);
  });

  it('no mezcla monedas al calcular estadisticas ni anomalias', () => {
    const mixed = [
      obs({ transactionId: 'c1', currency: 'COP', amount: 40000n }),
      obs({ transactionId: 'c2', currency: 'COP', amount: 41000n }),
      obs({ transactionId: 'c3', currency: 'COP', amount: 39000n }),
      obs({ transactionId: 'u1', currency: 'USD', amount: 5000n }),
    ];

    const stats = SpendingStatsService.computeCategoryStats(mixed);
    expect(stats).toHaveLength(2);
    expect(stats.map((s) => s.currency)).toEqual(['COP', 'USD']);

    const anomalies = SpendingStatsService.detectUnusualExpenses({
      targetObservations: mixed,
      baselineObservations: mixed,
    });
    expect(anomalies).toEqual([]);
  });
});
