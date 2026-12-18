import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import {
  DEFAULT_ANOMALY_CONFIG,
  SpendingStatsService,
} from '../../../analytics/domain/services/spending-stats.service.js';
import type { BudgetRepository } from '../../../budgets/domain/ports/budget.repository.js';
import { BudgetProgressService } from '../../../budgets/domain/services/budget-progress.service.js';
import type { DebtRepository } from '../../../debts/domain/ports/debt.repository.js';
import {
  type NotificationSeverity,
  type NotificationView,
  toNotificationView,
} from '../../domain/entities/notification.js';
import { InvalidNotificationConfigError } from '../../domain/errors/notification.errors.js';
import type {
  NotificationRepository,
  UpsertAlertResult,
} from '../../domain/ports/notification.repository.js';

const DAY_MS = 86_400_000;
const DEFAULT_UPCOMING_DAYS = 7;
const DEFAULT_LOOKBACK_DAYS = 30;
const DEFAULT_BASELINE_DAYS = 90;

export interface EvaluateAlertsInput {
  workspaceId: string;
  actorUserId?: string | null;
  upcomingDays?: number;
  stdDevMultiplier?: number;
  minSampleSize?: number;
  lookbackDays?: number;
  baselineDays?: number;
}

export interface EvaluateAlertsResult {
  evaluatedAt: string;
  createdCount: number;
  reactivatedCount: number;
  activeCount: number;
  resolvedCount: number;
  items: NotificationView[];
}

interface EvalState {
  items: NotificationView[];
  createdCount: number;
  reactivatedCount: number;
  resolvedCount: number;
}

export class EvaluateAlertsUseCase {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly budgets: BudgetRepository,
    private readonly debts: DebtRepository,
    private readonly clock: Clock,
  ) {}

  async execute(input: EvaluateAlertsInput): Promise<EvaluateAlertsResult> {
    const upcomingDays = input.upcomingDays ?? DEFAULT_UPCOMING_DAYS;
    const lookbackDays = input.lookbackDays ?? DEFAULT_LOOKBACK_DAYS;
    const baselineDays = input.baselineDays ?? DEFAULT_BASELINE_DAYS;
    const stdDevMultiplier = input.stdDevMultiplier ?? DEFAULT_ANOMALY_CONFIG.stdDevMultiplier;
    const minSampleSize = input.minSampleSize ?? DEFAULT_ANOMALY_CONFIG.minSampleSize;

    if (!Number.isInteger(upcomingDays) || upcomingDays < 1 || upcomingDays > 30) {
      throw new InvalidNotificationConfigError('upcomingDays debe ser un entero entre 1 y 30.');
    }
    if (!Number.isInteger(lookbackDays) || lookbackDays < 1 || lookbackDays > 365) {
      throw new InvalidNotificationConfigError('lookbackDays debe ser un entero entre 1 y 365.');
    }
    if (!Number.isInteger(baselineDays) || baselineDays < 1 || baselineDays > 365) {
      throw new InvalidNotificationConfigError('baselineDays debe ser un entero entre 1 y 365.');
    }
    if (baselineDays < lookbackDays) {
      throw new InvalidNotificationConfigError(
        'baselineDays debe ser mayor o igual a lookbackDays.',
      );
    }

    const now = this.clock.now();
    const userId = input.actorUserId ?? null;
    const state: EvalState = { items: [], createdCount: 0, reactivatedCount: 0, resolvedCount: 0 };

    await this.evalBudgets(input.workspaceId, userId, now, state);
    await this.evalDebts(input.workspaceId, userId, now, upcomingDays, state);
    await this.evalUnusualSpending(
      input.workspaceId,
      userId,
      now,
      { lookbackDays, baselineDays, stdDevMultiplier, minSampleSize },
      state,
    );
    await this.evalPendingSync(input.workspaceId, userId, now, state);

    return {
      evaluatedAt: now.toISOString(),
      createdCount: state.createdCount,
      reactivatedCount: state.reactivatedCount,
      activeCount: state.items.length,
      resolvedCount: state.resolvedCount,
      items: state.items,
    };
  }

  private record(state: EvalState, res: UpsertAlertResult): void {
    if (res.action === 'created') {
      state.createdCount += 1;
    } else if (res.action === 'reactivated') {
      state.reactivatedCount += 1;
    }
    state.items.push(toNotificationView(res.record));
  }

  private async evalBudgets(
    workspaceId: string,
    userId: string | null,
    now: Date,
    state: EvalState,
  ): Promise<void> {
    const activeBudgets = await this.budgets.listForWorkspace({ workspaceId, status: 'ACTIVE' });
    const activeKeys: string[] = [];

    for (const budget of activeBudgets) {
      const spentAmount = await this.budgets.getCategorySubtreeSpent({
        workspaceId,
        categoryId: budget.categoryId,
        from: budget.startDate,
        to: budget.endDate,
      });
      const progress = BudgetProgressService.compute({
        limitAmount: budget.limitAmount,
        rolloverAmount: budget.rolloverAmount,
        spentAmount,
        startDate: budget.startDate,
        endDate: budget.endDate,
        now,
        alertThresholds: budget.alertThresholds,
      });

      for (const threshold of progress.triggeredThresholds) {
        const dedupeKey = `budget:${budget.id}:${threshold}`;
        const severity: NotificationSeverity = threshold >= 100 ? 'CRITICAL' : 'WARNING';
        const res = await this.notifications.upsertAlert({
          workspaceId,
          userId,
          type: 'BUDGET_THRESHOLD',
          severity,
          referenceType: 'budget',
          referenceId: budget.id,
          dedupeKey,
          title: `Presupuesto "${budget.name}" alcanzó el ${threshold}%`,
          message: `El consumo llegó al ${progress.usagePercent}% del límite disponible.`,
          metadata: JSON.stringify({
            budgetId: budget.id,
            categoryId: budget.categoryId,
            threshold,
            usagePercent: progress.usagePercent,
            spentAmount: bigintToSafeNumber(progress.spentAmount),
            effectiveLimit: bigintToSafeNumber(progress.effectiveLimit),
          }),
          now,
        });
        activeKeys.push(dedupeKey);
        this.record(state, res);
      }
    }

    state.resolvedCount += await this.notifications.resolveInactiveByType({
      workspaceId,
      type: 'BUDGET_THRESHOLD',
      activeDedupeKeys: activeKeys,
      resolvedAt: now,
    });
  }

  private async evalDebts(
    workspaceId: string,
    userId: string | null,
    now: Date,
    upcomingDays: number,
    state: EvalState,
  ): Promise<void> {
    const activeDebts = await this.debts.listForWorkspace({ workspaceId, status: 'ACTIVE' });
    const paidByDebt = await this.debts.getPaidPrincipalByDebt(workspaceId);
    const upcomingLimitMs = now.getTime() + upcomingDays * DAY_MS;
    const activeUpcomingKeys: string[] = [];
    const activeOverdueKeys: string[] = [];

    for (const debt of activeDebts) {
      const paidPrincipal = paidByDebt.get(debt.id)?.paidPrincipal ?? 0n;
      const remainingPrincipal = debt.initialPrincipal - paidPrincipal;
      if (remainingPrincipal <= 0n) {
        continue;
      }

      const dueMs = debt.nextDueDate.getTime();
      const dueDateIso = debt.nextDueDate.toISOString().slice(0, 10);
      const baseMeta = {
        debtId: debt.id,
        creditor: debt.creditor,
        currency: debt.currency,
        nextDueDate: debt.nextDueDate.toISOString(),
        remainingPrincipal: bigintToSafeNumber(remainingPrincipal),
        installmentAmount:
          debt.installmentAmount !== null ? bigintToSafeNumber(debt.installmentAmount) : null,
      };

      if (dueMs < now.getTime()) {
        const dedupeKey = `debt:overdue:${debt.id}`;
        const daysOverdue = Math.max(1, Math.floor((now.getTime() - dueMs) / DAY_MS));
        const res = await this.notifications.upsertAlert({
          workspaceId,
          userId,
          type: 'OVERDUE_DEBT',
          severity: 'CRITICAL',
          referenceType: 'debt',
          referenceId: debt.id,
          dedupeKey,
          title: `Deuda "${debt.name}" vencida`,
          message: `La cuota con ${debt.creditor} venció el ${dueDateIso}.`,
          metadata: JSON.stringify({ ...baseMeta, daysOverdue }),
          now,
        });
        activeOverdueKeys.push(dedupeKey);
        this.record(state, res);
      } else if (dueMs <= upcomingLimitMs) {
        const dedupeKey = `debt:upcoming:${debt.id}:${dueDateIso}`;
        const daysUntilDue = Math.max(0, Math.ceil((dueMs - now.getTime()) / DAY_MS));
        const res = await this.notifications.upsertAlert({
          workspaceId,
          userId,
          type: 'UPCOMING_INSTALLMENT',
          severity: 'WARNING',
          referenceType: 'debt',
          referenceId: debt.id,
          dedupeKey,
          title: `Próxima cuota de "${debt.name}"`,
          message: `Tu cuota con ${debt.creditor} vence el ${dueDateIso}.`,
          metadata: JSON.stringify({ ...baseMeta, daysUntilDue }),
          now,
        });
        activeUpcomingKeys.push(dedupeKey);
        this.record(state, res);
      }
    }

    state.resolvedCount += await this.notifications.resolveInactiveByType({
      workspaceId,
      type: 'UPCOMING_INSTALLMENT',
      activeDedupeKeys: activeUpcomingKeys,
      resolvedAt: now,
    });
    state.resolvedCount += await this.notifications.resolveInactiveByType({
      workspaceId,
      type: 'OVERDUE_DEBT',
      activeDedupeKeys: activeOverdueKeys,
      resolvedAt: now,
    });
  }

  private async evalUnusualSpending(
    workspaceId: string,
    userId: string | null,
    now: Date,
    cfg: {
      lookbackDays: number;
      baselineDays: number;
      stdDevMultiplier: number;
      minSampleSize: number;
    },
    state: EvalState,
  ): Promise<void> {
    const baselineFrom = new Date(now.getTime() - cfg.baselineDays * DAY_MS);
    const targetFrom = new Date(now.getTime() - cfg.lookbackDays * DAY_MS);
    const baselineObservations = await this.notifications.getExpenseObservations({
      workspaceId,
      from: baselineFrom,
      to: now,
    });
    const targetObservations = baselineObservations.filter(
      (obs) => obs.occurredAt.getTime() >= targetFrom.getTime(),
    );

    const anomalies = SpendingStatsService.detectUnusualExpenses({
      targetObservations,
      baselineObservations,
      config: {
        stdDevMultiplier: cfg.stdDevMultiplier,
        minSampleSize: cfg.minSampleSize,
      },
    });

    const activeKeys: string[] = [];
    for (const anomaly of anomalies) {
      const dedupeKey = `unusual_spending:${anomaly.transactionId}`;
      const res = await this.notifications.upsertAlert({
        workspaceId,
        userId,
        type: 'UNUSUAL_SPENDING',
        severity: anomaly.severity,
        referenceType: 'transaction',
        referenceId: anomaly.transactionId,
        dedupeKey,
        title: `Gasto inusual en "${anomaly.categoryName}"`,
        message: anomaly.explanation.summary,
        metadata: JSON.stringify({
          transactionId: anomaly.transactionId,
          categoryId: anomaly.categoryId,
          categoryName: anomaly.categoryName,
          accountId: anomaly.accountId,
          currency: anomaly.currency,
          amount: anomaly.amount,
          occurredAt: anomaly.occurredAt,
          description: anomaly.description,
          explanation: anomaly.explanation,
        }),
        now,
      });
      activeKeys.push(dedupeKey);
      this.record(state, res);
    }

    state.resolvedCount += await this.notifications.resolveInactiveByType({
      workspaceId,
      type: 'UNUSUAL_SPENDING',
      activeDedupeKeys: activeKeys,
      resolvedAt: now,
    });
  }

  private async evalPendingSync(
    workspaceId: string,
    userId: string | null,
    now: Date,
    state: EvalState,
  ): Promise<void> {
    const summary = await this.notifications.getPendingSyncSummary(workspaceId);
    const activeKeys: string[] = [];

    if (summary.totalCount > 0) {
      const dedupeKey = 'pending_sync:workspace';
      const referenceType =
        summary.pendingRecurringCount > 0 ? 'recurring_execution' : 'transaction';
      const referenceId =
        summary.pendingRecurringCount > 0
          ? summary.firstRecurringExecutionId
          : summary.firstDraftTransactionId;
      const message =
        summary.totalCount === 1
          ? 'Tienes 1 movimiento pendiente de confirmar'
          : `Tienes ${summary.totalCount} movimientos pendientes de confirmar`;

      const res = await this.notifications.upsertAlert({
        workspaceId,
        userId,
        type: 'PENDING_SYNC',
        severity: 'INFO',
        referenceType,
        referenceId,
        dedupeKey,
        title: 'Movimientos pendientes de confirmar',
        message,
        metadata: JSON.stringify({
          pendingRecurringCount: summary.pendingRecurringCount,
          draftTransactionsCount: summary.draftTransactionsCount,
          totalCount: summary.totalCount,
        }),
        now,
      });
      activeKeys.push(dedupeKey);
      this.record(state, res);
    }

    state.resolvedCount += await this.notifications.resolveInactiveByType({
      workspaceId,
      type: 'PENDING_SYNC',
      activeDedupeKeys: activeKeys,
      resolvedAt: now,
    });
  }
}
