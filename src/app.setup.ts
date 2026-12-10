import type { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { AppConfig } from './shared/infrastructure/config/app-config.js';
import { ApiExceptionFilter } from './shared/presentation/http/envelope/api-exception.filter.js';
import { ApiResponseInterceptor } from './shared/presentation/http/envelope/api-response.interceptor.js';

export const API_PREFIX = 'api/v1';

/**
 * Configuración compartida entre `main.ts` y la suite de integración, para que los
 * tests ejerciten exactamente el mismo pipeline HTTP que producción.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(AppConfig);

  // Detrás de un proxy (Vercel) el cliente real llega en X-Forwarded-For:
  // sin esto el rate limiting agruparía a todos los usuarios bajo una sola IP.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  app.setGlobalPrefix(API_PREFIX);
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: config.corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    maxAge: 600,
  });

  // El sobre de éxito y el contrato de error son globales: ningún controlador los repite.
  app.useGlobalInterceptors(new ApiResponseInterceptor(app.get(Reflector)));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
}
