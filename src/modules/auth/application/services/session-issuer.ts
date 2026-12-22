import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import { Session } from '../../domain/entities/session.js';
import type { SessionRepository } from '../../domain/ports/session.repository.js';
import type { SessionTokenService } from '../../domain/ports/session-token.port.js';
import type { IssuedSession, SessionContext } from '../dto/auth.dto.js';

/**
 * Emisión y rotación de sesiones. Un único lugar donde viven las dos reglas: qué se
 * guarda (solo el hash) y qué pasa con la sesión anterior al emitir una nueva.
 */
export class SessionIssuer {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly tokens: SessionTokenService,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly idleTimeoutMs: number,
    private readonly maxLifetimeMs?: number,
  ) {}

  /** Emite una sesión nueva sin tocar otras. */
  issue(userId: string, context: SessionContext): Promise<IssuedSession> {
    return this.rotate(null, userId, context);
  }

  /**
   * Emite una sesión nueva y, si el cliente traía una válida, la revoca enlazándola con
   * la nueva. El token anterior deja de autenticar de inmediato: es la rotación.
   */
  async rotate(
    previousToken: string | null,
    userId: string,
    context: SessionContext,
  ): Promise<IssuedSession> {
    const now = this.clock.now();
    const issued = this.tokens.issue();
    const sessionId = this.ids.generate();
    const effectiveTtlMs =
      this.maxLifetimeMs !== undefined
        ? Math.min(this.idleTimeoutMs, this.maxLifetimeMs)
        : this.idleTimeoutMs;
    const expiresAt = new Date(now.getTime() + effectiveTtlMs);

    await this.sessions.create(
      Session.start({
        id: sessionId,
        userId,
        tokenHash: issued.hash,
        expiresAt,
        now,
        userAgent: context.userAgent,
        ipAddress: context.ipAddress,
      }),
    );

    if (previousToken) {
      const previous = await this.sessions.findByTokenHash(this.tokens.hash(previousToken));

      // Solo se rota una sesión viva del mismo usuario: una cookie vieja o de otra
      // cuenta no debe tocar nada, y el logout ya la habría revocado.
      if (previous?.isActive(now) && previous.userId === userId) {
        previous.markRotated(now, sessionId);
        await this.sessions.save(previous);
      }
    }

    return { token: issued.token, expiresAt };
  }
}
