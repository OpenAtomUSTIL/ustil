import { boolean, doublePrecision, integer, pgEnum, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { users } from './users';

export const aiModelModeEnum = pgEnum('ai_model_mode', ['general', 'personal']);

/** 个人 AI 助手模型配置（BYOK，v13.0 阶段三）：与 users 解耦，随删号 CASCADE；API Key 经 v10.0 信封加密入库 */
export const userAiConfigs = pgTable('user_ai_configs', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  /** 用户偏好模式：general（站点通用限额模型）| personal（个人 BYOK 模型） */
  mode: aiModelModeEnum('mode').notNull().default('general'),
  /** 是否启用个人 BYOK 配置 */
  enabled: boolean('enabled').notNull().default(false),
  provider: text('provider').notNull().default('openai_compat'),
  baseUrl: text('base_url').notNull().default(''),
  /** AES-256-GCM 信封加密 token（CryptoService.seal('ai_api_key', ...)），严禁明文入库 */
  apiKeyEncrypted: text('api_key_encrypted'),
  model: text('model').notNull().default(''),
  temperature: doublePrecision('temperature').notNull().default(0.7),
  maxTokens: integer('max_tokens').notNull().default(1024),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdateFn(() => new Date()),
});
