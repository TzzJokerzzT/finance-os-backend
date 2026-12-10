import type { Clock } from '../../../../shared/application/ports/clock.port.js';
import type { IdGenerator } from '../../../../shared/application/ports/id-generator.port.js';
import { User } from '../../domain/entities/user.js';
import { Workspace } from '../../domain/entities/workspace.js';
import { EmailAlreadyTakenError } from '../../domain/errors/auth.errors.js';
import type { PasswordHasher } from '../../domain/ports/password-hasher.port.js';
import type { UserRepository } from '../../domain/ports/user.repository.js';
import { DisplayName } from '../../domain/value-objects/display-name.js';
import { Email } from '../../domain/value-objects/email.js';
import { PasswordPolicy } from '../../domain/value-objects/password-policy.js';
import type { AuthResult, RegisterUserInput } from '../dto/auth.dto.js';
import type { SessionIssuer } from '../services/session-issuer.js';

export class RegisterUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly ids: IdGenerator,
    private readonly clock: Clock,
    private readonly sessionIssuer: SessionIssuer,
  ) {}

  async execute(input: RegisterUserInput): Promise<AuthResult> {
    const email = Email.create(input.email);
    const displayName = DisplayName.create(input.displayName);
    PasswordPolicy.assert(input.password);

    if (await this.users.findByEmail(email)) {
      throw new EmailAlreadyTakenError();
    }

    const user = User.register({
      id: this.ids.generate(),
      email,
      displayName: displayName.value,
      passwordHash: await this.hasher.hash(input.password),
      createdAt: this.clock.now(),
    });

    const workspace = Workspace.createForOwner({
      id: this.ids.generate(),
      ownerDisplayName: displayName.value,
    });

    const created = await this.users.createOwnerAccount({ user, workspace });
    const session = await this.sessionIssuer.rotate(input.currentSessionToken, created.user.id, {
      userAgent: input.userAgent,
      ipAddress: input.ipAddress,
    });

    return {
      user: created.user.toPublic(),
      workspace: { id: created.workspace.id, name: created.workspace.name, role: 'OWNER' },
      session,
    };
  }
}
