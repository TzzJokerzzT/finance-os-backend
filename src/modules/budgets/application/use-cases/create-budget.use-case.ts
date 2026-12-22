import { Money } from '../../../../shared/domain/money.js';
import type { CategoryRepository } from '../../../categories/domain/ports/category.repository.js';
import { type BudgetPeriodType, BudgetValidator } from '../../domain/entities/budget.js';
import {
  BudgetCategoryInvalidError,
  BudgetOverlapError,
} from '../../domain/errors/budget.errors.js';
import type { BudgetRepository } from '../../domain/ports/budget.repository.js';
import { type BudgetView, toBudgetView } from '../dto/budget.dto.js';

export class CreateBudgetUseCase {
  constructor(
    private readonly budgets: BudgetRepository,
    private readonly categories: CategoryRepository,
  ) {}

  async execute(input: {
    workspaceId: string;
    baseCurrency: string;
    categoryId: string;
    name: string;
    periodType: BudgetPeriodType;
    startDate: Date;
    endDate: Date;
    limitAmount: number;
    currency?: string;
    rolloverEnabled?: boolean;
    allowNegativeRollover?: boolean;
    alertThresholds?: number[];
  }): Promise<BudgetView> {
    const currency = BudgetValidator.normalizeCurrency(input.currency ?? input.baseCurrency);
    const limitAmount = Money.fromMinor(input.limitAmount, currency).amountMinor;
    const alertThresholds = BudgetValidator.normalizeThresholds(input.alertThresholds);

    BudgetValidator.validateCreate({
      name: input.name,
      periodType: input.periodType,
      startDate: input.startDate,
      endDate: input.endDate,
      limitAmount,
      currency,
    });

    const category = await this.categories.findByIdInWorkspace(input.workspaceId, input.categoryId);
    if (!category?.isActive || category.type !== 'EXPENSE') {
      throw new BudgetCategoryInvalidError();
    }

    const overlap = await this.budgets.findActiveOverlap({
      workspaceId: input.workspaceId,
      categoryId: input.categoryId,
      startDate: input.startDate,
      endDate: input.endDate,
    });

    if (overlap) {
      throw new BudgetOverlapError();
    }

    const created = await this.budgets.create({
      workspaceId: input.workspaceId,
      categoryId: input.categoryId,
      name: input.name.trim(),
      periodType: input.periodType,
      startDate: input.startDate,
      endDate: input.endDate,
      limitAmount,
      currency,
      rolloverEnabled: input.rolloverEnabled ?? false,
      allowNegativeRollover: input.allowNegativeRollover ?? false,
      alertThresholds,
    });

    return toBudgetView(created);
  }
}
