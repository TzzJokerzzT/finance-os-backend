import { Money } from '../../../../shared/domain/money.js';
import { DebtInvalidConfigError, DebtNotFoundError } from '../../domain/errors/debt.errors.js';
import type { DebtRepository } from '../../domain/ports/debt.repository.js';
import {
  AmortizationCalculator,
  type ExtraPaymentStrategy,
} from '../../domain/services/amortization.calculator.js';
import {
  type AmortizationScheduleView,
  type ExtraPaymentSimulationView,
  toScheduleView,
  toSimulationView,
} from '../dto/debt.dto.js';

export class AnalyzeDebtScheduleUseCase {
  constructor(private readonly debts: DebtRepository) {}

  async getAmortization(input: {
    workspaceId: string;
    debtId: string;
  }): Promise<AmortizationScheduleView> {
    const debt = await this.debts.findByIdInWorkspace(input.workspaceId, input.debtId);
    if (!debt) {
      throw new DebtNotFoundError();
    }

    const stats = await this.debts.getPaidPrincipalByDebt(input.workspaceId);
    const info = stats.get(debt.id) ?? { paidPrincipal: 0n, paymentCount: 0 };
    const remainingPrincipal =
      debt.initialPrincipal > info.paidPrincipal ? debt.initialPrincipal - info.paidPrincipal : 0n;
    const remainingInstallments = Math.max(1, debt.totalInstallments - info.paymentCount);

    const firstPeriodInterest = AmortizationCalculator.firstPeriodInterest({
      principal: remainingPrincipal,
      annualRateBps: debt.annualRateBps,
      interestMethod: debt.interestMethod,
      frequency: debt.frequency,
    });
    const fixedInstallmentAmount =
      debt.interestMethod === 'FRENCH' &&
      debt.installmentAmount !== null &&
      debt.installmentAmount > firstPeriodInterest
        ? debt.installmentAmount
        : null;

    const schedule = AmortizationCalculator.generateSchedule({
      principal: remainingPrincipal,
      annualRateBps: debt.annualRateBps,
      interestMethod: debt.interestMethod,
      frequency: debt.frequency,
      totalInstallments: remainingInstallments,
      firstDueDate: debt.nextDueDate,
      fixedInstallmentAmount,
    });

    return toScheduleView(schedule);
  }

  async simulateExtraPayment(input: {
    workspaceId: string;
    debtId: string;
    strategy: ExtraPaymentStrategy;
    oneTimeExtraAmount?: number;
    recurringExtraAmount?: number;
    applyAtInstallment?: number;
  }): Promise<ExtraPaymentSimulationView> {
    const debt = await this.debts.findByIdInWorkspace(input.workspaceId, input.debtId);
    if (!debt) {
      throw new DebtNotFoundError();
    }

    const oneTime = Money.fromMinor(input.oneTimeExtraAmount ?? 0, debt.currency).amountMinor;
    const recurring = Money.fromMinor(input.recurringExtraAmount ?? 0, debt.currency).amountMinor;

    if (oneTime <= 0n && recurring <= 0n) {
      throw new DebtInvalidConfigError(
        'Debes indicar un abono extraordinario único o recurrente mayor a cero.',
      );
    }

    const stats = await this.debts.getPaidPrincipalByDebt(input.workspaceId);
    const info = stats.get(debt.id) ?? { paidPrincipal: 0n, paymentCount: 0 };
    const remainingPrincipal =
      debt.initialPrincipal > info.paidPrincipal ? debt.initialPrincipal - info.paidPrincipal : 0n;
    const remainingInstallments = Math.max(1, debt.totalInstallments - info.paymentCount);

    const result = AmortizationCalculator.simulateExtraPayments({
      debtId: debt.id,
      principal: remainingPrincipal,
      annualRateBps: debt.annualRateBps,
      interestMethod: debt.interestMethod,
      frequency: debt.frequency,
      totalInstallments: remainingInstallments,
      firstDueDate: debt.nextDueDate,
      strategy: input.strategy,
      oneTimeExtraAmount: oneTime,
      recurringExtraAmount: recurring,
      applyAtInstallment: input.applyAtInstallment ?? 1,
    });

    return toSimulationView(result);
  }
}
