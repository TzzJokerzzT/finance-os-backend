import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { AppException } from '../../../../shared/presentation/http/errors/app.exception.js';
import type { SessionIdentity } from '../../application/dto/auth.dto.js';
import type { RequestWithIdentity } from './request-with-identity.js';

/** Identidad resuelta por `SessionGuard`. Solo es válido en rutas protegidas. */
export const CurrentIdentity = createParamDecorator(
  (_data: unknown, context: ExecutionContext): SessionIdentity => {
    const request = context.switchToHttp().getRequest<RequestWithIdentity>();

    if (!request.identity) {
      throw new AppException({
        code: 'UNAUTHENTICATED',
        status: 401,
        message: 'Se requiere una sesión activa.',
      });
    }

    return request.identity;
  },
);
