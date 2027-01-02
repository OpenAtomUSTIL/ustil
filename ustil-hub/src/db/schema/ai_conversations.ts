import { index, integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { users } from './users';

/** AI 问答会话（v13.0 阶段三）：随用户删号 CASCADE */
export const aiConversations = pgTable(
  'ai_conversations',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('新对话'),
    sourceContextType: text('source_context_type'),
    sourceContextId: uuid('source_context_id'),
    modelMode: text('model_mode').notNull().default('general'),
    messageCount: integer('message_count').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (t) => [
    index('ai_conversations_user_updated_idx').on(t.userId, t.updatedAt),
  ],
);
