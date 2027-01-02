import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './users';

/** AI 每日配额与全站熔断配置（v13.0 阶段三）：管理员在线调整，role 取值 MEMBER|ALUMNI|WHEEL|ADMIN|GLOBAL（VISITOR 固定禁用不入表） */
export const aiQuotaConfigs = pgTable('ai_quota_configs', {
  role: text('role').primaryKey(),
  dailyCallLimit: integer('daily_call_limit').notNull(),
  dailyTokenLimit: integer('daily_token_limit').notNull(),
  updatedBy: uuid('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date()),
});
