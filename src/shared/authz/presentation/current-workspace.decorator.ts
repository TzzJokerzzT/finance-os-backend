import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { RequestWithIdentity } from '../../../modules/auth/presentation/http/request-with-identity.js';
import { AppException } from '../../presentation/http/errors/app.exception.js';
import type { WorkspaceMembership } from '../require-workspace.js';

/** Membresía resuelta por `AuthorizationGuard`. Solo es válido en rutas con `@Authorize`. */
export const CurrentWorkspace = createParamDecorator(
  (_data: unknown, context: ExecutionContext): WorkspaceMembership => {
    const request = context.switchToHttp().getRequest<RequestWithIdentity>();

    if (!request.workspace) {
      throw new AppException({
        code: 'FORBIDDEN',
        status: 403,
        message: 'No tienes permisos para acceder a este recurso.',
      });
    }

    return request.workspace;
  },
);
