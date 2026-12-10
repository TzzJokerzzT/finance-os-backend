import { ConflictException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import bcrypt from 'bcrypt';
import { eq } from 'drizzle-orm';
import { AppConfig } from '../../config/app-config';
import { type Database, DRIZZLE } from '../../database/database.module';
import { isUniqueViolation } from '../../database/errors';
import { users, workspaceMembers, workspaces } from '../../database/schema';
import type { LoginInput, RegisterInput } from './auth.schemas';
import type { AuthOutcome, PublicUser, SessionMeta, WorkspaceSummary } from './auth.types';
import { SessionService } from './session.service';

interface StoredUser extends PublicUser {
  passwordHash: string;
}

function emailTaken(): ConflictException {
  return new ConflictException({
    error: 'EMAIL_TAKEN',
    message: 'Ya existe una cuenta con este correo.',
  });
}

/** Un único mensaje para correo inexistente y contraseña errónea: no se enumeran cuentas. */
function invalidCredentials(): UnauthorizedException {
  return new UnauthorizedException({
    error: 'INVALID_CREDENTIALS',
    message: 'Correo o contraseña incorrectos.',
  });
}

@Injectable()
export class AuthService {
  /** Hash señuelo para igualar el tiempo de respuesta cuando el correo no existe. */
  private dummyHash: Promise<string> | null = null;

  constructor(
    @Inject(DRIZZLE) private readonly db: Database,
    @Inject(AppConfig) private readonly config: AppConfig,
    @Inject(SessionService) private readonly sessions: SessionService,
  ) {}

  async register(input: RegisterInput, meta: SessionMeta): Promise<AuthOutcome> {
    if (await this.findByEmail(input.email)) {
      throw emailTaken();
    }

    const passwordHash = await bcrypt.hash(input.password, this.config.bcryptCost);

    let account: { user: PublicUser; workspace: WorkspaceSummary };

    try {
      account = await this.db.transaction(async (tx) => {
        const createdUsers = await tx
          .insert(users)
          .values({
            email: input.email,
            passwordHash,
            displayName: input.displayName,
          })
          .returning({
            id: users.id,
            email: users.email,
            displayName: users.displayName,
            createdAt: users.createdAt,
          });

        const user = createdUsers[0] as PublicUser;

        const createdWorkspaces = await tx
          .insert(workspaces)
          .values({ name: `Espacio de ${input.displayName}` })
          .returning({ id: workspaces.id, name: workspaces.name });

        const workspace = createdWorkspaces[0] as { id: string; name: string };

        await tx
          .insert(workspaceMembers)
          .values({ workspaceId: workspace.id, userId: user.id, role: 'OWNER' });

        return { user, workspace: { ...workspace, role: 'OWNER' as const } };
      });
    } catch (error) {
      // La comprobación previa no es atómica: el índice único es la garantía real.
      if (isUniqueViolation(error)) {
        throw emailTaken();
      }

      throw error;
    }

    const session = await this.sessions.create(account.user.id, meta);

    return { user: account.user, workspace: account.workspace, session };
  }

  async login(input: LoginInput, meta: SessionMeta): Promise<AuthOutcome> {
    const found = await this.findByEmail(input.email);
    const passwordHash = found?.passwordHash ?? (await this.getDummyHash());
    const matches = await bcrypt.compare(input.password, passwordHash);

    if (!found || !matches) {
      throw invalidCredentials();
    }

    const session = await this.sessions.create(found.id, meta);

    return {
      user: {
        id: found.id,
        email: found.email,
        displayName: found.displayName,
        createdAt: found.createdAt,
      },
      workspace: await this.sessions.findPrimaryWorkspace(found.id),
      session,
    };
  }

  async logout(token: string): Promise<void> {
    await this.sessions.revoke(token);
  }

  private async findByEmail(email: string): Promise<StoredUser | null> {
    const rows = await this.db
      .select({
        id: users.id,
        email: users.email,
        displayName: users.displayName,
        createdAt: users.createdAt,
        passwordHash: users.passwordHash,
      })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    return rows[0] ?? null;
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= bcrypt.hash('contrasena-senuelo-para-tiempos', this.config.bcryptCost);

    return this.dummyHash;
  }
}
