import { describe, expect, it } from 'vitest';
import { SessionIssuer } from '../../src/modules/auth/application/services/session-issuer';
import { LoginUseCase } from '../../src/modules/auth/application/use-cases/login.use-case';
import { RegisterUserUseCase } from '../../src/modules/auth/application/use-cases/register-user.use-case';
import type { Session } from '../../src/modules/auth/domain/entities/session';
import type { User } from '../../src/modules/auth/domain/entities/user';
import type { Workspace } from '../../src/modules/auth/domain/entities/workspace';
import {
  EmailAlreadyTakenError,
  InvalidCredentialsError,
  WeakPasswordError,
} from '../../src/modules/auth/domain/errors/auth.errors';
import type { PasswordHasher } from '../../src/modules/auth/domain/ports/password-hasher.port';
import type { SessionRepository } from '../../src/modules/auth/domain/ports/session.repository';
import type { SessionTokenService } from '../../src/modules/auth/domain/ports/session-token.port';
import type {
  CreatedOwnerAccount,
  UserRepository,
} from '../../src/modules/auth/domain/ports/user.repository';
import type { WorkspaceRepository } from '../../src/modules/auth/domain/ports/workspace.repository';
import type { Email } from '../../src/modules/auth/domain/value-objects/email';
import type { Clock } from '../../src/shared/application/ports/clock.port';
import type { IdGenerator } from '../../src/shared/application/ports/id-generator.port';

// Dobles en memoria: los casos de uso se prueban sin NestJS, sin PostgreSQL y sin HTTP.

class InMemoryUserRepository implements UserRepository {
  readonly users: User[] = [];

  async findByEmail(email: Email): Promise<User | null> {
    return this.users.find((user) => user.email.equals(email)) ?? null;
  }

  async findById(id: string): Promise<User | null> {
    return this.users.find((user) => user.id === id) ?? null;
  }

  async createOwnerAccount(input: {
    user: User;
    workspace: Workspace;
  }): Promise<CreatedOwnerAccount> {
    if (await this.findByEmail(input.user.email)) {
      throw new EmailAlreadyTakenError();
    }

    this.users.push(input.user);

    return { user: input.user, workspace: input.workspace };
  }
}

class InMemorySessionRepository implements SessionRepository {
  readonly sessions: Session[] = [];

  async create(session: Session): Promise<void> {
    this.sessions.push(session);
  }

  async findActiveByTokenHash(tokenHash: string, now: Date): Promise<Session | null> {
    return (
      this.sessions.find((session) => session.tokenHash === tokenHash && session.isActive(now)) ??
      null
    );
  }

  async touch(): Promise<void> {}

  async revokeByTokenHash(tokenHash: string, now: Date): Promise<void> {
    for (const session of this.sessions) {
      if (session.tokenHash === tokenHash) {
        session.revoke(now);
      }
    }
  }
}

class InMemoryWorkspaceRepository implements WorkspaceRepository {
  async findPrimaryForUser(userId: string) {
    return { id: `ws-${userId}`, name: 'Espacio', role: 'OWNER' as const };
  }
}

const hasher: PasswordHasher = {
  hash: async (plain) => `hash:${plain}`,
  verify: async (plain, hash) => hash === `hash:${plain}`,
};

class SequentialTokens implements SessionTokenService {
  private counter = 0;

  issue() {
    this.counter += 1;

    return { token: `token-${this.counter}`, hash: `hash-token-${this.counter}` };
  }

  hash(token: string): string {
    return `hash-${token}`;
  }
}

const clock: Clock = { now: () => new Date('2026-01-01T00:00:00.000Z') };

class SequentialIds implements IdGenerator {
  private counter = 0;

  generate(): string {
    this.counter += 1;

    return `id-${this.counter}`;
  }
}

function build() {
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository();
  const tokens = new SequentialTokens();
  const ids = new SequentialIds();
  const issuer = new SessionIssuer(sessions, tokens, ids, clock, 60_000);

  return {
    users,
    sessions,
    registerUser: new RegisterUserUseCase(users, hasher, ids, clock, issuer),
    login: new LoginUseCase(users, new InMemoryWorkspaceRepository(), hasher, issuer),
  };
}

const REGISTRATION = {
  email: 'Ana@Example.com',
  password: 'clave-segura-123',
  displayName: 'Ana Pérez',
  userAgent: null,
  ipAddress: null,
};

describe('RegisterUserUseCase', () => {
  it('crea la cuenta, su espacio y una sesión', async () => {
    const { users, sessions, registerUser } = build();

    const result = await registerUser.execute(REGISTRATION);

    expect(result.user.email).toBe('ana@example.com');
    expect(result.workspace).toMatchObject({ role: 'OWNER' });
    expect(result.session.expiresAt).toEqual(new Date('2026-01-01T00:01:00.000Z'));
    expect(users.users).toHaveLength(1);
    expect(sessions.sessions).toHaveLength(1);
    // Lo que se persiste es el hash, nunca el token ni la contraseña.
    expect(sessions.sessions[0]?.tokenHash).toBe('hash-token-1');
    expect(users.users[0]?.passwordHash).toBe('hash:clave-segura-123');
  });

  it('rechaza un correo ya registrado', async () => {
    const { registerUser, users } = build();
    await registerUser.execute(REGISTRATION);

    await expect(
      registerUser.execute({ ...REGISTRATION, email: 'ANA@EXAMPLE.COM' }),
    ).rejects.toBeInstanceOf(EmailAlreadyTakenError);
    expect(users.users).toHaveLength(1);
  });

  it('rechaza una contraseña que no cumple la política', async () => {
    const { registerUser, users } = build();

    await expect(
      registerUser.execute({ ...REGISTRATION, password: 'corta' }),
    ).rejects.toBeInstanceOf(WeakPasswordError);
    expect(users.users).toHaveLength(0);
  });
});

describe('LoginUseCase', () => {
  it('autentica con la contraseña correcta y emite una sesión nueva', async () => {
    const { registerUser, login, sessions } = build();
    await registerUser.execute(REGISTRATION);

    const result = await login.execute({
      email: 'ana@example.com',
      password: REGISTRATION.password,
      userAgent: null,
      ipAddress: null,
    });

    expect(result.session.token).toBe('token-2');
    expect(sessions.sessions).toHaveLength(2);
  });

  it('rechaza la contraseña incorrecta y no abre sesión', async () => {
    const { registerUser, login, sessions } = build();
    await registerUser.execute(REGISTRATION);

    await expect(
      login.execute({
        email: 'ana@example.com',
        password: 'otra-clave-123',
        userAgent: null,
        ipAddress: null,
      }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(sessions.sessions).toHaveLength(1);
  });

  it('responde igual para un correo inexistente o con formato inválido', async () => {
    const { registerUser, login } = build();
    await registerUser.execute(REGISTRATION);

    const unknown = login.execute({
      email: 'nadie@example.com',
      password: REGISTRATION.password,
      userAgent: null,
      ipAddress: null,
    });
    const malformed = login.execute({
      email: 'no-es-un-correo',
      password: REGISTRATION.password,
      userAgent: null,
      ipAddress: null,
    });

    // Mismo error de dominio: la capa HTTP no puede distinguirlos.
    await expect(unknown).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(malformed).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
});
