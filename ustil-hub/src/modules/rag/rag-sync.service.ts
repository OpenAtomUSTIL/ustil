import { ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { Page } from '../../common/dto/page';
import { AppConfig } from '../../config/configuration';
import { RagSourceType, RagSyncStatus, RagVisibility } from '../../db/schema';
import { AuditLogService } from '../audit/audit-log.service';
import { computeContentHash } from './rag-chunker';
import { RagRepository, RagSyncRecordRow } from './rag.repository';
import { RagSourceLoaderService } from './rag-source-loader.service';
import { ALL_RAG_SOURCE_TYPES, RAG_STORE, RagHealthView, RagStore } from './rag.types';

export interface RagSyncRecordView {
  id: string;
  docKey: string;
  sourceType: RagSourceType;
  sourceId: string;
  visibility: RagVisibility;
  title: string;
  slug: string;
  chunkCount: number;
  syncStatus: RagSyncStatus;
  lastError: string | null;
  syncedAt: string | null;
  updatedAt: string;
}

export interface RagStatusView {
  driver: 'bailian' | 'none';
  health: RagHealthView;
  counts: Record<RagSyncStatus, number>;
  pendingTasks: number;
  bySourceType: Record<RagSourceType, number>;
  rebuilding: boolean;
}

export interface RagRebuildResult {
  enqueued: number;
  sourceTypes: RagSourceType[];
}

export interface RagBackfillResult {
  dryRun: boolean;
  enqueued: number;
  skippedUnchanged: number;
  totalScanned: number;
  byType: Record<RagSourceType, number>;
}

const BACKOFF_MINUTES = [1, 5, 15, 60, 360];

@Injectable()
export class RagSyncService {
  private readonly logger = new Logger(RagSyncService.name);
  private rebuilding = false;
  private readonly defaultBatchSize: number;

  constructor(
    private readonly ragRepository: RagRepository,
    private readonly sourceLoader: RagSourceLoaderService,
    private readonly auditLogService: AuditLogService,
    private readonly configService: ConfigService,
    @Inject(RAG_STORE) private readonly ragStore: RagStore,
  ) {
    this.defaultBatchSize = this.configService.get<AppConfig['rag']>('app.rag')?.syncBatchSize ?? 20;
  }

  private toRecordView(row: RagSyncRecordRow): RagSyncRecordView {
    return {
      id: row.id,
      docKey: row.docKey,
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      visibility: row.visibility,
      title: row.title,
      slug: row.slug,
      chunkCount: row.chunkCount,
      syncStatus: row.syncStatus,
      lastError: row.lastError,
      syncedAt: row.syncedAt ? row.syncedAt.toISOString() : null,
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  async getStatus(): Promise<RagStatusView> {
    const [health, counts, pendingTasks, bySourceType] = await Promise.all([
      this.ragStore.health(),
      this.ragRepository.getRecordCountsByStatus(),
      this.ragRepository.countPendingTasks(),
      this.ragRepository.getRecordCountsByType(),
    ]);
    return {
      driver: this.ragStore.driver,
      health,
      counts,
      pendingTasks,
      bySourceType,
      rebuilding: this.rebuilding,
    };
  }

  async listRecords(query: {
    page: number;
    pageSize: number;
    sourceType?: RagSourceType;
    syncStatus?: RagSyncStatus;
    keyword?: string;
  }): Promise<Page<RagSyncRecordView>> {
    const { rows, total } = await this.ragRepository.listRecords(query);
    return {
      items: rows.map((row) => this.toRecordView(row)),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** 消费出站任务队列（由 SchedulerService 每 2 分钟触发，带 PG advisory lock 防多实例并发） */
  async processPendingTasks(batchSize = this.defaultBatchSize): Promise<{ processed: number; succeeded: number; failed: number }> {
    const locked = await this.ragRepository.tryAcquireAdvisoryLock();
    if (!locked) {
      return { processed: 0, succeeded: 0, failed: 0 };
    }

    let processed = 0;
    let succeeded = 0;
    let failed = 0;
    try {
      const tasks = await this.ragRepository.claimDueTasks(batchSize);
      for (const task of tasks) {
        processed += 1;
        let knownTitle = '';
        let knownSlug = '';
        let knownVisibility: RagVisibility = task.visibility;
        let existing: RagSyncRecordRow | null = null;
        try {
          existing = await this.ragRepository.findRecordByDocKey(task.docKey);
          knownTitle = existing?.title ?? '';
          knownSlug = existing?.slug ?? '';
          knownVisibility = existing?.visibility ?? task.visibility;

          if (task.action === 'DELETE') {
            await this.ragStore.removeDocument(task.docKey, existing?.externalDocId, task.visibility);
            await this.ragRepository.upsertRecord({
              docKey: task.docKey,
              sourceType: task.sourceType,
              sourceId: task.sourceId,
              visibility: task.visibility,
              title: knownTitle,
              slug: knownSlug,
              contentHash: null,
              externalDocId: null,
              chunkCount: 0,
              syncStatus: 'DELETED',
              lastError: null,
              syncedAt: new Date(),
            });
            await this.ragRepository.deleteTask(task.id);
            succeeded += 1;
            continue;
          }

          // UPSERT：先从 PG 读取实时状态；若已删除/隐藏/未发布，自动转为 DELETE 清理外部索引
          const live = await this.sourceLoader.loadLiveDocument(task.sourceType, task.sourceId);
          if (live) {
            knownTitle = live.title;
            knownSlug = live.slug;
            knownVisibility = live.input.visibility;
          }
          if (!live) {
            await this.ragStore.removeDocument(task.docKey, existing?.externalDocId, task.visibility);
            await this.ragRepository.upsertRecord({
              docKey: task.docKey,
              sourceType: task.sourceType,
              sourceId: task.sourceId,
              visibility: task.visibility,
              title: knownTitle,
              slug: knownSlug,
              contentHash: null,
              externalDocId: null,
              chunkCount: 0,
              syncStatus: 'DELETED',
              lastError: null,
              syncedAt: new Date(),
            });
            await this.ragRepository.deleteTask(task.id);
            succeeded += 1;
            continue;
          }

          const contentHash = computeContentHash(live.input.content);
          // 幂等跳过：内容未变更且已 SYNCED，不重复调外部 API 消耗额度（顺手补齐可能缺失的标题/slug）
          if (existing && existing.syncStatus === 'SYNCED' && existing.contentHash === contentHash) {
            if (!existing.title || !existing.slug) {
              await this.ragRepository.upsertRecord({
                docKey: task.docKey,
                sourceType: live.sourceType,
                sourceId: live.sourceId,
                visibility: live.input.visibility,
                title: live.title,
                slug: live.slug,
                syncStatus: 'SYNCED',
                lastError: null,
              });
            }
            await this.ragRepository.deleteTask(task.id);
            succeeded += 1;
            continue;
          }

          // RAG_DRIVER=none 时直接记录为 SYNCED（零外部调用，避免无限报错重试）
          if (this.ragStore.driver === 'none') {
            await this.ragRepository.upsertRecord({
              docKey: task.docKey,
              sourceType: live.sourceType,
              sourceId: live.sourceId,
              visibility: live.input.visibility,
              title: live.title,
              slug: live.slug,
              contentHash,
              externalDocId: null,
              chunkCount: 0,
              syncStatus: 'SYNCED',
              lastError: null,
              syncedAt: new Date(),
            });
            await this.ragRepository.deleteTask(task.id);
            succeeded += 1;
            continue;
          }

          const result = await this.ragStore.upsertDocument(live.input, existing?.externalDocId);
          await this.ragRepository.upsertRecord({
            docKey: task.docKey,
            sourceType: live.sourceType,
            sourceId: live.sourceId,
            visibility: live.input.visibility,
            title: live.title,
            slug: live.slug,
            contentHash,
            externalDocId: result.externalDocId,
            chunkCount: result.chunkCount,
            syncStatus: 'SYNCED',
            lastError: null,
            syncedAt: new Date(),
          });
          await this.ragRepository.deleteTask(task.id);
          succeeded += 1;
        } catch (err) {
          failed += 1;
          const msg = err instanceof Error ? err.message : '同步失败';
          this.logger.warn(`rag sync failed docKey=${task.docKey} attempt=${task.attempts + 1}: ${msg}`);
          // 若异常发生在读取 live 文档之前，尽力补查真实标题与 slug，避免失败记录只剩裸 docKey
          if (!knownTitle) {
            try {
              const fallbackLive = await this.sourceLoader.loadLiveDocument(task.sourceType, task.sourceId);
              if (fallbackLive) {
                knownTitle = fallbackLive.title;
                knownSlug = fallbackLive.slug;
                knownVisibility = fallbackLive.input.visibility;
              }
            } catch {
              // 忽略补查异常，仍保留已有 title/slug
            }
          }
          const nextAttempts = task.attempts + 1;
          if (nextAttempts >= task.maxAttempts) {
            await this.ragRepository.upsertRecord({
              docKey: task.docKey,
              sourceType: task.sourceType,
              sourceId: task.sourceId,
              visibility: knownVisibility,
              title: knownTitle,
              slug: knownSlug,
              syncStatus: 'FAILED',
              lastError: msg.slice(0, 500),
            });
            await this.ragRepository.deleteTask(task.id);
          } else {
            const delayMin = BACKOFF_MINUTES[Math.min(nextAttempts - 1, BACKOFF_MINUTES.length - 1)];
            const nextAt = new Date(Date.now() + delayMin * 60 * 1000);
            await this.ragRepository.rescheduleTask(task.id, nextAttempts, nextAt, msg);
            await this.ragRepository.upsertRecord({
              docKey: task.docKey,
              sourceType: task.sourceType,
              sourceId: task.sourceId,
              visibility: knownVisibility,
              title: knownTitle,
              slug: knownSlug,
              syncStatus: 'FAILED',
              lastError: msg.slice(0, 500),
            });
          }
        }
      }
      return { processed, succeeded, failed };
    } finally {
      await this.ragRepository.releaseAdvisoryLock();
    }
  }

  /** 单条重试：补齐标题/slug、重置同步状态并重新入队 */
  async retryRecord(recordId: string, actor: CurrentAuthUser): Promise<RagSyncRecordView> {
    const record = await this.ragRepository.findRecordById(recordId);
    if (!record) {
      throw new NotFoundException('同步记录不存在');
    }
    let title = record.title;
    let slug = record.slug;
    let visibility = record.visibility;
    if (!title || !slug) {
      const live = await this.sourceLoader.loadLiveDocument(record.sourceType, record.sourceId).catch(() => null);
      if (live) {
        title = title || live.title;
        slug = slug || live.slug;
        visibility = live.input.visibility;
      }
    }
    const updated = await this.ragRepository.upsertRecord({
      docKey: record.docKey,
      sourceType: record.sourceType,
      sourceId: record.sourceId,
      visibility,
      title,
      slug,
      contentHash: null,
      syncStatus: 'PENDING',
      lastError: null,
    });
    await this.ragRepository.enqueueTasks([
      {
        docKey: record.docKey,
        sourceType: record.sourceType,
        sourceId: record.sourceId,
        action: 'UPSERT',
        visibility,
        title,
        slug,
      },
    ]);
    await this.auditLogService.record({
      actor,
      action: 'rag.record.retry',
      targetType: 'RAG',
      targetId: record.id,
      detail: { docKey: record.docKey, sourceType: record.sourceType },
    });
    return this.toRecordView(updated);
  }

  /** 触发全量或按类型重同步（防并发重入，记录操作审计日志） */
  async rebuild(sourceType: RagSourceType | undefined, actor: CurrentAuthUser): Promise<RagRebuildResult> {
    if (this.rebuilding) {
      throw new ConflictException('已有 RAG 重建任务正在执行，请稍后再试');
    }
    this.rebuilding = true;
    try {
      const types = sourceType ? [sourceType] : [...ALL_RAG_SOURCE_TYPES];
      const result = await this.backfill({ sourceType, dryRun: false });
      await this.auditLogService.record({
        actor,
        action: 'rag.rebuild',
        targetType: 'RAG',
        targetId: sourceType ?? 'ALL',
        detail: { enqueued: result.enqueued, sourceTypes: types },
      });
      return { enqueued: result.enqueued, sourceTypes: types };
    } finally {
      this.rebuilding = false;
    }
  }

  /** 存量回填（供 backfill-rag.ts 脚本与后台 rebuild 接口共用，支持幂等 contentHash 去重与 --dry-run） */
  async backfill(options: { sourceType?: RagSourceType; dryRun?: boolean } = {}): Promise<RagBackfillResult> {
    const types = options.sourceType ? [options.sourceType] : [...ALL_RAG_SOURCE_TYPES];
    const dryRun = options.dryRun ?? false;
    const batchSize = 100;

    let enqueued = 0;
    let skippedUnchanged = 0;
    let totalScanned = 0;
    const byType: Record<RagSourceType, number> = {
      ARTICLE: 0,
      ANNOUNCEMENT: 0,
      ISSUE: 0,
      ISSUE_REPLY: 0,
      RESOURCE: 0,
      ASSIGNMENT: 0,
    };

    for (const type of types) {
      let offset = 0;
      while (true) {
        const ids = await this.sourceLoader.listActiveSourceIdsByType(type, batchSize, offset);
        if (ids.length === 0) break;

        const liveDocs = (
          await Promise.all(ids.map((id) => this.sourceLoader.loadLiveDocument(type, id)))
        ).filter((d): d is NonNullable<typeof d> => d !== null);

        const existingMap = await this.ragRepository.findSyncedHashesByDocKeys(liveDocs.map((d) => d.docKey));
        const toEnqueue: Array<{
          docKey: string;
          sourceType: RagSourceType;
          sourceId: string;
          action: 'UPSERT';
          visibility: RagVisibility;
          title: string;
          slug: string;
        }> = [];

        for (const doc of liveDocs) {
          totalScanned += 1;
          const hash = computeContentHash(doc.input.content);
          const prev = existingMap.get(doc.docKey);
          if (prev && prev.syncStatus === 'SYNCED' && prev.contentHash === hash) {
            skippedUnchanged += 1;
            continue;
          }
          byType[type] += 1;
          toEnqueue.push({
            docKey: doc.docKey,
            sourceType: doc.sourceType,
            sourceId: doc.sourceId,
            action: 'UPSERT',
            visibility: doc.input.visibility,
            title: doc.title,
            slug: doc.slug,
          });
        }

        if (!dryRun && toEnqueue.length > 0) {
          await this.ragRepository.enqueueTasks(toEnqueue);
        }
        enqueued += toEnqueue.length;

        if (ids.length < batchSize) break;
        offset += batchSize;
      }
    }

    return { dryRun, enqueued, skippedUnchanged, totalScanned, byType };
  }
}
