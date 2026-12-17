CREATE TYPE "public"."budget_period_type" AS ENUM('MONTHLY', 'CUSTOM');--> statement-breakpoint
CREATE TYPE "public"."budget_status" AS ENUM('ACTIVE', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."debt_frequency" AS ENUM('WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY');--> statement-breakpoint
CREATE TYPE "public"."debt_status" AS ENUM('ACTIVE', 'PAID_OFF', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."debt_type" AS ENUM('PERSONAL_LOAN', 'BANK_LOAN', 'CREDIT_CARD', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."goal_contribution_kind" AS ENUM('CONTRIBUTION', 'WITHDRAWAL');--> statement-breakpoint
CREATE TYPE "public"."interest_method" AS ENUM('FRENCH', 'GERMAN', 'SIMPLE', 'ZERO_INTEREST');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('BUDGET_THRESHOLD');--> statement-breakpoint
CREATE TYPE "public"."recurring_execution_status" AS ENUM('PENDING', 'CONFIRMED', 'DISCARDED');--> statement-breakpoint
CREATE TYPE "public"."recurring_frequency" AS ENUM('DAILY', 'WEEKLY', 'BIWEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY', 'CUSTOM');--> statement-breakpoint
CREATE TYPE "public"."recurring_rule_status" AS ENUM('ACTIVE', 'PAUSED', 'ENDED');--> statement-breakpoint
CREATE TYPE "public"."savings_goal_priority" AS ENUM('LOW', 'MEDIUM', 'HIGH');--> statement-breakpoint
CREATE TYPE "public"."savings_goal_status" AS ENUM('ACTIVE', 'COMPLETED', 'PAUSED', 'CANCELLED');--> statement-breakpoint
ALTER TYPE "public"."transaction_type" ADD VALUE 'DEBT_PAYMENT' BEFORE 'REVERSAL';--> statement-breakpoint
ALTER TYPE "public"."transaction_type" ADD VALUE 'GOAL_ALLOCATION' BEFORE 'REVERSAL';--> statement-breakpoint
CREATE TABLE "budget_rollovers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"source_budget_id" uuid NOT NULL,
	"target_budget_id" uuid,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"base_limit" bigint NOT NULL,
	"spent_amount" bigint NOT NULL,
	"carried_amount" bigint NOT NULL,
	"closed_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"category_id" uuid NOT NULL,
	"name" text NOT NULL,
	"period_type" "budget_period_type" NOT NULL,
	"start_date" timestamp with time zone NOT NULL,
	"end_date" timestamp with time zone NOT NULL,
	"limit_amount" bigint NOT NULL,
	"currency" text DEFAULT 'COP' NOT NULL,
	"rollover_enabled" boolean DEFAULT false NOT NULL,
	"allow_negative_rollover" boolean DEFAULT false NOT NULL,
	"rollover_amount" bigint DEFAULT 0 NOT NULL,
	"alert_thresholds" integer[] DEFAULT '{70,90,100}' NOT NULL,
	"status" "budget_status" DEFAULT 'ACTIVE' NOT NULL,
	"closed_at" timestamp with time zone,
	"parent_budget_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budgets_limit_positive" CHECK ("budgets"."limit_amount" > 0),
	CONSTRAINT "budgets_date_range_valid" CHECK ("budgets"."end_date" > "budgets"."start_date")
);
--> statement-breakpoint
CREATE TABLE "debt_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"debt_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"source_account_id" uuid NOT NULL,
	"total_amount" bigint NOT NULL,
	"principal_amount" bigint DEFAULT 0 NOT NULL,
	"interest_amount" bigint DEFAULT 0 NOT NULL,
	"insurance_amount" bigint DEFAULT 0 NOT NULL,
	"fees_amount" bigint DEFAULT 0 NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debt_payments_total_positive" CHECK ("debt_payments"."total_amount" > 0),
	CONSTRAINT "debt_payments_components_non_negative" CHECK ("debt_payments"."principal_amount" >= 0 and "debt_payments"."interest_amount" >= 0 and "debt_payments"."insurance_amount" >= 0 and "debt_payments"."fees_amount" >= 0),
	CONSTRAINT "debt_payments_breakdown_sum_matches" CHECK ("debt_payments"."principal_amount" + "debt_payments"."interest_amount" + "debt_payments"."insurance_amount" + "debt_payments"."fees_amount" = "debt_payments"."total_amount")
);
--> statement-breakpoint
CREATE TABLE "debts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"ledger_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"creditor" text NOT NULL,
	"type" "debt_type" NOT NULL,
	"currency" text DEFAULT 'COP' NOT NULL,
	"initial_principal" bigint NOT NULL,
	"annual_rate_bps" integer DEFAULT 0 NOT NULL,
	"interest_method" "interest_method" NOT NULL,
	"installment_amount" bigint,
	"frequency" "debt_frequency" DEFAULT 'MONTHLY' NOT NULL,
	"total_installments" integer NOT NULL,
	"start_date" timestamp with time zone NOT NULL,
	"next_due_date" timestamp with time zone NOT NULL,
	"status" "debt_status" DEFAULT 'ACTIVE' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "debts_initial_principal_positive" CHECK ("debts"."initial_principal" > 0),
	CONSTRAINT "debts_annual_rate_bps_non_negative" CHECK ("debts"."annual_rate_bps" >= 0),
	CONSTRAINT "debts_total_installments_positive" CHECK ("debts"."total_installments" > 0)
);
--> statement-breakpoint
CREATE TABLE "goal_contributions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"goal_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"kind" "goal_contribution_kind" NOT NULL,
	"amount" bigint NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goal_contributions_amount_positive" CHECK ("goal_contributions"."amount" > 0)
);
--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"user_id" uuid,
	"type" "notification_type" NOT NULL,
	"dedupe_key" text NOT NULL,
	"title" text NOT NULL,
	"message" text NOT NULL,
	"metadata" text,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recurring_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"rule_id" uuid NOT NULL,
	"execution_key" text NOT NULL,
	"scheduled_for" timestamp with time zone NOT NULL,
	"transaction_id" uuid,
	"status" "recurring_execution_status" DEFAULT 'PENDING' NOT NULL,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recurring_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"type" "transaction_type" NOT NULL,
	"account_id" uuid NOT NULL,
	"destination_account_id" uuid,
	"category_id" uuid,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'COP' NOT NULL,
	"description" text NOT NULL,
	"notes" text,
	"frequency" "recurring_frequency" NOT NULL,
	"interval_days" integer,
	"timezone" text DEFAULT 'America/Bogota' NOT NULL,
	"start_date" timestamp with time zone NOT NULL,
	"end_date" timestamp with time zone,
	"next_occurrence_at" timestamp with time zone NOT NULL,
	"status" "recurring_rule_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recurring_rules_amount_positive" CHECK ("recurring_rules"."amount" > 0),
	CONSTRAINT "recurring_rules_supported_types" CHECK ("recurring_rules"."type" in ('INCOME', 'EXPENSE', 'TRANSFER')),
	CONSTRAINT "recurring_rules_transfer_destination" CHECK (("recurring_rules"."type" = 'TRANSFER' and "recurring_rules"."destination_account_id" is not null and "recurring_rules"."destination_account_id" <> "recurring_rules"."account_id") or ("recurring_rules"."type" <> 'TRANSFER' and "recurring_rules"."destination_account_id" is null))
);
--> statement-breakpoint
CREATE TABLE "savings_goals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"ledger_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"target_amount" bigint NOT NULL,
	"currency" text DEFAULT 'COP' NOT NULL,
	"target_date" timestamp with time zone,
	"priority" "savings_goal_priority" DEFAULT 'MEDIUM' NOT NULL,
	"status" "savings_goal_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "savings_goals_target_positive" CHECK ("savings_goals"."target_amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "budget_rollovers" ADD CONSTRAINT "budget_rollovers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_rollovers" ADD CONSTRAINT "budget_rollovers_source_budget_id_budgets_id_fk" FOREIGN KEY ("source_budget_id") REFERENCES "public"."budgets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budget_rollovers" ADD CONSTRAINT "budget_rollovers_target_budget_id_budgets_id_fk" FOREIGN KEY ("target_budget_id") REFERENCES "public"."budgets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_parent_budget_id_budgets_id_fk" FOREIGN KEY ("parent_budget_id") REFERENCES "public"."budgets"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_payments" ADD CONSTRAINT "debt_payments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_payments" ADD CONSTRAINT "debt_payments_debt_id_debts_id_fk" FOREIGN KEY ("debt_id") REFERENCES "public"."debts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_payments" ADD CONSTRAINT "debt_payments_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debt_payments" ADD CONSTRAINT "debt_payments_source_account_id_accounts_id_fk" FOREIGN KEY ("source_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "debts" ADD CONSTRAINT "debts_ledger_account_id_ledger_accounts_id_fk" FOREIGN KEY ("ledger_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_goal_id_savings_goals_id_fk" FOREIGN KEY ("goal_id") REFERENCES "public"."savings_goals"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goal_contributions" ADD CONSTRAINT "goal_contributions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_executions" ADD CONSTRAINT "recurring_executions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_executions" ADD CONSTRAINT "recurring_executions_rule_id_recurring_rules_id_fk" FOREIGN KEY ("rule_id") REFERENCES "public"."recurring_rules"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_executions" ADD CONSTRAINT "recurring_executions_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_destination_account_id_accounts_id_fk" FOREIGN KEY ("destination_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recurring_rules" ADD CONSTRAINT "recurring_rules_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_goals" ADD CONSTRAINT "savings_goals_ledger_account_id_ledger_accounts_id_fk" FOREIGN KEY ("ledger_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budget_rollovers_source_unique" ON "budget_rollovers" USING btree ("source_budget_id");--> statement-breakpoint
CREATE INDEX "budget_rollovers_workspace_index" ON "budget_rollovers" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "budgets_workspace_category_period_index" ON "budgets" USING btree ("workspace_id","category_id","start_date","end_date");--> statement-breakpoint
CREATE INDEX "budgets_workspace_status_index" ON "budgets" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "debt_payments_transaction_unique" ON "debt_payments" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "debt_payments_debt_occurred_index" ON "debt_payments" USING btree ("debt_id","occurred_at");--> statement-breakpoint
CREATE INDEX "debts_workspace_status_index" ON "debts" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "goal_contributions_goal_occurred_index" ON "goal_contributions" USING btree ("goal_id","occurred_at");--> statement-breakpoint
CREATE INDEX "goal_contributions_workspace_account_index" ON "goal_contributions" USING btree ("workspace_id","account_id");--> statement-breakpoint
CREATE UNIQUE INDEX "notifications_workspace_dedupe_unique" ON "notifications" USING btree ("workspace_id","dedupe_key");--> statement-breakpoint
CREATE INDEX "notifications_workspace_read_index" ON "notifications" USING btree ("workspace_id","read_at");--> statement-breakpoint
CREATE UNIQUE INDEX "recurring_executions_workspace_key_unique" ON "recurring_executions" USING btree ("workspace_id","execution_key");--> statement-breakpoint
CREATE INDEX "recurring_executions_workspace_status_index" ON "recurring_executions" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "recurring_executions_rule_scheduled_index" ON "recurring_executions" USING btree ("rule_id","scheduled_for");--> statement-breakpoint
CREATE INDEX "recurring_rules_workspace_status_next_index" ON "recurring_rules" USING btree ("workspace_id","status","next_occurrence_at");--> statement-breakpoint
CREATE INDEX "savings_goals_workspace_status_index" ON "savings_goals" USING btree ("workspace_id","status");