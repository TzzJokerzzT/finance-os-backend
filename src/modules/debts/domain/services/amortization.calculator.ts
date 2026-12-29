import { createHash } from 'node:crypto';
import type { DebtFrequency, InterestMethod } from '../entities/debt.js';
import { DebtInvalidConfigError } from '../errors/debt.errors.js';

export const ROUNDING_POLICY = 'HALF_UP_MINOR_UNITS' as const;

export interface AmortizationInstallment {
  installmentNumber: number;
  dueDate: Date;
  openingBalance: bigint;
  principalAmount: bigint;
  interestAmount: bigint;
  extraPrincipalAmount: bigint;
  totalPayment: bigint;
  closingBalance: bigint;
}

export interface AmortizationSchedule {
  roundingPolicy: typeof ROUNDING_POLICY;
  interestMethod: InterestMethod;
  frequency: DebtFrequency;
  annualRateBps: number;
  startingPrincipal: bigint;
  installments: AmortizationInstallment[];
  totalPrincipal: bigint;
  totalInterest: bigint;
  totalPayment: bigint;
  estimatedPayoffDate: Date;
}

export type ExtraPaymentStrategy = 'REDUCE_TERM' | 'REDUCE_PAYMENT';

export interface ExtraPaymentSimulationResult {
  readOnly: true;
  simulationToken: string;
  strategy: ExtraPaymentStrategy;
  roundingPolicy: typeof ROUNDING_POLICY;
  baseline: {
    installmentCount: number;
    totalInterest: bigint;
    totalPayment: bigint;
    estimatedPayoffDate: Date;
    averageInstallment: bigint;
  };
  simulated: AmortizationSchedule;
  savings: {
    interestSaved: bigint;
    installmentsSaved: number;
    daysSaved: number;
  };
}

function minBigInt(a: bigint, b: bigint): bigint {
  return a < b ? a : b;
}

function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new DebtInvalidConfigError('El divisor de cálculo no puede ser cero.');
  }

  return (numerator * 2n + denominator) / (denominator * 2n);
}

function periodsPerYear(frequency: DebtFrequency): bigint {
  switch (frequency) {
    case 'WEEKLY':
      return 52n;
    case 'BIWEEKLY':
      return 26n;
    case 'MONTHLY':
      return 12n;
    case 'QUARTERLY':
      return 4n;
  }
}

export function advanceDueDate(date: Date, frequency: DebtFrequency, steps = 1): Date {
  const result = new Date(date.getTime());

  switch (frequency) {
    case 'WEEKLY':
      result.setUTCDate(result.getUTCDate() + 7 * steps);
      return result;
    case 'BIWEEKLY':
      result.setUTCDate(result.getUTCDate() + 14 * steps);
      return result;
    case 'MONTHLY': {
      const targetDay = result.getUTCDate();
      result.setUTCDate(1);
      result.setUTCMonth(result.getUTCMonth() + steps);
      const lastDay = new Date(
        Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
      ).getUTCDate();
      result.setUTCDate(Math.min(targetDay, lastDay));
      return result;
    }
    case 'QUARTERLY':
      return advanceDueDate(date, 'MONTHLY', 3 * steps);
  }
}

function periodicInterest(
  balance: bigint,
  annualRateBps: number,
  frequency: DebtFrequency,
): bigint {
  if (balance <= 0n || annualRateBps <= 0) {
    return 0n;
  }

  const denominator = 10_000n * periodsPerYear(frequency);
  return divRoundHalfUp(balance * BigInt(annualRateBps), denominator);
}

function solveFrenchInstallment(input: {
  principal: bigint;
  annualRateBps: number;
  frequency: DebtFrequency;
  term: number;
}): bigint {
  if (input.annualRateBps === 0) {
    return divRoundHalfUp(input.principal, BigInt(input.term));
  }

  const firstInterest = periodicInterest(input.principal, input.annualRateBps, input.frequency);
  let low = input.principal / BigInt(input.term);
  let high = input.principal + firstInterest * BigInt(input.term) + BigInt(input.term);

  const simulatesZero = (candidate: bigint): boolean => {
    let bal = input.principal;
    for (let i = 0; i < input.term; i++) {
      const intr = periodicInterest(bal, input.annualRateBps, input.frequency);
      if (candidate <= intr && bal > 0n) {
        return false;
      }

      const princ = candidate - intr;
      if (princ >= bal) {
        return true;
      }

      bal -= princ;
    }

    return bal <= 0n;
  };

  while (low < high) {
    const mid = (low + high) / 2n;
    if (simulatesZero(mid)) {
      high = mid;
    } else {
      low = mid + 1n;
    }
  }

  return low;
}

export const AmortizationCalculator = {
  firstPeriodInterest(input: {
    principal: bigint;
    annualRateBps: number;
    interestMethod: InterestMethod;
    frequency: DebtFrequency;
  }): bigint {
    if (input.interestMethod === 'ZERO_INTEREST' || input.principal <= 0n) {
      return 0n;
    }

    return periodicInterest(input.principal, input.annualRateBps, input.frequency);
  },

  resolveFixedInstallmentAmount(input: {
    principal: bigint;
    annualRateBps: number;
    interestMethod: InterestMethod;
    frequency: DebtFrequency;
    installmentAmount: bigint | null;
  }): bigint | null {
    if (input.interestMethod !== 'FRENCH' || input.installmentAmount === null) {
      return null;
    }

    const firstInterest = this.firstPeriodInterest(input);
    return input.installmentAmount > firstInterest ? input.installmentAmount : null;
  },

  generateSchedule(input: {
    principal: bigint;
    annualRateBps: number;
    interestMethod: InterestMethod;
    frequency: DebtFrequency;
    totalInstallments: number;
    firstDueDate: Date;
    fixedInstallmentAmount?: bigint | null;
    oneTimeExtraAmount?: bigint;
    recurringExtraAmount?: bigint;
    applyAtInstallment?: number;
  }): AmortizationSchedule {
    const term = Math.max(1, input.totalInstallments);
    if (input.principal <= 0n) {
      return {
        roundingPolicy: ROUNDING_POLICY,
        interestMethod: input.interestMethod,
        frequency: input.frequency,
        annualRateBps: input.annualRateBps,
        startingPrincipal: 0n,
        installments: [],
        totalPrincipal: 0n,
        totalInterest: 0n,
        totalPayment: 0n,
        estimatedPayoffDate: input.firstDueDate,
      };
    }

    const effectiveRate = input.interestMethod === 'ZERO_INTEREST' ? 0 : input.annualRateBps;
    const baseInstallment =
      input.interestMethod === 'FRENCH'
        ? input.fixedInstallmentAmount && input.fixedInstallmentAmount > 0n
          ? input.fixedInstallmentAmount
          : solveFrenchInstallment({
              principal: input.principal,
              annualRateBps: effectiveRate,
              frequency: input.frequency,
              term,
            })
        : 0n;

    const constantPrincipal = divRoundHalfUp(input.principal, BigInt(term));
    const simpleInterestPerPeriod =
      input.interestMethod === 'SIMPLE'
        ? periodicInterest(input.principal, effectiveRate, input.frequency)
        : 0n;

    let balance = input.principal;
    const installments: AmortizationInstallment[] = [];
    let totalPrincipal = 0n;
    let totalInterest = 0n;
    const maxLoops = term + 12;
    const applyAt = input.applyAtInstallment ?? 1;

    for (let i = 1; i <= maxLoops && balance > 0n; i++) {
      const openingBalance = balance;
      const dueDate = advanceDueDate(input.firstDueDate, input.frequency, i - 1);

      let interestAmount = 0n;
      if (effectiveRate > 0) {
        interestAmount =
          input.interestMethod === 'SIMPLE'
            ? simpleInterestPerPeriod
            : periodicInterest(openingBalance, effectiveRate, input.frequency);
      }

      let regularPrincipal: bigint;
      const isLastScheduled = i >= term;

      if (input.interestMethod === 'FRENCH') {
        if (isLastScheduled) {
          regularPrincipal = openingBalance;
        } else {
          const candidatePrincipal =
            baseInstallment > interestAmount ? baseInstallment - interestAmount : 1n;
          regularPrincipal = minBigInt(candidatePrincipal, openingBalance);
        }
      } else if (isLastScheduled) {
        regularPrincipal = openingBalance;
      } else {
        regularPrincipal = minBigInt(constantPrincipal, openingBalance);
      }

      let remainingAfterRegular = openingBalance - regularPrincipal;
      let extra = 0n;
      if (i === applyAt && input.oneTimeExtraAmount && input.oneTimeExtraAmount > 0n) {
        extra += input.oneTimeExtraAmount;
      }

      if (i >= applyAt && input.recurringExtraAmount && input.recurringExtraAmount > 0n) {
        extra += input.recurringExtraAmount;
      }

      if (extra > remainingAfterRegular) {
        extra = remainingAfterRegular;
      }

      remainingAfterRegular -= extra;
      const totalPayment = regularPrincipal + interestAmount + extra;
      balance = remainingAfterRegular;

      totalPrincipal += regularPrincipal + extra;
      totalInterest += interestAmount;

      installments.push({
        installmentNumber: i,
        dueDate,
        openingBalance,
        principalAmount: regularPrincipal,
        interestAmount,
        extraPrincipalAmount: extra,
        totalPayment,
        closingBalance: balance,
      });
    }

    const lastDue =
      installments.length > 0
        ? (installments[installments.length - 1] as AmortizationInstallment).dueDate
        : input.firstDueDate;

    return {
      roundingPolicy: ROUNDING_POLICY,
      interestMethod: input.interestMethod,
      frequency: input.frequency,
      annualRateBps: effectiveRate,
      startingPrincipal: input.principal,
      installments,
      totalPrincipal,
      totalInterest,
      totalPayment: totalPrincipal + totalInterest,
      estimatedPayoffDate: lastDue,
    };
  },

  simulateExtraPayments(input: {
    debtId: string;
    principal: bigint;
    annualRateBps: number;
    interestMethod: InterestMethod;
    frequency: DebtFrequency;
    totalInstallments: number;
    firstDueDate: Date;
    strategy: ExtraPaymentStrategy;
    oneTimeExtraAmount: bigint;
    recurringExtraAmount: bigint;
    applyAtInstallment: number;
  }): ExtraPaymentSimulationResult {
    const baseline = this.generateSchedule({
      principal: input.principal,
      annualRateBps: input.annualRateBps,
      interestMethod: input.interestMethod,
      frequency: input.frequency,
      totalInstallments: input.totalInstallments,
      firstDueDate: input.firstDueDate,
    });

    let simulated: AmortizationSchedule;

    if (input.strategy === 'REDUCE_PAYMENT' && input.oneTimeExtraAmount > 0n) {
      const immediateDeduction = minBigInt(input.oneTimeExtraAmount, input.principal);
      const reducedPrincipal = input.principal - immediateDeduction;
      simulated = this.generateSchedule({
        principal: reducedPrincipal,
        annualRateBps: input.annualRateBps,
        interestMethod: input.interestMethod,
        frequency: input.frequency,
        totalInstallments: input.totalInstallments,
        firstDueDate: input.firstDueDate,
        recurringExtraAmount: input.recurringExtraAmount,
        applyAtInstallment: 1,
      });
    } else {
      const fixedInstallment =
        input.interestMethod === 'FRENCH' && baseline.installments[0]
          ? baseline.installments[0].totalPayment
          : null;

      simulated = this.generateSchedule({
        principal: input.principal,
        annualRateBps: input.annualRateBps,
        interestMethod: input.interestMethod,
        frequency: input.frequency,
        totalInstallments: input.totalInstallments,
        firstDueDate: input.firstDueDate,
        fixedInstallmentAmount: fixedInstallment,
        oneTimeExtraAmount: input.oneTimeExtraAmount,
        recurringExtraAmount: input.recurringExtraAmount,
        applyAtInstallment: input.applyAtInstallment,
      });
    }

    const interestSaved =
      baseline.totalInterest > simulated.totalInterest
        ? baseline.totalInterest - simulated.totalInterest
        : 0n;
    const installmentsSaved = Math.max(
      0,
      baseline.installments.length - simulated.installments.length,
    );
    const daysSaved = Math.max(
      0,
      Math.round(
        (baseline.estimatedPayoffDate.getTime() - simulated.estimatedPayoffDate.getTime()) /
          (1000 * 60 * 60 * 24),
      ),
    );

    const avgBase =
      baseline.installments.length > 0
        ? divRoundHalfUp(baseline.totalPayment, BigInt(baseline.installments.length))
        : 0n;

    const hashInput = JSON.stringify({
      debtId: input.debtId,
      principal: input.principal.toString(),
      method: input.interestMethod,
      strategy: input.strategy,
      oneTime: input.oneTimeExtraAmount.toString(),
      recurring: input.recurringExtraAmount.toString(),
      applyAt: input.applyAtInstallment,
    });
    const simulationToken = `sim_${createHash('sha256').update(hashInput).digest('hex').slice(0, 24)}`;

    return {
      readOnly: true,
      simulationToken,
      strategy: input.strategy,
      roundingPolicy: ROUNDING_POLICY,
      baseline: {
        installmentCount: baseline.installments.length,
        totalInterest: baseline.totalInterest,
        totalPayment: baseline.totalPayment,
        estimatedPayoffDate: baseline.estimatedPayoffDate,
        averageInstallment: avgBase,
      },
      simulated,
      savings: {
        interestSaved,
        installmentsSaved,
        daysSaved,
      },
    };
  },
};
