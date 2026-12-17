import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type { NotificationSeverity } from '../../../notifications/domain/entities/notification.js';
import type { BudgetRecord, BudgetStatus } from '../../domain/entities/budget.js';
import { BudgetNotFoundError } from '../../domain/errors/budget.errors.js';
import type { BudgetRepository } from '../../domain/ports/budget.repository.js';
import { BudgetProgressService } from '../../domain/services/budget-progress.service.js';
import { type BudgetProgressView, toBudgetProgressView } from '../dto/budget.dto.js';

export class GetBudgetProgressUseCase {
  constructor(
    private readonly budgets: BudgetRepository,
    private readonly clock: Clock,
  ) {}

  async evaluateOne(input: {
    budget: BudgetRecord;
    actorUserId?: string | null;
    now: Date;
  }): Promise<BudgetProgressView> {
    const spentAmount = await this.budgets.getCategorySubtreeSpent({
      workspaceId: input.budget.workspaceId,
      categoryId: input.budget.categoryId,
      from: input.budget.startDate,
      to: input.budget.endDate,
    });

    const progress = BudgetProgressService.compute({
      limitAmount: input.budget.limitAmount,
      rolloverAmount: input.budget.rolloverAmount,
      spentAmount,
      startDate: input.budget.startDate,
      endDate: input.budget.endDate,
      now: input.now,
      alertThresholds: input.budget.alertThresholds,
    });

    for (const threshold of progress.triggeredThresholds) {
      const dedupeKey = `budget:${input.budget.id}:${threshold}`;
      const severity: NotificationSeverity = threshold >= 100 ? 'CRITICAL' : 'WARNING';
      await this.budgets.upsertNotification({
        workspaceId: input.budget.workspaceId,
        userId: input.actorUserId ?? null,
        type: 'BUDGET_THRESHOLD',
        severity,
        referenceType: 'budget',
        referenceId: input.budget.id,
        dedupeKey,
        title: `Presupuesto "${input.budget.name}" alcanzó el ${threshold}%`,
        message: `El consumo llegó al ${progress.usagePercent}% del límite disponible.`,
        metadata: JSON.stringify({
          budgetId: input.budget.id,
          categoryId: input.budget.categoryId,
          threshold,
          usagePercent: progress.usagePercent,
          spentAmount: bigintToSafeNumber(progress.spentAmount),
          effectiveLimit: bigintToSafeNumber(progress.effectiveLimit),
        }),
      });
    }

    return toBudgetProgressView(input.budget, progress);
  }

  async executeForOne(input: {
    workspaceId: string;
    budgetId: string;
    actorUserId?: string | null;
  }): Promise<BudgetProgressView> {
    const budget = await this.budgets.findByIdInWorkspace(input.workspaceId, input.budgetId);
    if (!budget) {
      throw new BudgetNotFoundError();
    }

    return this.evaluateOne({
      budget,
      actorUserId: input.actorUserId,
      now: this.clock.now(),
    });
  }

  async executeForList(input: {
    workspaceId: string;
    actorUserId?: string | null;
    status?: BudgetStatus;
    categoryId?: string;
    from?: Date;
    to?: Date;
  }): Promise<{ items: BudgetProgressView[] }> {
    const rows = await this.budgets.listForWorkspace({
      workspaceId: input.workspaceId,
      status: input.status ?? 'ACTIVE',
      categoryId: input.categoryId,
    });

    const filtered = rows.filter((budget) => {
      if (input.from && budget.endDate < input.from) {
        return false;
      }

      if (input.to && budget.startDate > input.to) {
        return false;
      }

      return true;
    });

    const now = this.clock.now();
    const items: BudgetProgressView[] = [];
    for (const budget of filtered) {
      items.push(
        await this.evaluateOne({
          budget,
          actorUserId: input.actorUserId,
          now,
        }),
      );
    }

    return { items };
  }
}
