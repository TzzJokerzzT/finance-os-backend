import { CURRENCY_CODE_REGEX, InvalidMoneyAmountError } from '../../../../shared/domain/money.js';
import { InvalidAccountConfigError } from '../errors/account.errors.js';

export const ACCOUNT_TYPES = [
  'SAVINGS',
  'CHECKING',
  'CASH',
  'DIGITAL_WALLET',
  'CREDIT_CARD',
  'INVESTMENT',
] as const;

export type AccountType = (typeof ACCOUNT_TYPES)[number];

export interface AccountRecord {
  id: string;
  workspaceId: string;
  ledgerAccountId: string;
  name: string;
  institution: string | null;
  type: AccountType;
  currency: string;
  initialBalance: bigint;
  openedAt: Date;
  isActive: boolean;
  creditLimit: bigint | null;
  billingDay: number | null;
  paymentDueDay: number | null;
  createdAt: Date;
  updatedAt: Date;
}

export function ledgerKindForAccountType(type: AccountType): 'ASSET' | 'LIABILITY' {
  return type === 'CREDIT_CARD' ? 'LIABILITY' : 'ASSET';
}

function assertDayOfMonth(day: number | null | undefined, label: string): void {
  if (day === undefined || day === null) {
    return;
  }

  if (!Number.isInteger(day) || day < 1 || day > 31) {
    throw new InvalidAccountConfigError(`El día de ${label} debe estar entre 1 y 31.`);
  }
}

export const AccountValidator = {
  normalizeCurrency(currency: string): string {
    const normalized = currency.trim().toUpperCase();

    if (!CURRENCY_CODE_REGEX.test(normalized)) {
      throw new InvalidAccountConfigError('La moneda debe ser un código ISO de 3 letras.');
    }

    return normalized;
  },

  validateCreate(input: {
    name: string;
    type: AccountType;
    currency: string;
    initialBalance: bigint;
    creditLimit?: bigint | null;
    billingDay?: number | null;
    paymentDueDay?: number | null;
  }): void {
    const trimmed = input.name.trim();

    if (trimmed.length < 2 || trimmed.length > 80) {
      throw new InvalidAccountConfigError(
        'El nombre de la cuenta debe tener entre 2 y 80 caracteres.',
      );
    }

    AccountValidator.normalizeCurrency(input.currency);

    if (input.type === 'CREDIT_CARD') {
      if (
        input.creditLimit === undefined ||
        input.creditLimit === null ||
        input.creditLimit <= 0n
      ) {
        throw new InvalidAccountConfigError(
          'Una tarjeta de crédito requiere un cupo positivo (`creditLimit`).',
        );
      }

      if (input.initialBalance < 0n) {
        throw new InvalidMoneyAmountError(
          'La deuda inicial de una tarjeta de crédito no puede ser negativa.',
        );
      }

      assertDayOfMonth(input.billingDay, 'corte');
      assertDayOfMonth(input.paymentDueDay, 'pago');
      return;
    }

    if (input.creditLimit !== undefined && input.creditLimit !== null) {
      throw new InvalidAccountConfigError(
        'Solo las cuentas de tipo CREDIT_CARD admiten cupo de crédito.',
      );
    }

    if (
      (input.billingDay !== undefined && input.billingDay !== null) ||
      (input.paymentDueDay !== undefined && input.paymentDueDay !== null)
    ) {
      throw new InvalidAccountConfigError(
        'Solo las cuentas de tipo CREDIT_CARD admiten días de corte o pago.',
      );
    }
  },

  validateUpdate(input: {
    type: AccountType;
    name?: string;
    creditLimit?: bigint | null;
    billingDay?: number | null;
    paymentDueDay?: number | null;
  }): void {
    if (input.name !== undefined) {
      const trimmed = input.name.trim();

      if (trimmed.length < 2 || trimmed.length > 80) {
        throw new InvalidAccountConfigError(
          'El nombre de la cuenta debe tener entre 2 y 80 caracteres.',
        );
      }
    }

    if (input.type === 'CREDIT_CARD') {
      if (
        input.creditLimit !== undefined &&
        (input.creditLimit === null || input.creditLimit <= 0n)
      ) {
        throw new InvalidAccountConfigError('El cupo de la tarjeta de crédito debe ser positivo.');
      }

      assertDayOfMonth(input.billingDay, 'corte');
      assertDayOfMonth(input.paymentDueDay, 'pago');
      return;
    }

    if (
      input.creditLimit !== undefined ||
      input.billingDay !== undefined ||
      input.paymentDueDay !== undefined
    ) {
      throw new InvalidAccountConfigError(
        'Solo las cuentas de tipo CREDIT_CARD admiten atributos de tarjeta.',
      );
    }
  },
} as const;
