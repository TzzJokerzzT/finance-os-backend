import type { INestApplication } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import { AppConfig } from './config/app-config';

export const API_PREFIX = 'api/v1';

/**
 * Configuración compartida entre `main.ts` y la suite de integración, para que los
 * tests ejerciten exactamente el mismo pipeline HTTP que producción.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(AppConfig);

  // Detrás de un proxy (Vercel, Fly) el cliente real llega en X-Forwarded-For:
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
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();
}
