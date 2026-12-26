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

  it('calcula meses completos de 28, 29, 30 y 31 días en America/Bogota sin desfase en cierres encadenados (KAN-324)', () => {
    // Noviembre 2026 (30 días) -> Diciembre 2026 (31 días) en America/Bogota (UTC-5)
    const dec2026 = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: new Date('2026-11-01T05:00:00.000Z'),
      endDate: new Date('2026-12-01T04:59:59.999Z'),
      timezone: 'America/Bogota',
    });
    expect(dec2026.startDate.toISOString()).toBe('2026-12-01T05:00:00.000Z');
    expect(dec2026.endDate.toISOString()).toBe('2027-01-01T04:59:59.999Z');

    // Diciembre 2026 (31 días) -> Enero 2027 (31 días, cambio de año)
    const jan2027 = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: dec2026.startDate,
      endDate: dec2026.endDate,
      timezone: 'America/Bogota',
    });
    expect(jan2027.startDate.toISOString()).toBe('2027-01-01T05:00:00.000Z');
    expect(jan2027.endDate.toISOString()).toBe('2027-02-01T04:59:59.999Z');

    // Enero 2027 (31 días) -> Febrero 2027 (28 días)
    const feb2027 = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: jan2027.startDate,
      endDate: jan2027.endDate,
      timezone: 'America/Bogota',
    });
    expect(feb2027.startDate.toISOString()).toBe('2027-02-01T05:00:00.000Z');
    expect(feb2027.endDate.toISOString()).toBe('2027-03-01T04:59:59.999Z');

    // Febrero 2027 (28 días) -> Marzo 2027 (31 días)
    const mar2027 = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: feb2027.startDate,
      endDate: feb2027.endDate,
      timezone: 'America/Bogota',
    });
    expect(mar2027.startDate.toISOString()).toBe('2027-03-01T05:00:00.000Z');
    expect(mar2027.endDate.toISOString()).toBe('2027-04-01T04:59:59.999Z');

    // Marzo 2027 (31 días) -> Abril 2027 (30 días)
    const apr2027 = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: mar2027.startDate,
      endDate: mar2027.endDate,
      timezone: 'America/Bogota',
    });
    expect(apr2027.startDate.toISOString()).toBe('2027-04-01T05:00:00.000Z');
    expect(apr2027.endDate.toISOString()).toBe('2027-05-01T04:59:59.999Z');

    // Año bisiesto: Enero 2028 -> Febrero 2028 (29 días)
    const feb2028 = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: new Date('2028-01-01T05:00:00.000Z'),
      endDate: new Date('2028-02-01T04:59:59.999Z'),
      timezone: 'America/Bogota',
    });
    expect(feb2028.startDate.toISOString()).toBe('2028-02-01T05:00:00.000Z');
    expect(feb2028.endDate.toISOString()).toBe('2028-03-01T04:59:59.999Z');
  });

  it('mantiene compatibilidad sin huecos para presupuestos legados 00:00 UTC y respeta cambios DST (Europe/Madrid)', () => {
    // Legado previo a KAN-294 (00:00 UTC) en un workspace configurado en America/Bogota
    const legacyDec = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: new Date('2026-11-01T00:00:00.000Z'),
      endDate: new Date('2026-11-30T23:59:59.999Z'),
      timezone: 'America/Bogota',
    });
    expect(legacyDec.startDate.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(legacyDec.endDate.toISOString()).toBe('2026-12-31T23:59:59.999Z');

    // Transición DST primavera en Europe/Madrid (marzo UTC+1 -> abril UTC+2)
    const marMadrid = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: new Date('2026-01-31T23:00:00.000Z'),
      endDate: new Date('2026-02-28T22:59:59.999Z'),
      timezone: 'Europe/Madrid',
    });
    expect(marMadrid.startDate.toISOString()).toBe('2026-02-28T23:00:00.000Z');
    expect(marMadrid.endDate.toISOString()).toBe('2026-03-31T21:59:59.999Z');

    const aprMadrid = BudgetRolloverService.nextPeriodBounds({
      periodType: 'MONTHLY',
      startDate: marMadrid.startDate,
      endDate: marMadrid.endDate,
      timezone: 'Europe/Madrid',
    });
    expect(aprMadrid.startDate.toISOString()).toBe('2026-03-31T22:00:00.000Z');
    expect(aprMadrid.endDate.toISOString()).toBe('2026-04-30T21:59:59.999Z');

    // Periodo CUSTOM conserva su duración exacta
    const customNext = BudgetRolloverService.nextPeriodBounds({
      periodType: 'CUSTOM',
      startDate: new Date('2026-11-01T05:00:00.000Z'),
      endDate: new Date('2026-11-15T04:59:59.999Z'),
      timezone: 'America/Bogota',
    });
    expect(customNext.startDate.toISOString()).toBe('2026-11-15T05:00:00.000Z');
    expect(customNext.endDate.toISOString()).toBe('2026-11-29T04:59:59.999Z');
  });
});
