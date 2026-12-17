CREATE TYPE "public"."account_type" AS ENUM('SAVINGS', 'CHECKING', 'CASH', 'DIGITAL_WALLET', 'CREDIT_CARD', 'INVESTMENT');--> statement-breakpoint
CREATE TYPE "public"."category_type" AS ENUM('INCOME', 'EXPENSE');--> statement-breakpoint
CREATE TYPE "public"."ledger_account_kind" AS ENUM('ASSET', 'LIABILITY', 'INCOME', 'EXPENSE', 'EQUITY');--> statement-breakpoint
CREATE TYPE "public"."transaction_status" AS ENUM('DRAFT', 'POSTED');--> statement-breakpoint
CREATE TYPE "public"."transaction_type" AS ENUM('INCOME', 'EXPENSE', 'TRANSFER', 'ADJUSTMENT', 'CREDIT_CARD_PURCHASE', 'CREDIT_CARD_PAYMENT', 'REVERSAL');--> statement-breakpoint
CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"ledger_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"institution" text,
	"type" "account_type" NOT NULL,
	"currency" text DEFAULT 'COP' NOT NULL,
	"initial_balance" bigint DEFAULT 0 NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"credit_limit" bigint,
	"billing_day" smallint,
	"payment_due_day" smallint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "accounts_credit_limit_positive" CHECK ("accounts"."credit_limit" is null or "accounts"."credit_limit" > 0),
	CONSTRAINT "accounts_billing_day_range" CHECK ("accounts"."billing_day" is null or ("accounts"."billing_day" >= 1 and "accounts"."billing_day" <= 31)),
	CONSTRAINT "accounts_payment_due_day_range" CHECK ("accounts"."payment_due_day" is null or ("accounts"."payment_due_day" >= 1 and "accounts"."payment_due_day" <= 31))
);
--> statement-breakpoint
CREATE TABLE "categories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"parent_id" uuid,
	"ledger_account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"type" "category_type" NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_no_self_parent" CHECK ("categories"."parent_id" is null or "categories"."parent_id" <> "categories"."id")
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"transaction_id" uuid NOT NULL,
	"ledger_account_id" uuid NOT NULL,
	"debit" bigint DEFAULT 0 NOT NULL,
	"credit" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'COP' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "journal_entries_single_side_positive" CHECK (("journal_entries"."debit" > 0 and "journal_entries"."credit" = 0) or ("journal_entries"."credit" > 0 and "journal_entries"."debit" = 0))
);
--> statement-breakpoint
CREATE TABLE "ledger_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text,
	"name" text NOT NULL,
	"kind" "ledger_account_kind" NOT NULL,
	"currency" text DEFAULT 'COP' NOT NULL,
	"is_system" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "transaction_tags" (
	"transaction_id" uuid NOT NULL,
	"tag" text NOT NULL,
	CONSTRAINT "transaction_tags_transaction_id_tag_pk" PRIMARY KEY("transaction_id","tag")
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"type" "transaction_type" NOT NULL,
	"status" "transaction_status" DEFAULT 'POSTED' NOT NULL,
	"account_id" uuid NOT NULL,
	"destination_account_id" uuid,
	"category_id" uuid,
	"amount" bigint NOT NULL,
	"currency" text DEFAULT 'COP' NOT NULL,
	"occurred_at" timestamp with time zone NOT NULL,
	"posted_at" timestamp with time zone,
	"description" text NOT NULL,
	"notes" text,
	"reason" text,
	"installments" smallint,
	"idempotency_key" text,
	"reversal_of_id" uuid,
	"replaced_by_id" uuid,
	"reversed_at" timestamp with time zone,
	"created_by_user_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "transactions_amount_positive" CHECK ("transactions"."amount" > 0),
	CONSTRAINT "transactions_status_posted_at_coherent" CHECK (("transactions"."status" = 'DRAFT' and "transactions"."posted_at" is null) or ("transactions"."status" = 'POSTED' and "transactions"."posted_at" is not null)),
	CONSTRAINT "transactions_destination_account_rule" CHECK (("transactions"."type" in ('TRANSFER', 'CREDIT_CARD_PAYMENT') and "transactions"."destination_account_id" is not null and "transactions"."destination_account_id" <> "transactions"."account_id") or ("transactions"."type" not in ('TRANSFER', 'CREDIT_CARD_PAYMENT') and "transactions"."destination_account_id" is null)),
	CONSTRAINT "transactions_adjustment_reversal_reason" CHECK ("transactions"."type" not in ('ADJUSTMENT', 'REVERSAL') or ("transactions"."reason" is not null and length(btrim("transactions"."reason")) > 0)),
	CONSTRAINT "transactions_installments_positive" CHECK ("transactions"."installments" is null or "transactions"."installments" >= 1)
);
--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_ledger_account_id_ledger_accounts_id_fk" FOREIGN KEY ("ledger_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_parent_id_categories_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_ledger_account_id_ledger_accounts_id_fk" FOREIGN KEY ("ledger_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_ledger_account_id_ledger_accounts_id_fk" FOREIGN KEY ("ledger_account_id") REFERENCES "public"."ledger_accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_accounts" ADD CONSTRAINT "ledger_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transaction_tags" ADD CONSTRAINT "transaction_tags_transaction_id_transactions_id_fk" FOREIGN KEY ("transaction_id") REFERENCES "public"."transactions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_destination_account_id_accounts_id_fk" FOREIGN KEY ("destination_account_id") REFERENCES "public"."accounts"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_reversal_of_id_transactions_id_fk" FOREIGN KEY ("reversal_of_id") REFERENCES "public"."transactions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_replaced_by_id_transactions_id_fk" FOREIGN KEY ("replaced_by_id") REFERENCES "public"."transactions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_created_by_user_id_users_id_fk" FOREIGN KEY ("created_by_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_ledger_account_unique" ON "accounts" USING btree ("ledger_account_id");--> statement-breakpoint
CREATE INDEX "accounts_workspace_type_index" ON "accounts" USING btree ("workspace_id","type");--> statement-breakpoint
CREATE UNIQUE INDEX "accounts_workspace_lower_name_unique" ON "accounts" USING btree ("workspace_id",lower("name"));--> statement-breakpoint
CREATE INDEX "categories_workspace_type_index" ON "categories" USING btree ("workspace_id","type");--> statement-breakpoint
CREATE INDEX "categories_workspace_parent_index" ON "categories" USING btree ("workspace_id","parent_id");--> statement-breakpoint
CREATE INDEX "journal_entries_transaction_id_index" ON "journal_entries" USING btree ("transaction_id");--> statement-breakpoint
CREATE INDEX "journal_entries_workspace_ledger_index" ON "journal_entries" USING btree ("workspace_id","ledger_account_id");--> statement-breakpoint
CREATE INDEX "ledger_accounts_workspace_kind_index" ON "ledger_accounts" USING btree ("workspace_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "ledger_accounts_workspace_code_currency_unique" ON "ledger_accounts" USING btree ("workspace_id","code","currency") WHERE "ledger_accounts"."code" is not null;--> statement-breakpoint
CREATE INDEX "transaction_tags_tag_index" ON "transaction_tags" USING btree ("tag");--> statement-breakpoint
CREATE INDEX "transactions_workspace_occurred_id_index" ON "transactions" USING btree ("workspace_id","occurred_at","id");--> statement-breakpoint
CREATE INDEX "transactions_workspace_type_occurred_index" ON "transactions" USING btree ("workspace_id","type","occurred_at");--> statement-breakpoint
CREATE INDEX "transactions_workspace_category_occurred_index" ON "transactions" USING btree ("workspace_id","category_id","occurred_at");--> statement-breakpoint
CREATE INDEX "transactions_workspace_account_occurred_index" ON "transactions" USING btree ("workspace_id","account_id","occurred_at");--> statement-breakpoint
CREATE INDEX "transactions_workspace_status_index" ON "transactions" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_workspace_idempotency_unique" ON "transactions" USING btree ("workspace_id","idempotency_key") WHERE "transactions"."idempotency_key" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "transactions_reversal_of_unique" ON "transactions" USING btree ("reversal_of_id") WHERE "transactions"."reversal_of_id" is not null;