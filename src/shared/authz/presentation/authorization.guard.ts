import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { RequestWithIdentity } from '../../../modules/auth/presentation/http/request-with-identity.js';
import {
  AUDIT_LOG_REPOSITORY,
  type AuditLogRepository,
} from '../../application/ports/audit-log.port.js';
import { AppException } from '../../presentation/http/errors/app.exception.js';
import { evaluateAuthorization } from '../authorize.js';
import type { Permission } from '../permissions.js';
import {
  requireWorkspace,
  WORKSPACE_MEMBERSHIP_READER,
  type WorkspaceMembershipReader,
} from '../require-workspace.js';
import { AUTHORIZE_METADATA_KEY, type AuthorizeOptions } from './authorize.decorator.js';

export const FORBIDDEN_MESSAGE = 'No tienes permisos para acceder a este recurso.';

function normalizePermissions(
  permission: Permission | readonly Permission[] | undefined,
): readonly Permission[] {
  if (!permission) {
    return [];
  }

  return typeof permission === 'string' ? [permission] : permission;
}

function forbiddenException(): AppException {
  return new AppException({
    code: 'FORBIDDEN',
    status: 403,
    message: FORBIDDEN_MESSAGE,
  });
}

function actionName(options: AuthorizeOptions, permissions: readonly Permission[]): string {
  if (permissions.length > 0) {
    return permissions.join(',');
  }

  return options.minRole ? `role:${options.minRole}` : 'workspace:access';
}

function headerUserAgent(request: RequestWithIdentity): string | null {
  const raw = request.headers['user-agent'];

  return typeof raw === 'string' ? raw : null;
}

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(
    @Inject(Reflector) private readonly reflector: Reflector,
    @Inject(WORKSPACE_MEMBERSHIP_READER)
    private readonly membershipReader: WorkspaceMembershipReader,
    @Inject(AUDIT_LOG_REPOSITORY) private readonly auditLogs: AuditLogRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithIdentity>();

    if (!request.identity) {
      throw new AppException({
        code: 'UNAUTHENTICATED',
        status: 401,
        message: 'Se requiere una sesión activa.',
      });
    }

    const options = this.reflector.getAllAndOverride<AuthorizeOptions | undefined>(
      AUTHORIZE_METADATA_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!options) {
      return true;
    }

    const rawParam = options.workspaceParam ? request.params?.[options.workspaceParam] : undefined;
    const requestedWorkspaceId = typeof rawParam === 'string' ? rawParam : undefined;
    const requiredPermissions = normalizePermissions(options.permission);
    const action = actionName(options, requiredPermissions);

    const tenancy = await requireWorkspace({
      userId: request.identity.user.id,
      requestedWorkspaceId,
      reader: this.membershipReader,
    });

    if (!tenancy.ok) {
      await this.auditLogs.recordAccessDenied({
        actorUserId: request.identity.user.id,
        workspaceId: null,
        action,
        resource: options.resource,
        reason: tenancy.reason,
        ipAddress: request.ip ?? null,
        userAgent: headerUserAgent(request),
      });

      throw forbiddenException();
    }

    const decision = evaluateAuthorization({
      workspace: tenancy.workspace,
      requiredPermissions,
      minRole: options.minRole,
    });

    if (!decision.allowed) {
      await this.auditLogs.recordAccessDenied({
        actorUserId: request.identity.user.id,
        workspaceId: tenancy.workspace.workspaceId,
        action,
        resource: options.resource,
        reason: decision.reason,
        ipAddress: request.ip ?? null,
        userAgent: headerUserAgent(request),
      });

      throw forbiddenException();
    }

    request.workspace = tenancy.workspace;

    return true;
  }
}
