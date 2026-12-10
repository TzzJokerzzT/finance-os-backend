import { Inject, Injectable } from '@nestjs/common';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { type Database, DRIZZLE } from '../../../../shared/infrastructure/database/database.module';
import { sessions } from '../../../../shared/infrastructure/database/schema';
import { Session } from '../../domain/entities/session';
import type { SessionRepository } from '../../domain/ports/session.repository';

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
      revokedAt: session.revokedAt,
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
    });
  }

  async findActiveByTokenHash(tokenHash: string, now: Date): Promise<Session | null> {
    const rows = await this.db
      .select({
        id: sessions.id,
        userId: sessions.userId,
        tokenHash: sessions.tokenHash,
        expiresAt: sessions.expiresAt,
        lastUsedAt: sessions.lastUsedAt,
        revokedAt: sessions.revokedAt,
        userAgent: sessions.userAgent,
        ipAddress: sessions.ipAddress,
      })
      .from(sessions)
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now),
        ),
      )
      .limit(1);

    const row = rows[0];

    return row ? Session.fromPersistence(row) : null;
  }

  async touch(id: string, now: Date): Promise<void> {
    await this.db.update(sessions).set({ lastUsedAt: now }).where(eq(sessions.id, id));
  }

  async revokeByTokenHash(tokenHash: string, now: Date): Promise<void> {
    await this.db
      .update(sessions)
      .set({ revokedAt: now })
      .where(and(eq(sessions.tokenHash, tokenHash), isNull(sessions.revokedAt)));
  }
}
