import { CURRENCY_CODE_REGEX } from '../../../../shared/domain/money.js';
import { SavingsGoalInvalidConfigError } from '../errors/savings-goal.errors.js';

export const SAVINGS_GOAL_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type SavingsGoalPriority = (typeof SAVINGS_GOAL_PRIORITIES)[number];

export const SAVINGS_GOAL_STATUSES = ['ACTIVE', 'COMPLETED', 'PAUSED', 'CANCELLED'] as const;
export type SavingsGoalStatus = (typeof SAVINGS_GOAL_STATUSES)[number];

export const GOAL_CONTRIBUTION_KINDS = ['CONTRIBUTION', 'WITHDRAWAL'] as const;
export type GoalContributionKind = (typeof GOAL_CONTRIBUTION_KINDS)[number];

export interface SavingsGoalRecord {
  id: string;
  workspaceId: string;
  accountId: string;
  ledgerAccountId: string;
  name: string;
  description: string | null;
  targetAmount: bigint;
  currency: string;
  targetDate: Date | null;
  priority: SavingsGoalPriority;
  status: SavingsGoalStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface GoalContributionRecord {
  id: string;
  workspaceId: string;
  goalId: string;
  transactionId: string;
  /** Cuenta asociada a la meta (conservada para cálculo de saldo asignado y compatibilidad). */
  accountId: string;
  /** Cuenta real de origen del movimiento (derivada de la transacción vinculada). */
  sourceAccountId: string;
  /** Cuenta real de destino del movimiento (derivada de la transacción vinculada). */
  destinationAccountId: string;
  kind: GoalContributionKind;
  amount: bigint;
  occurredAt: Date;
  notes: string | null;
  createdAt: Date;
}

export const SavingsGoalValidator = {
  normalizeCurrency(currency: string): string {
    const normalized = currency.trim().toUpperCase();
    if (!CURRENCY_CODE_REGEX.test(normalized)) {
      throw new SavingsGoalInvalidConfigError('La moneda debe tener 3 letras ISO.');
    }

    return normalized;
  },

  validateCreate(input: { name: string; targetAmount: bigint; currency: string }): void {
    if (input.name.trim().length < 2 || input.name.trim().length > 80) {
      throw new SavingsGoalInvalidConfigError(
        'El nombre de la meta debe tener entre 2 y 80 caracteres.',
      );
    }

    if (input.targetAmount <= 0n) {
      throw new SavingsGoalInvalidConfigError('El monto objetivo debe ser mayor a cero.');
    }

    this.normalizeCurrency(input.currency);
  },
};
