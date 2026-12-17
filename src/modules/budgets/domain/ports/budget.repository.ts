import type {
  BudgetPeriodType,
  BudgetRecord,
  BudgetRolloverRecord,
  BudgetStatus,
  NotificationRecord,
} from '../entities/budget.js';

export interface CreateBudgetInput {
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
  rolloverAmount?: bigint;
  alertThresholds: number[];
  parentBudgetId?: string | null;
}

export interface UpdateBudgetInput {
  workspaceId: string;
  budgetId: string;
  name?: string;
  limitAmount?: bigint;
  rolloverEnabled?: boolean;
  allowNegativeRollover?: boolean;
  alertThresholds?: number[];
  status?: BudgetStatus;
}

export interface UpsertNotificationInput {
  workspaceId: string;
  userId?: string | null;
  type: 'BUDGET_THRESHOLD';
  dedupeKey: string;
  title: string;
  message: string;
  metadata?: string | null;
}

export interface CloseBudgetPeriodInput {
  workspaceId: string;
  budgetId: string;
  spentAmount: bigint;
  carriedAmount: bigint;
  closedAt: Date;
  nextPeriod: {
    startDate: Date;
    endDate: Date;
  } | null;
}

export interface CloseBudgetPeriodResult {
  closedBudget: BudgetRecord;
  rollover: BudgetRolloverRecord;
  nextBudget: BudgetRecord | null;
  alreadyClosed: boolean;
}

export const BUDGET_REPOSITORY = Symbol('BUDGET_REPOSITORY');

export interface BudgetRepository {
  findActiveOverlap(input: {
    workspaceId: string;
    categoryId: string;
    startDate: Date;
    endDate: Date;
    excludeBudgetId?: string;
  }): Promise<BudgetRecord | null>;

  findByIdInWorkspace(workspaceId: string, budgetId: string): Promise<BudgetRecord | null>;

  listForWorkspace(input: {
    workspaceId: string;
    status?: BudgetStatus;
    categoryId?: string;
  }): Promise<BudgetRecord[]>;

  getCategorySubtreeSpent(input: {
    workspaceId: string;
    categoryId: string;
    from: Date;
    to: Date;
  }): Promise<bigint>;

  create(input: CreateBudgetInput): Promise<BudgetRecord>;

  update(input: UpdateBudgetInput): Promise<BudgetRecord | null>;

  upsertNotification(input: UpsertNotificationInput): Promise<NotificationRecord>;

  listNotifications(input: {
    workspaceId: string;
    unreadOnly?: boolean;
  }): Promise<NotificationRecord[]>;

  markNotificationRead(input: {
    workspaceId: string;
    notificationId: string;
    readAt: Date;
  }): Promise<NotificationRecord | null>;

  closePeriodAtomic(input: CloseBudgetPeriodInput): Promise<CloseBudgetPeriodResult>;
}
