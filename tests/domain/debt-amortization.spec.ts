import { describe, expect, it } from 'vitest';
import {
  AmortizationCalculator,
  ROUNDING_POLICY,
} from '../../src/modules/debts/domain/services/amortization.calculator.js';

describe('AmortizationCalculator (dominio exacto en bigint)', () => {
  it('genera cronograma FRENCH cerrando exactamente en saldo 0', () => {
    const schedule = AmortizationCalculator.generateSchedule({
      principal: 1_200_000n,
      annualRateBps: 1200, // 12% anual = 1% mensual
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 12,
      firstDueDate: new Date('2026-12-15T00:00:00.000Z'),
    });

    expect(schedule.roundingPolicy).toBe(ROUNDING_POLICY);
    expect(schedule.installments).toHaveLength(12);
    expect(schedule.totalPrincipal).toBe(1_200_000n);
    expect(schedule.totalInterest).toBeGreaterThan(0n);
    expect(schedule.installments[11]?.closingBalance).toBe(0n);
  });

  it('soporta métodos GERMAN, SIMPLE y ZERO_INTEREST con aritmética exacta', () => {
    const german = AmortizationCalculator.generateSchedule({
      principal: 600_000n,
      annualRateBps: 1200,
      interestMethod: 'GERMAN',
      frequency: 'MONTHLY',
      totalInstallments: 6,
      firstDueDate: new Date('2026-12-01T00:00:00.000Z'),
    });
    expect(german.totalPrincipal).toBe(600_000n);
    expect(german.installments[0]?.interestAmount).toBeGreaterThan(
      german.installments[5]?.interestAmount ?? 0n,
    );

    const simple = AmortizationCalculator.generateSchedule({
      principal: 600_000n,
      annualRateBps: 1200,
      interestMethod: 'SIMPLE',
      frequency: 'MONTHLY',
      totalInstallments: 6,
      firstDueDate: new Date('2026-12-01T00:00:00.000Z'),
    });
    expect(simple.installments[0]?.interestAmount).toBe(simple.installments[5]?.interestAmount);

    const zero = AmortizationCalculator.generateSchedule({
      principal: 600_000n,
      annualRateBps: 0,
      interestMethod: 'ZERO_INTEREST',
      frequency: 'MONTHLY',
      totalInstallments: 6,
      firstDueDate: new Date('2026-12-01T00:00:00.000Z'),
    });
    expect(zero.totalInterest).toBe(0n);
    expect(zero.totalPayment).toBe(600_000n);
  });

  it('simula abonos extraordinarios sin efectos laterales calculando ahorro y token determinista', () => {
    const sim = AmortizationCalculator.simulateExtraPayments({
      debtId: '11111111-1111-4111-8111-111111111111',
      principal: 2_400_000n,
      annualRateBps: 1800,
      interestMethod: 'FRENCH',
      frequency: 'MONTHLY',
      totalInstallments: 24,
      firstDueDate: new Date('2026-12-01T00:00:00.000Z'),
      strategy: 'REDUCE_TERM',
      oneTimeExtraAmount: 600_000n,
      recurringExtraAmount: 50_000n,
      applyAtInstallment: 1,
    });

    expect(sim.readOnly).toBe(true);
    expect(sim.simulationToken.startsWith('sim_')).toBe(true);
    expect(sim.savings.interestSaved).toBeGreaterThan(0n);
    expect(sim.savings.installmentsSaved).toBeGreaterThan(0);
    expect(sim.simulated.installments.at(-1)?.closingBalance).toBe(0n);
  });

  it('calcula el interés del primer periodo de forma exacta (KAN-305)', () => {
    expect(
      AmortizationCalculator.firstPeriodInterest({
        principal: 10_000_000n,
        annualRateBps: 6000,
        interestMethod: 'FRENCH',
        frequency: 'MONTHLY',
      }),
    ).toBe(500_000n);

    expect(
      AmortizationCalculator.firstPeriodInterest({
        principal: 10_000_000n,
        annualRateBps: 0,
        interestMethod: 'ZERO_INTEREST',
        frequency: 'MONTHLY',
      }),
    ).toBe(0n);
  });
});
