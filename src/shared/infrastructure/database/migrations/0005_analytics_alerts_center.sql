CREATE TYPE "public"."notification_severity" AS ENUM('INFO', 'WARNING', 'CRITICAL');--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'UPCOMING_INSTALLMENT';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'OVERDUE_DEBT';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'UNUSUAL_SPENDING';--> statement-breakpoint
ALTER TYPE "public"."notification_type" ADD VALUE 'PENDING_SYNC';--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "severity" "notification_severity" DEFAULT 'WARNING' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "reference_type" text;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "reference_id" text;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "notifications_workspace_status_index" ON "notifications" USING btree ("workspace_id","resolved_at","severity","type");--> statement-breakpoint
CREATE INDEX "notifications_workspace_reference_index" ON "notifications" USING btree ("workspace_id","reference_type","reference_id");