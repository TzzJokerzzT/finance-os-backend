import { createHash, randomBytes } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { AppConfig } from '../../config/app-config';
import { type Database, DRIZZLE } from '../../database/database.module';
import { sessions, users, workspaceMembers, workspaces } from '../../database/schema';
import type { AuthenticatedUser, IssuedSession, SessionMeta, WorkspaceSummary } from './auth.types';

/** Se refresca `last_used_at` como máximo una vez por hora para no escribir en cada request. */
const LAST_USED_REFRESH_MS = 60 * 60 * 1000;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Sesiones de servidor: el cliente solo recibe un token aleatorio opaco y la base
 * guarda su SHA-256, de modo que una filtración de la tabla no entrega sesiones válidas.
 */
@Injectable()
export class SessionService {
  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  async create(userId: string, meta: SessionMeta): Promise<IssuedSession> {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.config.sessionTtlMs);

    await this.db.insert(sessions).values({
      userId,
      tokenHash: hashToken(token),
      expiresAt,
      userAgent: meta.userAgent ?? null,
      ipAddress: meta.ipAddress ?? null,
    });

    return { token, expiresAt };
  }

  /** Devuelve la identidad de la sesión o `null` si no existe, expiró o fue revocada. */
  async resolve(token: string): Promise<AuthenticatedUser | null> {
    const now = new Date();

    const rows = await this.db
      .select({
        sessionId: sessions.id,
        lastUsedAt: sessions.lastUsedAt,
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        createdAt: users.createdAt,
      })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(
        and(
          eq(sessions.tokenHash, hashToken(token)),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1);

    const row = rows[0];

    if (!row) {
      return null;
    }

    if (now.getTime() - row.lastUsedAt.getTime() > LAST_USED_REFRESH_MS) {
      await this.db.update(sessions).set({ lastUsedAt: now }).where(eq(sessions.id, row.sessionId));
    }

    return {
      sessionId: row.sessionId,
      id: row.id,
      email: row.email,
      displayName: row.displayName,
      createdAt: row.createdAt,
      workspace: await this.findPrimaryWorkspace(row.id),
    };
  }

  async revoke(token: string): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: new Date() })
      .where(and(eq(sessions.tokenHash, hashToken(token)), isNull(sessions.revokedAt)));
  }

  async findPrimaryWorkspace(userId: string): Promise<WorkspaceSummary | null> {
    const rows = await this.db
      .select({ id: workspaces.id, name: workspaces.name, role: workspaceMembers.role })
      .from(workspaceMembers)
      .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
      .where(eq(workspaceMembers.userId, userId))
      .orderBy(workspaceMembers.createdAt)
      .limit(1);

    const row = rows[0];

    return row ? { id: row.id, name: row.name, role: row.role } : null;
  }
}
