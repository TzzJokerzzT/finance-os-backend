CREATE TYPE "public"."report_export_status" AS ENUM('READY', 'EXPIRED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."report_format" AS ENUM('XLSX', 'PDF');--> statement-breakpoint
CREATE TYPE "public"."report_type" AS ENUM('TRANSACTIONS', 'INCOME_EXPENSES', 'BALANCES', 'FINANCIAL_SUMMARY', 'DEBTS', 'DEBT_AMORTIZATION', 'SAVINGS_GOALS', 'ANNUAL_CONSOLIDATED');--> statement-breakpoint
CREATE TABLE "report_exports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"created_by" uuid,
	"report_type" "report_type" NOT NULL,
	"format" "report_format" NOT NULL,
	"status" "report_export_status" DEFAULT 'READY' NOT NULL,
	"filename" text NOT NULL,
	"storage_key" text NOT NULL,
	"content_type" text NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"row_count" integer DEFAULT 0 NOT NULL,
	"filters_json" jsonb NOT NULL,
	"summary_json" jsonb NOT NULL,
	"period_from" timestamp with time zone,
	"period_to" timestamp with time zone,
	"year" integer,
	"regenerated_from_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "report_exports" ADD CONSTRAINT "report_exports_regenerated_from_id_report_exports_id_fk" FOREIGN KEY ("regenerated_from_id") REFERENCES "public"."report_exports"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "report_exports_storage_key_unique" ON "report_exports" USING btree ("storage_key");--> statement-breakpoint
CREATE INDEX "report_exports_workspace_created_index" ON "report_exports" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "report_exports_workspace_type_index" ON "report_exports" USING btree ("workspace_id","report_type","format");--> statement-breakpoint
CREATE INDEX "report_exports_workspace_expires_index" ON "report_exports" USING btree ("workspace_id","expires_at");