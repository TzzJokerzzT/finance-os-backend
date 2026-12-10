import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { AppConfig } from '../../../../shared/infrastructure/config/app-config.js';
import { AppException } from '../../../../shared/presentation/http/errors/app.exception.js';
import { GetCurrentUserUseCase } from '../../application/use-cases/get-current-user.use-case.js';
import type { RequestWithIdentity } from './request-with-identity.js';

@Injectable()
export class SessionGuard implements CanActivate {
  constructor(
    @Inject(GetCurrentUserUseCase) private readonly getCurrentUser: GetCurrentUserUseCase,
    @Inject(AppConfig) private readonly config: AppConfig,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<RequestWithIdentity>();
    const token = request.cookies?.[this.config.sessionCookieName];

    if (typeof token !== 'string' || token.length === 0) {
      throw new AppException({
        code: 'UNAUTHENTICATED',
        status: 401,
        message: 'Se requiere una sesión activa.',
      });
    }

    // `InvalidSessionError` la traduce el filtro global: aquí no se decide el HTTP.
    request.identity = await this.getCurrentUser.execute({ token });

    return true;
  }
}
