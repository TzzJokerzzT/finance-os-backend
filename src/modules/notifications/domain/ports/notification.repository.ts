import type { ExpenseObservation } from '../../../analytics/domain/services/spending-stats.service.js';
import type {
  NotificationRecord,
  NotificationSeverity,
  NotificationType,
} from '../entities/notification.js';

export type UpsertAlertAction = 'created' | 'updated' | 'reactivated' | 'unchanged';

export interface UpsertAlertInput {
  workspaceId: string;
  userId?: string | null;
  type: NotificationType;
  severity: NotificationSeverity;
  referenceType?: string | null;
  referenceId?: string | null;
  dedupeKey: string;
  title: string;
  message: string;
  metadata?: string | null;
  now: Date;
}

export interface UpsertAlertResult {
  record: NotificationRecord;
  action: UpsertAlertAction;
}

export interface ListNotificationsInput {
  workspaceId: string;
  unreadOnly?: boolean;
  severity?: NotificationSeverity;
  type?: NotificationType;
  includeResolved?: boolean;
  limit: number;
  offset: number;
}

export interface ListNotificationsResult {
  items: NotificationRecord[];
  total: number;
  unreadCount: number;
}

export interface UnreadSummaryResult {
  unreadCount: number;
  bySeverity: Record<NotificationSeverity, number>;
  byType: Record<NotificationType, number>;
}

export interface PendingSyncSummary {
  pendingRecurringCount: number;
  draftTransactionsCount: number;
  totalCount: number;
  firstRecurringExecutionId: string | null;
  firstDraftTransactionId: string | null;
}

export const NOTIFICATION_REPOSITORY = Symbol('NOTIFICATION_REPOSITORY');

export interface NotificationRepository {
  upsertAlert(input: UpsertAlertInput): Promise<UpsertAlertResult>;

  resolveInactiveByType(input: {
    workspaceId: string;
    type: NotificationType;
    activeDedupeKeys: readonly string[];
    resolvedAt: Date;
  }): Promise<number>;

  list(input: ListNotificationsInput): Promise<ListNotificationsResult>;

  getUnreadSummary(workspaceId: string): Promise<UnreadSummaryResult>;

  markRead(input: {
    workspaceId: string;
    notificationId: string;
    readAt: Date;
  }): Promise<NotificationRecord | null>;

  markAllRead(input: {
    workspaceId: string;
    readAt: Date;
    type?: NotificationType;
    severity?: NotificationSeverity;
  }): Promise<number>;

  getPendingSyncSummary(workspaceId: string): Promise<PendingSyncSummary>;

  getExpenseObservations(input: {
    workspaceId: string;
    from: Date;
    to: Date;
  }): Promise<ExpenseObservation[]>;
}
