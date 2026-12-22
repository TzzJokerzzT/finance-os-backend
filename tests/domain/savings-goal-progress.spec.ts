import { describe, expect, it } from 'vitest';
import { SavingsGoalProgressService } from '../../src/modules/savings-goals/domain/services/savings-goal-progress.service.js';

describe('SavingsGoalProgressService (dominio)', () => {
  it('calcula porcentaje completado, faltante y aporte mensual sugerido', () => {
    const result = SavingsGoalProgressService.compute({
      targetAmount: 1_000_000n,
      accumulatedAmount: 400_000n,
      targetDate: new Date('2027-06-17T00:00:00.000Z'),
      now: new Date('2026-12-17T00:00:00.000Z'),
    });

    expect(result.remainingAmount).toBe(600_000n);
    expect(result.progressPercent).toBe(40);
    expect(result.suggestedMonthlyContribution).toBeGreaterThan(0n);
    expect(result.estimatedCompletionDate?.toISOString()).toBe('2027-06-17T00:00:00.000Z');
  });

  it('reporta progreso 100% y aporte sugerido 0 cuando alcanza o supera la meta', () => {
    const now = new Date('2026-12-17T00:00:00.000Z');
    const result = SavingsGoalProgressService.compute({
      targetAmount: 500_000n,
      accumulatedAmount: 500_000n,
      targetDate: new Date('2027-06-01T00:00:00.000Z'),
      now,
    });

    expect(result.remainingAmount).toBe(0n);
    expect(result.progressPercent).toBe(100);
    expect(result.suggestedMonthlyContribution).toBe(0n);
    expect(result.estimatedCompletionDate).toEqual(now);
  });
});
