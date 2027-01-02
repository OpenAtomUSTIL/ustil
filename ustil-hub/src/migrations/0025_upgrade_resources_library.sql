CREATE TYPE "public"."resource_status" AS ENUM('PENDING', 'PUBLISHED', 'REJECTED');--> statement-breakpoint
ALTER TYPE "public"."resource_category" ADD VALUE 'ROADMAP';--> statement-breakpoint
ALTER TYPE "public"."resource_category" ADD VALUE 'TUTORIAL';--> statement-breakpoint
ALTER TYPE "public"."resource_category" ADD VALUE 'COMPETITION';--> statement-breakpoint
ALTER TYPE "public"."resource_category" ADD VALUE 'TOOL';--> statement-breakpoint
ALTER TABLE "resources" ALTER COLUMN "url" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN "attachment_id" uuid;--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN "status" "resource_status" DEFAULT 'PUBLISHED' NOT NULL;--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN "reviewed_by" uuid;--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "resources" ADD COLUMN "pinned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "resources" ADD CONSTRAINT "resources_attachment_id_attachments_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachments"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resources" ADD CONSTRAINT "resources_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "resources_status_idx" ON "resources" USING btree ("status");--> statement-breakpoint
CREATE INDEX "resources_pinned_idx" ON "resources" USING btree ("pinned");--> statement-breakpoint
CREATE INDEX "resources_attachment_id_idx" ON "resources" USING btree ("attachment_id");