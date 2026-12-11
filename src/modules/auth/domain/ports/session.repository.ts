import type { Session, SessionRevocationReason } from '../entities/session.js';

export interface SessionRepository {
  create(session: Session): Promise<void>;
  /** Devuelve la sesión sin filtrar por estado: el estado lo decide la entidad. */
  findByTokenHash(tokenHash: string): Promise<Session | null>;
  /** Persiste los campos mutables: revocación, linaje y último uso. */
  save(session: Session): Promise<void>;
  /** Revoca todas las sesiones activas de un usuario y devuelve cuántas cambió. */
  revokeAllForUser(userId: string, now: Date, reason: SessionRevocationReason): Promise<number>;
}

export const SESSION_REPOSITORY = Symbol('SESSION_REPOSITORY');
