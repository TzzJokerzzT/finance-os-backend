import { describe, expect, it } from 'vitest';
import { SessionIssuer } from '../../src/modules/auth/application/services/session-issuer.js';
import { GetCurrentUserUseCase } from '../../src/modules/auth/application/use-cases/get-current-user.use-case.js';
import { LoginUseCase } from '../../src/modules/auth/application/use-cases/login.use-case.js';
import { LogoutUseCase } from '../../src/modules/auth/application/use-cases/logout.use-case.js';
import { RegisterUserUseCase } from '../../src/modules/auth/application/use-cases/register-user.use-case.js';
import type {
  Session,
  SessionRevocationReason,
} from '../../src/modules/auth/domain/entities/session.js';
import type { User } from '../../src/modules/auth/domain/entities/user.js';
import type { Workspace } from '../../src/modules/auth/domain/entities/workspace.js';
import {
  EmailAlreadyTakenError,
  InvalidCredentialsError,
  InvalidSessionError,
  SessionExpiredError,
  SessionReuseDetectedError,
  WeakPasswordError,
} from '../../src/modules/auth/domain/errors/auth.errors.js';
import type { PasswordHasher } from '../../src/modules/auth/domain/ports/password-hasher.port.js';
import type { SessionRepository } from '../../src/modules/auth/domain/ports/session.repository.js';
import type { SessionTokenService } from '../../src/modules/auth/domain/ports/session-token.port.js';
import type {
  CreatedOwnerAccount,
  UserRepository,
} from '../../src/modules/auth/domain/ports/user.repository.js';
import type { WorkspaceRepository } from '../../src/modules/auth/domain/ports/workspace.repository.js';
import type { Email } from '../../src/modules/auth/domain/value-objects/email.js';
import type { Clock } from '../../src/shared/application/ports/clock.port.js';
import type { IdGenerator } from '../../src/shared/application/ports/id-generator.port.js';

// Dobles en memoria: los casos de uso se prueban sin NestJS, sin PostgreSQL y sin HTTP.

const START = new Date('2026-01-01T00:00:00.000Z');
const GRACE_MS = 60_000;

class MutableClock implements Clock {
  private current = new Date(START);

  now(): Date {
    return new Date(this.current);
  }

  advance(milliseconds: number): void {
    this.current = new Date(this.current.getTime() + milliseconds);
  }
}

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

  async findByTokenHash(tokenHash: string): Promise<Session | null> {
    return this.sessions.find((session) => session.tokenHash === tokenHash) ?? null;
  }

  async save(session: Session): Promise<void> {
    const index = this.sessions.findIndex((candidate) => candidate.id === session.id);

    if (index >= 0) {
      this.sessions[index] = session;
    }
  }

  async revokeAllForUser(
    userId: string,
    now: Date,
    reason: SessionRevocationReason,
  ): Promise<number> {
    let revoked = 0;

    for (const session of this.sessions) {
      if (session.userId === userId && session.isActive(now)) {
        session.revoke(now, reason);
        revoked += 1;
      }
    }

    return revoked;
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

class SequentialIds implements IdGenerator {
  private counter = 0;

  generate(): string {
    this.counter += 1;

    return `id-${this.counter}`;
  }
}

const IDLE_MS = 30 * 60 * 1000;
const MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000;

function build(graceMs = GRACE_MS, idleMs = IDLE_MS) {
  const users = new InMemoryUserRepository();
  const sessions = new InMemorySessionRepository();
  const tokens = new SequentialTokens();
  const ids = new SequentialIds();
  const clock = new MutableClock();
  const issuer = new SessionIssuer(sessions, tokens, ids, clock, idleMs, MAX_TTL_MS);
  const workspaces = new InMemoryWorkspaceRepository();

  return {
    users,
    sessions,
    clock,
    registerUser: new RegisterUserUseCase(users, hasher, ids, clock, issuer),
    login: new LoginUseCase(users, workspaces, hasher, issuer),
    logout: new LogoutUseCase(sessions, tokens, clock),
    getCurrentUser: new GetCurrentUserUseCase(
      users,
      sessions,
      workspaces,
      tokens,
      clock,
      graceMs,
      idleMs,
      MAX_TTL_MS,
    ),
  };
}

const REGISTRATION = {
  email: 'Ana@Example.com',
  password: 'clave-segura-123',
  displayName: 'Ana Pérez',
  userAgent: null,
  ipAddress: null,
  currentSessionToken: null,
};

const CREDENTIALS = {
  email: 'ana@example.com',
  password: REGISTRATION.password,
  userAgent: null,
  ipAddress: null,
};

/** Registra y devuelve el primer token emitido (`token-1`). */
async function registerFirst(context: ReturnType<typeof build>): Promise<{ token: string }> {
  const result = await context.registerUser.execute(REGISTRATION);

  return { token: result.session.token };
}

describe('RegisterUserUseCase', () => {
  it('crea la cuenta, su espacio y una sesión', async () => {
    const { users, sessions, registerUser } = build();

    const result = await registerUser.execute(REGISTRATION);

    expect(result.user.email).toBe('ana@example.com');
    expect(result.workspace).toMatchObject({ role: 'OWNER' });
    expect(result.session.expiresAt).toEqual(new Date('2026-01-01T00:30:00.000Z'));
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

    const result = await login.execute({ ...CREDENTIALS, currentSessionToken: null });

    expect(result.session.token).toBe('token-2');
    expect(sessions.sessions).toHaveLength(2);
  });

  it('rechaza la contraseña incorrecta y no abre sesión', async () => {
    const { registerUser, login, sessions } = build();
    await registerUser.execute(REGISTRATION);

    await expect(
      login.execute({ ...CREDENTIALS, password: 'otra-clave-123', currentSessionToken: null }),
    ).rejects.toBeInstanceOf(InvalidCredentialsError);
    expect(sessions.sessions).toHaveLength(1);
  });

  it('responde igual para un correo inexistente o con formato inválido', async () => {
    const { registerUser, login } = build();
    await registerUser.execute(REGISTRATION);

    const unknown = login.execute({
      ...CREDENTIALS,
      email: 'nadie@example.com',
      currentSessionToken: null,
    });
    const malformed = login.execute({
      ...CREDENTIALS,
      email: 'no-es-un-correo',
      currentSessionToken: null,
    });

    await expect(unknown).rejects.toBeInstanceOf(InvalidCredentialsError);
    await expect(malformed).rejects.toBeInstanceOf(InvalidCredentialsError);
  });
});

describe('Rotación del token', () => {
  it('al iniciar sesión con una sesión viva, la revoca y enlaza el linaje', async () => {
    const context = build();
    const { token } = await registerFirst(context);

    const rotated = await context.login.execute({ ...CREDENTIALS, currentSessionToken: token });

    const [previous, replacement] = context.sessions.sessions;
    expect(previous?.revokedReason).toBe('rotated');
    expect(previous?.rotatedAt).toEqual(context.clock.now());
    expect(previous?.rotatedToId).toBe(replacement?.id);
    expect(previous?.isActive(context.clock.now())).toBe(false);
    expect(replacement?.isActive(context.clock.now())).toBe(true);
    expect(rotated.session.token).toBe('token-2');
  });

  it('el token reemplazado deja de autenticar sin castigar al usuario dentro de la gracia', async () => {
    const context = build();
    const { token } = await registerFirst(context);
    await context.login.execute({ ...CREDENTIALS, currentSessionToken: token });

    context.clock.advance(GRACE_MS - 1_000);

    await expect(context.getCurrentUser.execute({ token })).rejects.toBeInstanceOf(
      InvalidSessionError,
    );
    // La sesión nueva sigue viva: era una carrera del navegador, no un robo.
    const identity = await context.getCurrentUser.execute({ token: 'token-2' });
    expect(identity.user.email).toBe('ana@example.com');
  });

  it('reutilizar un token rotado fuera de la gracia revoca toda la familia', async () => {
    const context = build();
    const { token } = await registerFirst(context);
    await context.login.execute({ ...CREDENTIALS, currentSessionToken: token });

    context.clock.advance(GRACE_MS + 1_000);

    await expect(context.getCurrentUser.execute({ token })).rejects.toBeInstanceOf(
      SessionReuseDetectedError,
    );

    // La sesión vigente también muere: se asume que el token fue robado.
    await expect(context.getCurrentUser.execute({ token: 'token-2' })).rejects.toBeInstanceOf(
      InvalidSessionError,
    );
    expect(context.sessions.sessions[1]?.revokedReason).toBe('reuse');
  });

  it('el logout se marca como cierre de sesión y nunca como reuso', async () => {
    const context = build();
    const { token } = await registerFirst(context);

    await context.logout.execute({ token });
    context.clock.advance(GRACE_MS * 10);

    expect(context.sessions.sessions[0]?.revokedReason).toBe('logout');
    await expect(context.getCurrentUser.execute({ token })).rejects.toBeInstanceOf(
      InvalidSessionError,
    );
  });

  it('una cookie de otra cuenta no rota la sesión ajena', async () => {
    const context = build();
    await registerFirst(context);
    const second = await context.registerUser.execute({
      ...REGISTRATION,
      email: 'otro@example.com',
      displayName: 'Otro',
    });

    // La cuenta nueva intenta rotar con el token de la primera: se ignora.
    const rotated = await context.login.execute({
      ...CREDENTIALS,
      email: 'otro@example.com',
      currentSessionToken: 'token-1',
    });

    expect(rotated.user.email).toBe('otro@example.com');
    expect(context.sessions.sessions[0]?.revokedReason).toBeNull();
    expect(second.user.email).toBe('otro@example.com');
  });
});

describe('Inactividad deslizante (30 min)', () => {
  it('extiende expiresAt y lastUsedAt en cada petición autenticada antes del vencimiento', async () => {
    const context = build();
    const { token } = await registerFirst(context);

    // Tras 20 minutos de inactividad, la sesión sigue vigente y se extiende otros 30 min.
    context.clock.advance(20 * 60 * 1000);
    const identity = await context.getCurrentUser.execute({ token });

    expect(identity.idleTimeoutSeconds).toBe(1800);
    expect(identity.expiresAt).toBe('2026-01-01T00:50:00.000Z');
    expect(context.sessions.sessions[0]?.lastUsedAt).toEqual(new Date('2026-01-01T00:20:00.000Z'));
    expect(context.sessions.sessions[0]?.expiresAt).toEqual(new Date('2026-01-01T00:50:00.000Z'));
  });

  it('rechaza con SessionExpiredError tras 30 minutos sin actividad sin revocar otras sesiones', async () => {
    const context = build();
    const { token: firstToken } = await registerFirst(context);

    // Segunda sesión iniciada 25 minutos después (sigue viva cuando la primera vence).
    context.clock.advance(25 * 60 * 1000);
    const second = await context.login.execute({ ...CREDENTIALS, currentSessionToken: null });

    // 6 minutos después: han pasado 31 min desde la primera sesión y solo 6 desde la segunda.
    context.clock.advance(6 * 60 * 1000);

    await expect(context.getCurrentUser.execute({ token: firstToken })).rejects.toBeInstanceOf(
      SessionExpiredError,
    );

    // La expiración por inactividad no debe confundirse con reuso ni revocar la segunda sesión.
    const active = await context.getCurrentUser.execute({ token: second.session.token });
    expect(active.user.email).toBe('ana@example.com');
  });

  it('logout es idempotente ante sesión ya expirada o token desconocido', async () => {
    const context = build();
    const { token } = await registerFirst(context);
    context.clock.advance(IDLE_MS + 1_000);

    await expect(context.logout.execute({ token })).resolves.toBeUndefined();
    await expect(context.logout.execute({ token: 'token-inexistente' })).resolves.toBeUndefined();
  });
});
