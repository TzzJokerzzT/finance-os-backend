import type { Clock } from '../../../../shared/application/ports/clock.port';
import type { SessionRepository } from '../../domain/ports/session.repository';
import type { SessionTokenService } from '../../domain/ports/session-token.port';

export class LogoutUseCase {
  constructor(
    private readonly sessions: SessionRepository,
    private readonly tokens: SessionTokenService,
    private readonly clock: Clock,
  ) {}

  async execute(input: { token: string }): Promise<void> {
    await this.sessions.revokeByTokenHash(this.tokens.hash(input.token), this.clock.now());
  }
}
