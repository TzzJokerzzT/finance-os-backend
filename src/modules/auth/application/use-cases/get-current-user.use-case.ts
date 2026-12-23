import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { ObjectStoragePort } from '../../../../shared/application/ports/object-storage.port.js';
import {
  InvalidSessionError,
  SessionExpiredError,
  SessionReuseDetectedError,
} from '../../domain/errors/auth.errors.js';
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
    private readonly idleTimeoutMs: number,
    private readonly maxLifetimeMs?: number,
    private readonly storage?: ObjectStoragePort,
    private readonly mediaDownloadTtlSeconds = 600,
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

      // Expiración por inactividad (sin revocación previa): no rota cookie ni revoca familia.
      if (session.isExpired(now)) {
        throw new SessionExpiredError();
      }

      throw new InvalidSessionError();
    }

    const user = await this.users.findById(session.userId);

    if (!user) {
      throw new InvalidSessionError();
    }

    // Extiende la ventana deslizante de inactividad en cada petición autenticada válida.
    session.extend(now, this.idleTimeoutMs, this.maxLifetimeMs);
    await this.sessions.save(session);

    let avatarUrl: string | null = null;
    if (user.avatarKey && this.storage?.isConfigured()) {
      const signed = await this.storage.getPresignedDownloadUrl({
        key: user.avatarKey,
        filename: 'avatar.webp',
        contentType: 'image/webp',
        disposition: 'inline',
        expiresInSeconds: this.mediaDownloadTtlSeconds,
      });
      avatarUrl = signed.url;
    }

    return {
      user: user.toPublic(avatarUrl),
      workspace: await this.workspaces.findPrimaryForUser(user.id),
      expiresAt: session.expiresAt.toISOString(),
      idleTimeoutSeconds: Math.floor(this.idleTimeoutMs / 1000),
    };
  }
}
