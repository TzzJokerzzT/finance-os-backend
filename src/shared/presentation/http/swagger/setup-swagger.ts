import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, type OpenAPIObject, SwaggerModule } from '@nestjs/swagger';
import type { AppConfig } from '../../../infrastructure/config/app-config.js';

export const DOCS_PATH = 'docs';
export const SESSION_COOKIE_AUTH = 'sessionCookie';

/** Debe coincidir con la versión instalada de `swagger-ui-dist` en `package.json`. */
export const SWAGGER_UI_CDN_VERSION = '5.35.0';

const SWAGGER_CDN_BASE = `https://cdnjs.cloudflare.com/ajax/libs/swagger-ui/${SWAGGER_UI_CDN_VERSION}`;

export function buildSwaggerDocument(app: INestApplication, config: AppConfig): OpenAPIObject {
  const description = [
    'API de FinanceOS.',
    '',
    '### Sobre de respuesta',
    '- **Éxito** (`200`, `201`): `{ status: "success", data, message }`.',
    '- **Sin contenido** (`204`): sin cuerpo.',
    '- **Error** (`4xx`, `5xx`): `{ status: "error", data: null, message, errors: { code, fields } }`.',
    '',
    '### Tenencia y autorización (RBAC)',
    '- El espacio de trabajo activo y el rol (`OWNER`, `ADMIN`, `MEMBER`) se resuelven siempre en el servidor desde la sesión.',
    '- Un acceso a un espacio ajeno, inexistente o con rol insuficiente responde siempre `403 FORBIDDEN` uniforme para evitar enumeración.',
    '',
    '### Cómo probar endpoints protegidos en Swagger UI',
    `1. Ejecuta \`POST /api/v1/auth/register\` o \`POST /api/v1/auth/login\` usando **Try it out**.`,
    `2. El navegador guarda automáticamente la cookie \`HttpOnly\` (\`${config.sessionCookieName}\`) y la envía en los endpoints protegidos (\`/auth/me\`, \`/auth/logout\`, \`/workspaces/*\`, \`/preferences\`).`,
    '3. Los navegadores impiden fijar cookies `HttpOnly` manualmente desde el botón *Authorize*; autentícate siempre con `register` o `login`.',
  ].join('\n');

  const documentConfig = new DocumentBuilder()
    .setTitle('FinanceOS API')
    .setDescription(description)
    .setVersion('0.1.0')
    .addTag('Auth', 'Registro, inicio de sesión, cierre de sesión y consulta de la sesión actual.')
    .addTag(
      'Users',
      'Perfil de usuario, foto de perfil validada en Cloudflare R2 y cambio de contraseña.',
    )
    .addTag('Workspaces', 'Tenencia por espacio de trabajo, configuración y matriz RBAC.')
    .addTag('Preferences', 'Preferencias base del usuario (moneda, zona horaria y tema).')
    .addTag('Accounts', 'Cuentas financieras, tarjetas de crédito (pasivo) y ajustes de saldo.')
    .addTag('Categories', 'Categorías jerárquicas por defecto y personalizadas.')
    .addTag(
      'Transactions',
      'Libro contable de partida doble: ingresos, gastos, transferencias, borradores y reversiones.',
    )
    .addTag('Balances', 'Saldos reconstruidos desde el libro y patrimonio neto histórico.')
    .addTag('Budgets', 'Presupuestos por categoría, consumo real, proyección y rollover.')
    .addTag(
      'Notifications',
      'Centro de alertas financieras idempotentes (presupuestos, vencimientos, deudas, anomalías y pendientes).',
    )
    .addTag('Debts', 'Deudas, pagos desglosados, amortización exacta y simulación sin efectos.')
    .addTag(
      'Savings Goals',
      'Metas de ahorro con aportes y retiros vinculados a movimientos reales.',
    )
    .addTag('Recurring Rules', 'Reglas recurrentes, zona horaria y borradores pendientes.')
    .addTag(
      'Analytics',
      'Dashboard financiero, series temporales, comparación de periodos, tendencias y detección de gastos inusuales.',
    )
    .addTag(
      'Reports',
      'Catálogo declarativo, vista previa, exportación XLSX/PDF a Cloudflare R2, reporte anual consolidado e historial de descargas.',
    )
    .addCookieAuth(
      config.sessionCookieName,
      {
        type: 'apiKey',
        in: 'cookie',
        name: config.sessionCookieName,
        description: `Cookie HttpOnly de sesión (${config.sessionCookieName}). Se emite al ejecutar /api/v1/auth/register o /api/v1/auth/login.`,
      },
      SESSION_COOKIE_AUTH,
    )
    .build();

  return SwaggerModule.createDocument(app, documentConfig);
}

/**
 * Monta Swagger UI en `/docs` y el documento OpenAPI en `/docs-json` y `/docs-yaml`.
 * Los activos estáticos también apuntan a cdnjs para funcionar en funciones serverless (Vercel),
 * donde los archivos locales de `swagger-ui-dist` pueden quedar fuera del bundle.
 */
export function setupSwagger(app: INestApplication, config: AppConfig): void {
  SwaggerModule.setup(DOCS_PATH, app, () => buildSwaggerDocument(app, config), {
    useGlobalPrefix: false,
    customSiteTitle: 'FinanceOS API — Documentación',
    customCssUrl: `${SWAGGER_CDN_BASE}/swagger-ui.min.css`,
    customJs: [
      `${SWAGGER_CDN_BASE}/swagger-ui-bundle.min.js`,
      `${SWAGGER_CDN_BASE}/swagger-ui-standalone-preset.min.js`,
    ],
    swaggerOptions: {
      withCredentials: true,
      persistAuthorization: true,
      displayRequestDuration: true,
      docExpansion: 'list',
    },
  });
}
