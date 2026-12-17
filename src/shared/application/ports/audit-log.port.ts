export type AccessDeniedReason =
  | 'WORKSPACE_FORBIDDEN'
  | 'INSUFFICIENT_ROLE'
  | 'NO_WORKSPACE_MEMBERSHIP';

export interface RecordAccessDeniedInput {
  actorUserId: string | null;
  /**
   * Solo se persiste cuando existe membresía verificada en ese espacio (p. ej. rol
   * insuficiente). Para accesos cruzados o espacios inexistentes debe ser `null`.
   */
  workspaceId: string | null;
  action: string;
  resource: string;
  reason: AccessDeniedReason;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface RecordAuditEventInput {
  actorUserId: string | null;
  workspaceId: string | null;
  action: string;
  resource: string;
  reason: string;
  ipAddress: string | null;
  userAgent: string | null;
}

export interface AuditLogRepository {
  recordAccessDenied(input: RecordAccessDeniedInput): Promise<void>;
  recordEvent(input: RecordAuditEventInput): Promise<void>;
}

export const AUDIT_LOG_REPOSITORY = Symbol('AUDIT_LOG_REPOSITORY');
