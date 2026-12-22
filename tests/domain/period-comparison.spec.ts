import { describe, expect, it } from 'vitest';
import { PeriodComparisonService } from '../../src/modules/analytics/domain/services/period-comparison.service.js';
import { PeriodResolverService } from '../../src/shared/domain/period-resolver.js';

describe('PeriodComparisonService', () => {
  it('resuelve mes contra mes en meses de 31 días (bisiesto y no bisiesto)', () => {
    const marchLeap = PeriodResolverService.resolve({
      preset: 'CUSTOM',
      from: '2024-03-01',
      to: '2024-03-31',
      timezone: 'America/Bogota',
      now: new Date('2024-03-15T12:00:00.000Z'),
    });
    const prevLeap = PeriodComparisonService.resolvePreviousPeriod(marchLeap, 'MONTH_OVER_MONTH');
    expect(prevLeap.fromLocalDate).toBe('2024-02-01');
    expect(prevLeap.toLocalDate).toBe('2024-02-29');
    expect(prevLeap.daysCount).toBe(29);

    const marchNonLeap = PeriodResolverService.resolve({
      preset: 'CUSTOM',
      from: '2026-03-01',
      to: '2026-03-31',
      timezone: 'America/Bogota',
      now: new Date('2026-03-15T12:00:00.000Z'),
    });
    const prevNonLeap = PeriodComparisonService.resolvePreviousPeriod(
      marchNonLeap,
      'MONTH_OVER_MONTH',
    );
    expect(prevNonLeap.fromLocalDate).toBe('2026-02-01');
    expect(prevNonLeap.toLocalDate).toBe('2026-02-28');
    expect(prevNonLeap.daysCount).toBe(28);
  });

  it('resuelve año contra año con 29 de febrero bisiesto sin desbordar a marzo', () => {
    const feb29 = PeriodResolverService.resolve({
      preset: 'CUSTOM',
      from: '2024-02-15',
      to: '2024-02-29',
      timezone: 'America/Bogota',
      now: new Date('2024-02-29T12:00:00.000Z'),
    });
    const yoy = PeriodComparisonService.resolvePreviousPeriod(feb29, 'YEAR_OVER_YEAR');
    expect(yoy.fromLocalDate).toBe('2023-02-15');
    expect(yoy.toLocalDate).toBe('2023-02-28');
  });

  it('resuelve periodo espejo contiguo para rango personalizado de N días', () => {
    const custom = PeriodResolverService.resolve({
      preset: 'CUSTOM',
      from: '2026-05-10',
      to: '2026-05-19',
      timezone: 'America/Bogota',
      now: new Date('2026-05-20T12:00:00.000Z'),
    });
    const mirror = PeriodComparisonService.resolvePreviousPeriod(custom, 'PREVIOUS_PERIOD');
    expect(mirror.fromLocalDate).toBe('2026-04-30');
    expect(mirror.toLocalDate).toBe('2026-05-09');
    expect(mirror.daysCount).toBe(10);
    expect(custom.from.getTime() - mirror.to.getTime()).toBe(1);
  });

  it('calcula deltas por moneda sin mezclar divisas y maneja base cero', () => {
    const res = PeriodComparisonService.compareFlowsByCurrency(
      [
        {
          currency: 'COP',
          income: 5_000_000n,
          expenses: 3_000_000n,
          netFlow: 2_000_000n,
          netWorthEnd: 10_000_000n,
        },
        { currency: 'USD', income: 100_00n, expenses: 0n, netFlow: 100_00n, netWorthEnd: 500_00n },
      ],
      [
        {
          currency: 'COP',
          income: 4_000_000n,
          expenses: 3_000_000n,
          netFlow: 1_000_000n,
          netWorthEnd: 8_000_000n,
        },
      ],
    );
    expect(res).toHaveLength(2);
    const cop = res.find((c) => c.currency === 'COP');
    const usd = res.find((c) => c.currency === 'USD');
    expect(cop?.income).toEqual({
      current: 5_000_000n,
      previous: 4_000_000n,
      absoluteDelta: 1_000_000n,
      percentageDelta: 25,
      direction: 'UP',
    });
    expect(cop?.expenses.direction).toBe('FLAT');
    expect(cop?.expenses.percentageDelta).toBe(0);
    expect(usd?.income.percentageDelta).toBeNull();
    expect(usd?.income.direction).toBe('UP');
  });
});
