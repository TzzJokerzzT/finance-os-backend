import type { INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import helmetDefault from 'helmet';
import { AppConfig } from './shared/infrastructure/config/app-config.js';
import { ApiExceptionFilter } from './shared/presentation/http/envelope/api-exception.filter.js';
import { ApiResponseInterceptor } from './shared/presentation/http/envelope/api-response.interceptor.js';
import { DOCS_PATH, setupSwagger } from './shared/presentation/http/swagger/setup-swagger.js';

export const API_PREFIX = 'api/v1';

/**
 * helmet 9 publica dos juegos de declaraciones equivalentes (`index.d.cts` e
 * `index.d.mts`). Según qué condición resuelva el consumidor, el `default` puede quedar
 * tipado como el espacio de nombres del módulo y entonces `helmet()` deja de ser
 * invocable, aunque en Node ESM el valor por defecto sí es la función. Eso es lo que
 * rompía el despliegue: el chequeo de tipos del builder de Vercel usa esa otra resolución
 * y fallaba con TS2349 sobre un `helmet` de su propio árbol de herramientas.
 *
 * La firma se fija aquí, en un solo punto, para no depender del resolvedor. No cambia el
 * valor en ejecución ni el comportamiento de las cabeceras.
 */
const securityHeaders = helmetDefault as unknown as (
  options?: Record<string, unknown>,
) => RequestHandler;

function buildDocsSecurityHeaders(isProduction: boolean): RequestHandler {
  return securityHeaders({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        fontSrc: ["'self'", 'https:', 'data:'],
        formAction: ["'self'"],
        frameAncestors: ["'self'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
        scriptSrcAttr: ["'none'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://cdnjs.cloudflare.com'],
        upgradeInsecureRequests: isProduction ? [] : null,
      },
    },
  });
}

function isDocsUiRoute(path: string): boolean {
  return path === `/${DOCS_PATH}` || path.startsWith(`/${DOCS_PATH}/`);
}

/**
 * Configuración compartida entre `main.ts` y la suite de integración, para que los
 * tests ejerciten exactamente el mismo pipeline HTTP que producción.
 */
export function configureApp(app: INestApplication): void {
  const config = app.get(AppConfig);
  const defaultSecurityHeaders = securityHeaders();

  // Detrás de un proxy (Vercel) el cliente real llega en X-Forwarded-For:
  // sin esto el rate limiting agruparía a todos los usuarios bajo una sola IP.
  app.getHttpAdapter().getInstance().set('trust proxy', 1);

  app.setGlobalPrefix(API_PREFIX);

  if (config.swaggerEnabled) {
    const docsSecurityHeaders = buildDocsSecurityHeaders(config.isProduction);
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (isDocsUiRoute(req.path)) {
        docsSecurityHeaders(req, res, next);
        return;
      }

      defaultSecurityHeaders(req, res, next);
    });
  } else {
    app.use(defaultSecurityHeaders);
  }

  app.use(cookieParser());
  app.enableCors({
    origin: config.corsOrigin,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    exposedHeaders: ['Content-Disposition', 'Retry-After'],
    maxAge: 600,
  });

  // El sobre de éxito y el contrato de error son globales: ningún controlador los repite.
  app.useGlobalInterceptors(new ApiResponseInterceptor(app.get(Reflector)));
  app.useGlobalFilters(new ApiExceptionFilter());
  app.enableShutdownHooks();

  if (config.swaggerEnabled) {
    setupSwagger(app, config);
  }
}
