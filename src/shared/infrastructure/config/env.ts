import * as v from 'valibot';
import { issuePath } from '../../presentation/http/valibot/issues.js';

/**
 * Lee un entero desde una variable de entorno en formato texto.
 * Falla al arrancar en lugar de dejar un valor inválido en tiempo de ejecución.
 *
 * El valor por defecto se declara como texto porque valibot valida el default a
 * través del mismo esquema: un número aquí fallaría `v.string()`.
 */
function intFromEnv(fallback: number, options: { min: number; max: number }) {
  return v.optional(
    v.pipe(
      v.string('Debe ser texto.'),
      v.transform((value) => Number(value)),
      v.check((value) => Number.isInteger(value), 'Debe ser un número entero.'),
      v.check(
        (value) => value >= options.min && value <= options.max,
        `Debe estar entre ${options.min} y ${options.max}.`,
      ),
    ),
    String(fallback),
  );
}

/**
 * Un valor vacío significa "sin configurar"; un valor con `<...>` es una plantilla que
 * nadie reemplazó. Sin esta comprobación, copiar `env.example` tal cual arrancaría la
 * aplicación con una configuración falsa (y, en el caso de Upstash, sin rate limiting).
 */
const hasPlaceholder = (value: string): boolean => value.includes('<') || value.includes('>');

const optionalSecretOrId = v.optional(
  v.pipe(
    v.string('Debe ser texto.'),
    v.check(
      (value) => value === '' || !hasPlaceholder(value),
      'No puede contener una plantilla sin reemplazar.',
    ),
  ),
);

const configuredUrl = (prefix: string, message: string) =>
  v.pipe(
    v.string('Debe ser texto.'),
    v.check(
      (value) => value === '' || (value.startsWith(prefix) && !hasPlaceholder(value)),
      message,
    ),
  );

const postgresUrl = configuredUrl(
  'postgres',
  'Debe empezar por postgres:// o postgresql:// y no contener una plantilla sin reemplazar.',
);

export const envSchema = v.object({
  NODE_ENV: v.optional(v.picklist(['development', 'test', 'production']), 'development'),
  PORT: intFromEnv(4000, { min: 1, max: 65535 }),
  /** Producción. Obligatoria cuando NODE_ENV=production. */
  DATABASE_URL: v.optional(postgresUrl),
  /** Conexión directa de producción, solo para migraciones. */
  DIRECT_DATABASE_URL: v.optional(postgresUrl),
  /** Desarrollo y test. Obligatoria fuera de producción; la app nunca usa la de producción. */
  TEST_DATABASE_URL: v.optional(postgresUrl),
  /** Conexión directa de desarrollo y test, solo para migraciones. */
  TEST_DIRECT_DATABASE_URL: v.optional(postgresUrl),
  DB_SSL: v.optional(v.picklist(['require', 'disable']), 'require'),
  /** Conexiones por instancia. En Vercel Fluid Compute (peticiones concurrentes) conviene 5 sobre el Transaction Pooler (:6543). */
  DB_POOL_MAX: intFromEnv(5, { min: 1, max: 20 }),
  CORS_ORIGIN: v.optional(
    v.pipe(v.string(), v.url('Debe ser una URL válida.')),
    'http://localhost:3000',
  ),
  SESSION_COOKIE_NAME: v.optional(
    v.pipe(
      v.string(),
      v.regex(/^[A-Za-z0-9_-]+$/, 'Solo admite letras, números, guion y guion bajo.'),
    ),
    'fos_session',
  ),
  SESSION_TTL_DAYS: intFromEnv(30, { min: 1, max: 365 }),
  /** Tiempo de inactividad deslizante tras el cual la sesión caduca (por defecto 30 minutos). */
  SESSION_IDLE_TIMEOUT_SECONDS: intFromEnv(1800, { min: 1, max: 86400 }),
  /** Ventana en la que un token recién rotado no se considera robo (carreras del navegador). */
  SESSION_ROTATION_GRACE_SECONDS: intFromEnv(60, { min: 0, max: 3600 }),
  BCRYPT_COST: intFromEnv(12, { min: 10, max: 15 }),
  THROTTLE_TTL_SECONDS: intFromEnv(60, { min: 1, max: 3600 }),
  THROTTLE_GLOBAL_LIMIT: intFromEnv(100, { min: 1, max: 100000 }),
  THROTTLE_AUTH_LIMIT: intFromEnv(10, { min: 1, max: 100000 }),
  THROTTLE_REGISTER_LIMIT: intFromEnv(5, { min: 1, max: 100000 }),
  /** Upstash Redis (API REST). Obligatorio en producción: ver `validateEnv`. */
  UPSTASH_REDIS_REST_URL: v.optional(
    configuredUrl(
      'https://',
      'Debe empezar por https:// y no contener una plantilla sin reemplazar.',
    ),
  ),
  UPSTASH_REDIS_REST_TOKEN: v.optional(v.pipe(v.string('Debe ser texto.'))),
  /** Habilita Swagger UI en `/docs`. Por defecto activo fuera de producción; en Vercel Preview define `true`. */
  SWAGGER_ENABLED: v.optional(v.picklist(['true', 'false', ''], 'Debe ser true o false.')),
  /** Cloudflare R2 (compatible S3). Si se define una credencial, deben definirse las cuatro. */
  R2_ACCOUNT_ID: optionalSecretOrId,
  R2_ACCESS_KEY_ID: optionalSecretOrId,
  R2_SECRET_ACCESS_KEY: optionalSecretOrId,
  R2_BUCKET: optionalSecretOrId,
  R2_REGION: v.optional(
    v.pipe(
      v.string('Debe ser texto.'),
      v.check((value) => !hasPlaceholder(value), 'No puede contener una plantilla sin reemplazar.'),
    ),
    'auto',
  ),
  /** Política y límites operativos de reportes y exportaciones. */
  REPORTS_RETENTION_DAYS: intFromEnv(90, { min: 1, max: 3650 }),
  REPORTS_PRESIGNED_URL_TTL_SECONDS: intFromEnv(600, { min: 60, max: 3600 }),
  REPORTS_MAX_ROWS: intFromEnv(50000, { min: 100, max: 500000 }),
  REPORTS_MAX_RANGE_DAYS: intFromEnv(366, { min: 1, max: 3665 }),
  /** Política y límites de archivos subidos (adjuntos de movimientos y avatares en R2). */
  UPLOAD_PRESIGNED_URL_TTL_SECONDS: intFromEnv(300, { min: 60, max: 1800 }),
  MEDIA_PRESIGNED_URL_TTL_SECONDS: intFromEnv(600, { min: 60, max: 3600 }),
  ATTACHMENTS_MAX_SIZE_BYTES: intFromEnv(10_485_760, { min: 1024, max: 52_428_800 }),
  ATTACHMENTS_MAX_PER_TRANSACTION: intFromEnv(5, { min: 1, max: 20 }),
  AVATAR_MAX_SIZE_BYTES: intFromEnv(5_242_880, { min: 1024, max: 20_971_520 }),
});

export type Env = v.InferOutput<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = v.safeParse(envSchema, raw);

  if (!result.success) {
    // El nombre de la variable importa: este error se lee en un log de cold start.
    const details = result.issues
      .map((issue) => `  - ${issuePath(issue)}: ${issue.message}`)
      .join('\n');
    throw new Error(`Configuración de entorno inválida:\n${details}`);
  }

  const env = result.output;

  // En producción el rate limiting debe ser compartido entre instancias: sin Redis
  // los límites de /auth se contarían por instancia y los cold starts los reinician.
  if (env.NODE_ENV === 'production') {
    const missing = (
      ['DATABASE_URL', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN'] as const
    ).filter((key) => !env[key]);

    if (missing.length > 0) {
      throw new Error(
        `Configuración de entorno inválida:\n  - Faltan variables obligatorias en producción: ${missing.join(', ')}.`,
      );
    }
  } else if (!env.TEST_DATABASE_URL && !env.TEST_DIRECT_DATABASE_URL) {
    // Sin esto, un entorno de desarrollo arrancaría sin base propia; y si además tuviera
    // DATABASE_URL, acabaría apuntando a producción.
    throw new Error(
      `Configuración de entorno inválida:\n  - Falta la base de datos fuera de producción (NODE_ENV=${env.NODE_ENV}): define TEST_DATABASE_URL o TEST_DIRECT_DATABASE_URL. La aplicación no debe usar la base de producción.`,
    );
  }

  const r2Keys = [
    'R2_ACCOUNT_ID',
    'R2_ACCESS_KEY_ID',
    'R2_SECRET_ACCESS_KEY',
    'R2_BUCKET',
  ] as const;
  const configuredR2 = r2Keys.filter((key) => Boolean(env[key]));
  if (configuredR2.length > 0 && configuredR2.length < r2Keys.length) {
    const missingR2 = r2Keys.filter((key) => !env[key]);
    throw new Error(
      `Configuración de entorno inválida:\n  - Configuración parcial de Cloudflare R2; faltan: ${missingR2.join(', ')}.`,
    );
  }

  return env;
}
