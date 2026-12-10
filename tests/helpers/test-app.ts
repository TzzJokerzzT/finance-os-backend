import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/app.setup';
import { AppConfig } from '../../src/shared/infrastructure/config/app-config';
import { type Env, validateEnv } from '../../src/shared/infrastructure/config/env';
import { resolveMigrationUrl } from '../../src/shared/infrastructure/database/connection-target';
import { type Database, DRIZZLE } from '../../src/shared/infrastructure/database/database.module';

const MIGRATIONS_FOLDER = 'src/shared/infrastructure/database/migrations';

let migrationsApplied = false;

async function applyMigrations(): Promise<void> {
  if (migrationsApplied) {
    return;
  }

  const client = postgres(resolveMigrationUrl(process.env) as string, { max: 1 });

  try {
    await migrate(drizzle(client), { migrationsFolder: MIGRATIONS_FOLDER });
    migrationsApplied = true;
  } finally {
    await client.end({ timeout: 5 });
  }
}

export interface TestAppOptions {
  /** Ajustes de configuración por app, para ejercitar umbrales concretos. */
  config?: Partial<Env>;
}

export interface TestApp {
  app: INestApplication;
  db: Database;
  reset(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Levanta la aplicación real (mismos módulos y mismo pipeline HTTP que `main.ts`)
 * contra la base de datos de test y ofrece truncado entre casos.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  await applyMigrations();

  const builder = Test.createTestingModule({ imports: [AppModule] });

  if (options.config) {
    const merged: Env = {
      ...validateEnv(process.env as Record<string, unknown>),
      ...options.config,
    };
    builder
      .overrideProvider(AppConfig)
      .useValue(new AppConfig(new ConfigService<Env, true>(merged)));
  }

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();

  const db = app.get<Database>(DRIZZLE);

  const reset = async (): Promise<void> => {
    await db.execute(
      sql`truncate table workspace_members, sessions, workspaces, users restart identity cascade`,
    );
  };

  return {
    app,
    db,
    reset,
    close: async (): Promise<void> => {
      await app.close();
    },
  };
}
