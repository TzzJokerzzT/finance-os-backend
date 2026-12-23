import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import postgres from 'postgres';
import { resolveMigrationUrl } from '../src/shared/infrastructure/database/connection-target.js';

/**
 * Columnas que la suite necesita. Si falta alguna, el esquema está desactualizado y las
 * migraciones no se aplicaron: conviene saberlo aquí y no a mitad de un test.
 */
const REQUIRED_COLUMNS: ReadonlyArray<readonly [table: string, column: string]> = [
  ['users', 'email'],
  ['users', 'password_hash'],
  ['users', 'avatar_key'],
  ['users', 'avatar_updated_at'],
  ['sessions', 'revoked_reason'],
  ['sessions', 'rotated_to_id'],
  ['workspaces', 'base_currency'],
  ['workspace_members', 'role'],
  ['user_preferences', 'default_currency'],
  ['user_preferences', 'timezone'],
  ['user_preferences', 'theme'],
  ['audit_logs', 'action'],
  ['audit_logs', 'resource'],
  ['audit_logs', 'reason'],
  ['ledger_accounts', 'kind'],
  ['accounts', 'initial_balance'],
  ['accounts', 'credit_limit'],
  ['categories', 'parent_id'],
  ['transactions', 'idempotency_key'],
  ['transactions', 'reversal_of_id'],
  ['journal_entries', 'debit'],
  ['journal_entries', 'credit'],
  ['budgets', 'limit_amount'],
  ['budget_rollovers', 'carried_amount'],
  ['notifications', 'dedupe_key'],
  ['notifications', 'severity'],
  ['notifications', 'reference_type'],
  ['notifications', 'resolved_at'],
  ['debts', 'annual_rate_bps'],
  ['debt_payments', 'principal_amount'],
  ['savings_goals', 'target_amount'],
  ['goal_contributions', 'transaction_id'],
  ['recurring_rules', 'next_occurrence_at'],
  ['recurring_executions', 'execution_key'],
  ['report_exports', 'storage_key'],
  ['report_exports', 'filters_json'],
  ['report_exports', 'expires_at'],
  ['transaction_attachments', 'staging_key'],
  ['transaction_attachments', 'storage_key'],
  ['transaction_attachments', 'sha256'],
];

/**
 * Prepara la base de test con la misma ruta de migración que producción
 * (`drizzle-kit migrate`), no con el migrador programático, y verifica el resultado.
 */
export default async function globalSetup(): Promise<void> {
  const env = { ...process.env, NODE_ENV: 'test' };
  const url = resolveMigrationUrl(env);

  if (!url) {
    throw new Error(
      'Define TEST_DATABASE_URL con la base de desarrollo y test antes de correr la suite.',
    );
  }

  // Sin credenciales: sirve para saber contra qué base corre la suite cuando algo falla.
  const target = new URL(url);
  console.log(`[tests] base de datos: ${target.host}${target.pathname}`);

  const cli = resolve('node_modules/.bin/drizzle-kit');

  try {
    execFileSync(cli, ['migrate'], {
      env: { ...env, TEST_DATABASE_URL: url },
      stdio: 'pipe',
      encoding: 'utf8',
    });
  } catch (error) {
    const stderr = (error as { stderr?: string }).stderr ?? '';
    const detail = error instanceof Error ? error.message : String(error);

    throw new Error(
      `No se pudieron aplicar las migraciones de la suite con drizzle-kit migrate:\n${detail}\n${stderr}`,
    );
  }

  const requireSsl = (process.env.DB_SSL ?? 'require') === 'require';
  const client = postgres(url, { max: 1, ssl: requireSsl ? 'require' : false, prepare: false });

  try {
    for (const [table, column] of REQUIRED_COLUMNS) {
      const rows = await client`
        select 1
        from information_schema.columns
        where table_name = ${table} and column_name = ${column}
      `;

      if (rows.length === 0) {
        throw new Error(
          `Falta la columna ${table}.${column}: el esquema de la base de test está desactualizado.`,
        );
      }
    }
  } finally {
    await client.end({ timeout: 5 });
  }
}
