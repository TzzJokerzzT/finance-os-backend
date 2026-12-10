import 'dotenv/config';
import { defineConfig } from 'drizzle-kit';

const fallbackUrl = 'postgres://finance_os:finance_os_dev@localhost:5432/finance_os';

export default defineConfig({
  schema: './src/database/schema/index.ts',
  out: './src/database/migrations',
  dialect: 'postgresql',
  dbCredentials: {
    url: process.env.DATABASE_URL ?? fallbackUrl,
  },
  strict: true,
  verbose: true,
});
