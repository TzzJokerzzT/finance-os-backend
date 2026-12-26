import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { BudgetRecord } from '../../domain/entities/budget.js';
import {
  BudgetNotFoundError,
  BudgetPeriodNotEndedError,
} from '../../domain/errors/budget.errors.js';
import type { BudgetRepository } from '../../domain/ports/budget.repository.js';
import { BudgetRolloverService } from '../../domain/services/budget-progress.service.js';
import {
  type BudgetRolloverView,
  type BudgetView,
  toBudgetView,
  toRolloverView,
} from '../dto/budget.dto.js';

export interface ClosedBudgetPeriodResponse {
  closedBudget: BudgetView;
  rollover: BudgetRolloverView;
  nextBudget: BudgetView | null;
  alreadyClosed: boolean;
}

export class CloseBudgetPeriodUseCase {
  constructor(
    private readonly budgets: BudgetRepository,
    private readonly clock: Clock,
  ) {}

  private async closeOne(
    budget: BudgetRecord,
    now: Date,
    timezone?: string,
  ): Promise<ClosedBudgetPeriodResponse> {
    if (now.getTime() < budget.endDate.getTime()) {
      throw new BudgetPeriodNotEndedError();
    }

    const spentAmount = await this.budgets.getCategorySubtreeSpent({
      workspaceId: budget.workspaceId,
      categoryId: budget.categoryId,
      from: budget.startDate,
      to: budget.endDate,
    });

    const effectiveLimit = budget.limitAmount + budget.rolloverAmount;
    const carriedAmount = budget.rolloverEnabled
      ? BudgetRolloverService.computeCarry({
          effectiveLimit,
          spentAmount,
          allowNegativeRollover: budget.allowNegativeRollover,
        })
      : 0n;

    const nextPeriod = budget.rolloverEnabled
      ? BudgetRolloverService.nextPeriodBounds({
          periodType: budget.periodType,
          startDate: budget.startDate,
          endDate: budget.endDate,
          timezone,
        })
      : null;

    const result = await this.budgets.closePeriodAtomic({
      workspaceId: budget.workspaceId,
      budgetId: budget.id,
      spentAmount,
      carriedAmount,
      closedAt: now,
      nextPeriod,
    });

    return {
      closedBudget: toBudgetView(result.closedBudget),
      rollover: toRolloverView(result.rollover),
      nextBudget: result.nextBudget ? toBudgetView(result.nextBudget) : null,
      alreadyClosed: result.alreadyClosed,
    };
  }

  async executeOne(input: {
    workspaceId: string;
    budgetId: string;
    timezone?: string;
  }): Promise<ClosedBudgetPeriodResponse> {
    const budget = await this.budgets.findByIdInWorkspace(input.workspaceId, input.budgetId);
    if (!budget) {
      throw new BudgetNotFoundError();
    }

    return this.closeOne(budget, this.clock.now(), input.timezone);
  }

  async executeExpired(input: {
    workspaceId: string;
    timezone?: string;
  }): Promise<{ closed: ClosedBudgetPeriodResponse[] }> {
    const now = this.clock.now();
    const activeBudgets = await this.budgets.listForWorkspace({
      workspaceId: input.workspaceId,
      status: 'ACTIVE',
    });

    const expired = activeBudgets.filter((budget) => budget.endDate.getTime() <= now.getTime());
    const closed: ClosedBudgetPeriodResponse[] = [];

    for (const budget of expired) {
      closed.push(await this.closeOne(budget, now, input.timezone));
    }

    return { closed };
  }
}
