import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Response } from 'express';
import { AppConfig } from '../../../../shared/infrastructure/config/app-config.js';
import { AppException } from '../../../../shared/presentation/http/errors/app.exception.js';
import { GetCurrentUserUseCase } from '../../application/use-cases/get-current-user.use-case.js';
import type { RequestWithIdentity } from './request-with-identity.js';
import { setSessionCookie } from './session-cookie.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(GetCurrentUserUseCase) private readonly getCurrentUser: GetCurrentUserUseCase,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<RequestWithIdentity>();
    const response = http.getResponse<Response | undefined>();
    const token = request.cookies?.[this.config.sessionCookieName];

    if (typeof token !== 'string' || token.length === 0) {
      throw new AppException({
        code: 'UNAUTHENTICATED',
        status: 401,
        message: 'Se requiere una sesión activa.',
      });
    }

    // `InvalidSessionError`, `SessionExpiredError` y `SessionReuseDetectedError`
    // las traduce el filtro global: aquí no se decide el HTTP.
    const identity = await this.getCurrentUser.execute({ token });
    request.identity = identity;

    // Refresca la cookie con el nuevo vencimiento deslizante sin rotar el token.
    if (response && typeof response.cookie === 'function') {
      setSessionCookie(this.config, response, {
        token,
        expiresAt: new Date(identity.expiresAt),
      });
    }

    return true;
  }
}
