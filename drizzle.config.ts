import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';
import { resolveMigrationUrl } from './src/shared/infrastructure/database/connection-target.js';

const fallbackUrl = 'postgres://finance_os:finance_os_dev@localhost:5432/finance_os';

export default defineConfig({
  schema: './src/shared/infrastructure/database/schema/index.ts',
  out: './src/shared/infrastructure/database/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // Migrar exige una sesión estable: la conexión directa del entorno (:5432).
    // Sin NODE_ENV=production se migra la base de desarrollo, nunca la de producción.
    url: resolveMigrationUrl(process.env) ?? fallbackUrl,
  },
  strict: true,
  verbose: true,
});
