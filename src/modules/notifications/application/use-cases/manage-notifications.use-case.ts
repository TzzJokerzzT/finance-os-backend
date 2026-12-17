import { randomUUID } from 'node:crypto';
import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import {
  type NotificationSeverity,
  type NotificationType,
  type NotificationView,
  toNotificationView,
} from '../../domain/entities/notification.js';
import { NotificationNotFoundError } from '../../domain/errors/notification.errors.js';
import type {
  NotificationRepository,
  UnreadSummaryResult,
} from '../../domain/ports/notification.repository.js';

export interface ListNotificationsQueryInput {
  workspaceId: string;
  unreadOnly?: boolean;
  severity?: NotificationSeverity;
  type?: NotificationType;
  includeResolved?: boolean;
  limit?: number;
  offset?: number;
}

export interface CreateNotificationInput {
  workspaceId: string;
  actorUserId?: string | null;
  type: NotificationType;
  severity?: NotificationSeverity;
  title: string;
  message: string;
  referenceType?: string | null;
  referenceId?: string | null;
  dedupeKey?: string;
  metadata?: Record<string, unknown> | null;
}

export class ManageNotificationsUseCase {
  constructor(
    private readonly notifications: NotificationRepository,
    private readonly clock: Clock,
  ) {}

  async list(input: ListNotificationsQueryInput): Promise<{
    items: NotificationView[];
    total: number;
    unreadCount: number;
  }> {
    const result = await this.notifications.list({
      workspaceId: input.workspaceId,
      unreadOnly: input.unreadOnly,
      severity: input.severity,
      type: input.type,
      includeResolved: input.includeResolved ?? false,
      limit: input.limit ?? 50,
      offset: input.offset ?? 0,
    });

    return {
      items: result.items.map(toNotificationView),
      total: result.total,
      unreadCount: result.unreadCount,
    };
  }

  async getUnreadCount(workspaceId: string): Promise<UnreadSummaryResult> {
    return this.notifications.getUnreadSummary(workspaceId);
  }

  async create(input: CreateNotificationInput): Promise<NotificationView> {
    const now = this.clock.now();
    const dedupeKey = input.dedupeKey?.trim() || `manual:${randomUUID()}`;
    const result = await this.notifications.upsertAlert({
      workspaceId: input.workspaceId,
      userId: input.actorUserId ?? null,
      type: input.type,
      severity: input.severity ?? 'INFO',
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      dedupeKey,
      title: input.title,
      message: input.message,
      metadata: input.metadata ? JSON.stringify(input.metadata) : null,
      now,
    });

    return toNotificationView(result.record);
  }

  async markRead(input: {
    workspaceId: string;
    notificationId: string;
  }): Promise<NotificationView> {
    const updated = await this.notifications.markRead({
      workspaceId: input.workspaceId,
      notificationId: input.notificationId,
      readAt: this.clock.now(),
    });

    if (!updated) {
      throw new NotificationNotFoundError();
    }

    return toNotificationView(updated);
  }

  async markAllRead(input: {
    workspaceId: string;
    type?: NotificationType;
    severity?: NotificationSeverity;
  }): Promise<{ markedCount: number }> {
    const markedCount = await this.notifications.markAllRead({
      workspaceId: input.workspaceId,
      readAt: this.clock.now(),
      type: input.type,
      severity: input.severity,
    });

    return { markedCount };
  }
}
