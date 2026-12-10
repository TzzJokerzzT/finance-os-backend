import type { Session } from '../entities/session';

export interface SessionRepository {
  create(session: Session): Promise<void>;
  /** Solo devuelve sesiones no revocadas y no expiradas. */
  findActiveByTokenHash(tokenHash: string, now: Date): Promise<Session | null>;
  touch(id: string, now: Date): Promise<void>;
  revokeByTokenHash(tokenHash: string, now: Date): Promise<void>;
}

export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');
