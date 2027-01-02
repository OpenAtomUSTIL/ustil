CREATE TABLE "ai_usage_logs" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"user_role" text NOT NULL,
	"conversation_id" uuid,
	"model_mode" "ai_model_mode" NOT NULL,
	"model" text,
	"prompt_tokens" integer DEFAULT 0 NOT NULL,
	"completion_tokens" integer DEFAULT 0 NOT NULL,
	"total_tokens" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ai_usage_logs_user_created_idx" ON "ai_usage_logs" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_logs_mode_created_idx" ON "ai_usage_logs" USING btree ("model_mode","created_at");--> statement-breakpoint
CREATE INDEX "ai_usage_logs_created_idx" ON "ai_usage_logs" USING btree ("created_at");--> statement-breakpoint
-- 兼容存量数据：将既有 ai_messages 中已落库的 assistant 历史调用回填至独立用量账本（严格区分 personal 与 general）
INSERT INTO "ai_usage_logs" (
	"user_id",
	"user_role",
	"conversation_id",
	"model_mode",
	"model",
	"prompt_tokens",
	"completion_tokens",
	"total_tokens",
	"created_at"
)
SELECT
	c."user_id",
	COALESCE(u."role"::text, 'MEMBER'),
	m."conversation_id",
	CASE WHEN m."model_mode" = 'personal' THEN 'personal'::"ai_model_mode" ELSE 'general'::"ai_model_mode" END,
	m."model",
	COALESCE(m."prompt_tokens", 0),
	COALESCE(m."completion_tokens", 0),
	COALESCE(m."total_tokens", 0),
	m."created_at"
FROM "ai_messages" m
INNER JOIN "ai_conversations" c ON c."id" = m."conversation_id"
LEFT JOIN "users" u ON u."id" = c."user_id"
WHERE m."role" = 'assistant';
