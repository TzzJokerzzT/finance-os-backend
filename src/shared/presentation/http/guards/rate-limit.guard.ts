import { type CanActivate, type ExecutionContext, Inject, Injectable } from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  RATE_LIMIT_STORAGE,
  type RateLimitProfile,
  type RateLimitStorage,
} from '../../../application/rate-limit.js';
import { AppConfig } from '../../../infrastructure/config/app-config.js';
import { RATE_LIMIT_PROFILE_KEY } from '../decorators/rate-limit-profile.decorator.js';
import { AppException } from '../errors/app.exception.js';

const RATE_LIMIT_MESSAGE = 'Demasiadas solicitudes. Espera un momento antes de reintentar.';

function clientIp(request: Request): string {
  return request.ip ?? request.socket?.remoteAddress ?? 'desconocida';
}

/**
 * Política de rate limiting explícita: perfil por ruta, cupo por perfil desde la
 * configuración y contador delegado al almacenamiento. Se implementa aquí, y no a base
 * de metadatos de una librería, para que el cupo que se aplica sea rastreable.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  constructor(
    @Inject(AppConfig) private readonly config: AppConfig,
    @Inject(RATE_LIMIT_STORAGE) private readonly storage: RateLimitStorage,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response | undefined>();
    const profile: RateLimitProfile =
      (Reflect.getMetadata(RATE_LIMIT_PROFILE_KEY, context.getHandler()) as
        | RateLimitProfile
        | undefined) ?? 'global';

    const { limit, ttlMs } = this.config.rateLimitFor(profile);
    const key = `${profile}:${context.getClass().name}.${context.getHandler().name}:${clientIp(request)}`;

    const record = await this.storage.increment(key, ttlMs, limit, ttlMs, profile);

    if (record.isBlocked) {
      const retryAfterSeconds = Math.max(1, Math.ceil((record.retryAfterMs ?? ttlMs) / 1000));
      if (response && typeof response.setHeader === 'function') {
        response.setHeader('Retry-After', String(retryAfterSeconds));
      }

      throw new AppException({
        code: 'TOO_MANY_REQUESTS',
        status: 429,
        message: RATE_LIMIT_MESSAGE,
      });
    }

    return true;
  }
}
