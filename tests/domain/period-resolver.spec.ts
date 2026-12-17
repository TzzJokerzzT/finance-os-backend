import { describe, expect, it } from 'vitest';
import {
  InvalidPeriodRangeError,
  PeriodResolverService,
} from '../../src/shared/domain/period-resolver.js';

describe('PeriodResolverService', () => {
  const tz = 'America/Bogota';

  it('resuelve TODAY respetando la zona horaria del workspace', () => {
    // 2026-03-02T03:30:00Z es todavía 2026-03-01 22:30 en America/Bogota (UTC-5)
    const now = new Date('2026-03-02T03:30:00.000Z');
    const resolved = PeriodResolverService.resolve({ preset: 'TODAY', timezone: tz, now });

    expect(resolved.fromLocalDate).toBe('2026-03-01');
    expect(resolved.toLocalDate).toBe('2026-03-01');
    expect(resolved.from.toISOString()).toBe('2026-03-01T05:00:00.000Z');
    expect(resolved.to.toISOString()).toBe('2026-03-02T04:59:59.999Z');
    expect(resolved.daysCount).toBe(1);
  });

  it('resuelve THIS_WEEK de lunes a domingo ISO en la timezone local', () => {
    // 2026-12-17 es jueves
    const now = new Date('2026-12-17T18:00:00.000Z');
    const resolved = PeriodResolverService.resolve({ preset: 'THIS_WEEK', timezone: tz, now });

    expect(resolved.fromLocalDate).toBe('2026-12-14');
    expect(resolved.toLocalDate).toBe('2026-12-20');
    expect(resolved.daysCount).toBe(7);
  });

  it('resuelve THIS_MONTH y LAST_MONTH en bordes de enero y año bisiesto', () => {
    const janNow = new Date('2026-01-15T15:00:00.000Z');
    const lastMonth = PeriodResolverService.resolve({
      preset: 'LAST_MONTH',
      timezone: tz,
      now: janNow,
    });
    expect(lastMonth.fromLocalDate).toBe('2025-12-01');
    expect(lastMonth.toLocalDate).toBe('2025-12-31');
    expect(lastMonth.daysCount).toBe(31);

    const leapMarNow = new Date('2024-03-10T15:00:00.000Z');
    const leapFeb = PeriodResolverService.resolve({
      preset: 'LAST_MONTH',
      timezone: tz,
      now: leapMarNow,
    });
    expect(leapFeb.fromLocalDate).toBe('2024-02-01');
    expect(leapFeb.toLocalDate).toBe('2024-02-29');
    expect(leapFeb.daysCount).toBe(29);
  });

  it('resuelve CURRENT_QUARTER y CURRENT_YEAR exactamente', () => {
    const now = new Date('2026-08-20T12:00:00.000Z');
    const quarter = PeriodResolverService.resolve({
      preset: 'CURRENT_QUARTER',
      timezone: tz,
      now,
    });
    expect(quarter.fromLocalDate).toBe('2026-07-01');
    expect(quarter.toLocalDate).toBe('2026-09-30');
    expect(quarter.daysCount).toBe(92);

    const year = PeriodResolverService.resolve({
      preset: 'CURRENT_YEAR',
      timezone: tz,
      now,
    });
    expect(year.fromLocalDate).toBe('2026-01-01');
    expect(year.toLocalDate).toBe('2026-12-31');
    expect(year.daysCount).toBe(365);
  });

  it('resuelve CUSTOM con fechas YYYY-MM-DD sin huecos ni solapamientos en DST', () => {
    const resolved = PeriodResolverService.resolve({
      preset: 'CUSTOM',
      from: '2026-03-08',
      to: '2026-03-08',
      timezone: 'America/New_York',
      now: new Date('2026-03-10T00:00:00.000Z'),
    });
    // 2026-03-08 en America/New_York tiene cambio DST (23 horas)
    expect(resolved.from.toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(resolved.to.toISOString()).toBe('2026-03-09T03:59:59.999Z');
    expect(resolved.daysCount).toBe(1);
  });

  it('rechaza rangos invertidos, incompletos o combinados con presets no CUSTOM', () => {
    const now = new Date('2026-05-01T12:00:00.000Z');

    expect(() =>
      PeriodResolverService.resolve({
        preset: 'CUSTOM',
        from: '2026-05-10',
        to: '2026-05-01',
        timezone: tz,
        now,
      }),
    ).toThrow(InvalidPeriodRangeError);

    expect(() =>
      PeriodResolverService.resolve({
        preset: 'CUSTOM',
        from: '2026-05-01',
        timezone: tz,
        now,
      }),
    ).toThrow(InvalidPeriodRangeError);

    expect(() =>
      PeriodResolverService.resolve({
        preset: 'THIS_MONTH',
        from: '2026-05-01',
        to: '2026-05-10',
        timezone: tz,
        now,
      }),
    ).toThrow(InvalidPeriodRangeError);

    expect(() =>
      PeriodResolverService.resolve({
        preset: 'CUSTOM',
        from: '2026-02-29',
        to: '2026-03-01',
        timezone: tz,
        now,
      }),
    ).toThrow(InvalidPeriodRangeError);
  });
});
