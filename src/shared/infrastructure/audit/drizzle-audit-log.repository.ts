import { Inject, Injectable } from '@nestjs/common';
import type {
  AuditLogRepository,
  RecordAccessDeniedInput,
  RecordAuditEventInput,
} from '../../application/ports/audit-log.port.js';
import { type Database, DRIZZLE } from '../database/database.module.js';
import { auditLogs } from '../database/schema/index.js';

const USER_AGENT_MAX_LENGTH = 256;

function sanitizeUserAgent(value: string | null): string | null {
  if (!value) {
    return null;
  }

  return value.replace(/[\r\n]+/g, ' ').slice(0, USER_AGENT_MAX_LENGTH);
}

@Injectable()
export class DrizzleAuditLogRepository implements AuditLogRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async recordAccessDenied(input: RecordAccessDeniedInput): Promise<void> {
    await this.recordEvent(input);
  }

  async recordEvent(input: RecordAuditEventInput): Promise<void> {
    await this.db.insert(auditLogs).values({
      actorUserId: input.actorUserId,
      workspaceId: input.workspaceId,
      action: input.action,
      resource: input.resource,
      reason: input.reason,
      ipAddress: input.ipAddress,
      userAgent: sanitizeUserAgent(input.userAgent),
    });
  }
}
