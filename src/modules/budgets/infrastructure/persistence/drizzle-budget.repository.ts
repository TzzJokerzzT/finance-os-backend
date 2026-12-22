import { Inject, Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gt, gte, inArray, lt, lte, ne, sql } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  budgetRollovers,
  budgets,
  categories,
  journalEntries,
  notifications,
  transactions,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type { NotificationRecord } from '../../../notifications/domain/entities/notification.js';
import type {
  BudgetRecord,
  BudgetRolloverRecord,
  BudgetStatus,
} from '../../domain/entities/budget.js';
import { BudgetNotFoundError } from '../../domain/errors/budget.errors.js';
import type {
  BudgetRepository,
  CloseBudgetPeriodInput,
  CloseBudgetPeriodResult,
  CreateBudgetInput,
  UpdateBudgetInput,
  UpsertNotificationInput,
} from '../../domain/ports/budget.repository.js';

const BUDGET_COLUMNS = {
  id: budgets.id,
  workspaceId: budgets.workspaceId,
  categoryId: budgets.categoryId,
  name: budgets.name,
  periodType: budgets.periodType,
  startDate: budgets.startDate,
  endDate: budgets.endDate,
  limitAmount: budgets.limitAmount,
  currency: budgets.currency,
  rolloverEnabled: budgets.rolloverEnabled,
  allowNegativeRollover: budgets.allowNegativeRollover,
  rolloverAmount: budgets.rolloverAmount,
  alertThresholds: budgets.alertThresholds,
  status: budgets.status,
  closedAt: budgets.closedAt,
  parentBudgetId: budgets.parentBudgetId,
  createdAt: budgets.createdAt,
  updatedAt: budgets.updatedAt,
};

const ROLLOVER_COLUMNS = {
  id: budgetRollovers.id,
  workspaceId: budgetRollovers.workspaceId,
  sourceBudgetId: budgetRollovers.sourceBudgetId,
  targetBudgetId: budgetRollovers.targetBudgetId,
  periodStart: budgetRollovers.periodStart,
  periodEnd: budgetRollovers.periodEnd,
  baseLimit: budgetRollovers.baseLimit,
  spentAmount: budgetRollovers.spentAmount,
  carriedAmount: budgetRollovers.carriedAmount,
  closedAt: budgetRollovers.closedAt,
};

const NOTIFICATION_COLUMNS = {
  id: notifications.id,
  workspaceId: notifications.workspaceId,
  userId: notifications.userId,
  type: notifications.type,
  severity: notifications.severity,
  referenceType: notifications.referenceType,
  referenceId: notifications.referenceId,
  dedupeKey: notifications.dedupeKey,
  title: notifications.title,
  message: notifications.message,
  metadata: notifications.metadata,
  readAt: notifications.readAt,
  resolvedAt: notifications.resolvedAt,
  createdAt: notifications.createdAt,
  updatedAt: notifications.updatedAt,
};

@Injectable()
export class DrizzleBudgetRepository implements BudgetRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async findActiveOverlap(input: {
    workspaceId: string;
    categoryId: string;
    startDate: Date;
    endDate: Date;
    excludeBudgetId?: string;
  }): Promise<BudgetRecord | null> {
    const conditions = [
      eq(budgets.workspaceId, input.workspaceId),
      eq(budgets.categoryId, input.categoryId),
      eq(budgets.status, 'ACTIVE'),
      lt(budgets.startDate, input.endDate),
      gt(budgets.endDate, input.startDate),
    ];

    if (input.excludeBudgetId) {
      conditions.push(ne(budgets.id, input.excludeBudgetId));
    }

    const rows = await this.db
      .select(BUDGET_COLUMNS)
      .from(budgets)
      .where(and(...conditions))
      .limit(1);

    return rows[0] ?? null;
  }

  async findByIdInWorkspace(workspaceId: string, budgetId: string): Promise<BudgetRecord | null> {
    const rows = await this.db
      .select(BUDGET_COLUMNS)
      .from(budgets)
      .where(and(eq(budgets.workspaceId, workspaceId), eq(budgets.id, budgetId)))
      .limit(1);

    return rows[0] ?? null;
  }

  async listForWorkspace(input: {
    workspaceId: string;
    status?: BudgetStatus;
    categoryId?: string;
  }): Promise<BudgetRecord[]> {
    const conditions = [eq(budgets.workspaceId, input.workspaceId)];

    if (input.status) {
      conditions.push(eq(budgets.status, input.status));
    }

    if (input.categoryId) {
      conditions.push(eq(budgets.categoryId, input.categoryId));
    }

    return this.db
      .select(BUDGET_COLUMNS)
      .from(budgets)
      .where(and(...conditions))
      .orderBy(desc(budgets.startDate), asc(budgets.name));
  }

  async getCategorySubtreeSpent(input: {
    workspaceId: string;
    categoryId: string;
    from: Date;
    to: Date;
  }): Promise<bigint> {
    const workspaceCategories = await this.db
      .select({
        id: categories.id,
        parentId: categories.parentId,
        ledgerAccountId: categories.ledgerAccountId,
      })
      .from(categories)
      .where(eq(categories.workspaceId, input.workspaceId));

    const childrenByParent = new Map<string, string[]>();
    const ledgerById = new Map<string, string>();

    for (const cat of workspaceCategories) {
      ledgerById.set(cat.id, cat.ledgerAccountId);
      if (cat.parentId) {
        const list = childrenByParent.get(cat.parentId) ?? [];
        list.push(cat.id);
        childrenByParent.set(cat.parentId, list);
      }
    }

    const queue = [input.categoryId];
    const ledgerIds: string[] = [];
    const seen = new Set<string>();

    while (queue.length > 0) {
      const current = queue.shift() as string;
      if (seen.has(current)) {
        continue;
      }

      seen.add(current);
      const ledgerId = ledgerById.get(current);
      if (ledgerId) {
        ledgerIds.push(ledgerId);
      }

      const children = childrenByParent.get(current) ?? [];
      for (const childId of children) {
        queue.push(childId);
      }
    }

    if (ledgerIds.length === 0) {
      return 0n;
    }

    const rows = await this.db
      .select({
        netSpent: sql<string>`coalesce(sum(${journalEntries.debit}) - sum(${journalEntries.credit}), 0)::text`,
      })
      .from(journalEntries)
      .innerJoin(transactions, eq(transactions.id, journalEntries.transactionId))
      .where(
        and(
          eq(journalEntries.workspaceId, input.workspaceId),
          eq(transactions.status, 'POSTED'),
          inArray(journalEntries.ledgerAccountId, ledgerIds),
          gte(transactions.occurredAt, input.from),
          lte(transactions.occurredAt, input.to),
        ),
      );

    return BigInt(rows[0]?.netSpent ?? '0');
  }

  async create(input: CreateBudgetInput): Promise<BudgetRecord> {
    const [created] = await this.db
      .insert(budgets)
      .values({
        workspaceId: input.workspaceId,
        categoryId: input.categoryId,
        name: input.name,
        periodType: input.periodType,
        startDate: input.startDate,
        endDate: input.endDate,
        limitAmount: input.limitAmount,
        currency: input.currency,
        rolloverEnabled: input.rolloverEnabled,
        allowNegativeRollover: input.allowNegativeRollover,
        rolloverAmount: input.rolloverAmount ?? 0n,
        alertThresholds: input.alertThresholds,
        status: 'ACTIVE',
        parentBudgetId: input.parentBudgetId ?? null,
      })
      .returning(BUDGET_COLUMNS);

    return created as BudgetRecord;
  }

  async update(input: UpdateBudgetInput): Promise<BudgetRecord | null> {
    const patch: {
      name?: string;
      limitAmount?: bigint;
      rolloverEnabled?: boolean;
      allowNegativeRollover?: boolean;
      alertThresholds?: number[];
      status?: BudgetStatus;
      updatedAt: Date;
    } = { updatedAt: new Date() };

    if (input.name !== undefined) {
      patch.name = input.name;
    }

    if (input.limitAmount !== undefined) {
      patch.limitAmount = input.limitAmount;
    }

    if (input.rolloverEnabled !== undefined) {
      patch.rolloverEnabled = input.rolloverEnabled;
    }

    if (input.allowNegativeRollover !== undefined) {
      patch.allowNegativeRollover = input.allowNegativeRollover;
    }

    if (input.alertThresholds !== undefined) {
      patch.alertThresholds = input.alertThresholds;
    }

    if (input.status !== undefined) {
      patch.status = input.status;
    }

    const rows = await this.db
      .update(budgets)
      .set(patch)
      .where(and(eq(budgets.workspaceId, input.workspaceId), eq(budgets.id, input.budgetId)))
      .returning(BUDGET_COLUMNS);

    return (rows[0] as BudgetRecord | undefined) ?? null;
  }

  async upsertNotification(input: UpsertNotificationInput): Promise<NotificationRecord> {
    const inserted = await this.db
      .insert(notifications)
      .values({
        workspaceId: input.workspaceId,
        userId: input.userId ?? null,
        type: input.type,
        severity: input.severity,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        dedupeKey: input.dedupeKey,
        title: input.title,
        message: input.message,
        metadata: input.metadata ?? null,
      })
      .onConflictDoNothing()
      .returning(NOTIFICATION_COLUMNS);

    if (inserted[0]) {
      return inserted[0] as NotificationRecord;
    }

    const existingRows = await this.db
      .select(NOTIFICATION_COLUMNS)
      .from(notifications)
      .where(
        and(
          eq(notifications.workspaceId, input.workspaceId),
          eq(notifications.dedupeKey, input.dedupeKey),
        ),
      )
      .limit(1);

    const existing = existingRows[0] as NotificationRecord;
    if (existing.resolvedAt !== null) {
      const [reactivated] = await this.db
        .update(notifications)
        .set({
          severity: input.severity,
          referenceType: input.referenceType ?? null,
          referenceId: input.referenceId ?? null,
          title: input.title,
          message: input.message,
          metadata: input.metadata ?? null,
          readAt: null,
          resolvedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(notifications.id, existing.id))
        .returning(NOTIFICATION_COLUMNS);

      return reactivated as NotificationRecord;
    }

    return existing;
  }

  async closePeriodAtomic(input: CloseBudgetPeriodInput): Promise<CloseBudgetPeriodResult> {
    return this.db.transaction(async (tx) => {
      const budgetRows = await tx
        .select(BUDGET_COLUMNS)
        .from(budgets)
        .where(and(eq(budgets.workspaceId, input.workspaceId), eq(budgets.id, input.budgetId)))
        .limit(1);

      const source = budgetRows[0] as BudgetRecord | undefined;
      if (!source) {
        throw new BudgetNotFoundError();
      }

      const existingRollovers = await tx
        .select(ROLLOVER_COLUMNS)
        .from(budgetRollovers)
        .where(eq(budgetRollovers.sourceBudgetId, source.id))
        .limit(1);

      if (existingRollovers[0]) {
        const existingRollover = existingRollovers[0] as BudgetRolloverRecord;
        let nextBudget: BudgetRecord | null = null;
        if (existingRollover.targetBudgetId) {
          const targetRows = await tx
            .select(BUDGET_COLUMNS)
            .from(budgets)
            .where(eq(budgets.id, existingRollover.targetBudgetId))
            .limit(1);
          nextBudget = (targetRows[0] as BudgetRecord | undefined) ?? null;
        }

        return {
          closedBudget: source,
          rollover: existingRollover,
          nextBudget,
          alreadyClosed: true,
        };
      }

      let nextBudget: BudgetRecord | null = null;
      if (input.nextPeriod) {
        const [createdNext] = await tx
          .insert(budgets)
          .values({
            workspaceId: source.workspaceId,
            categoryId: source.categoryId,
            name: source.name,
            periodType: source.periodType,
            startDate: input.nextPeriod.startDate,
            endDate: input.nextPeriod.endDate,
            limitAmount: source.limitAmount,
            currency: source.currency,
            rolloverEnabled: source.rolloverEnabled,
            allowNegativeRollover: source.allowNegativeRollover,
            rolloverAmount: input.carriedAmount,
            alertThresholds: source.alertThresholds,
            status: 'ACTIVE',
            parentBudgetId: source.id,
          })
          .returning(BUDGET_COLUMNS);

        nextBudget = createdNext as BudgetRecord;
      }

      const [closedBudget] = await tx
        .update(budgets)
        .set({
          status: 'ARCHIVED',
          closedAt: input.closedAt,
          updatedAt: input.closedAt,
        })
        .where(eq(budgets.id, source.id))
        .returning(BUDGET_COLUMNS);

      const [rollover] = await tx
        .insert(budgetRollovers)
        .values({
          workspaceId: source.workspaceId,
          sourceBudgetId: source.id,
          targetBudgetId: nextBudget?.id ?? null,
          periodStart: source.startDate,
          periodEnd: source.endDate,
          baseLimit: source.limitAmount,
          spentAmount: input.spentAmount,
          carriedAmount: input.carriedAmount,
          closedAt: input.closedAt,
        })
        .returning(ROLLOVER_COLUMNS);

      return {
        closedBudget: closedBudget as BudgetRecord,
        rollover: rollover as BudgetRolloverRecord,
        nextBudget,
        alreadyClosed: false,
      };
    });
  }
}
