import { bigintToSafeNumber } from '../../../../shared/domain/money.js';
import type {
  BudgetPeriodType,
  BudgetRecord,
  BudgetRolloverRecord,
  BudgetStatus,
  NotificationRecord,
  NotificationType,
} from '../../domain/entities/budget.js';
import type {
  BudgetHealthStatus,
  BudgetProgressResult,
} from '../../domain/services/budget-progress.service.js';

export interface BudgetView {
  id: string;
  workspaceId: string;
  categoryId: string;
  name: string;
  periodType: BudgetPeriodType;
  startDate: Date;
  endDate: Date;
  limitAmount: number;
  rolloverAmount: number;
  effectiveLimit: number;
  currency: string;
  rolloverEnabled: boolean;
  allowNegativeRollover: boolean;
  alertThresholds: number[];
  status: BudgetStatus;
  closedAt: Date | null;
  parentBudgetId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface BudgetProgressView extends BudgetView {
  spentAmount: number;
  remainingAmount: number;
  usagePercent: number;
  projectedSpent: number;
  healthStatus: BudgetHealthStatus;
  triggeredThresholds: number[];
}

export interface BudgetRolloverView {
  id: string;
  sourceBudgetId: string;
  targetBudgetId: string | null;
  periodStart: Date;
  periodEnd: Date;
  baseLimit: number;
  spentAmount: number;
  carriedAmount: number;
  closedAt: Date;
}

export interface NotificationView {
  id: string;
  workspaceId: string;
  userId: string | null;
  type: NotificationType;
  dedupeKey: string;
  title: string;
  message: string;
  metadata: Record<string, unknown> | null;
  readAt: Date | null;
  createdAt: Date;
}

export function toBudgetView(record: BudgetRecord): BudgetView {
  const effective = record.limitAmount + record.rolloverAmount;

  return {
    id: record.id,
    workspaceId: record.workspaceId,
    categoryId: record.categoryId,
    name: record.name,
    periodType: record.periodType,
    startDate: record.startDate,
    endDate: record.endDate,
    limitAmount: bigintToSafeNumber(record.limitAmount),
    rolloverAmount: bigintToSafeNumber(record.rolloverAmount),
    effectiveLimit: bigintToSafeNumber(effective),
    currency: record.currency,
    rolloverEnabled: record.rolloverEnabled,
    allowNegativeRollover: record.allowNegativeRollover,
    alertThresholds: record.alertThresholds,
    status: record.status,
    closedAt: record.closedAt,
    parentBudgetId: record.parentBudgetId,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function toBudgetProgressView(
  record: BudgetRecord,
  progress: BudgetProgressResult,
): BudgetProgressView {
  return {
    ...toBudgetView(record),
    spentAmount: bigintToSafeNumber(progress.spentAmount),
    remainingAmount: bigintToSafeNumber(progress.remainingAmount),
    usagePercent: progress.usagePercent,
    projectedSpent: bigintToSafeNumber(progress.projectedSpent),
    healthStatus: progress.healthStatus,
    triggeredThresholds: progress.triggeredThresholds,
  };
}

export function toRolloverView(record: BudgetRolloverRecord): BudgetRolloverView {
  return {
    id: record.id,
    sourceBudgetId: record.sourceBudgetId,
    targetBudgetId: record.targetBudgetId,
    periodStart: record.periodStart,
    periodEnd: record.periodEnd,
    baseLimit: bigintToSafeNumber(record.baseLimit),
    spentAmount: bigintToSafeNumber(record.spentAmount),
    carriedAmount: bigintToSafeNumber(record.carriedAmount),
    closedAt: record.closedAt,
  };
}

export function toNotificationView(record: NotificationRecord): NotificationView {
  let metadata: Record<string, unknown> | null = null;
  if (record.metadata) {
    try {
      metadata = JSON.parse(record.metadata) as Record<string, unknown>;
    } catch {
      metadata = null;
    }
  }

  return {
    id: record.id,
    workspaceId: record.workspaceId,
    userId: record.userId,
    type: record.type,
    dedupeKey: record.dedupeKey,
    title: record.title,
    message: record.message,
    metadata,
    readAt: record.readAt,
    createdAt: record.createdAt,
  };
}
