import { Money } from '../../../../shared/domain/money.js';
import { type BudgetStatus, BudgetValidator } from '../../domain/entities/budget.js';
import {
  BudgetAlreadyConsumedError,
  BudgetInvalidConfigError,
  BudgetNotFoundError,
} from '../../domain/errors/budget.errors.js';
import type { BudgetRepository } from '../../domain/ports/budget.repository.js';
import { type BudgetView, toBudgetView } from '../dto/budget.dto.js';

export class UpdateBudgetUseCase {
  constructor(private readonly budgets: BudgetRepository) {}

  async execute(input: {
    workspaceId: string;
    budgetId: string;
    name?: string;
    limitAmount?: number;
    rolloverEnabled?: boolean;
    allowNegativeRollover?: boolean;
    alertThresholds?: number[];
    status?: BudgetStatus;
  }): Promise<BudgetView> {
    const existing = await this.budgets.findByIdInWorkspace(input.workspaceId, input.budgetId);
    if (!existing) {
      throw new BudgetNotFoundError();
    }

    if (input.name !== undefined) {
      const trimmed = input.name.trim();
      if (trimmed.length < 2 || trimmed.length > 80) {
        throw new BudgetInvalidConfigError(
          'El nombre del presupuesto debe tener entre 2 y 80 caracteres.',
        );
      }
    }

    let nextLimitAmount: bigint | undefined;
    if (input.limitAmount !== undefined) {
      nextLimitAmount = Money.fromMinor(input.limitAmount, existing.currency).amountMinor;
      if (nextLimitAmount <= 0n) {
        throw new BudgetInvalidConfigError(
          'El monto límite del presupuesto debe ser mayor a cero.',
        );
      }

      if (nextLimitAmount !== existing.limitAmount) {
        const spent = await this.budgets.getCategorySubtreeSpent({
          workspaceId: existing.workspaceId,
          categoryId: existing.categoryId,
          from: existing.startDate,
          to: existing.endDate,
        });

        if (spent > 0n) {
          throw new BudgetAlreadyConsumedError();
        }
      }
    }

    const alertThresholds =
      input.alertThresholds !== undefined
        ? BudgetValidator.normalizeThresholds(input.alertThresholds)
        : undefined;

    const updated = await this.budgets.update({
      workspaceId: input.workspaceId,
      budgetId: input.budgetId,
      name: input.name?.trim(),
      limitAmount: nextLimitAmount,
      rolloverEnabled: input.rolloverEnabled,
      allowNegativeRollover: input.allowNegativeRollover,
      alertThresholds,
      status: input.status,
    });

    if (!updated) {
      throw new BudgetNotFoundError();
    }

    return toBudgetView(updated);
  }
}
