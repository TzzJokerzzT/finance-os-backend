import { Module } from '@nestjs/common';
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepository,
} from '../../shared/application/ports/audit-log.port.js';
import { CLOCK, type Clock } from '../../shared/application/ports/clock.port.js';
import {
  FILE_SECURITY_VALIDATOR,
  type FileSecurityValidatorPort,
} from '../../shared/application/ports/file-security-validator.port.js';
import {
  ID_GENERATOR,
  type IdGenerator,
} from '../../shared/application/ports/id-generator.port.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../shared/application/ports/object-storage.port.js';
import { SystemClock } from '../../shared/infrastructure/clock/system-clock.js';
import { AppConfig } from '../../shared/infrastructure/config/app-config.js';
import { CryptoIdGenerator } from '../../shared/infrastructure/ids/crypto-id-generator.js';
import { SessionIssuer } from '../auth/application/services/session-issuer.js';
import { AuthModule } from '../auth/auth.module.js';
import { PASSWORD_HASHER, type PasswordHasher } from '../auth/domain/ports/password-hasher.port.js';
import {
  SESSION_REPOSITORY,
  type SessionRepository,
} from '../auth/domain/ports/session.repository.js';
import { USER_REPOSITORY, type UserRepository } from '../auth/domain/ports/user.repository.js';
import { ManageUserProfileUseCase } from './application/use-cases/manage-user-profile.use-case.js';
import { UsersController } from './presentation/http/users.controller.js';

@Module({
  imports: [AuthModule],
  controllers: [UsersController],
  providers: [
    { provide: CLOCK, useClass: SystemClock },
    { provide: ID_GENERATOR, useClass: CryptoIdGenerator },
    {
      provide: ManageUserProfileUseCase,
      inject: [
        USER_REPOSITORY,
        SESSION_REPOSITORY,
        PASSWORD_HASHER,
        SessionIssuer,
        OBJECT_STORAGE_PORT,
        FILE_SECURITY_VALIDATOR,
        AUDIT_LOG_REPOSITORY,
        ID_GENERATOR,
        CLOCK,
        AppConfig,
      ],
      useFactory: (
        users: UserRepository,
        sessions: SessionRepository,
        hasher: PasswordHasher,
        sessionIssuer: SessionIssuer,
        storage: ObjectStoragePort,
        validator: FileSecurityValidatorPort,
        auditLogs: AuditLogRepository,
        ids: IdGenerator,
        clock: Clock,
        config: AppConfig,
      ): ManageUserProfileUseCase =>
        new ManageUserProfileUseCase(
          users,
          sessions,
          hasher,
          sessionIssuer,
          storage,
          validator,
          auditLogs,
          ids,
          clock,
          {
            uploadPresignedUrlTtlSeconds: config.media.uploadPresignedUrlTtlSeconds,
            downloadPresignedUrlTtlSeconds: config.media.downloadPresignedUrlTtlSeconds,
            avatarMaxSizeBytes: config.media.avatarMaxSizeBytes,
            idleTimeoutSeconds: config.sessionIdleTimeoutSeconds,
          },
        ),
    },
  ],
})
export class UsersModule {}
