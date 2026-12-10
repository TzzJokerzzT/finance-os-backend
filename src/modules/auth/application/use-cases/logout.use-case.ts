import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { SessionRepository } from '../../domain/ports/session.repository.js';
import type { SessionTokenService } from '../../domain/ports/session-token.port.js';

export class LogoutUseCase {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly tokens: SessionTokenService,
    private readonly clock: Clock,
  ) {}

  async execute(input: { token: string }): Promise<void> {
    const now = this.clock.now();
    const session = await this.sessions.findByTokenHash(this.tokens.hash(input.token));

    if (!session?.isActive(now)) {
      return;
    }

    // Motivo `logout`: una salida normal nunca debe confundirse con un token robado.
    session.revoke(now, 'logout');
    await this.sessions.save(session);
  }
}
