export const NOTIFICATION_TYPES = [
  'BUDGET_THRESHOLD',
  'UPCOMING_INSTALLMENT',
  'OVERDUE_DEBT',
  'UNUSUAL_SPENDING',
  'PENDING_SYNC',
] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const NOTIFICATION_SEVERITIES = ['INFO', 'WARNING', 'CRITICAL'] as const;
export type NotificationSeverity = (typeof NOTIFICATION_SEVERITIES)[number];

export interface NotificationRecord {
  id: string;
  workspaceId: string;
  userId: string | null;
  type: NotificationType;
  severity: NotificationSeverity;
  referenceType: string | null;
  referenceId: string | null;
  dedupeKey: string;
  title: string;
  message: string;
  metadata: string | null;
  readAt: Date | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationView {
  id: string;
  workspaceId: string;
  userId: string | null;
  type: NotificationType;
  severity: NotificationSeverity;
  referenceType: string | null;
  referenceId: string | null;
  dedupeKey: string;
  title: string;
  message: string;
  metadata: Record<string, unknown> | null;
  readAt: Date | null;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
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
    severity: record.severity,
    referenceType: record.referenceType,
    referenceId: record.referenceId,
    dedupeKey: record.dedupeKey,
    title: record.title,
    message: record.message,
    metadata,
    readAt: record.readAt,
    resolvedAt: record.resolvedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}
