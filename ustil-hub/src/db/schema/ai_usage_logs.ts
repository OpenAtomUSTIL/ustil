import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { aiModelModeEnum } from './user_ai_configs';

/**
 * AI 调用用量账本（追加写，独立于 ai_conversations / ai_messages）：
 * - 不加 FK 关联会话与用户（对齐 audit_logs / login_logs），删除单条会话、清空历史对话或删号均不会导致历史用量与统计消失；
 * - 严格区分 model_mode（'general' | 'personal'），通用配额与全站熔断仅统计 'general'，个人 BYOK 独立留痕。
 */
export const aiUsageLogs = pgTable(
  'ai_usage_logs',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    userId: uuid('user_id').notNull(),
    userRole: text('user_role').notNull(),
    conversationId: uuid('conversation_id'),
    modelMode: aiModelModeEnum('model_mode').notNull(),
    model: text('model'),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('ai_usage_logs_user_created_idx').on(t.userId, t.createdAt),
    index('ai_usage_logs_mode_created_idx').on(t.modelMode, t.createdAt),
    index('ai_usage_logs_created_idx').on(t.createdAt),
  ],
);
