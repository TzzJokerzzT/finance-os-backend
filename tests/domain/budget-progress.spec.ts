import { describe, expect, it } from 'vitest';
import {
  BudgetProgressService,
  BudgetRolloverService,
} from '../../src/modules/budgets/domain/services/budget-progress.service.js';

describe('BudgetProgressService y BudgetRolloverService (dominio)', () => {
  it('calcula consumo, porcentaje, proyección y umbrales disparados con exactitud', () => {
    const startDate = new Date('2026-12-01T00:00:00.000Z');
    const endDate = new Date('2026-12-31T23:59:59.999Z');
    const midMonth = new Date('2026-12-16T12:00:00.000Z');

    const result = BudgetProgressService.compute({
      limitAmount: 1_000_000n,
      rolloverAmount: 200_000n,
      spentAmount: 1_080_000n,
      startDate,
      endDate,
      now: midMonth,
      alertThresholds: [70, 90, 100],
    });

    expect(result.effectiveLimit).toBe(1_200_000n);
    expect(result.remainingAmount).toBe(120_000n);
    expect(result.usagePercent).toBe(90);
    expect(result.healthStatus).toBe('WARNING');
    expect(result.triggeredThresholds).toEqual([70, 90]);
    expect(result.projectedSpent).toBeGreaterThan(1_080_000n);
  });

  it('marca EXCEEDED y dispara umbral 100 cuando supera el límite efectivo', () => {
    const result = BudgetProgressService.compute({
      limitAmount: 500_000n,
      rolloverAmount: 0n,
      spentAmount: 650_000n,
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T23:59:59.999Z'),
      now: new Date('2026-12-20T00:00:00.000Z'),
      alertThresholds: [70, 90, 100],
    });

    expect(result.usagePercent).toBe(130);
    expect(result.healthStatus).toBe('EXCEEDED');
    expect(result.triggeredThresholds).toEqual([70, 90, 100]);
  });

  it('calcula rollover positivo, bloquea sobregiro negativo por defecto y calcula siguiente mes', () => {
    expect(
      BudgetRolloverService.computeCarry({
        effectiveLimit: 1_000_000n,
        spentAmount: 720_000n,
        allowNegativeRollover: false,
      }),
    ).toBe(280_000n);

    expect(
      BudgetRolloverService.computeCarry({
        effectiveLimit: 1_000_000n,
        spentAmount: 1_150_000n,
        allowNegativeRollover: false,
      }),
    ).toBe(0n);

    expect(
      BudgetRolloverService.computeCarry({
        effectiveLimit: 1_000_000n,
        spentAmount: 1_150_000n,
        allowNegativeRollover: true,
      }),
    ).toBe(-150_000n);

    const next = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: new Date('2026-11-01T00:00:00.000Z'),
      endDate: new Date('2026-11-30T23:59:59.999Z'),
    });
    expect(next.startDate.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(next.endDate.toISOString()).toBe('2026-12-31T23:59:59.999Z');
  });
});
