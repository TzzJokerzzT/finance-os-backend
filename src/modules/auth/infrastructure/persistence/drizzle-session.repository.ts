import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import {
  type Database,
  DRIZZLE,
} from '../../../../shared/infrastructure/database/database.module.js';
import { sessions } from '../../../../shared/infrastructure/database/schema/index.js';
import { Session, type SessionRevocationReason } from '../../domain/entities/session.js';
import type { SessionRepository } from '../../domain/ports/session.repository.js';

const SESSION_COLUMNS = {
  id: sessions.id,
  userId: sessions.userId,
  tokenHash: sessions.tokenHash,
  expiresAt: sessions.expiresAt,
  lastUsedAt: sessions.lastUsedAt,
  createdAt: sessions.createdAt,
  revokedAt: sessions.revokedAt,
  revokedReason: sessions.revokedReason,
  rotatedAt: sessions.rotatedAt,
  rotatedToId: sessions.rotatedToId,
  userAgent: sessions.userAgent,
  ipAddress: sessions.ipAddress,
};

@Injectable()
export class DrizzleSessionRepository implements SessionRepository {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async create(session: Session): Promise<void> {
    await this.db.insert(sessions).values({
      id: session.id,
      userId: session.userId,
      tokenHash: session.tokenHash,
      expiresAt: session.expiresAt,
      lastUsedAt: session.lastUsedAt,
      createdAt: session.createdAt,
      revokedAt: session.revokedAt,
      revokedReason: session.revokedReason,
      rotatedAt: session.rotatedAt,
      rotatedToId: session.rotatedToId,
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
    });
  }

  async findByTokenHash(tokenHash: string): Promise<Session | null> {
    const rows = await this.db
      .select(SESSION_COLUMNS)
      .from(sessions)
      .where(eq(sessions.tokenHash, tokenHash))
      .limit(1);

    const row = rows[0];

    return row
      ? Session.fromPersistence({
          ...row,
          revokedReason: row.revokedReason as SessionRevocationReason | null,
        })
      : null;
  }

  async save(session: Session): Promise<void> {
    await this.db
      .update(sessions)
      .set({
        expiresAt: session.expiresAt,
        revokedAt: session.revokedAt,
        revokedReason: session.revokedReason,
        rotatedAt: session.rotatedAt,
        rotatedToId: session.rotatedToId,
        lastUsedAt: session.lastUsedAt,
      })
      .where(eq(sessions.id, session.id));
  }

  async revokeAllForUser(
    userId: string,
    now: Date,
    reason: SessionRevocationReason,
  ): Promise<number> {
    const revoked = await this.db
      .update(sessions)
      .set({ revokedAt: now, revokedReason: reason })
      .where(and(eq(sessions.userId, userId), isNull(sessions.revokedAt)))
      .returning({ id: sessions.id });

    return revoked.length;
  }
}
