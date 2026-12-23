import type { ObjectStoragePort } from '../../../../shared/application/ports/object-storage.port.js';
import { InvalidCredentialsError } from '../../domain/errors/auth.errors.js';
import type { PasswordHasher } from '../../domain/ports/password-hasher.port.js';
import type { UserRepository } from '../../domain/ports/user.repository.js';
import type { WorkspaceRepository } from '../../domain/ports/workspace.repository.js';
import { Email } from '../../domain/value-objects/email.js';
import type { AuthResult, LoginInput } from '../dto/auth.dto.js';
import type { SessionIssuer } from '../services/session-issuer.js';

const DECOY_PASSWORD = 'contrasena-senuelo-para-tiempos';

export class LoginUseCase {
  /** Hash señuelo para igualar el tiempo de respuesta cuando el correo no existe. */
  private decoyHash: Promise<string> | null = null;

  constructor(
    private readonly users: UserRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessionIssuer: SessionIssuer,
    private readonly storage?: ObjectStoragePort,
    private readonly mediaDownloadTtlSeconds = 600,
  ) {}

  async execute(input: LoginInput): Promise<AuthResult> {
    // Un correo con formato inválido se trata como credencial inválida, nunca como un
    // error de validación distinto: no se puede distinguir de una cuenta inexistente.
    const email = Email.parse(input.email);
    const user = email ? await this.users.findByEmail(email) : null;
    const passwordHash = user?.passwordHash ?? (await this.getDecoyHash());
    const matches = await this.hasher.verify(input.password, passwordHash);

    if (!user || !matches) {
      throw new InvalidCredentialsError();
    }

    const session = await this.sessionIssuer.rotate(input.currentSessionToken, user.id, {
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
    });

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
      session,
    };
  }

  private getDecoyHash(): Promise<string> {
    this.decoyHash ??= this.hasher.hash(DECOY_PASSWORD);

    return this.decoyHash;
  }
}
