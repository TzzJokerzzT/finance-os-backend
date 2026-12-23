import { sql } from 'drizzle-orm';
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  index,
  integer,
  jsonb,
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
  'DEBT_PAYMENT',
  'GOAL_ALLOCATION',
  'REVERSAL',
]);
export type TransactionType = (typeof transactionType.enumValues)[number];

export const budgetPeriodType = pgEnum('budget_period_type', ['MONTHLY', 'CUSTOM']);
export type BudgetPeriodType = (typeof budgetPeriodType.enumValues)[number];

export const budgetStatus = pgEnum('budget_status', ['ACTIVE', 'ARCHIVED']);
export type BudgetStatus = (typeof budgetStatus.enumValues)[number];

export const notificationType = pgEnum('notification_type', [
  'BUDGET_THRESHOLD',
  'UPCOMING_INSTALLMENT',
  'OVERDUE_DEBT',
  'UNUSUAL_SPENDING',
  'PENDING_SYNC',
]);
export type NotificationType = (typeof notificationType.enumValues)[number];

export const notificationSeverity = pgEnum('notification_severity', [
  'INFO',
  'WARNING',
  'CRITICAL',
]);
export type NotificationSeverity = (typeof notificationSeverity.enumValues)[number];

export const debtType = pgEnum('debt_type', ['PERSONAL_LOAN', 'BANK_LOAN', 'CREDIT_CARD', 'OTHER']);
export type DebtType = (typeof debtType.enumValues)[number];

export const interestMethod = pgEnum('interest_method', [
  'FRENCH',
  'GERMAN',
  'SIMPLE',
  'ZERO_INTEREST',
]);
export type InterestMethod = (typeof interestMethod.enumValues)[number];

export const debtFrequency = pgEnum('debt_frequency', [
  'WEEKLY',
  'BIWEEKLY',
  'MONTHLY',
  'QUARTERLY',
]);
export type DebtFrequency = (typeof debtFrequency.enumValues)[number];

export const debtStatus = pgEnum('debt_status', ['ACTIVE', 'PAID_OFF', 'CANCELLED']);
export type DebtStatus = (typeof debtStatus.enumValues)[number];

export const savingsGoalPriority = pgEnum('savings_goal_priority', ['LOW', 'MEDIUM', 'HIGH']);
export type SavingsGoalPriority = (typeof savingsGoalPriority.enumValues)[number];

export const reportType = pgEnum('report_type', [
  'TRANSACTIONS',
  'INCOME_EXPENSES',
  'BALANCES',
  'FINANCIAL_SUMMARY',
  'DEBTS',
  'DEBT_AMORTIZATION',
  'SAVINGS_GOALS',
  'ANNUAL_CONSOLIDATED',
]);
export type ReportType = (typeof reportType.enumValues)[number];

export const reportFormat = pgEnum('report_format', ['XLSX', 'PDF']);
export type ReportFormat = (typeof reportFormat.enumValues)[number];

export const reportExportStatus = pgEnum('report_export_status', ['READY', 'EXPIRED', 'FAILED']);
export type ReportExportStatus = (typeof reportExportStatus.enumValues)[number];

export const attachmentStatus = pgEnum('attachment_status', ['PENDING', 'CONFIRMED', 'REJECTED']);
export type AttachmentStatus = (typeof attachmentStatus.enumValues)[number];

export const savingsGoalStatus = pgEnum('savings_goal_status', [
  'ACTIVE',
  'COMPLETED',
  'PAUSED',
  'CANCELLED',
]);
export type SavingsGoalStatus = (typeof savingsGoalStatus.enumValues)[number];

export const goalContributionKind = pgEnum('goal_contribution_kind', [
  'CONTRIBUTION',
  'WITHDRAWAL',
]);
export type GoalContributionKind = (typeof goalContributionKind.enumValues)[number];

export const recurringFrequency = pgEnum('recurring_frequency', [
  'DAILY',
  'WEEKLY',
  'BIWEEKLY',
  'MONTHLY',
  'QUARTERLY',
  'YEARLY',
  'CUSTOM',
]);
export type RecurringFrequency = (typeof recurringFrequency.enumValues)[number];

export const recurringRuleStatus = pgEnum('recurring_rule_status', ['ACTIVE', 'PAUSED', 'ENDED']);
export type RecurringRuleStatus = (typeof recurringRuleStatus.enumValues)[number];

export const recurringExecutionStatus = pgEnum('recurring_execution_status', [
  'PENDING',
  'CONFIRMED',
  'DISCARDED',
]);
export type RecurringExecutionStatus = (typeof recurringExecutionStatus.enumValues)[number];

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
    avatarKey: text('avatar_key'),
    avatarUpdatedAt: timestamp('avatar_updated_at', { withTimezone: true }),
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

export const budgets = pgTable(
  'budgets',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    categoryId: uuid('category_id')
      .notNull()
      .references(() => categories.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    periodType: budgetPeriodType('period_type').notNull(),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }).notNull(),
    limitAmount: bigint('limit_amount', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('COP'),
    rolloverEnabled: boolean('rollover_enabled').notNull().default(false),
    allowNegativeRollover: boolean('allow_negative_rollover').notNull().default(false),
    rolloverAmount: bigint('rollover_amount', { mode: 'bigint' }).notNull().default(sql`0`),
    alertThresholds: integer('alert_thresholds').array().notNull().default([70, 90, 100]),
    status: budgetStatus('status').notNull().default('ACTIVE'),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    parentBudgetId: uuid('parent_budget_id').references((): AnyPgColumn => budgets.id, {
      onDelete: 'set null',
    }),
    ...auditColumns,
  },
  (table) => [
    index('budgets_workspace_category_period_index').on(
      table.workspaceId,
      table.categoryId,
      table.startDate,
      table.endDate,
    ),
    index('budgets_workspace_status_index').on(table.workspaceId, table.status),
    check('budgets_limit_positive', sql`${table.limitAmount} > 0`),
    check('budgets_date_range_valid', sql`${table.endDate} > ${table.startDate}`),
  ],
);

export const budgetRollovers = pgTable(
  'budget_rollovers',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    sourceBudgetId: uuid('source_budget_id')
      .notNull()
      .references(() => budgets.id, { onDelete: 'cascade' }),
    targetBudgetId: uuid('target_budget_id').references(() => budgets.id, {
      onDelete: 'set null',
    }),
    periodStart: timestamp('period_start', { withTimezone: true }).notNull(),
    periodEnd: timestamp('period_end', { withTimezone: true }).notNull(),
    baseLimit: bigint('base_limit', { mode: 'bigint' }).notNull(),
    spentAmount: bigint('spent_amount', { mode: 'bigint' }).notNull(),
    carriedAmount: bigint('carried_amount', { mode: 'bigint' }).notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('budget_rollovers_source_unique').on(table.sourceBudgetId),
    index('budget_rollovers_workspace_index').on(table.workspaceId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    type: notificationType('type').notNull(),
    severity: notificationSeverity('severity').notNull().default('WARNING'),
    referenceType: text('reference_type'),
    referenceId: text('reference_id'),
    dedupeKey: text('dedupe_key').notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    metadata: text('metadata'),
    readAt: timestamp('read_at', { withTimezone: true }),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('notifications_workspace_dedupe_unique').on(table.workspaceId, table.dedupeKey),
    index('notifications_workspace_read_index').on(table.workspaceId, table.readAt),
    index('notifications_workspace_status_index').on(
      table.workspaceId,
      table.resolvedAt,
      table.severity,
      table.type,
    ),
    index('notifications_workspace_reference_index').on(
      table.workspaceId,
      table.referenceType,
      table.referenceId,
    ),
  ],
);

export const debts = pgTable(
  'debts',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ledgerAccountId: uuid('ledger_account_id')
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    creditor: text('creditor').notNull(),
    type: debtType('type').notNull(),
    currency: text('currency').notNull().default('COP'),
    initialPrincipal: bigint('initial_principal', { mode: 'bigint' }).notNull(),
    annualRateBps: integer('annual_rate_bps').notNull().default(0),
    interestMethod: interestMethod('interest_method').notNull(),
    installmentAmount: bigint('installment_amount', { mode: 'bigint' }),
    frequency: debtFrequency('frequency').notNull().default('MONTHLY'),
    totalInstallments: integer('total_installments').notNull(),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    nextDueDate: timestamp('next_due_date', { withTimezone: true }).notNull(),
    status: debtStatus('status').notNull().default('ACTIVE'),
    notes: text('notes'),
    ...auditColumns,
  },
  (table) => [
    index('debts_workspace_status_index').on(table.workspaceId, table.status),
    check('debts_initial_principal_positive', sql`${table.initialPrincipal} > 0`),
    check('debts_annual_rate_bps_non_negative', sql`${table.annualRateBps} >= 0`),
    check('debts_total_installments_positive', sql`${table.totalInstallments} > 0`),
  ],
);

export const debtPayments = pgTable(
  'debt_payments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    debtId: uuid('debt_id')
      .notNull()
      .references(() => debts.id, { onDelete: 'cascade' }),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'restrict' }),
    sourceAccountId: uuid('source_account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    totalAmount: bigint('total_amount', { mode: 'bigint' }).notNull(),
    principalAmount: bigint('principal_amount', { mode: 'bigint' }).notNull().default(sql`0`),
    interestAmount: bigint('interest_amount', { mode: 'bigint' }).notNull().default(sql`0`),
    insuranceAmount: bigint('insurance_amount', { mode: 'bigint' }).notNull().default(sql`0`),
    feesAmount: bigint('fees_amount', { mode: 'bigint' }).notNull().default(sql`0`),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('debt_payments_transaction_unique').on(table.transactionId),
    index('debt_payments_debt_occurred_index').on(table.debtId, table.occurredAt),
    check('debt_payments_total_positive', sql`${table.totalAmount} > 0`),
    check(
      'debt_payments_components_non_negative',
      sql`${table.principalAmount} >= 0 and ${table.interestAmount} >= 0 and ${table.insuranceAmount} >= 0 and ${table.feesAmount} >= 0`,
    ),
    check(
      'debt_payments_breakdown_sum_matches',
      sql`${table.principalAmount} + ${table.interestAmount} + ${table.insuranceAmount} + ${table.feesAmount} = ${table.totalAmount}`,
    ),
  ],
);

export const savingsGoals = pgTable(
  'savings_goals',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    ledgerAccountId: uuid('ledger_account_id')
      .notNull()
      .references(() => ledgerAccounts.id, { onDelete: 'restrict' }),
    name: text('name').notNull(),
    description: text('description'),
    targetAmount: bigint('target_amount', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('COP'),
    targetDate: timestamp('target_date', { withTimezone: true }),
    priority: savingsGoalPriority('priority').notNull().default('MEDIUM'),
    status: savingsGoalStatus('status').notNull().default('ACTIVE'),
    ...auditColumns,
  },
  (table) => [
    index('savings_goals_workspace_status_index').on(table.workspaceId, table.status),
    check('savings_goals_target_positive', sql`${table.targetAmount} > 0`),
  ],
);

export const goalContributions = pgTable(
  'goal_contributions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    goalId: uuid('goal_id')
      .notNull()
      .references(() => savingsGoals.id, { onDelete: 'cascade' }),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'restrict' }),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    kind: goalContributionKind('kind').notNull(),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index('goal_contributions_goal_occurred_index').on(table.goalId, table.occurredAt),
    index('goal_contributions_workspace_account_index').on(table.workspaceId, table.accountId),
    check('goal_contributions_amount_positive', sql`${table.amount} > 0`),
  ],
);

export const recurringRules = pgTable(
  'recurring_rules',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    type: transactionType('type').notNull(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'restrict' }),
    destinationAccountId: uuid('destination_account_id').references(() => accounts.id, {
      onDelete: 'restrict',
    }),
    categoryId: uuid('category_id').references(() => categories.id, { onDelete: 'restrict' }),
    amount: bigint('amount', { mode: 'bigint' }).notNull(),
    currency: text('currency').notNull().default('COP'),
    description: text('description').notNull(),
    notes: text('notes'),
    frequency: recurringFrequency('frequency').notNull(),
    intervalDays: integer('interval_days'),
    timezone: text('timezone').notNull().default('America/Bogota'),
    startDate: timestamp('start_date', { withTimezone: true }).notNull(),
    endDate: timestamp('end_date', { withTimezone: true }),
    nextOccurrenceAt: timestamp('next_occurrence_at', { withTimezone: true }).notNull(),
    status: recurringRuleStatus('status').notNull().default('ACTIVE'),
    createdByUserId: uuid('created_by_user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    ...auditColumns,
  },
  (table) => [
    index('recurring_rules_workspace_status_next_index').on(
      table.workspaceId,
      table.status,
      table.nextOccurrenceAt,
    ),
    check('recurring_rules_amount_positive', sql`${table.amount} > 0`),
    check(
      'recurring_rules_supported_types',
      sql`${table.type} in ('INCOME', 'EXPENSE', 'TRANSFER')`,
    ),
    check(
      'recurring_rules_transfer_destination',
      sql`(${table.type} = 'TRANSFER' and ${table.destinationAccountId} is not null and ${table.destinationAccountId} <> ${table.accountId}) or (${table.type} <> 'TRANSFER' and ${table.destinationAccountId} is null)`,
    ),
  ],
);

export const recurringExecutions = pgTable(
  'recurring_executions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    ruleId: uuid('rule_id')
      .notNull()
      .references(() => recurringRules.id, { onDelete: 'cascade' }),
    executionKey: text('execution_key').notNull(),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    transactionId: uuid('transaction_id').references(() => transactions.id, {
      onDelete: 'set null',
    }),
    status: recurringExecutionStatus('status').notNull().default('PENDING'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('recurring_executions_workspace_key_unique').on(
      table.workspaceId,
      table.executionKey,
    ),
    index('recurring_executions_workspace_status_index').on(table.workspaceId, table.status),
    index('recurring_executions_rule_scheduled_index').on(table.ruleId, table.scheduledFor),
  ],
);

export const reportExports = pgTable(
  'report_exports',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    createdBy: uuid('created_by').references(() => users.id, { onDelete: 'set null' }),
    reportType: reportType('report_type').notNull(),
    format: reportFormat('format').notNull(),
    status: reportExportStatus('status').notNull().default('READY'),
    filename: text('filename').notNull(),
    storageKey: text('storage_key').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    rowCount: integer('row_count').notNull().default(0),
    filtersJson: jsonb('filters_json').$type<Record<string, unknown>>().notNull(),
    summaryJson: jsonb('summary_json').$type<Record<string, unknown>>().notNull(),
    periodFrom: timestamp('period_from', { withTimezone: true }),
    periodTo: timestamp('period_to', { withTimezone: true }),
    year: integer('year'),
    regeneratedFromId: uuid('regenerated_from_id').references((): AnyPgColumn => reportExports.id, {
      onDelete: 'set null',
    }),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('report_exports_storage_key_unique').on(table.storageKey),
    index('report_exports_workspace_created_index').on(table.workspaceId, table.createdAt),
    index('report_exports_workspace_type_index').on(
      table.workspaceId,
      table.reportType,
      table.format,
    ),
    index('report_exports_workspace_expires_index').on(table.workspaceId, table.expiresAt),
  ],
);

export const transactionAttachments = pgTable(
  'transaction_attachments',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    workspaceId: uuid('workspace_id')
      .notNull()
      .references(() => workspaces.id, { onDelete: 'cascade' }),
    transactionId: uuid('transaction_id')
      .notNull()
      .references(() => transactions.id, { onDelete: 'cascade' }),
    uploadedBy: uuid('uploaded_by').references(() => users.id, { onDelete: 'set null' }),
    status: attachmentStatus('status').notNull().default('PENDING'),
    originalFilename: text('original_filename').notNull(),
    contentType: text('content_type').notNull(),
    sizeBytes: integer('size_bytes').notNull().default(0),
    sha256: text('sha256'),
    stagingKey: text('staging_key').notNull(),
    storageKey: text('storage_key'),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('transaction_attachments_staging_key_unique').on(table.stagingKey),
    uniqueIndex('transaction_attachments_storage_key_unique').on(table.storageKey),
    index('transaction_attachments_tx_status_index').on(
      table.workspaceId,
      table.transactionId,
      table.status,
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
  transactionAttachments,
  journalEntries,
  budgets,
  budgetRollovers,
  notifications,
  debts,
  debtPayments,
  savingsGoals,
  goalContributions,
  recurringRules,
  recurringExecutions,
  reportExports,
};
