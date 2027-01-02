import { Injectable } from '@nestjs/common';
import { and, asc, desc, eq, ilike, inArray, lte, or, sql } from 'drizzle-orm';
import { db, type DatabaseTransaction } from '../../db';
import {
  ragSyncRecords,
  ragSyncTasks,
  type RagSourceType,
  type RagSyncAction,
  type RagSyncStatus,
  type RagVisibility,
} from '../../db/schema';

export type RagSyncRecordRow = typeof ragSyncRecords.$inferSelect;
export type RagSyncTaskRow = typeof ragSyncTasks.$inferSelect;

// 固定常量 advisory lock key（防多实例同时消费 rag_sync_tasks）
export const RAG_SYNC_ADVISORY_LOCK_KEY = 73912001;

export interface EnqueueTaskInput {
  docKey: string;
  sourceType: RagSourceType;
  sourceId: string;
  action: RagSyncAction;
  visibility: RagVisibility;
  title?: string;
  slug?: string;
}

@Injectable()
export class RagRepository {
  /** 尝试获取非阻塞咨询锁，防止多实例并发同步 */
  async tryAcquireAdvisoryLock(): Promise<boolean> {
    const res = await db.execute<{ acquired: boolean }>(
      sql`select pg_try_advisory_lock(${RAG_SYNC_ADVISORY_LOCK_KEY}) as acquired`,
    );
    const first = res.rows[0] as { acquired?: boolean } | undefined;
    return Boolean(first?.acquired);
  }

  async releaseAdvisoryLock(): Promise<void> {
    await db.execute(sql`select pg_advisory_unlock(${RAG_SYNC_ADVISORY_LOCK_KEY})`);
  }

  async findRecordByDocKey(docKey: string, tx?: DatabaseTransaction): Promise<RagSyncRecordRow | null> {
    const client = tx ?? db;
    const rows = await client
      .select()
      .from(ragSyncRecords)
      .where(eq(ragSyncRecords.docKey, docKey))
      .limit(1);
    return rows[0] ?? null;
  }

  async findRecordById(id: string): Promise<RagSyncRecordRow | null> {
    const rows = await db
      .select()
      .from(ragSyncRecords)
      .where(eq(ragSyncRecords.id, id))
      .limit(1);
    return rows[0] ?? null;
  }

  async upsertRecord(data: {
    docKey: string;
    sourceType: RagSourceType;
    sourceId: string;
    visibility: RagVisibility;
    title: string;
    slug: string;
    contentHash?: string | null;
    externalDocId?: string | null;
    chunkCount?: number;
    syncStatus: RagSyncStatus;
    lastError?: string | null;
    syncedAt?: Date | null;
  }): Promise<RagSyncRecordRow> {
    const now = new Date();
    const existing = await this.findRecordByDocKey(data.docKey);
    if (!existing) {
      const inserted = await db
        .insert(ragSyncRecords)
        .values({
          docKey: data.docKey,
          sourceType: data.sourceType,
          sourceId: data.sourceId,
          visibility: data.visibility,
          title: data.title,
          slug: data.slug,
          contentHash: data.contentHash ?? null,
          externalDocId: data.externalDocId ?? null,
          chunkCount: data.chunkCount ?? 0,
          syncStatus: data.syncStatus,
          lastError: data.lastError ?? null,
          syncedAt: data.syncedAt ?? null,
          updatedAt: now,
        })
        .returning();
      return inserted[0];
    }
    const updated = await db
      .update(ragSyncRecords)
      .set({
        visibility: data.visibility,
        // 绝不以空串覆盖已有标题/slug，防止同步异常时丢失展示名称
        title: data.title || existing.title,
        slug: data.slug || existing.slug,
        ...(data.contentHash !== undefined ? { contentHash: data.contentHash } : {}),
        ...(data.externalDocId !== undefined ? { externalDocId: data.externalDocId } : {}),
        ...(data.chunkCount !== undefined ? { chunkCount: data.chunkCount } : {}),
        syncStatus: data.syncStatus,
        lastError: data.lastError ?? null,
        ...(data.syncedAt !== undefined ? { syncedAt: data.syncedAt } : {}),
        updatedAt: now,
      })
      .where(eq(ragSyncRecords.id, existing.id))
      .returning();
    return updated[0];
  }

  /** 按 docKey 合并去重入队（同一文档多次修改仅保留最新一条待执行任务，减少百炼 API 调用） */
  async enqueueTasks(items: EnqueueTaskInput[]): Promise<number> {
    if (items.length === 0) return 0;
    let count = 0;
    for (const item of items) {
      const existing = await db
        .select({ id: ragSyncTasks.id })
        .from(ragSyncTasks)
        .where(eq(ragSyncTasks.docKey, item.docKey))
        .limit(1);
      const now = new Date();
      if (existing[0]) {
        await db
          .update(ragSyncTasks)
          .set({
            sourceType: item.sourceType,
            sourceId: item.sourceId,
            action: item.action,
            visibility: item.visibility,
            attempts: 0,
            nextAttemptAt: now,
            lastError: null,
          })
          .where(eq(ragSyncTasks.id, existing[0].id));
      } else {
        await db.insert(ragSyncTasks).values({
          docKey: item.docKey,
          sourceType: item.sourceType,
          sourceId: item.sourceId,
          action: item.action,
          visibility: item.visibility,
          attempts: 0,
          maxAttempts: 5,
          nextAttemptAt: now,
        });
      }
      // 仅对非删除任务将记录状态推进为 PENDING（已 SYNCED 保留旧 hash，由消费端判重跳过）
      if (item.action === 'UPSERT') {
        const rec = await this.findRecordByDocKey(item.docKey);
        if (!rec) {
          await db.insert(ragSyncRecords).values({
            docKey: item.docKey,
            sourceType: item.sourceType,
            sourceId: item.sourceId,
            visibility: item.visibility,
            title: item.title ?? '',
            slug: item.slug ?? '',
            syncStatus: 'PENDING',
          }).onConflictDoNothing();
        } else if (rec.syncStatus === 'FAILED' || rec.syncStatus === 'DELETED' || (!rec.title && item.title) || (!rec.slug && item.slug)) {
          await db
            .update(ragSyncRecords)
            .set({
              ...(rec.syncStatus === 'FAILED' || rec.syncStatus === 'DELETED'
                ? { syncStatus: 'PENDING' as const, lastError: null }
                : {}),
              title: item.title || rec.title,
              slug: item.slug || rec.slug,
              updatedAt: now,
            })
            .where(eq(ragSyncRecords.id, rec.id));
        }
      }
      count += 1;
    }
    return count;
  }

  async claimDueTasks(limit: number): Promise<RagSyncTaskRow[]> {
    const now = new Date();
    return db
      .select()
      .from(ragSyncTasks)
      .where(lte(ragSyncTasks.nextAttemptAt, now))
      .orderBy(asc(ragSyncTasks.nextAttemptAt))
      .limit(limit);
  }

  async deleteTask(id: string): Promise<void> {
    await db.delete(ragSyncTasks).where(eq(ragSyncTasks.id, id));
  }

  async rescheduleTask(id: string, attempts: number, nextAttemptAt: Date, lastError: string): Promise<void> {
    await db
      .update(ragSyncTasks)
      .set({ attempts, nextAttemptAt, lastError: lastError.slice(0, 500) })
      .where(eq(ragSyncTasks.id, id));
  }

  async countPendingTasks(): Promise<number> {
    const rows = await db.select({ count: sql<number>`count(*)::int` }).from(ragSyncTasks);
    return rows[0]?.count ?? 0;
  }

  async getRecordCountsByStatus(): Promise<Record<RagSyncStatus, number>> {
    const rows = await db
      .select({ status: ragSyncRecords.syncStatus, count: sql<number>`count(*)::int` })
      .from(ragSyncRecords)
      .groupBy(ragSyncRecords.syncStatus);
    const counts: Record<RagSyncStatus, number> = {
      PENDING: 0,
      SYNCED: 0,
      FAILED: 0,
      DELETED: 0,
    };
    for (const row of rows) {
      counts[row.status] = row.count;
    }
    return counts;
  }

  async getRecordCountsByType(): Promise<Record<RagSourceType, number>> {
    const rows = await db
      .select({ sourceType: ragSyncRecords.sourceType, count: sql<number>`count(*)::int` })
      .from(ragSyncRecords)
      .where(eq(ragSyncRecords.syncStatus, 'SYNCED'))
      .groupBy(ragSyncRecords.sourceType);
    const counts: Record<RagSourceType, number> = {
      ARTICLE: 0,
      ANNOUNCEMENT: 0,
      ISSUE: 0,
      ISSUE_REPLY: 0,
      RESOURCE: 0,
      ASSIGNMENT: 0,
    };
    for (const row of rows) {
      counts[row.sourceType] = row.count;
    }
    return counts;
  }

  async listRecords(query: {
    page: number;
    pageSize: number;
    sourceType?: RagSourceType;
    syncStatus?: RagSyncStatus;
    keyword?: string;
  }): Promise<{ rows: RagSyncRecordRow[]; total: number }> {
    const conditions = [];
    if (query.sourceType) conditions.push(eq(ragSyncRecords.sourceType, query.sourceType));
    if (query.syncStatus) conditions.push(eq(ragSyncRecords.syncStatus, query.syncStatus));
    const trimmed = query.keyword?.trim();
    if (trimmed) {
      const pattern = `%${trimmed}%`;
      conditions.push(or(ilike(ragSyncRecords.title, pattern), ilike(ragSyncRecords.docKey, pattern)));
    }
    const where = conditions.length > 0 ? and(...conditions) : undefined;
    const [rows, countRows] = await Promise.all([
      db
        .select()
        .from(ragSyncRecords)
        .where(where)
        .orderBy(desc(ragSyncRecords.updatedAt))
        .limit(query.pageSize)
        .offset((query.page - 1) * query.pageSize),
      db.select({ count: sql<number>`count(*)::int` }).from(ragSyncRecords).where(where),
    ]);
    return { rows, total: countRows[0]?.count ?? 0 };
  }

  async findSyncedHashesByDocKeys(docKeys: string[]): Promise<Map<string, { contentHash: string | null; syncStatus: RagSyncStatus }>> {
    if (docKeys.length === 0) return new Map();
    const rows = await db
      .select({
        docKey: ragSyncRecords.docKey,
        contentHash: ragSyncRecords.contentHash,
        syncStatus: ragSyncRecords.syncStatus,
      })
      .from(ragSyncRecords)
      .where(inArray(ragSyncRecords.docKey, docKeys));
    return new Map(rows.map((r) => [r.docKey, { contentHash: r.contentHash, syncStatus: r.syncStatus }]));
  }
}
