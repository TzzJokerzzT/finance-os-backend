import { Money } from '../../../../shared/domain/money.js';
import {
  type DebtFrequency,
  type DebtType,
  DebtValidator,
  type InterestMethod,
} from '../../domain/entities/debt.js';
import { DebtInstallmentBelowInterestError } from '../../domain/errors/debt.errors.js';
import type { DebtRepository } from '../../domain/ports/debt.repository.js';
import { AmortizationCalculator } from '../../domain/services/amortization.calculator.js';
import { type DebtView, toDebtView } from '../dto/debt.dto.js';

export class CreateDebtUseCase {
  constructor(private readonly debts: DebtRepository) {}

  async execute(input: {
    workspaceId: string;
    baseCurrency: string;
    name: string;
    creditor: string;
    type: DebtType;
    currency?: string;
    initialPrincipal: number;
    annualRateBps: number;
    interestMethod: InterestMethod;
    installmentAmount?: number | null;
    frequency?: DebtFrequency;
    totalInstallments: number;
    startDate: Date;
    nextDueDate?: Date;
    notes?: string | null;
  }): Promise<DebtView> {
    const currency = DebtValidator.normalizeCurrency(input.currency ?? input.baseCurrency);
    const initialPrincipal = Money.fromMinor(input.initialPrincipal, currency).amountMinor;
    const frequency = input.frequency ?? 'MONTHLY';

    DebtValidator.validateCreate({
      name: input.name,
      creditor: input.creditor,
      initialPrincipal,
      annualRateBps: input.annualRateBps,
      interestMethod: input.interestMethod,
      totalInstallments: input.totalInstallments,
      currency,
    });

    let installmentAmount: bigint | null = null;
    if (input.installmentAmount !== undefined && input.installmentAmount !== null) {
      installmentAmount = Money.fromMinor(input.installmentAmount, currency).amountMinor;
      const firstPeriodInterest = AmortizationCalculator.firstPeriodInterest({
        principal: initialPrincipal,
        annualRateBps: input.annualRateBps,
        interestMethod: input.interestMethod,
        frequency,
      });
      if (installmentAmount <= firstPeriodInterest) {
        const formattedInterest = new Intl.NumberFormat('es-CO').format(firstPeriodInterest);
        throw new DebtInstallmentBelowInterestError(
          `La cuota no cubre el interés del primer periodo (${formattedInterest} ${currency}). Debe ser mayor a ${formattedInterest} ${currency}.`,
        );
      }
    } else {
      const schedule = AmortizationCalculator.generateSchedule({
        principal: initialPrincipal,
        annualRateBps: input.annualRateBps,
        interestMethod: input.interestMethod,
        frequency,
        totalInstallments: input.totalInstallments,
        firstDueDate: input.nextDueDate ?? input.startDate,
      });
      installmentAmount = schedule.installments[0]?.totalPayment ?? null;
    }

    const created = await this.debts.create({
      workspaceId: input.workspaceId,
      name: input.name.trim(),
      creditor: input.creditor.trim(),
      type: input.type,
      currency,
      initialPrincipal,
      annualRateBps: input.annualRateBps,
      interestMethod: input.interestMethod,
      installmentAmount,
      frequency,
      totalInstallments: input.totalInstallments,
      startDate: input.startDate,
      nextDueDate: input.nextDueDate ?? input.startDate,
      notes: input.notes?.trim() || null,
    });

    return toDebtView(created);
  }
}
