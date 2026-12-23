import { ConfigService } from '@nestjs/config';
import type { OpenAPIObject } from '@nestjs/swagger';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AUTH_MESSAGES } from '../src/modules/auth/presentation/http/auth.messages.js';
import { AppConfig } from '../src/shared/infrastructure/config/app-config.js';
import { type Env, validateEnv } from '../src/shared/infrastructure/config/env.js';
import { createTestApp, type TestApp } from './helpers/test-app.js';

function server(context: TestApp) {
  return context.app.getHttpServer();
}

describe('Swagger / OpenAPI', () => {
  let context: TestApp;

  beforeAll(async () => {
    context = await createTestApp();
  });

  afterAll(async () => {
    await (context as TestApp | undefined)?.close();
  });

  it('sirve Swagger UI en /docs con CSP habilitada para cdnjs', async () => {
    const response = await request(server(context)).get('/docs').expect(200);

    expect(response.headers['content-type']).toMatch(/text\/html/);
    expect(response.text).toContain('swagger-ui');
    expect(response.text).toContain('cdnjs.cloudflare.com/ajax/libs/swagger-ui');

    const csp = response.headers['content-security-policy'];
    expect(csp).toContain('https://cdnjs.cloudflare.com');
    expect(csp).toContain("'unsafe-inline'");
  });

  it('sirve swagger-ui-init.js con withCredentials habilitado para probar cookies', async () => {
    const response = await request(server(context)).get('/docs/swagger-ui-init.js').expect(200);

    expect(response.headers['content-type']).toMatch(/javascript/);
    expect(response.text).toContain('"withCredentials": true');
  });

  it('expone /docs-json sin sobre global, con los 4 endpoints de Auth y ejemplos reales', async () => {
    const response = await request(server(context)).get('/docs-json').expect(200);
    const document = response.body as OpenAPIObject;

    expect(document.info.title).toBe('FinanceOS API');
    expect(document).not.toHaveProperty('status', 'success');

    expect(document.components?.securitySchemes).toMatchObject({
      sessionCookie: {
        type: 'apiKey',
        in: 'cookie',
        name: 'fos_session',
      },
    });

    expect(Object.keys(document.paths).sort()).toEqual([
      '/api/v1/accounts',
      '/api/v1/accounts/{id}',
      '/api/v1/accounts/{id}/adjust',
      '/api/v1/accounts/{id}/credit-card/payment',
      '/api/v1/accounts/{id}/credit-card/purchase',
      '/api/v1/analytics/anomalies',
      '/api/v1/analytics/compare',
      '/api/v1/analytics/overview',
      '/api/v1/analytics/series/category-distribution',
      '/api/v1/analytics/series/monthly-flow',
      '/api/v1/analytics/series/net-worth-evolution',
      '/api/v1/analytics/series/savings-progress',
      '/api/v1/auth/login',
      '/api/v1/auth/logout',
      '/api/v1/auth/me',
      '/api/v1/auth/register',
      '/api/v1/balances',
      '/api/v1/budgets',
      '/api/v1/budgets/close-expired-periods',
      '/api/v1/budgets/progress',
      '/api/v1/budgets/{id}',
      '/api/v1/budgets/{id}/close-period',
      '/api/v1/budgets/{id}/progress',
      '/api/v1/categories',
      '/api/v1/categories/{id}',
      '/api/v1/debts',
      '/api/v1/debts/{id}',
      '/api/v1/debts/{id}/amortization',
      '/api/v1/debts/{id}/payments',
      '/api/v1/debts/{id}/simulate',
      '/api/v1/net-worth',
      '/api/v1/notifications',
      '/api/v1/notifications/evaluate',
      '/api/v1/notifications/read-all',
      '/api/v1/notifications/unread-count',
      '/api/v1/notifications/{id}/read',
      '/api/v1/preferences',
      '/api/v1/recurring-executions',
      '/api/v1/recurring-executions/{id}/confirm',
      '/api/v1/recurring-executions/{id}/discard',
      '/api/v1/recurring-rules',
      '/api/v1/recurring-rules/generate-pending',
      '/api/v1/recurring-rules/{id}',
      '/api/v1/reports/annual/export',
      '/api/v1/reports/catalog',
      '/api/v1/reports/export',
      '/api/v1/reports/exports',
      '/api/v1/reports/exports/{id}/download',
      '/api/v1/reports/exports/{id}/regenerate',
      '/api/v1/reports/preview',
      '/api/v1/savings-goals',
      '/api/v1/savings-goals/{id}',
      '/api/v1/savings-goals/{id}/contributions',
      '/api/v1/savings-goals/{id}/withdrawals',
      '/api/v1/transactions',
      '/api/v1/transactions/{id}',
      '/api/v1/transactions/{id}/attachments',
      '/api/v1/transactions/{id}/attachments/upload-intent',
      '/api/v1/transactions/{id}/attachments/{attachmentId}',
      '/api/v1/transactions/{id}/attachments/{attachmentId}/confirm',
      '/api/v1/transactions/{id}/attachments/{attachmentId}/download',
      '/api/v1/transactions/{id}/publish',
      '/api/v1/transactions/{id}/reverse',
      '/api/v1/users/me',
      '/api/v1/users/me/avatar',
      '/api/v1/users/me/avatar/confirm',
      '/api/v1/users/me/avatar/upload-intent',
      '/api/v1/users/me/password',
      '/api/v1/workspaces/current',
      '/api/v1/workspaces/{workspaceId}',
      '/api/v1/workspaces/{workspaceId}/members',
      '/api/v1/workspaces/{workspaceId}/permissions',
    ]);

    expect(document.tags?.map((tag) => tag.name)).toEqual([
      'Auth',
      'Users',
      'Workspaces',
      'Preferences',
      'Accounts',
      'Categories',
      'Transactions',
      'Balances',
      'Budgets',
      'Notifications',
      'Debts',
      'Savings Goals',
      'Recurring Rules',
      'Analytics',
      'Reports',
    ]);

    const registerOp = document.paths['/api/v1/auth/register']?.post;
    expect(registerOp).toBeDefined();
    expect(registerOp?.requestBody).toMatchObject({
      content: {
        'application/json': {
          schema: {
            required: ['email', 'password', 'displayName'],
          },
          examples: {
            nuevoUsuario: {
              value: {
                email: 'ana.perez@example.com',
                password: 'secreto-seguro-123',
                displayName: 'Ana Pérez',
              },
            },
          },
        },
      },
    });
    expect(registerOp?.responses['201']).toMatchObject({
      content: {
        'application/json': {
          schema: {
            example: {
              status: 'success',
              message: AUTH_MESSAGES.registered,
              data: {
                user: { email: 'ana.perez@example.com', displayName: 'Ana Pérez' },
                workspace: { name: 'Espacio de Ana Pérez', role: 'OWNER' },
              },
            },
          },
        },
      },
    });
    expect(registerOp?.responses['400']).toBeDefined();
    expect(registerOp?.responses['409']).toMatchObject({
      content: {
        'application/json': {
          schema: {
            example: {
              status: 'error',
              data: null,
              errors: { code: 'EMAIL_TAKEN', fields: null },
            },
          },
        },
      },
    });
    expect(registerOp?.responses['429']).toBeDefined();

    const loginOp = document.paths['/api/v1/auth/login']?.post;
    expect(loginOp?.requestBody).toMatchObject({
      content: {
        'application/json': {
          schema: {
            required: ['email', 'password'],
          },
          examples: {
            credencialesValidas: {
              value: {
                email: 'ana.perez@example.com',
                password: 'secreto-seguro-123',
              },
            },
          },
        },
      },
    });
    expect(loginOp?.responses['200']).toMatchObject({
      content: {
        'application/json': {
          schema: {
            example: {
              status: 'success',
              message: AUTH_MESSAGES.loggedIn,
            },
          },
        },
      },
    });
    expect(loginOp?.responses['400']).toBeDefined();
    expect(loginOp?.responses['401']).toMatchObject({
      content: {
        'application/json': {
          schema: {
            example: {
              status: 'error',
              data: null,
              errors: { code: 'INVALID_CREDENTIALS', fields: null },
            },
          },
        },
      },
    });
    expect(loginOp?.responses['429']).toBeDefined();

    const logoutOp = document.paths['/api/v1/auth/logout']?.post;
    expect(logoutOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(logoutOp?.responses['204']).toBeDefined();
    expect(logoutOp?.responses['401']).toBeUndefined();
    expect(logoutOp?.responses['429']).toBeDefined();

    const meOp = document.paths['/api/v1/auth/me']?.get;
    expect(meOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(meOp?.responses['200']).toMatchObject({
      content: {
        'application/json': {
          schema: {
            example: {
              status: 'success',
              message: AUTH_MESSAGES.sessionActive,
              data: {
                expiresAt: expect.any(String),
                idleTimeoutSeconds: 1800,
              },
            },
          },
        },
      },
    });
    expect(meOp?.responses['401']).toMatchObject({
      content: {
        'application/json': {
          examples: {
            sinSesion: { value: { status: 'error', data: null } },
            sesionExpirada: {
              value: {
                status: 'error',
                data: null,
                errors: { code: 'SESSION_EXPIRED', fields: null },
              },
            },
            sesionReusada: { value: { status: 'error', data: null } },
          },
        },
      },
    });
    expect(meOp?.responses['429']).toBeDefined();

    const currentWsOp = document.paths['/api/v1/workspaces/current']?.get;
    expect(currentWsOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(currentWsOp?.responses['200']).toBeDefined();
    expect(currentWsOp?.responses['403']).toBeDefined();

    const patchWsOp = document.paths['/api/v1/workspaces/{workspaceId}']?.patch;
    expect(patchWsOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(patchWsOp?.requestBody).toMatchObject({
      content: {
        'application/json': {
          examples: {
            actualizarNombreYMoneda: {
              value: {
                name: 'Finanzas Familiares',
                baseCurrency: 'USD',
                timezone: 'America/Mexico_City',
              },
            },
          },
        },
      },
    });
    expect(patchWsOp?.responses['403']).toBeDefined();

    const patchPrefsOp = document.paths['/api/v1/preferences']?.patch;
    expect(patchPrefsOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(patchPrefsOp?.requestBody).toMatchObject({
      content: {
        'application/json': {
          examples: {
            temaOscuro: {
              value: {
                defaultCurrency: 'USD',
                theme: 'dark',
              },
            },
          },
        },
      },
    });

    const userMeOp = document.paths['/api/v1/users/me']?.get;
    expect(userMeOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(userMeOp?.responses['200']).toBeDefined();

    const changePwdOp = document.paths['/api/v1/users/me/password']?.patch;
    expect(changePwdOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(changePwdOp?.responses['200']).toBeDefined();
    expect(changePwdOp?.responses['400']).toBeDefined();

    const attIntentOp = document.paths['/api/v1/transactions/{id}/attachments/upload-intent']?.post;
    expect(attIntentOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(attIntentOp?.responses['201']).toBeDefined();
    expect(attIntentOp?.responses['409']).toBeDefined();
    expect(attIntentOp?.responses['422']).toBeDefined();

    const attConfirmOp =
      document.paths['/api/v1/transactions/{id}/attachments/{attachmentId}/confirm']?.post;
    expect(attConfirmOp?.security).toEqual([{ sessionCookie: [] }]);
    expect(attConfirmOp?.responses['200']).toBeDefined();
    expect(attConfirmOp?.responses['410']).toBeDefined();
    expect(attConfirmOp?.responses['422']).toBeDefined();
  });

  it('mantiene la CSP estricta de Helmet en los endpoints de la API', async () => {
    const response = await request(server(context)).get('/api/v1/auth/me').expect(401);
    const csp = response.headers['content-security-policy'];

    expect(csp).toBeDefined();
    expect(csp).not.toContain('cdnjs.cloudflare.com');
    expect(csp).toContain("script-src 'self';");
  });

  it('oculta /docs y /docs-json cuando SWAGGER_ENABLED=false', async () => {
    const disabled = await createTestApp({ config: { SWAGGER_ENABLED: 'false' } });

    try {
      await request(server(disabled)).get('/docs').expect(404);
      await request(server(disabled)).get('/docs-json').expect(404);
    } finally {
      await disabled.close();
    }
  });

  it('desactiva Swagger por defecto en producción salvo SWAGGER_ENABLED=true', () => {
    const previous = process.env.SWAGGER_ENABLED;
    delete process.env.SWAGGER_ENABLED;

    try {
      const prodEnvBase = {
        NODE_ENV: 'production' as const,
        DATABASE_URL: 'postgresql://prod:pass@prod-host:6543/db',
        UPSTASH_REDIS_REST_URL: 'https://redis.upstash.io',
        UPSTASH_REDIS_REST_TOKEN: 'token',
      };

      const defaultProd = new AppConfig(new ConfigService<Env, true>(validateEnv(prodEnvBase)));
      expect(defaultProd.swaggerEnabled).toBe(false);

      const enabledProd = new AppConfig(
        new ConfigService<Env, true>(validateEnv({ ...prodEnvBase, SWAGGER_ENABLED: 'true' })),
      );
      expect(enabledProd.swaggerEnabled).toBe(true);
    } finally {
      if (previous !== undefined) {
        process.env.SWAGGER_ENABLED = previous;
      }
    }
  });
});
