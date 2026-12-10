import type { Clock } from '../../../../shared/application/ports/clock.port';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port';
import { Session } from '../../domain/entities/session';
import type { SessionRepository } from '../../domain/ports/session.repository';
import type { SessionTokenService } from '../../domain/ports/session-token.port';
import type { IssuedSession, SessionContext } from '../dto/auth.dto';

/**
 * Emisión de sesiones compartida por registro y login: genera el token, guarda solo su
 * hash y devuelve el vencimiento. Un único lugar donde vive esa regla.
 */
export class SessionIssuer {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly tokens: SessionTokenService,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly ttlMs: number,
  ) {}

  async issue(userId: string, context: SessionContext): Promise<IssuedSession> {
    const now = this.clock.now();
    const issued = this.tokens.issue();

    await this.sessions.create(
      Session.start({
        id: this.ids.generate(),
        userId,
        tokenHash: issued.hash,
        expiresAt: new Date(now.getTime() + this.ttlMs),
        now,
        userAgent: context.userAgent,
        ipAddress: context.ipAddress,
      }),
    );

    return { token: issued.token, expiresAt: new Date(now.getTime() + this.ttlMs) };
  }
}
