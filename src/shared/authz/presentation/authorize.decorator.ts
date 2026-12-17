import { applyDecorators, SetMetadata, UseGuards } from '@nestjs/common';
import { SessionGuard } from '../../../modules/auth/presentation/http/session.guard.js';
import type { WorkspaceRole } from '../../domain/workspace-role.js';
import type { Permission } from '../permissions.js';
import { AuthorizationGuard } from './authorization.guard.js';

export const AUTHORIZE_METADATA_KEY = 'authorize_options';

export interface AuthorizeOptions {
  permission?: Permission | readonly Permission[];
  minRole?: WorkspaceRole;
  resource: string;
  workspaceParam?: string;
}

/**
 * Exige sesión activa (`SessionGuard`), membresía en el espacio de trabajo y permisos
 * suficientes según la matriz RBAC (`AuthorizationGuard`).
 */
export function Authorize(options: AuthorizeOptions): MethodDecorator {
  return applyDecorators(
    SetMetadata(AUTHORIZE_METADATA_KEY, options),
    UseGuards(SessionGuard, AuthorizationGuard),
  );
}
