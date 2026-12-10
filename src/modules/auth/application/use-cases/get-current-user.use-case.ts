import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import { InvalidSessionError, SessionReuseDetectedError } from '../../domain/errors/auth.errors.js';
import type { SessionRepository } from '../../domain/ports/session.repository.js';
import type { SessionTokenService } from '../../domain/ports/session-token.port.js';
import type { UserRepository } from '../../domain/ports/user.repository.js';
import type { WorkspaceRepository } from '../../domain/ports/workspace.repository.js';
import type { SessionIdentity } from '../dto/auth.dto.js';

export class GetCurrentUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly sessions: SessionRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly tokens: SessionTokenService,
    private readonly clock: Clock,
    private readonly rotationGraceMs: number,
  ) {}

  async execute(input: { token: string }): Promise<SessionIdentity> {
    const now = this.clock.now();
    const session = await this.sessions.findByTokenHash(this.tokens.hash(input.token));

    if (!session) {
      throw new InvalidSessionError();
    }

    if (!session.isActive(now)) {
      // Un token que llega después de haber sido reemplazado solo puede venir de una
      // copia: se revoca toda la familia. Dentro de la ventana de gracia se asume
      // carrera del propio navegador y no se castiga al usuario.
      if (session.isReuseAttempt(now, this.rotationGraceMs)) {
        await this.sessions.revokeAllForUser(session.userId, now, 'reuse');

        throw new SessionReuseDetectedError();
      }

      throw new InvalidSessionError();
    }

    const user = await this.users.findById(session.userId);

    if (!user) {
      throw new InvalidSessionError();
    }

    if (session.needsTouch(now)) {
      session.touch(now);
      await this.sessions.save(session);
    }

    return {
      user: user.toPublic(),
      workspace: await this.workspaces.findPrimaryForUser(user.id),
    };
  }
}
