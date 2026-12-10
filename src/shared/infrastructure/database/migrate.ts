import 'dotenv/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const MIGRATIONS_FOLDER = 'src/shared/infrastructure/database/migrations';

/**
 * Las migraciones necesitan una conexión directa, no la pooled: el pooler en modo
 * transacción no mantiene la sesión que exige el control de versiones de Drizzle.
 */
async function main(): Promise<void> {
  const url = process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL;

  if (!url) {
    throw new Error(
      'Define DIRECT_DATABASE_URL (recomendado) o DATABASE_URL para aplicar migraciones.',
    );
  }

  const requireSsl = (process.env.DB_SSL ?? 'require') === 'require';
  const client = postgres(url, { max: 1, ssl: requireSsl ? 'require' : false, prepare: false });

  try {
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
    console.log('Migraciones aplicadas correctamente.');
  } finally {
    await client.end({ timeout: 5 });
  }
}

main().catch((error: unknown) => {
  console.error('Fallo al aplicar migraciones:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
