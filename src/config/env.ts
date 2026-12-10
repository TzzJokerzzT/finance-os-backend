import * as v from 'valibot';

/**
 * Lee un entero desde una variable de entorno en formato texto.
 * Falla al arrancar en lugar de dejar un valor inválido en tiempo de ejecución.
 *
 * El valor por defecto se declara como texto porque valibot valida el default a
 * través del mismo esquema: un número aquí fallaría `v.string()`.
 */
function intFromEnv(fallback: number, options: { min: number; max: number; label: string }) {
  return v.optional(
    v.pipe(
      v.string(`${options.label} debe ser texto.`),
      v.transform((value) => Number(value)),
      v.check((value) => Number.isInteger(value), `${options.label} debe ser un número entero.`),
      v.check(
        (value) => value >= options.min && value <= options.max,
        `${options.label} debe estar entre ${options.min} y ${options.max}.`,
      ),
    ),
    String(fallback),
  );
}

export const envSchema = v.object({
  NODE_ENV: v.optional(v.picklist(['development', 'test', 'production']), 'development'),
  PORT: intFromEnv(4000, { min: 1, max: 65535, label: 'PORT' }),
  DATABASE_URL: v.pipe(
    v.string('DATABASE_URL es obligatoria.'),
    v.startsWith('postgres', 'DATABASE_URL debe ser una cadena de conexión PostgreSQL.'),
  ),
  CORS_ORIGIN: v.optional(
    v.pipe(v.string(), v.url('CORS_ORIGIN debe ser una URL válida.')),
    'http://localhost:3000',
  ),
  SESSION_COOKIE_NAME: v.optional(
    v.pipe(
      v.string(),
      v.regex(
        /^[A-Za-z0-9_-]+$/,
        'SESSION_COOKIE_NAME solo admite letras, números, guion y guion bajo.',
      ),
    ),
    'fos_session',
  ),
  SESSION_TTL_DAYS: intFromEnv(30, { min: 1, max: 365, label: 'SESSION_TTL_DAYS' }),
  BCRYPT_COST: intFromEnv(12, { min: 10, max: 15, label: 'BCRYPT_COST' }),
  THROTTLE_TTL_SECONDS: intFromEnv(60, { min: 1, max: 3600, label: 'THROTTLE_TTL_SECONDS' }),
  THROTTLE_GLOBAL_LIMIT: intFromEnv(100, { min: 1, max: 100000, label: 'THROTTLE_GLOBAL_LIMIT' }),
  THROTTLE_AUTH_LIMIT: intFromEnv(10, { min: 1, max: 100000, label: 'THROTTLE_AUTH_LIMIT' }),
  THROTTLE_REGISTER_LIMIT: intFromEnv(5, { min: 1, max: 100000, label: 'THROTTLE_REGISTER_LIMIT' }),
});

export type Env = v.InferOutput<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const result = v.safeParse(envSchema, raw);

  if (!result.success) {
    const details = result.issues.map((issue) => `  - ${issue.message}`).join('\n');
    throw new Error(`Configuración de entorno inválida:\n${details}`);
  }

  return result.output;
}
