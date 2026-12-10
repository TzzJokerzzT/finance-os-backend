import 'dotenv/config';
import { Redis } from '@upstash/redis';
import bcrypt from 'bcrypt';
import postgres from 'postgres';
import { type Env, validateEnv } from '../src/shared/infrastructure/config/env.js';
import {
  isProduction,
  resolveDatabaseUrl,
  resolveMigrationUrl,
} from '../src/shared/infrastructure/database/connection-target.js';

/**
 * Diagnóstico del despliegue. Comprueba, en el orden en que fallan las cosas, lo que un
 * 500 esconde: configuración, conexión, esquema, bcrypt y Upstash.
 *
 *   bun run doctor
 *
 * Usa las mismas variables que la aplicación, así que para revisar producción hay que
 * ejecutarlo con la configuración de producción.
 */

const REQUIRED: ReadonlyArray<readonly [table: string, column: string]> = [
  ['users', 'email'],
  ['users', 'password_hash'],
  ['sessions', 'token_hash'],
  ['sessions', 'revoked_reason'],
  ['workspaces', 'base_currency'],
  ['workspace_members', 'role'],
];

let failures = 0;

function ok(label: string, detail = ''): void {
  console.log(`  OK    ${label}${detail ? ` — ${detail}` : ''}`);
}

function fail(label: string, detail: string): void {
  failures += 1;
  console.log(`  FALLA ${label}\n        ${detail}`);
}

function warn(label: string, detail: string): void {
  console.log(`  AVISO ${label}\n        ${detail}`);
}

function describeUrl(url: string | undefined): string {
  if (!url) {
    return 'no definida';
  }

  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return '(cadena no válida)';
  }
}

function sslOption(): 'require' | false {
  return (process.env.DB_SSL ?? 'require') === 'require' ? 'require' : false;
}

async function checkConfiguration(): Promise<Env | null> {
  console.log('1. Configuración');

  try {
    const env = validateEnv(process.env as Record<string, unknown>);
    ok('variables validadas', `base de datos: ${describeUrl(resolveDatabaseUrl(process.env))}`);

    return env;
  } catch (error) {
    fail('validación del entorno', error instanceof Error ? error.message : String(error));

    return null;
  }
}

async function checkDatabase(): Promise<void> {
  console.log('\n2. Conexión a la base de datos');

  const url = resolveDatabaseUrl(process.env);

  if (!url) {
    fail('cadena de conexión', 'no hay ninguna resuelta para este entorno');
    return;
  }

  const client = postgres(url, { max: 1, ssl: sslOption(), prepare: false, connect_timeout: 15 });

  try {
    const [row] = await client<{ db: string }[]>`select current_database() as db`;
    ok('conecta', String(row?.db));

    console.log('\n3. Esquema');
    const missing: string[] = [];

    for (const [table, column] of REQUIRED) {
      const rows = await client`
        select 1 from information_schema.columns
        where table_name = ${table} and column_name = ${column}
      `;

      if (rows.length === 0) {
        missing.push(`${table}.${column}`);
      }
    }

    if (missing.length > 0) {
      fail(
        'esquema',
        `faltan ${missing.join(', ')}. Las migraciones no están aplicadas en esta base: ` +
          'ejecuta `NODE_ENV=production bun run db:migrate` con DIRECT_DATABASE_URL.',
      );
    } else {
      ok('columnas esperadas', `${REQUIRED.length} comprobadas`);
    }

    ok('conexión para migrar', describeUrl(resolveMigrationUrl(process.env)));
  } catch (error) {
    fail('conexión', error instanceof Error ? error.message : String(error));
  } finally {
    await client.end({ timeout: 5 });
  }
}

async function checkBcrypt(env: Env): Promise<void> {
  console.log('\n4. bcrypt');

  try {
    const started = Date.now();
    const hash = await bcrypt.hash('diagnostico', env.BCRYPT_COST);
    const matches = await bcrypt.compare('diagnostico', hash);

    ok('módulo nativo cargado', `${Date.now() - started} ms a coste ${env.BCRYPT_COST}`);

    if (!matches) {
      fail('bcrypt', 'el hash no verifica: módulo nativo inconsistente');
    }
  } catch (error) {
    fail('bcrypt', error instanceof Error ? error.message : String(error));
  }
}

async function checkUpstash(nodeEnv: string): Promise<void> {
  console.log('\n5. Upstash Redis');

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (!url || !token) {
    if (isProduction(nodeEnv)) {
      fail('Upstash', 'es obligatorio en producción: sin él el arranque falla');
    } else {
      warn('Upstash', 'no configurado: el rate limiting usa la memoria del proceso');
    }

    return;
  }

  try {
    const redis = new Redis({ url, token, retry: { retries: 0 } });
    ok('responde', String(await redis.ping()));
  } catch (error) {
    warn(
      'Upstash',
      `${error instanceof Error ? error.message : String(error)} — el rate limiting fallará abierto`,
    );
  }
}

async function main(): Promise<void> {
  const nodeEnv = process.env.NODE_ENV ?? 'development';

  console.log(
    `\nEntorno: NODE_ENV=${nodeEnv}${isProduction(nodeEnv) ? '' : ' (desarrollo/test)'}\n`,
  );

  const env = await checkConfiguration();

  if (!env) {
    console.log('\nSin configuración válida no hay nada más que comprobar.\n');
    process.exit(1);
  }

  await checkDatabase();
  await checkBcrypt(env);
  await checkUpstash(nodeEnv);

  console.log(
    failures === 0
      ? '\nTodo en orden.\n'
      : `\n${failures} comprobación(es) fallaron: eso es lo que produce el 500.\n`,
  );

  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error: unknown) => {
  console.error('El diagnóstico no pudo ejecutarse:', error);
  process.exit(1);
});
