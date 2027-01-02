import { index, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';

export const ragSourceTypeEnum = pgEnum('rag_source_type', [
  'ARTICLE',
  'ANNOUNCEMENT',
  'ISSUE',
  'ISSUE_REPLY',
  'RESOURCE',
  'ASSIGNMENT',
]);

export const ragVisibilityEnum = pgEnum('rag_visibility', ['PUBLIC_ALL', 'MEMBER_PLUS']);

export const ragSyncStatusEnum = pgEnum('rag_sync_status', ['PENDING', 'SYNCED', 'FAILED', 'DELETED']);

export const RagSourceType = {
  ARTICLE: 'ARTICLE',
  ANNOUNCEMENT: 'ANNOUNCEMENT',
  ISSUE: 'ISSUE',
  ISSUE_REPLY: 'ISSUE_REPLY',
  RESOURCE: 'RESOURCE',
  ASSIGNMENT: 'ASSIGNMENT',
} as const;
export type RagSourceType = (typeof RagSourceType)[keyof typeof RagSourceType];

export const RagVisibility = {
  PUBLIC_ALL: 'PUBLIC_ALL',
  MEMBER_PLUS: 'MEMBER_PLUS',
} as const;
export type RagVisibility = (typeof RagVisibility)[keyof typeof RagVisibility];

export const RagSyncStatus = {
  PENDING: 'PENDING',
  SYNCED: 'SYNCED',
  FAILED: 'FAILED',
  DELETED: 'DELETED',
} as const;
export type RagSyncStatus = (typeof RagSyncStatus)[keyof typeof RagSyncStatus];

/** 本地 RAG 内容同步状态与外部文档映射表（PostgreSQL 为唯一真源） */
export const ragSyncRecords = pgTable(
  'rag_sync_records',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    /** 确定性文档键，如 ARTICLE:<uuid> / ISSUE_REPLY:<uuid> */
    docKey: text('doc_key').notNull(),
    sourceType: ragSourceTypeEnum('source_type').notNull(),
    sourceId: uuid('source_id').notNull(),
    visibility: ragVisibilityEnum('visibility').notNull(),
    title: text('title').notNull().default(''),
    slug: text('slug').notNull().default(''),
    /** 规范化内容 SHA-256，未变更时跳过外部同步节省额度 */
    contentHash: text('content_hash'),
    /** 百炼侧文档/文件 ID，用于更新或删除 */
    externalDocId: text('external_doc_id'),
    chunkCount: integer('chunk_count').notNull().default(0),
    syncStatus: ragSyncStatusEnum('sync_status').notNull().default('PENDING'),
    lastError: text('last_error'),
    syncedAt: timestamp('synced_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (t) => [
    uniqueIndex('rag_sync_records_doc_key_key').on(t.docKey),
    index('rag_sync_records_source_idx').on(t.sourceType, t.sourceId),
    index('rag_sync_records_status_idx').on(t.syncStatus),
    index('rag_sync_records_updated_at_idx').on(t.updatedAt),
  ],
);
