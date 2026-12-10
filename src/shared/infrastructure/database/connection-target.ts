/**
 * Resolución de la conexión a base de datos. Es la única fuente de verdad y la usan
 * tanto la aplicación como las migraciones, para que no puedan apuntar a bases distintas.
 *
 * Producción usa `DATABASE_URL`; cualquier otro entorno usa `TEST_DATABASE_URL`. Así un
 * `bun run dev` no puede tocar la base de producción ni por descuido.
 */
export interface DatabaseTargetEnv {
  NODE_ENV?: string;
  DATABASE_URL?: string;
  DIRECT_DATABASE_URL?: string;
  TEST_DATABASE_URL?: string;
  TEST_DIRECT_DATABASE_URL?: string;
}

export function isProduction(nodeEnv: string | undefined): boolean {
  return nodeEnv === 'production';
}

/**
 * Conexión de la aplicación. En producción es la del pooler; fuera de producción basta una
 * sola cadena, porque no hay presión de conexiones: si no hay `TEST_DATABASE_URL` se usa la
 * directa.
 */
export function resolveDatabaseUrl(env: DatabaseTargetEnv): string | undefined {
  if (isProduction(env.NODE_ENV)) {
    return env.DATABASE_URL;
  }

  return env.TEST_DATABASE_URL ?? env.TEST_DIRECT_DATABASE_URL;
}

/**
 * Conexión para migraciones: la directa del entorno correspondiente, con la del pooler
 * como respaldo. El pooler en modo transacción no sirve para migrar.
 */
export function resolveMigrationUrl(env: DatabaseTargetEnv): string | undefined {
  return isProduction(env.NODE_ENV)
    ? (env.DIRECT_DATABASE_URL ?? env.DATABASE_URL)
    : (env.TEST_DIRECT_DATABASE_URL ?? env.TEST_DATABASE_URL);
}
