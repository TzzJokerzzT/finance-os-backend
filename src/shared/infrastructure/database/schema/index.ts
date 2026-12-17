import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const workspaceRole = pgEnum('workspace_role', ['OWNER', 'ADMIN', 'MEMBER']);
export type WorkspaceRole = (typeof workspaceRole.enumValues)[number];

export const themePreference = pgEnum('theme_preference', ['light', 'dark', 'system']);
export type ThemePreference = (typeof themePreference.enumValues)[number];

export const accountType = pgEnum('account_type', [
  'SAVINGS',
  'CHECKING',
  'CASH',
  'DIGITAL_WALLET',
  'CREDIT_CARD',
  'INVESTMENT',
]);
export type AccountType = (typeof accountType.enumValues)[number];

export const ledgerAccountKind = pgEnum('ledger_account_kind', [
  'ASSET',
  'LIABILITY',
  'INCOME',
  'EXPENSE',
  'EQUITY',
]);
export type LedgerAccountKind = (typeof ledgerAccountKind.enumValues)[number];

export const categoryType = pgEnum('category_type', ['INCOME', 'EXPENSE']);
export type CategoryType = (typeof categoryType.enumValues)[number];

export const transactionType = pgEnum('transaction_type', [
  'INCOME',
  'EXPENSE',
  'TRANSFER',
  'ADJUSTMENT',
  'CREDIT_CARD_PURCHASE',
  'CREDIT_CARD_PAYMENT',
  'REVERSAL',
]);
export type TransactionType = (typeof transactionType.enumValues)[number];

export const transactionStatus = pgEnum('transaction_status', ['DRAFT', 'POSTED']);
export type TransactionStatus = (typeof transactionStatus.enumValues)[number];

const auditColumns = {
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
};

export const users = pgTable(
  'users',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    /** Siempre en minúsculas; la normalización ocurre en el esquema valibot. */
    email: text('email').notNull(),
    passwordHash: text('password_hash').notNull(),
    displayName: text('display_name').notNull(),
    ...auditColumns,
  },
  (table) => [uniqueIndex('users_email_unique').on(table.email)],
);

export const workspaces = pgTable('workspaces', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  baseCurrency: text('base_currency').notNull().default('COP'),
  timezone: text('timezone').notNull().default('America/Bogota'),
  ...auditColumns,
});

export const sessions = pgTable(
  'sessions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** SHA-256 del token: una filtración de la tabla no entrega sesiones utilizables. */
    tokenHash: text('token_hash').notNull(),
    userAgent: text('user_agent'),
    ipAddress: text('ip_address'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    /** Motivo de la revocación: cierre de sesión, rotación o reuso detectado. */
    revokedReason: text('revoked_reason'),
    /** Linaje: sesión que reemplazó a esta al rotar el token. */
    rotatedToId: uuid('rotated_to_id'),
    rotatedAt: timestamp('rotated_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('sessions_token_hash_unique').on(table.tokenHash),
    index('sessions_user_id_index').on(table.userId),
  ],
);

export const workspaceMembers = pgTable(
  'workspace_members',
  {
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: workspaceRole('role').notNull().default('OWNER'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.workspaceId, table.userId] }),
    index('workspace_members_user_id_index').on(table.userId),
    index('workspace_members_workspace_id_index').on(table.workspaceId),
  ],
);

export const userPreferences = pgTable('user_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  defaultCurrency: text('default_currency').notNull().default('COP'),
  timezone: text('timezone').notNull().default('America/Bogota'),
  theme: themePreference('theme').notNull().default('system'),
  ...auditColumns,
});

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    actorUserId: uuid('actor_user_id').references(() => users.id, { onDelete: 'set null' }),
    workspaceId: uuid('workspace_id').references(() => workspaces.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    resource: text('resource').notNull(),
    reason: text('reason').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('audit_logs_actor_user_id_index').on(table.actorUserId),
    index('audit_logs_workspace_id_index').on(table.workspaceId),
    index('audit_logs_created_at_index').on(table.createdAt),
  ],
);

export const ledgerAccounts = pgTable(
  'ledger_accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    code: text('code'),
    name: text('name').notNull(),
    kind: ledgerAccountKind('kind').notNull(),
    currency: text('currency').notNull().default('COP'),
    isSystem: boolean('is_system').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('ledger_accounts_workspace_kind_index').on(table.workspaceId, table.kind),
    uniqueIndex('ledger_accounts_workspace_code_currency_unique')
      .on(table.workspaceId, table.code, table.currency)
      .where(sql`${table.code} is not null`),
  ],
);

export const accounts = pgTable(
  'accounts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ledgerAccountId: uuid('ledger_account_id')
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    institution: text('institution'),
    type: accountType('type').notNull(),
    currency: text('currency').notNull().default('COP'),
    initialBalance: bigint('initial_balance', { mode: 'bigint' }).notNull().default(sql`0`),
    openedAt: timestamp('opened_at', { withTimezone: true }).notNull().defaultNow(),
    isActive: boolean('is_active').notNull().default(true),
    creditLimit: bigint('credit_limit', { mode: 'bigint' }),
    billingDay: smallint('billing_day'),
    paymentDueDay: smallint('payment_due_day'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('accounts_ledger_account_unique').on(table.ledgerAccountId),
    index('accounts_workspace_type_index').on(table.workspaceId, table.type),
    uniqueIndex('accounts_workspace_lower_name_unique').on(
      table.workspaceId,
      sql`lower(${table.name})`,
    ),
    check(
      'accounts_credit_limit_positive',
      sql`${table.creditLimit} is null or ${table.creditLimit} > 0`,
    ),
    check(
      'accounts_billing_day_range',
      sql`${table.billingDay} is null or (${table.billingDay} >= 1 and ${table.billingDay} <= 31)`,
    ),
    check(
      'accounts_payment_due_day_range',
      sql`${table.paymentDueDay} is null or (${table.paymentDueDay} >= 1 and ${table.paymentDueDay} <= 31)`,
    ),
  ],
);

export const categories = pgTable(
  'categories',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id').references((): AnyPgColumn => categories.id, {
      onDelete: 'restrict',
    }),
    ledgerAccountId: uuid('ledger_account_id')
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    type: categoryType('type').notNull(),
    isSystem: boolean('is_system').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    ...auditColumns,
  },
  (table) => [
    index('categories_workspace_type_index').on(table.workspaceId, table.type),
    index('categories_workspace_parent_index').on(table.workspaceId, table.parentId),
    check(
      'categories_no_self_parent',
      sql`${table.parentId} is null or ${table.parentId} <> ${table.id}`,
    ),
  ],
);

export const transactions = pgTable(
  'transactions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    type: transactionType('type').notNull(),
    status: transactionStatus('status').notNull().default('POSTED'),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    destinationAccountId: uuid('destination_account_id').references(() => accounts.id, {
      onDelete: 'restrict',
    }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'restrict' }),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('COP'),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    postedAt: timestamp('posted_at', { withTimezone: true }),
    description: text('description').notNull(),
    notes: text('notes'),
    reason: text('reason'),
    installments: smallint('installments'),
    idempotencyKey: text('idempotency_key'),
    reversalOfId: uuid('reversal_of_id').references((): AnyPgColumn => transactions.id, {
      onDelete: 'restrict',
    }),
    replacedById: uuid('replaced_by_id').references((): AnyPgColumn => transactions.id, {
      onDelete: 'set null',
    }),
    reversedAt: timestamp('reversed_at', { withTimezone: true }),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    ...auditColumns,
  },
  (table) => [
    index('transactions_workspace_occurred_id_index').on(
      table.workspaceId,
      table.occurredAt,
      table.id,
    ),
    index('transactions_workspace_type_occurred_index').on(
      table.workspaceId,
      table.type,
      table.occurredAt,
    ),
    index('transactions_workspace_category_occurred_index').on(
      table.workspaceId,
      table.categoryId,
      table.occurredAt,
    ),
    index('transactions_workspace_account_occurred_index').on(
      table.workspaceId,
      table.accountId,
      table.occurredAt,
    ),
    index('transactions_workspace_status_index').on(table.workspaceId, table.status),
    uniqueIndex('transactions_workspace_idempotency_unique')
      .on(table.workspaceId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} is not null`),
    uniqueIndex('transactions_reversal_of_unique')
      .on(table.reversalOfId)
      .where(sql`${table.reversalOfId} is not null`),
    check('transactions_amount_positive', sql`${table.amount} > 0`),
    check(
      'transactions_status_posted_at_coherent',
      sql`(${table.status} = 'DRAFT' and ${table.postedAt} is null) or (${table.status} = 'POSTED' and ${table.postedAt} is not null)`,
    ),
    check(
      'transactions_destination_account_rule',
      sql`(${table.type} in ('TRANSFER', 'CREDIT_CARD_PAYMENT') and ${table.destinationAccountId} is not null and ${table.destinationAccountId} <> ${table.accountId}) or (${table.type} not in ('TRANSFER', 'CREDIT_CARD_PAYMENT') and ${table.destinationAccountId} is null)`,
    ),
    check(
      'transactions_adjustment_reversal_reason',
      sql`${table.type} not in ('ADJUSTMENT', 'REVERSAL') or (${table.reason} is not null and length(btrim(${table.reason})) > 0)`,
    ),
    check(
      'transactions_installments_positive',
      sql`${table.installments} is null or ${table.installments} >= 1`,
    ),
  ],
);

export const transactionTags = pgTable(
  'transaction_tags',
  {
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    tag: text('tag').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.transactionId, table.tag] }),
    index('transaction_tags_tag_index').on(table.tag),
  ],
);

export const journalEntries = pgTable(
  'journal_entries',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    ledgerAccountId: uuid('ledger_account_id')
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: 'restrict' }),
    debit: bigint('debit', { mode: 'bigint' }).notNull().default(sql`0`),
    credit: bigint('credit', { mode: 'bigint' }).notNull().default(sql`0`),
    currency: text('currency').notNull().default('COP'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('journal_entries_transaction_id_index').on(table.transactionId),
    index('journal_entries_workspace_ledger_index').on(table.workspaceId, table.ledgerAccountId),
    check(
      'journal_entries_single_side_positive',
      sql`(${table.debit} > 0 and ${table.credit} = 0) or (${table.credit} > 0 and ${table.debit} = 0)`,
    ),
  ],
);

export const schema = {
  users,
  workspaces,
  sessions,
  workspaceMembers,
  userPreferences,
  auditLogs,
  ledgerAccounts,
  accounts,
  categories,
  transactions,
  transactionTags,
  journalEntries,
};
