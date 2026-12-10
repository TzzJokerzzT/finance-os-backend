import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

const fallbackUrl = 'postgres://finance_os:finance_os_dev@localhost:5432/finance_os';

export default defineConfig({
  schema: './src/shared/infrastructure/database/schema/index.ts',
  out: './src/shared/infrastructure/database/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    // Migrar exige una sesión estable: en Supabase es la conexión directa (:5432).
    url: process.env.DIRECT_DATABASE_URL ?? process.env.DATABASE_URL ?? fallbackUrl,
  },
  strict: true,
  verbose: true,
});
