import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type {
  DebtFrequency,
  DebtPaymentRecord,
  DebtRecord,
  DebtStatus,
  DebtType,
  InterestMethod,
} from '../../domain/entities/debt.js';
import type {
  AmortizationSchedule,
  ExtraPaymentSimulationResult,
  ExtraPaymentStrategy,
  ROUNDING_POLICY,
} from '../../domain/services/amortization.calculator.js';

export interface DebtView {
  id: string;
  workspaceId: string;
  ledgerAccountId: string;
  name: string;
  creditor: string;
  type: DebtType;
  currency: string;
  initialPrincipal: number;
  paidPrincipal: number;
  remainingPrincipal: number;
  annualRateBps: number;
  annualRatePercent: number;
  interestMethod: InterestMethod;
  installmentAmount: number | null;
  frequency: DebtFrequency;
  totalInstallments: number;
  paidInstallments: number;
  startDate: Date;
  nextDueDate: Date;
  status: DebtStatus;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DebtPaymentView {
  id: string;
  debtId: string;
  transactionId: string;
  sourceAccountId: string;
  totalAmount: number;
  principalAmount: number;
  interestAmount: number;
  insuranceAmount: number;
  feesAmount: number;
  occurredAt: Date;
  notes: string | null;
  createdAt: Date;
}

export interface AmortizationInstallmentView {
  installmentNumber: number;
  dueDate: Date;
  openingBalance: number;
  principalAmount: number;
  interestAmount: number;
  extraPrincipalAmount: number;
  totalPayment: number;
  closingBalance: number;
}

export interface AmortizationScheduleView {
  roundingPolicy: typeof ROUNDING_POLICY;
  interestMethod: InterestMethod;
  frequency: DebtFrequency;
  annualRateBps: number;
  startingPrincipal: number;
  installments: AmortizationInstallmentView[];
  totalPrincipal: number;
  totalInterest: number;
  totalPayment: number;
  estimatedPayoffDate: Date;
}

export interface ExtraPaymentSimulationView {
  readOnly: true;
  simulationToken: string;
  strategy: ExtraPaymentStrategy;
  roundingPolicy: typeof ROUNDING_POLICY;
  baseline: {
    installmentCount: number;
    totalInterest: number;
    totalPayment: number;
    estimatedPayoffDate: Date;
    averageInstallment: number;
  };
  simulated: AmortizationScheduleView;
  savings: {
    interestSaved: number;
    installmentsSaved: number;
    daysSaved: number;
  };
}

export function toDebtView(
  debt: DebtRecord,
  stats: { paidPrincipal: bigint; paymentCount: number } = { paidPrincipal: 0n, paymentCount: 0 },
): DebtView {
  const remaining =
    debt.initialPrincipal > stats.paidPrincipal ? debt.initialPrincipal - stats.paidPrincipal : 0n;

  return {
    id: debt.id,
    workspaceId: debt.workspaceId,
    ledgerAccountId: debt.ledgerAccountId,
    name: debt.name,
    creditor: debt.creditor,
    type: debt.type,
    currency: debt.currency,
    initialPrincipal: bigintToSafeNumber(debt.initialPrincipal),
    paidPrincipal: bigintToSafeNumber(stats.paidPrincipal),
    remainingPrincipal: bigintToSafeNumber(remaining),
    annualRateBps: debt.annualRateBps,
    annualRatePercent: debt.annualRateBps / 100,
    interestMethod: debt.interestMethod,
    installmentAmount:
      debt.installmentAmount !== null ? bigintToSafeNumber(debt.installmentAmount) : null,
    frequency: debt.frequency,
    totalInstallments: debt.totalInstallments,
    paidInstallments: stats.paymentCount,
    startDate: debt.startDate,
    nextDueDate: debt.nextDueDate,
    status: debt.status,
    notes: debt.notes,
    createdAt: debt.createdAt,
    updatedAt: debt.updatedAt,
  };
}

export function toDebtPaymentView(payment: DebtPaymentRecord): DebtPaymentView {
  return {
    id: payment.id,
    debtId: payment.debtId,
    transactionId: payment.transactionId,
    sourceAccountId: payment.sourceAccountId,
    totalAmount: bigintToSafeNumber(payment.totalAmount),
    principalAmount: bigintToSafeNumber(payment.principalAmount),
    interestAmount: bigintToSafeNumber(payment.interestAmount),
    insuranceAmount: bigintToSafeNumber(payment.insuranceAmount),
    feesAmount: bigintToSafeNumber(payment.feesAmount),
    occurredAt: payment.occurredAt,
    notes: payment.notes,
    createdAt: payment.createdAt,
  };
}

export function toScheduleView(schedule: AmortizationSchedule): AmortizationScheduleView {
  return {
    roundingPolicy: schedule.roundingPolicy,
    interestMethod: schedule.interestMethod,
    frequency: schedule.frequency,
    annualRateBps: schedule.annualRateBps,
    startingPrincipal: bigintToSafeNumber(schedule.startingPrincipal),
    installments: schedule.installments.map((item) => ({
      installmentNumber: item.installmentNumber,
      dueDate: item.dueDate,
      openingBalance: bigintToSafeNumber(item.openingBalance),
      principalAmount: bigintToSafeNumber(item.principalAmount),
      interestAmount: bigintToSafeNumber(item.interestAmount),
      extraPrincipalAmount: bigintToSafeNumber(item.extraPrincipalAmount),
      totalPayment: bigintToSafeNumber(item.totalPayment),
      closingBalance: bigintToSafeNumber(item.closingBalance),
    })),
    totalPrincipal: bigintToSafeNumber(schedule.totalPrincipal),
    totalInterest: bigintToSafeNumber(schedule.totalInterest),
    totalPayment: bigintToSafeNumber(schedule.totalPayment),
    estimatedPayoffDate: schedule.estimatedPayoffDate,
  };
}

export function toSimulationView(sim: ExtraPaymentSimulationResult): ExtraPaymentSimulationView {
  return {
    readOnly: true,
    simulationToken: sim.simulationToken,
    strategy: sim.strategy,
    roundingPolicy: sim.roundingPolicy,
    baseline: {
      installmentCount: sim.baseline.installmentCount,
      totalInterest: bigintToSafeNumber(sim.baseline.totalInterest),
      totalPayment: bigintToSafeNumber(sim.baseline.totalPayment),
      estimatedPayoffDate: sim.baseline.estimatedPayoffDate,
      averageInstallment: bigintToSafeNumber(sim.baseline.averageInstallment),
    },
    simulated: toScheduleView(sim.simulated),
    savings: {
      interestSaved: bigintToSafeNumber(sim.savings.interestSaved),
      installmentsSaved: sim.savings.installmentsSaved,
      daysSaved: sim.savings.daysSaved,
    },
  };
}
