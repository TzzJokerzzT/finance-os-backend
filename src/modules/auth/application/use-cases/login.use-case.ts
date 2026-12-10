import { InvalidCredentialsError } from '../../domain/errors/auth.errors';
import type { PasswordHasher } from '../../domain/ports/password-hasher.port';
import type { UserRepository } from '../../domain/ports/user.repository';
import type { WorkspaceRepository } from '../../domain/ports/workspace.repository';
import { Email } from '../../domain/value-objects/email';
import type { AuthResult, LoginInput } from '../dto/auth.dto';
import type { SessionIssuer } from '../services/session-issuer';

const DECOY_PASSWORD = 'contrasena-senuelo-para-tiempos';

export class LoginUseCase {
  /** Hash señuelo para igualar el tiempo de respuesta cuando el correo no existe. */
  private decoyHash: Promise<string> | null = null;

  constructor(
    private readonly users: UserRepository,
    private readonly workspaces: WorkspaceRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessionIssuer: SessionIssuer,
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

    return {
      user: user.toPublic(),
      workspace: await this.workspaces.findPrimaryForUser(user.id),
      session,
    };
  }

  private getDecoyHash(): Promise<string> {
    this.decoyHash ??= this.hasher.hash(DECOY_PASSWORD);

    return this.decoyHash;
  }
}
