import { CURRENCY_CODE_REGEX } from '../../../../shared/domain/money.js';
import { BudgetInvalidConfigError } from '../errors/budget.errors.js';

export const BUDGET_PERIOD_TYPES = ['MONTHLY', 'CUSTOM'] as const;
export type BudgetPeriodType = (typeof BUDGET_PERIOD_TYPES)[number];

export const BUDGET_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type BudgetStatus = (typeof BUDGET_STATUSES)[number];

export type NotificationType = 'BUDGET_THRESHOLD';

export const DEFAULT_ALERT_THRESHOLDS = [70, 90, 100] as const;

export interface BudgetRecord {
  id: string;
  workspaceId: string;
  categoryId: string;
  name: string;
  periodType: BudgetPeriodType;
  startDate: Date;
  endDate: Date;
  limitAmount: bigint;
  currency: string;
  rolloverEnabled: boolean;
  allowNegativeRollover: boolean;
  rolloverAmount: bigint;
  alertThresholds: number[];
  status: BudgetStatus;
  closedAt: Date | null;
  parentBudgetId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BudgetRolloverRecord {
  id: string;
  workspaceId: string;
  sourceBudgetId: string;
  targetBudgetId: string | null;
  periodStart: Date;
  periodEnd: Date;
  baseLimit: bigint;
  spentAmount: bigint;
  carriedAmount: bigint;
  closedAt: Date;
}

export interface NotificationRecord {
  id: string;
  workspaceId: string;
  userId: string | null;
  type: NotificationType;
  dedupeKey: string;
  title: string;
  message: string;
  metadata: string | null;
  readAt: Date | null;
  createdAt: Date;
}

export const BudgetValidator = {
  normalizeCurrency(currency: string): string {
    const normalized = currency.trim().toUpperCase();
    if (!CURRENCY_CODE_REGEX.test(normalized)) {
      throw new BudgetInvalidConfigError('La moneda debe tener 3 letras ISO.');
    }

    return normalized;
  },

  normalizeThresholds(thresholds?: readonly number[]): number[] {
    if (!thresholds || thresholds.length === 0) {
      return [...DEFAULT_ALERT_THRESHOLDS];
    }

    const unique = new Set<number>();
    for (const value of thresholds) {
      if (!Number.isInteger(value) || value < 1 || value > 500) {
        throw new BudgetInvalidConfigError(
          'Los umbrales de alerta deben ser enteros entre 1 y 500.',
        );
      }

      unique.add(value);
    }

    return [...unique].sort((a, b) => a - b);
  },

  validateCreate(input: {
    name: string;
    periodType: BudgetPeriodType;
    startDate: Date;
    endDate: Date;
    limitAmount: bigint;
    currency: string;
  }): void {
    const trimmed = input.name.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      throw new BudgetInvalidConfigError(
        'El nombre del presupuesto debe tener entre 2 y 80 caracteres.',
      );
    }

    if (input.limitAmount <= 0n) {
      throw new BudgetInvalidConfigError(
        'El monto límite del presupuesto debe ser mayor que cero.',
      );
    }

    if (input.endDate.getTime() <= input.startDate.getTime()) {
      throw new BudgetInvalidConfigError(
        'La fecha de fin del presupuesto debe ser posterior a la fecha de inicio.',
      );
    }

    this.normalizeCurrency(input.currency);
  },
};
