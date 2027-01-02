import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { aiConversations } from './ai_conversations';

export const aiMessageRoleEnum = pgEnum('ai_message_role', ['user', 'assistant']);

export interface AiCitationStored {
  index: number;
  sourceType: string;
  sourceId: string;
  title: string;
  slug: string;
  urlPath: string;
  excerpt: string;
}

/** AI 对话消息与 Token 用量留痕（v13.0 阶段三）：随会话删除 CASCADE */
export const aiMessages = pgTable(
  'ai_messages',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    conversationId: uuid('conversation_id')
      .notNull()
      .references(() => aiConversations.id, { onDelete: 'cascade' }),
    role: aiMessageRoleEnum('role').notNull(),
    content: text('content').notNull(),
    citations: jsonb('citations').$type<AiCitationStored[] | null>(),
    model: text('model'),
    modelMode: text('model_mode'),
    promptTokens: integer('prompt_tokens').notNull().default(0),
    completionTokens: integer('completion_tokens').notNull().default(0),
    totalTokens: integer('total_tokens').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('ai_messages_conversation_created_idx').on(t.conversationId, t.createdAt),
  ],
);
