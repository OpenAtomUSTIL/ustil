CREATE TYPE "public"."rag_source_type" AS ENUM('ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE', 'ASSIGNMENT');--> statement-breakpoint
CREATE TYPE "public"."rag_sync_status" AS ENUM('PENDING', 'SYNCED', 'FAILED', 'DELETED');--> statement-breakpoint
CREATE TYPE "public"."rag_visibility" AS ENUM('PUBLIC_ALL', 'MEMBER_PLUS');--> statement-breakpoint
CREATE TYPE "public"."rag_sync_action" AS ENUM('UPSERT', 'DELETE');--> statement-breakpoint
CREATE TABLE "rag_sync_records" (
	"id" uuid PRIMARY KEY NOT NULL,
	"doc_key" text NOT NULL,
	"source_type" "rag_source_type" NOT NULL,
	"source_id" uuid NOT NULL,
	"visibility" "rag_visibility" NOT NULL,
	"title" text DEFAULT '' NOT NULL,
	"slug" text DEFAULT '' NOT NULL,
	"content_hash" text,
	"external_doc_id" text,
	"chunk_count" integer DEFAULT 0 NOT NULL,
	"sync_status" "rag_sync_status" DEFAULT 'PENDING' NOT NULL,
	"last_error" text,
	"synced_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "rag_sync_tasks" (
	"id" uuid PRIMARY KEY NOT NULL,
	"doc_key" text NOT NULL,
	"source_type" "rag_source_type" NOT NULL,
	"source_id" uuid NOT NULL,
	"action" "rag_sync_action" NOT NULL,
	"visibility" "rag_visibility" NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"max_attempts" integer DEFAULT 5 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "rag_sync_records_doc_key_key" ON "rag_sync_records" USING btree ("doc_key");--> statement-breakpoint
CREATE INDEX "rag_sync_records_source_idx" ON "rag_sync_records" USING btree ("source_type","source_id");--> statement-breakpoint
CREATE INDEX "rag_sync_records_status_idx" ON "rag_sync_records" USING btree ("sync_status");--> statement-breakpoint
CREATE INDEX "rag_sync_records_updated_at_idx" ON "rag_sync_records" USING btree ("updated_at");--> statement-breakpoint
CREATE INDEX "rag_sync_tasks_next_attempt_idx" ON "rag_sync_tasks" USING btree ("next_attempt_at");--> statement-breakpoint
CREATE INDEX "rag_sync_tasks_doc_key_idx" ON "rag_sync_tasks" USING btree ("doc_key");