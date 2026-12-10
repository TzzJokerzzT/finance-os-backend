import type { Clock } from '../../../../shared/application/ports/clock.port';
import { InvalidSessionError } from '../../domain/errors/auth.errors';
import type { SessionRepository } from '../../domain/ports/session.repository';
import type { SessionTokenService } from '../../domain/ports/session-token.port';
import type { UserRepository } from '../../domain/ports/user.repository';
import type { WorkspaceRepository } from '../../domain/ports/workspace.repository';
import type { SessionIdentity } from '../dto/auth.dto';

export class GetCurrentUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly tokens: SessionTokenService,
    private readonly clock: Clock,
  ) {}

  async execute(input: { token: string }): Promise<SessionIdentity> {
    const now = this.clock.now();
    const session = await this.sessions.findActiveByTokenHash(this.tokens.hash(input.token), now);

    if (!session) {
      throw new InvalidSessionError();
    }

    const user = await this.users.findById(session.userId);

    if (!user) {
      throw new InvalidSessionError();
    }

    if (session.needsTouch(now)) {
      await this.sessions.touch(session.id, now);
    }

    return {
      user: user.toPublic(),
      workspace: await this.workspaces.findPrimaryForUser(user.id),
    };
  }
}
