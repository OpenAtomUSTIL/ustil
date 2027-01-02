import { index, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { ragSourceTypeEnum, ragVisibilityEnum } from './rag_sync_records';

export const ragSyncActionEnum = pgEnum('rag_sync_action', ['UPSERT', 'DELETE']);

export const RagSyncAction = {
  UPSERT: 'UPSERT',
  DELETE: 'DELETE',
} as const;
export type RagSyncAction = (typeof RagSyncAction)[keyof typeof RagSyncAction];

/** RAG 增量同步出站任务表（仿 0016_file_deletion_outbox，不依赖 BullMQ，失败指数退避重试） */
export const ragSyncTasks = pgTable(
  'rag_sync_tasks',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    docKey: text('doc_key').notNull(),
    sourceType: ragSourceTypeEnum('source_type').notNull(),
    sourceId: uuid('source_id').notNull(),
    action: ragSyncActionEnum('action').notNull(),
    visibility: ragVisibilityEnum('visibility').notNull(),
    attempts: integer('attempts').notNull().default(0),
    maxAttempts: integer('max_attempts').notNull().default(5),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true }).notNull().defaultNow(),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('rag_sync_tasks_next_attempt_idx').on(t.nextAttemptAt),
    index('rag_sync_tasks_doc_key_idx').on(t.docKey),
  ],
);
