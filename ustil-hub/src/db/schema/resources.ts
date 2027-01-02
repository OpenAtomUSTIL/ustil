import { boolean, index, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { v7 as uuidv7 } from 'uuid';
import { attachments } from './attachments';
import { users } from './users';

export const resourceCategoryEnum = pgEnum('resource_category', [
  'GITHUB',
  'EXAM',
  'EBOOK',
  'DOCUMENT',
  'OTHER',
  'ROADMAP',
  'TUTORIAL',
  'COMPETITION',
  'TOOL',
]);

export const ResourceCategory = {
  GITHUB: 'GITHUB',
  EXAM: 'EXAM',
  EBOOK: 'EBOOK',
  DOCUMENT: 'DOCUMENT',
  OTHER: 'OTHER',
  ROADMAP: 'ROADMAP',
  TUTORIAL: 'TUTORIAL',
  COMPETITION: 'COMPETITION',
  TOOL: 'TOOL',
} as const;
export type ResourceCategory = (typeof ResourceCategory)[keyof typeof ResourceCategory];

export const resourceStatusEnum = pgEnum('resource_status', [
  'PENDING',
  'PUBLISHED',
  'REJECTED',
]);

export const ResourceStatus = {
  PENDING: 'PENDING',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
} as const;
export type ResourceStatus = (typeof ResourceStatus)[keyof typeof ResourceStatus];

export const resources = pgTable(
  'resources',
  {
    id: uuid('id')
      .primaryKey()
      .$defaultFn(() => uuidv7()),
    title: text('title').notNull(),
    // URL 用 slug（不暴露裸 id）：创建时由标题生成，创建后不变；软删不回收
    slug: text('slug').notNull(),
    description: text('description'),
    // 外链 URL（支持与站内附件二选一或同时填写；存量数据均非空）
    url: text('url'),
    category: resourceCategoryEnum('category').notNull(),
    // 站内上传附件（可选，与 url 至少提供其一）
    attachmentId: uuid('attachment_id').references(() => attachments.id, { onDelete: 'set null' }),
    // 审核状态：普通成员（MEMBER）投稿默认 PENDING，WHEEL/ADMIN/ALUMNI 直接 PUBLISHED
    status: resourceStatusEnum('status').notNull().default('PUBLISHED'),
    reviewedBy: uuid('reviewed_by').references(() => users.id, { onDelete: 'set null' }),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewNote: text('review_note'),
    // 置顶标记（仅 WHEEL/ADMIN 可操作）
    pinned: boolean('pinned').notNull().default(false),
    pinnedAt: timestamp('pinned_at', { withTimezone: true }),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    // 软删除标记：非空即回收站中，普通查询排除；taggings 保留以便恢复
    deletedAt: timestamp('deleted_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdateFn(() => new Date()),
  },
  (t) => [
    index('resources_creator_id_idx').on(t.creatorId),
    index('resources_category_idx').on(t.category),
    index('resources_status_idx').on(t.status),
    index('resources_pinned_idx').on(t.pinned),
    index('resources_created_at_idx').on(t.createdAt),
    index('resources_deleted_at_idx').on(t.deletedAt),
    index('resources_attachment_id_idx').on(t.attachmentId),
    uniqueIndex('resources_slug_key').on(t.slug),
  ],
);
