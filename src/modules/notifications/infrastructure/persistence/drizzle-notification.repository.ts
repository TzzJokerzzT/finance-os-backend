import { Inject, Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  isNull,
  lte,
  notInArray,
  sql,
} from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import {
  categories,
  notifications,
  recurringExecutions,
  transactions,
} from '../../../../shared/infrastructure/database/schema/index.js';
import type { ExpenseObservation } from '../../../analytics/domain/services/spending-stats.service.js';
import type {
  NotificationRecord,
  NotificationSeverity,
  NotificationType,
} from '../../domain/entities/notification.js';
import type {
  ListNotificationsInput,
  ListNotificationsResult,
  NotificationRepository,
  PendingSyncSummary,
  UnreadSummaryResult,
  UpsertAlertInput,
  UpsertAlertResult,
} from '../../domain/ports/notification.repository.js';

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
export class DrizzleNotificationRepository implements NotificationRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async upsertAlert(input: UpsertAlertInput): Promise<UpsertAlertResult> {
    const referenceType = input.referenceType ?? null;
    const referenceId = input.referenceId ?? null;
    const metadata = input.metadata ?? null;

    const inserted = await this.db
      .insert(notifications)
      .values({
        workspaceId: input.workspaceId,
        userId: input.userId ?? null,
        type: input.type,
        severity: input.severity,
        referenceType,
        referenceId,
        dedupeKey: input.dedupeKey,
        title: input.title,
        message: input.message,
        metadata,
        createdAt: input.now,
        updatedAt: input.now,
      })
      .onConflictDoNothing()
      .returning(NOTIFICATION_COLUMNS);

    if (inserted[0]) {
      return { record: inserted[0] as NotificationRecord, action: 'created' };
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
          referenceType,
          referenceId,
          title: input.title,
          message: input.message,
          metadata,
          readAt: null,
          resolvedAt: null,
          updatedAt: input.now,
        })
        .where(eq(notifications.id, existing.id))
        .returning(NOTIFICATION_COLUMNS);

      return { record: reactivated as NotificationRecord, action: 'reactivated' };
    }

    const hasChanged =
      existing.severity !== input.severity ||
      existing.referenceType !== referenceType ||
      existing.referenceId !== referenceId ||
      existing.title !== input.title ||
      existing.message !== input.message ||
      existing.metadata !== metadata;

    if (!hasChanged) {
      return { record: existing, action: 'unchanged' };
    }

    const [updated] = await this.db
      .update(notifications)
      .set({
        severity: input.severity,
        referenceType,
        referenceId,
        title: input.title,
        message: input.message,
        metadata,
        updatedAt: input.now,
      })
      .where(eq(notifications.id, existing.id))
      .returning(NOTIFICATION_COLUMNS);

    return { record: updated as NotificationRecord, action: 'updated' };
  }

  async resolveInactiveByType(input: {
    workspaceId: string;
    type: NotificationType;
    activeDedupeKeys: readonly string[];
    resolvedAt: Date;
  }): Promise<number> {
    const conditions = [
      eq(notifications.workspaceId, input.workspaceId),
      eq(notifications.type, input.type),
      isNull(notifications.resolvedAt),
    ];

    if (input.activeDedupeKeys.length > 0) {
      conditions.push(notInArray(notifications.dedupeKey, [...input.activeDedupeKeys]));
    }

    const resolved = await this.db
      .update(notifications)
      .set({
        resolvedAt: input.resolvedAt,
        updatedAt: input.resolvedAt,
      })
      .where(and(...conditions))
      .returning({ id: notifications.id });

    return resolved.length;
  }

  async list(input: ListNotificationsInput): Promise<ListNotificationsResult> {
    const conditions = [eq(notifications.workspaceId, input.workspaceId)];

    if (!input.includeResolved) {
      conditions.push(isNull(notifications.resolvedAt));
    }

    if (input.unreadOnly) {
      conditions.push(isNull(notifications.readAt));
    }

    if (input.severity) {
      conditions.push(eq(notifications.severity, input.severity));
    }

    if (input.type) {
      conditions.push(eq(notifications.type, input.type));
    }

    const items = await this.db
      .select(NOTIFICATION_COLUMNS)
      .from(notifications)
      .where(and(...conditions))
      .orderBy(
        sql`CASE WHEN ${notifications.resolvedAt} IS NULL THEN 0 ELSE 1 END ASC`,
        sql`CASE ${notifications.severity} WHEN 'CRITICAL' THEN 0 WHEN 'WARNING' THEN 1 ELSE 2 END ASC`,
        desc(notifications.createdAt),
      )
      .limit(input.limit)
      .offset(input.offset);

    const totalRows = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(and(...conditions));

    const unreadRows = await this.db
      .select({ count: sql<number>`count(*)::int` })
      .from(notifications)
      .where(
        and(
          eq(notifications.workspaceId, input.workspaceId),
          isNull(notifications.resolvedAt),
          isNull(notifications.readAt),
        ),
      );

    return {
      items: items as NotificationRecord[],
      total: Number(totalRows[0]?.count ?? 0),
      unreadCount: Number(unreadRows[0]?.count ?? 0),
    };
  }

  async getUnreadSummary(workspaceId: string): Promise<UnreadSummaryResult> {
    const rows = await this.db
      .select({
        severity: notifications.severity,
        type: notifications.type,
        count: sql<number>`count(*)::int`,
      })
      .from(notifications)
      .where(
        and(
          eq(notifications.workspaceId, workspaceId),
          isNull(notifications.resolvedAt),
          isNull(notifications.readAt),
        ),
      )
      .groupBy(notifications.severity, notifications.type);

    const bySeverity: Record<NotificationSeverity, number> = {
      INFO: 0,
      WARNING: 0,
      CRITICAL: 0,
    };
    const byType: Record<NotificationType, number> = {
      BUDGET_THRESHOLD: 0,
      UPCOMING_INSTALLMENT: 0,
      OVERDUE_DEBT: 0,
      UNUSUAL_SPENDING: 0,
      PENDING_SYNC: 0,
    };

    let unreadCount = 0;
    for (const row of rows) {
      const count = Number(row.count);
      unreadCount += count;
      bySeverity[row.severity as NotificationSeverity] += count;
      byType[row.type as NotificationType] += count;
    }

    return { unreadCount, bySeverity, byType };
  }

  async markRead(input: {
    workspaceId: string;
    notificationId: string;
    readAt: Date;
  }): Promise<NotificationRecord | null> {
    const rows = await this.db
      .update(notifications)
      .set({ readAt: input.readAt, updatedAt: input.readAt })
      .where(
        and(
          eq(notifications.workspaceId, input.workspaceId),
          eq(notifications.id, input.notificationId),
        ),
      )
      .returning(NOTIFICATION_COLUMNS);

    return (rows[0] as NotificationRecord | undefined) ?? null;
  }

  async markAllRead(input: {
    workspaceId: string;
    readAt: Date;
    type?: NotificationType;
    severity?: NotificationSeverity;
  }): Promise<number> {
    const conditions = [
      eq(notifications.workspaceId, input.workspaceId),
      isNull(notifications.readAt),
    ];

    if (input.type) {
      conditions.push(eq(notifications.type, input.type));
    }

    if (input.severity) {
      conditions.push(eq(notifications.severity, input.severity));
    }

    const rows = await this.db
      .update(notifications)
      .set({ readAt: input.readAt, updatedAt: input.readAt })
      .where(and(...conditions))
      .returning({ id: notifications.id });

    return rows.length;
  }

  async getPendingSyncSummary(workspaceId: string): Promise<PendingSyncSummary> {
    const pendingRecurring = await this.db
      .select({ id: recurringExecutions.id })
      .from(recurringExecutions)
      .where(
        and(
          eq(recurringExecutions.workspaceId, workspaceId),
          eq(recurringExecutions.status, 'PENDING'),
        ),
      )
      .orderBy(asc(recurringExecutions.scheduledFor));

    const draftTransactions = await this.db
      .select({ id: transactions.id })
      .from(transactions)
      .where(and(eq(transactions.workspaceId, workspaceId), eq(transactions.status, 'DRAFT')))
      .orderBy(asc(transactions.occurredAt));

    const pendingRecurringCount = pendingRecurring.length;
    const draftTransactionsCount = draftTransactions.length;

    return {
      pendingRecurringCount,
      draftTransactionsCount,
      totalCount: pendingRecurringCount + draftTransactionsCount,
      firstRecurringExecutionId: pendingRecurring[0]?.id ?? null,
      firstDraftTransactionId: draftTransactions[0]?.id ?? null,
    };
  }

  async getExpenseObservations(input: {
    workspaceId: string;
    from: Date;
    to: Date;
  }): Promise<ExpenseObservation[]> {
    const rows = await this.db
      .select({
        transactionId: transactions.id,
        categoryId: transactions.categoryId,
        categoryName: categories.name,
        accountId: transactions.accountId,
        currency: transactions.currency,
        amount: transactions.amount,
        occurredAt: transactions.occurredAt,
        description: transactions.description,
      })
      .from(transactions)
      .innerJoin(categories, eq(categories.id, transactions.categoryId))
      .where(
        and(
          eq(transactions.workspaceId, input.workspaceId),
          eq(transactions.status, 'POSTED'),
          isNull(transactions.reversedAt),
          inArray(transactions.type, ['EXPENSE', 'CREDIT_CARD_PURCHASE']),
          isNotNull(transactions.categoryId),
          gte(transactions.occurredAt, input.from),
          lte(transactions.occurredAt, input.to),
        ),
      )
      .orderBy(desc(transactions.occurredAt));

    return rows.map((row) => ({
      transactionId: row.transactionId,
      categoryId: row.categoryId as string,
      categoryName: row.categoryName,
      accountId: row.accountId,
      currency: row.currency,
      amount: row.amount,
      occurredAt: row.occurredAt,
      description: row.description,
    }));
  }
}
