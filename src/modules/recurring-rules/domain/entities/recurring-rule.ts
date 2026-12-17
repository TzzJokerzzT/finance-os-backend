import { CURRENCY_CODE_REGEX } from '../../../../shared/domain/money.js';
import { RecurringRuleInvalidConfigError } from '../errors/recurring-rule.errors.js';

export const RECURRING_TRANSACTION_TYPES = ['INCOME', 'EXPENSE', 'TRANSFER'] as const;
export type RecurringTransactionType = (typeof RECURRING_TRANSACTION_TYPES)[number];

export const RECURRING_FREQUENCIES = [
  'DAILY',
  'WEEKLY',
  'BIWEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
  'CUSTOM',
] as const;
export type RecurringFrequency = (typeof RECURRING_FREQUENCIES)[number];

export const RECURRING_RULE_STATUSES = ['ACTIVE', 'PAUSED', 'ENDED'] as const;
export type RecurringRuleStatus = (typeof RECURRING_RULE_STATUSES)[number];

export const RECURRING_EXECUTION_STATUSES = ['PENDING', 'CONFIRMED', 'DISCARDED'] as const;
export type RecurringExecutionStatus = (typeof RECURRING_EXECUTION_STATUSES)[number];

export interface RecurringRuleRecord {
  id: string;
  workspaceId: string;
  type: RecurringTransactionType;
  accountId: string;
  destinationAccountId: string | null;
  categoryId: string | null;
  amount: bigint;
  currency: string;
  description: string;
  notes: string | null;
  frequency: RecurringFrequency;
  intervalDays: number | null;
  timezone: string;
  startDate: Date;
  endDate: Date | null;
  nextOccurrenceAt: Date;
  status: RecurringRuleStatus;
  createdByUserId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface RecurringExecutionRecord {
  id: string;
  workspaceId: string;
  ruleId: string;
  executionKey: string;
  scheduledFor: Date;
  transactionId: string | null;
  status: RecurringExecutionStatus;
  resolvedAt: Date | null;
  createdAt: Date;
}

export const RecurringRuleValidator = {
  validateTimezone(timezone: string): string {
    const trimmed = timezone.trim();
    try {
      new Intl.DateTimeFormat('en-US', { timeZone: trimmed });
      return trimmed;
    } catch {
      throw new RecurringRuleInvalidConfigError(`La zona horaria "${timezone}" no es válida.`);
    }
  },

  validateCreate(input: {
    type: RecurringTransactionType;
    accountId: string;
    destinationAccountId: string | null;
    categoryId: string | null;
    amount: bigint;
    currency: string;
    description: string;
    frequency: RecurringFrequency;
    intervalDays: number | null;
    timezone: string;
    startDate: Date;
    endDate: Date | null;
  }): void {
    if (!CURRENCY_CODE_REGEX.test(input.currency)) {
      throw new RecurringRuleInvalidConfigError('La moneda debe tener 3 letras ISO.');
    }

    if (input.amount <= 0n) {
      throw new RecurringRuleInvalidConfigError('El monto de la regla debe ser mayor a cero.');
    }

    if (input.description.trim().length < 1 || input.description.trim().length > 240) {
      throw new RecurringRuleInvalidConfigError('La descripción es obligatoria.');
    }

    if (input.frequency === 'CUSTOM') {
      if (!input.intervalDays || !Number.isInteger(input.intervalDays) || input.intervalDays < 1) {
        throw new RecurringRuleInvalidConfigError(
          'La frecuencia CUSTOM requiere intervalDays entero >= 1.',
        );
      }
    }

    if (input.type === 'TRANSFER') {
      if (!input.destinationAccountId || input.destinationAccountId === input.accountId) {
        throw new RecurringRuleInvalidConfigError(
          'Una regla TRANSFER requiere destinationAccountId distinto a accountId.',
        );
      }
    } else if (input.destinationAccountId) {
      throw new RecurringRuleInvalidConfigError(
        'Solo las reglas TRANSFER admiten destinationAccountId.',
      );
    }

    if ((input.type === 'INCOME' || input.type === 'EXPENSE') && !input.categoryId) {
      throw new RecurringRuleInvalidConfigError(
        'Las reglas INCOME y EXPENSE requieren categoryId.',
      );
    }

    if (input.endDate && input.endDate.getTime() < input.startDate.getTime()) {
      throw new RecurringRuleInvalidConfigError(
        'La fecha de fin no puede ser anterior a la fecha de inicio.',
      );
    }

    this.validateTimezone(input.timezone);
  },
};
