import { CURRENCY_CODE_REGEX } from '../../../../shared/domain/money.js';
import { DebtInvalidConfigError } from '../errors/debt.errors.js';

export const DEBT_TYPES = ['PERSONAL_LOAN', 'BANK_LOAN', 'CREDIT_CARD', 'OTHER'] as const;
export type DebtType = (typeof DEBT_TYPES)[number];

export const INTEREST_METHODS = ['FRENCH', 'GERMAN', 'SIMPLE', 'ZERO_INTEREST'] as const;
export type InterestMethod = (typeof INTEREST_METHODS)[number];

export const DEBT_FREQUENCIES = ['WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY'] as const;
export type DebtFrequency = (typeof DEBT_FREQUENCIES)[number];

export const DEBT_STATUSES = ['ACTIVE', 'PAID_OFF', 'CANCELLED'] as const;
export type DebtStatus = (typeof DEBT_STATUSES)[number];

export interface DebtRecord {
  id: string;
  workspaceId: string;
  ledgerAccountId: string;
  name: string;
  creditor: string;
  type: DebtType;
  currency: string;
  initialPrincipal: bigint;
  annualRateBps: number;
  interestMethod: InterestMethod;
  installmentAmount: bigint | null;
  frequency: DebtFrequency;
  totalInstallments: number;
  startDate: Date;
  nextDueDate: Date;
  status: DebtStatus;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface DebtPaymentRecord {
  id: string;
  workspaceId: string;
  debtId: string;
  transactionId: string;
  sourceAccountId: string;
  totalAmount: bigint;
  principalAmount: bigint;
  interestAmount: bigint;
  insuranceAmount: bigint;
  feesAmount: bigint;
  occurredAt: Date;
  notes: string | null;
  createdAt: Date;
}

export const DebtValidator = {
  normalizeCurrency(currency: string): string {
    const normalized = currency.trim().toUpperCase();
    if (!CURRENCY_CODE_REGEX.test(normalized)) {
      throw new DebtInvalidConfigError('La moneda de la deuda debe tener 3 letras ISO.');
    }

    return normalized;
  },

  validateCreate(input: {
    name: string;
    creditor: string;
    initialPrincipal: bigint;
    annualRateBps: number;
    interestMethod: InterestMethod;
    totalInstallments: number;
    currency: string;
  }): void {
    if (input.name.trim().length < 2 || input.name.trim().length > 80) {
      throw new DebtInvalidConfigError('El nombre de la deuda debe tener entre 2 y 80 caracteres.');
    }

    if (input.creditor.trim().length < 2 || input.creditor.trim().length > 80) {
      throw new DebtInvalidConfigError('El acreedor debe tener entre 2 y 80 caracteres.');
    }

    if (input.initialPrincipal <= 0n) {
      throw new DebtInvalidConfigError('El capital inicial debe ser mayor a cero.');
    }

    if (
      !Number.isInteger(input.annualRateBps) ||
      input.annualRateBps < 0 ||
      input.annualRateBps > 50_000
    ) {
      throw new DebtInvalidConfigError(
        'La tasa anual en puntos básicos debe estar entre 0 y 50000.',
      );
    }

    if (input.interestMethod === 'ZERO_INTEREST' && input.annualRateBps !== 0) {
      throw new DebtInvalidConfigError('El método sin interés requiere annualRateBps igual a 0.');
    }

    if (
      !Number.isInteger(input.totalInstallments) ||
      input.totalInstallments < 1 ||
      input.totalInstallments > 600
    ) {
      throw new DebtInvalidConfigError('El número de cuotas debe estar entre 1 y 600.');
    }

    this.normalizeCurrency(input.currency);
  },
};
