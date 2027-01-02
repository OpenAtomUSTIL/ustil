import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, gte, inArray, sql } from 'drizzle-orm';
import { db } from '../../db';
import {
  aiConversations,
  aiMessages,
  aiQuotaConfigs,
  aiUsageLogs,
  userAiConfigs,
  type AiCitationStored,
} from '../../db/schema';

export type UserAiConfigRow = typeof userAiConfigs.$inferSelect;
export type AiConversationRow = typeof aiConversations.$inferSelect;
export type AiMessageRow = typeof aiMessages.$inferSelect;
export type AiQuotaConfigRow = typeof aiQuotaConfigs.$inferSelect;
export type AiUsageLogRow = typeof aiUsageLogs.$inferSelect;

@Injectable()
export class AiRepository {
  // ===== 个人模型配置（BYOK） =====

  async findUserConfig(userId: string): Promise<UserAiConfigRow | null> {
    const rows = await db.select().from(userAiConfigs).where(eq(userAiConfigs.userId, userId)).limit(1);
    return rows[0] ?? null;
  }

  async upsertUserConfig(
    userId: string,
    patch: Partial<{
      mode: 'general' | 'personal';
      enabled: boolean;
      provider: string;
      baseUrl: string;
      apiKeyEncrypted: string | null;
      model: string;
      temperature: number;
      maxTokens: number;
    }>,
  ): Promise<UserAiConfigRow> {
    const existing = await this.findUserConfig(userId);
    if (!existing) {
      const inserted = await db
        .insert(userAiConfigs)
        .values({
          userId,
          mode: patch.mode ?? 'general',
          enabled: patch.enabled ?? false,
          provider: patch.provider ?? 'openai_compat',
          baseUrl: patch.baseUrl ?? '',
          apiKeyEncrypted: patch.apiKeyEncrypted ?? null,
          model: patch.model ?? '',
          temperature: patch.temperature ?? 0.7,
          maxTokens: patch.maxTokens ?? 1024,
          updatedAt: new Date(),
        })
        .returning();
      return inserted[0];
    }
    const updated = await db
      .update(userAiConfigs)
      .set({
        ...patch,
        updatedAt: new Date(),
      })
      .where(eq(userAiConfigs.userId, userId))
      .returning();
    return updated[0];
  }

  async countActivePersonalConfigs(): Promise<number> {
    const rows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(userAiConfigs)
      .where(and(eq(userAiConfigs.enabled, true), eq(userAiConfigs.mode, 'personal')));
    return rows[0]?.count ?? 0;
  }

  // ===== 会话与消息 =====

  async listConversations(
    userId: string,
    page: number,
    pageSize: number,
  ): Promise<{ rows: AiConversationRow[]; total: number }> {
    const where = eq(aiConversations.userId, userId);
    const [rows, countRows] = await Promise.all([
      db
        .select()
        .from(aiConversations)
        .where(where)
        .orderBy(desc(aiConversations.updatedAt))
        .limit(pageSize)
        .offset((page - 1) * pageSize),
      db.select({ count: sql<number>`count(*)::int` }).from(aiConversations).where(where),
    ]);
    return { rows: rows, total: countRows[0]?.count ?? 0 };
  }

  async findConversationById(id: string): Promise<AiConversationRow | null> {
    const rows = await db.select().from(aiConversations).where(eq(aiConversations.id, id)).limit(1);
    return rows[0] ?? null;
  }

  async insertConversation(data: {
    userId: string;
    title: string;
    sourceContextType?: string | null;
    sourceContextId?: string | null;
    modelMode: 'general' | 'personal';
  }): Promise<AiConversationRow> {
    const inserted = await db
      .insert(aiConversations)
      .values({
        userId: data.userId,
        title: data.title,
        sourceContextType: data.sourceContextType ?? null,
        sourceContextId: data.sourceContextId ?? null,
        modelMode: data.modelMode,
        messageCount: 0,
      })
      .returning();
    return inserted[0];
  }

  async updateConversationMeta(
    id: string,
    patch: { title?: string; modelMode?: 'general' | 'personal'; incrementMessagesBy?: number },
  ): Promise<void> {
    await db
      .update(aiConversations)
      .set({
        ...(patch.title !== undefined ? { title: patch.title } : {}),
        ...(patch.modelMode !== undefined ? { modelMode: patch.modelMode } : {}),
        ...(patch.incrementMessagesBy
          ? { messageCount: sql`${aiConversations.messageCount} + ${patch.incrementMessagesBy}` }
          : {}),
        updatedAt: new Date(),
      })
      .where(eq(aiConversations.id, id));
  }

  async deleteConversation(id: string): Promise<boolean> {
    const deleted = await db.delete(aiConversations).where(eq(aiConversations.id, id)).returning({ id: aiConversations.id });
    return deleted.length > 0;
  }

  async deleteAllConversations(userId: string): Promise<number> {
    const deleted = await db.delete(aiConversations).where(eq(aiConversations.userId, userId)).returning({ id: aiConversations.id });
    return deleted.length;
  }

  async listMessagesByConversation(conversationId: string, limit = 200): Promise<AiMessageRow[]> {
    return db
      .select()
      .from(aiMessages)
      .where(eq(aiMessages.conversationId, conversationId))
      .orderBy(asc(aiMessages.createdAt))
      .limit(limit);
  }

  async insertMessage(data: {
    conversationId: string;
    role: 'user' | 'assistant';
    content: string;
    citations?: AiCitationStored[] | null;
    model?: string | null;
    modelMode?: 'general' | 'personal' | null;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  }): Promise<AiMessageRow> {
    const inserted = await db
      .insert(aiMessages)
      .values({
        conversationId: data.conversationId,
        role: data.role,
        content: data.content,
        citations: data.citations ?? null,
        model: data.model ?? null,
        modelMode: data.modelMode ?? null,
        promptTokens: data.promptTokens ?? 0,
        completionTokens: data.completionTokens ?? 0,
        totalTokens: data.totalTokens ?? 0,
      })
      .returning();
    return inserted[0];
  }

  // ===== 独立追加写用量账本（ai_usage_logs：删对话/清空历史绝不影响） =====

  async insertUsageLog(data: {
    userId: string;
    userRole: string;
    conversationId?: string | null;
    modelMode: 'general' | 'personal';
    model?: string | null;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  }): Promise<AiUsageLogRow> {
    const inserted = await db
      .insert(aiUsageLogs)
      .values({
        userId: data.userId,
        userRole: data.userRole,
        conversationId: data.conversationId ?? null,
        modelMode: data.modelMode,
        model: data.model ?? null,
        promptTokens: Math.max(0, Math.floor(data.promptTokens ?? 0)),
        completionTokens: Math.max(0, Math.floor(data.completionTokens ?? 0)),
        totalTokens: Math.max(0, Math.floor(data.totalTokens ?? 0)),
      })
      .returning();
    return inserted[0];
  }

  async listUsageLogsSince(
    since: Date,
    filter?: { userId?: string; modelMode?: 'general' | 'personal' },
  ): Promise<AiUsageLogRow[]> {
    const conditions = [gte(aiUsageLogs.createdAt, since)];
    if (filter?.userId) conditions.push(eq(aiUsageLogs.userId, filter.userId));
    if (filter?.modelMode) conditions.push(eq(aiUsageLogs.modelMode, filter.modelMode));
    return db
      .select()
      .from(aiUsageLogs)
      .where(and(...conditions))
      .orderBy(asc(aiUsageLogs.createdAt));
  }

  /** 聚合指定时间点后的调用次数与 Token（支持按 userId / modelMode 严格过滤） */
  async sumUsageSince(
    since: Date,
    filter?: { userId?: string; modelMode?: 'general' | 'personal' },
  ): Promise<{ calls: number; tokens: number }> {
    const conditions = [gte(aiUsageLogs.createdAt, since)];
    if (filter?.userId) conditions.push(eq(aiUsageLogs.userId, filter.userId));
    if (filter?.modelMode) conditions.push(eq(aiUsageLogs.modelMode, filter.modelMode));
    const rows = await db
      .select({
        calls: sql<number>`count(*)::int`,
        tokens: sql<number>`coalesce(sum(${aiUsageLogs.totalTokens}), 0)::int`,
      })
      .from(aiUsageLogs)
      .where(and(...conditions));
    return {
      calls: rows[0]?.calls ?? 0,
      tokens: rows[0]?.tokens ?? 0,
    };
  }

  // ===== 后台配额配置 =====

  async listQuotaConfigs(): Promise<AiQuotaConfigRow[]> {
    return db.select().from(aiQuotaConfigs);
  }

  async upsertQuotaConfigs(
    entries: Array<{ role: string; dailyCallLimit: number; dailyTokenLimit: number; updatedBy: string }>,
  ): Promise<void> {
    if (entries.length === 0) return;
    const now = new Date();
    for (const entry of entries) {
      await db
        .insert(aiQuotaConfigs)
        .values({
          role: entry.role,
          dailyCallLimit: entry.dailyCallLimit,
          dailyTokenLimit: entry.dailyTokenLimit,
          updatedBy: entry.updatedBy,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: aiQuotaConfigs.role,
          set: {
            dailyCallLimit: entry.dailyCallLimit,
            dailyTokenLimit: entry.dailyTokenLimit,
            updatedBy: entry.updatedBy,
            updatedAt: now,
          },
        });
    }
  }

  async listUserRolesByIds(userIds: string[]): Promise<Map<string, string>> {
    if (userIds.length === 0) return new Map();
    const { users } = await import('../../db/schema');
    const rows = await db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(inArray(users.id, userIds));
    return new Map(rows.map((r) => [r.id, r.role]));
  }
}
