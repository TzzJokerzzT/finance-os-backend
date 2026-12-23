import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { sql } from 'drizzle-orm';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import {
  OBJECT_STORAGE_PORT,
  type ObjectStoragePort,
} from '../../src/shared/application/ports/object-storage.port.js';
import { AppConfig } from '../../src/shared/infrastructure/config/app-config.js';
import { type Env, validateEnv } from '../../src/shared/infrastructure/config/env.js';
import {
  type Database,
  DRIZZLE,
} from '../../src/shared/infrastructure/database/database.module.js';

export interface TestAppOptions {
  /** Ajustes de configuración por app, para ejercitar umbrales concretos. */
  config?: Partial<Env>;
  /** Adaptador de almacenamiento de objetos sustituible en pruebas sin red externa. */
  objectStorage?: ObjectStoragePort;
}

export interface TestApp {
  app: INestApplication;
  db: Database;
  reset(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Levanta la aplicación real (mismos módulos y mismo pipeline HTTP que `main.ts`) contra la
 * base de test. El esquema lo prepara `tests/global-setup.ts`; aquí solo se trunca el estado.
 */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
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

  if (options.objectStorage) {
    builder.overrideProvider(OBJECT_STORAGE_PORT).useValue(options.objectStorage);
  }

  const moduleRef = await builder.compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();

  const db = app.get<Database>(DRIZZLE);

  const reset = async (): Promise<void> => {
    await db.execute(
      sql`truncate table report_exports, transaction_attachments, recurring_executions, recurring_rules, goal_contributions, savings_goals, debt_payments, debts, notifications, budget_rollovers, budgets, journal_entries, transaction_tags, transactions, categories, accounts, ledger_accounts, audit_logs, user_preferences, workspace_members, sessions, workspaces, users restart identity cascade`,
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
