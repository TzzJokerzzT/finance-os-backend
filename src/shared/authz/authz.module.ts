import { Global, Module } from '@nestjs/common';
import { AuthModule } from '../../modules/auth/auth.module.js';
import { AUDIT_LOG_REPOSITORY } from '../application/ports/audit-log.port.js';
import { DrizzleAuditLogRepository } from '../infrastructure/audit/drizzle-audit-log.repository.js';
import { DrizzleWorkspaceMembershipReader } from './infrastructure/drizzle-workspace-membership.reader.js';
import { AuthorizationGuard } from './presentation/authorization.guard.js';
import { WORKSPACE_MEMBERSHIP_READER } from './require-workspace.js';

/**
 * Módulo global de tenencia y autorización: expone `AuthorizationGuard`, lectura de
 * membresías y auditoría de accesos denegados para todos los módulos de dominio.
 */
@Global()
@Module({
  imports: [AuthModule],
  providers: [
    { provide: WORKSPACE_MEMBERSHIP_READER, useClass: DrizzleWorkspaceMembershipReader },
    { provide: AUDIT_LOG_REPOSITORY, useClass: DrizzleAuditLogRepository },
    AuthorizationGuard,
  ],
  exports: [AuthModule, WORKSPACE_MEMBERSHIP_READER, AUDIT_LOG_REPOSITORY, AuthorizationGuard],
})
export class AuthzModule {}
