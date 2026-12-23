import { Module } from '@nestjs/common';
import type { Clock } from '../../shared/application/ports/clock.port.js';
import { CLOCK } from '../../shared/application/ports/clock.port.js';
import type { IdGenerator } from '../../shared/application/ports/id-generator.port.js';
import { ID_GENERATOR } from '../../shared/application/ports/id-generator.port.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/application/ports/object-storage.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { AppConfig } from '../../shared/infrastructure/config/app-config.js';
import { CryptoIdGenerator } from '../../shared/infrastructure/ids/crypto-id-generator.js';
import { SessionIssuer } from './application/services/session-issuer.js';
import { GetCurrentUserUseCase } from './application/use-cases/get-current-user.use-case.js';
import { LoginUseCase } from './application/use-cases/login.use-case.js';
import { LogoutUseCase } from './application/use-cases/logout.use-case.js';
import { RegisterUserUseCase } from './application/use-cases/register-user.use-case.js';
import { PASSWORD_HASHER, type PasswordHasher } from './domain/ports/password-hasher.port.js';
import { SESSION_REPOSITORY, type SessionRepository } from './domain/ports/session.repository.js';
import {
  SESSION_TOKEN_SERVICE,
  type SessionTokenService,
} from './domain/ports/session-token.port.js';
import { USER_REPOSITORY, type UserRepository } from './domain/ports/user.repository.js';
import {
  WORKSPACE_REPOSITORY,
  type WorkspaceRepository,
} from './domain/ports/workspace.repository.js';
import { DrizzleSessionRepository } from './infrastructure/persistence/drizzle-session.repository.js';
import { DrizzleUserRepository } from './infrastructure/persistence/drizzle-user.repository.js';
import { DrizzleWorkspaceRepository } from './infrastructure/persistence/drizzle-workspace.repository.js';
import { BcryptPasswordHasher } from './infrastructure/security/bcrypt-password-hasher.js';
import { CryptoSessionTokenService } from './infrastructure/security/crypto-session-token.js';
import { AuthController } from './presentation/http/auth.controller.js';
import { SessionGuard } from './presentation/http/session.guard.js';

/**
 * Raíz de composición del módulo: une puertos del dominio con adaptadores de
 * infraestructura. Los casos de uso se construyen con `useFactory` para que ni el
 * dominio ni la aplicación importen nada de NestJS.
 */
@Module({
  controllers: [AuthController],
  providers: [
    { provide: USER_REPOSITORY, useClass: DrizzleUserRepository },
    { provide: SESSION_REPOSITORY, useClass: DrizzleSessionRepository },
    { provide: WORKSPACE_REPOSITORY, useClass: DrizzleWorkspaceRepository },
    { provide: PASSWORD_HASHER, useClass: BcryptPasswordHasher },
    { provide: SESSION_TOKEN_SERVICE, useClass: CryptoSessionTokenService },
    { provide: CLOCK, useClass: SystemClock },
    { provide: ID_GENERATOR, useClass: CryptoIdGenerator },
    {
      provide: SessionIssuer,
      inject: [SESSION_REPOSITORY, SESSION_TOKEN_SERVICE, ID_GENERATOR, CLOCK, AppConfig],
      useFactory: (
        sessions: SessionRepository,
        tokens: SessionTokenService,
        ids: IdGenerator,
        clock: Clock,
        config: AppConfig,
      ): SessionIssuer =>
        new SessionIssuer(
          sessions,
          tokens,
          ids,
          clock,
          config.sessionIdleTimeoutMs,
          config.sessionTtlMs,
        ),
    },
    {
      provide: RegisterUserUseCase,
      inject: [USER_REPOSITORY, PASSWORD_HASHER, ID_GENERATOR, CLOCK, SessionIssuer],
      useFactory: (
        users: UserRepository,
        hasher: PasswordHasher,
        ids: IdGenerator,
        clock: Clock,
        sessions: SessionIssuer,
      ): RegisterUserUseCase => new RegisterUserUseCase(users, hasher, ids, clock, sessions),
    },
    {
      provide: LoginUseCase,
      inject: [
        USER_REPOSITORY,
        WORKSPACE_REPOSITORY,
        PASSWORD_HASHER,
        SessionIssuer,
        OBJECT_STORAGE_PORT,
        AppConfig,
      ],
      useFactory: (
        users: UserRepository,
        workspaces: WorkspaceRepository,
        hasher: PasswordHasher,
        sessions: SessionIssuer,
        storage: ObjectStoragePort,
        config: AppConfig,
      ): LoginUseCase =>
        new LoginUseCase(
          users,
          workspaces,
          hasher,
          sessions,
          storage,
          config.media.downloadPresignedUrlTtlSeconds,
        ),
    },
    {
      provide: LogoutUseCase,
      inject: [SESSION_REPOSITORY, SESSION_TOKEN_SERVICE, CLOCK],
      useFactory: (
        sessions: SessionRepository,
        tokens: SessionTokenService,
        clock: Clock,
      ): LogoutUseCase => new LogoutUseCase(sessions, tokens, clock),
    },
    {
      provide: GetCurrentUserUseCase,
      inject: [
        USER_REPOSITORY,
        SESSION_REPOSITORY,
        WORKSPACE_REPOSITORY,
        SESSION_TOKEN_SERVICE,
        CLOCK,
        AppConfig,
        OBJECT_STORAGE_PORT,
      ],
      useFactory: (
        users: UserRepository,
        sessions: SessionRepository,
        workspaces: WorkspaceRepository,
        tokens: SessionTokenService,
        clock: Clock,
        config: AppConfig,
        storage: ObjectStoragePort,
      ): GetCurrentUserUseCase =>
        new GetCurrentUserUseCase(
          users,
          sessions,
          workspaces,
          tokens,
          clock,
          config.sessionRotationGraceMs,
          config.sessionIdleTimeoutMs,
          config.sessionTtlMs,
          storage,
          config.media.downloadPresignedUrlTtlSeconds,
        ),
    },
    SessionGuard,
  ],
  exports: [
    SessionGuard,
    GetCurrentUserUseCase,
    USER_REPOSITORY,
    SESSION_REPOSITORY,
    PASSWORD_HASHER,
    SessionIssuer,
  ],
})
export class AuthModule {}
