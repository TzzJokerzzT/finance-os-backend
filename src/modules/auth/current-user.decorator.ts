import { createParamDecorator, type ExecutionContext, UnauthorizedException } from '@nestjs/common';
import type { AuthenticatedUser } from './auth.types';
import type { RequestWithUser } from './request-with-user';

/** Identidad resuelta por `SessionGuard`. Solo es válido en rutas protegidas. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser => {
    const request = context.switchToHttp().getRequest<RequestWithUser>();

    if (!request.user) {
      throw new UnauthorizedException({
        error: 'UNAUTHENTICATED',
        message: 'Se requiere una sesión activa.',
      });
    }

    return request.user;
  },
);
