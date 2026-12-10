import 'dotenv/config';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';

const MIGRATIONS_FOLDER = 'src/database/migrations';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;

  if (!url) {
    throw new Error('DATABASE_URL es obligatoria para aplicar migraciones.');
  }

  const client = postgres(url, { max: 1 });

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
