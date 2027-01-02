import { ConfigService } from '@nestjs/config';
import { ConflictException } from '@nestjs/common';
import { Role } from '../../common/decorators/roles.decorator';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { AuditLogService } from '../audit/audit-log.service';
import { computeContentHash } from './rag-chunker';
import { RagRepository } from './rag.repository';
import { RagSourceLoaderService } from './rag-source-loader.service';
import { RagSyncService } from './rag-sync.service';
import { RagStore } from './rag.types';

describe('RagSyncService', () => {
  const actor: CurrentAuthUser = { id: 'admin-1', role: Role.ADMIN };

  const repo = {
    tryAcquireAdvisoryLock: jest.fn(),
    releaseAdvisoryLock: jest.fn(),
    claimDueTasks: jest.fn(),
    findRecordByDocKey: jest.fn(),
    upsertRecord: jest.fn(),
    deleteTask: jest.fn(),
    rescheduleTask: jest.fn(),
    findRecordById: jest.fn(),
    enqueueTasks: jest.fn(),
    findSyncedHashesByDocKeys: jest.fn(),
  };

  const sourceLoader = {
    loadLiveDocument: jest.fn(),
    listActiveSourceIdsByType: jest.fn(),
  };

  const auditLogService = {
    record: jest.fn(),
  };

  const ragStore = {
    driver: 'bailian' as const,
    upsertDocument: jest.fn(),
    removeDocument: jest.fn(),
    search: jest.fn(),
    health: jest.fn(),
  };

  const configService = {
    get: jest.fn(() => ({ syncBatchSize: 20 })),
  };

  let service: RagSyncService;

  beforeEach(() => {
    jest.clearAllMocks();
    ragStore.driver = 'bailian';
    repo.tryAcquireAdvisoryLock.mockResolvedValue(true);
    repo.releaseAdvisoryLock.mockResolvedValue(undefined);
    service = new RagSyncService(
      repo as unknown as RagRepository,
      sourceLoader as unknown as RagSourceLoaderService,
      auditLogService as unknown as AuditLogService,
      configService as unknown as ConfigService,
      ragStore as unknown as RagStore,
    );
  });

  it('contentHash 一致且已 SYNCED 时跳过外部 API 调用', async () => {
    const body = '# 标题\n内容不变';
    repo.claimDueTasks.mockResolvedValue([
      {
        id: 't1',
        docKey: 'ARTICLE:a1',
        sourceType: 'ARTICLE',
        sourceId: '01890a5d-ac96-7000-8000-000000000001',
        action: 'UPSERT',
        visibility: 'PUBLIC_ALL',
        attempts: 0,
        maxAttempts: 5,
      },
    ]);
    sourceLoader.loadLiveDocument.mockResolvedValue({
      docKey: 'ARTICLE:a1',
      sourceType: 'ARTICLE',
      sourceId: '01890a5d-ac96-7000-8000-000000000001',
      slug: 'art-1',
      title: '标题',
      updatedAt: '2026-12-31T00:00:00.000Z',
      authorId: 'u1',
      input: { docKey: 'ARTICLE:a1', content: body, visibility: 'PUBLIC_ALL' },
    });
    repo.findRecordByDocKey.mockResolvedValue({
      id: 'r1',
      docKey: 'ARTICLE:a1',
      syncStatus: 'SYNCED',
      contentHash: computeContentHash(body),
    });

    const res = await service.processPendingTasks();
    expect(res).toEqual({ processed: 1, succeeded: 1, failed: 0 });
    expect(ragStore.upsertDocument).not.toHaveBeenCalled();
    expect(repo.deleteTask).toHaveBeenCalledWith('t1');
  });

  it('内容已软删或隐藏时自动转为 DELETE 清理外部索引', async () => {
    repo.claimDueTasks.mockResolvedValue([
      {
        id: 't2',
        docKey: 'ARTICLE:a2',
        sourceType: 'ARTICLE',
        sourceId: '01890a5d-ac96-7000-8000-000000000002',
        action: 'UPSERT',
        visibility: 'PUBLIC_ALL',
        attempts: 0,
        maxAttempts: 5,
      },
    ]);
    sourceLoader.loadLiveDocument.mockResolvedValue(null);
    repo.findRecordByDocKey.mockResolvedValue({ title: '旧文', slug: 'old', externalDocId: 'ext-2' });

    const res = await service.processPendingTasks();
    expect(res).toEqual({ processed: 1, succeeded: 1, failed: 0 });
    expect(ragStore.removeDocument).toHaveBeenCalledWith('ARTICLE:a2', 'ext-2', 'PUBLIC_ALL');
    expect(repo.upsertRecord).toHaveBeenCalledWith(expect.objectContaining({ syncStatus: 'DELETED', externalDocId: null }));
  });

  it('百炼调用失败时按指数退避重排任务并标记 FAILED，且保留真实 title 与 slug', async () => {
    repo.claimDueTasks.mockResolvedValue([
      {
        id: 't3',
        docKey: 'ARTICLE:a3',
        sourceType: 'ARTICLE',
        sourceId: '01890a5d-ac96-7000-8000-000000000003',
        action: 'UPSERT',
        visibility: 'PUBLIC_ALL',
        attempts: 0,
        maxAttempts: 3,
      },
    ]);
    sourceLoader.loadLiveDocument.mockResolvedValue({
      docKey: 'ARTICLE:a3',
      sourceType: 'ARTICLE',
      sourceId: '01890a5d-ac96-7000-8000-000000000003',
      slug: 'art-3',
      title: '文章3',
      updatedAt: '2026-12-31T00:00:00.000Z',
      authorId: 'u1',
      input: { docKey: 'ARTICLE:a3', content: '新内容', visibility: 'PUBLIC_ALL' },
    });
    repo.findRecordByDocKey.mockResolvedValue(null);
    ragStore.upsertDocument.mockRejectedValue(new Error('HTTP 503'));

    const res = await service.processPendingTasks();
    expect(res).toEqual({ processed: 1, succeeded: 0, failed: 1 });
    expect(repo.rescheduleTask).toHaveBeenCalledWith('t3', 1, expect.any(Date), 'HTTP 503');
    expect(repo.upsertRecord).toHaveBeenCalledWith(
      expect.objectContaining({ syncStatus: 'FAILED', title: '文章3', slug: 'art-3' }),
    );
  });

  it('重试缺失标题的失败记录时自动从实时内容补齐 title 与 slug', async () => {
    repo.findRecordById.mockResolvedValue({
      id: 'r-fail-1',
      docKey: 'ARTICLE:a9',
      sourceType: 'ARTICLE',
      sourceId: '01890a5d-ac96-7000-8000-000000000009',
      visibility: 'PUBLIC_ALL',
      title: '',
      slug: '',
      chunkCount: 0,
      syncStatus: 'FAILED',
      lastError: 'HTTP 404',
      syncedAt: null,
      updatedAt: new Date(),
    });
    sourceLoader.loadLiveDocument.mockResolvedValue({
      docKey: 'ARTICLE:a9',
      sourceType: 'ARTICLE',
      sourceId: '01890a5d-ac96-7000-8000-000000000009',
      slug: 'hello-world',
      title: '你好世界',
      updatedAt: '2026-12-31T00:00:00.000Z',
      authorId: 'u1',
      input: { docKey: 'ARTICLE:a9', content: '正文', visibility: 'PUBLIC_ALL' },
    });
    repo.upsertRecord.mockImplementation(async (data: Record<string, unknown>) => ({
      id: 'r-fail-1',
      chunkCount: 0,
      syncedAt: null,
      updatedAt: new Date(),
      ...data,
    }));
    repo.enqueueTasks.mockResolvedValue(1);

    const view = await service.retryRecord('r-fail-1', actor);
    expect(view.title).toBe('你好世界');
    expect(view.slug).toBe('hello-world');
    expect(view.syncStatus).toBe('PENDING');
    expect(repo.enqueueTasks).toHaveBeenCalledWith([
      expect.objectContaining({ docKey: 'ARTICLE:a9', title: '你好世界', slug: 'hello-world' }),
    ]);
  });

  it('backfill --dry-run 仅统计待入队条数且不写库；rebuild 并发时抛 409', async () => {
    sourceLoader.listActiveSourceIdsByType.mockImplementation(async (type: string) =>
      type === 'ARTICLE' ? ['a1', 'a2'] : [],
    );
    sourceLoader.loadLiveDocument.mockImplementation(async (_type: string, id: string) => ({
      docKey: `ARTICLE:${id}`,
      sourceType: 'ARTICLE',
      sourceId: id,
      slug: id,
      title: id,
      updatedAt: '2026-12-31T00:00:00.000Z',
      authorId: 'u1',
      input: { docKey: `ARTICLE:${id}`, content: `content-${id}`, visibility: 'PUBLIC_ALL' },
    }));
    repo.findSyncedHashesByDocKeys.mockResolvedValue(
      new Map([['ARTICLE:a1', { syncStatus: 'SYNCED', contentHash: computeContentHash('content-a1') }]]),
    );

    const dry = await service.backfill({ sourceType: 'ARTICLE', dryRun: true });
    expect(dry.totalScanned).toBe(2);
    expect(dry.skippedUnchanged).toBe(1);
    expect(dry.enqueued).toBe(1);
    expect(repo.enqueueTasks).not.toHaveBeenCalled();

    // rebuild 成功后记录审计日志
    repo.enqueueTasks.mockResolvedValue(1);
    const rebuilt = await service.rebuild('ARTICLE', actor);
    expect(rebuilt.enqueued).toBe(1);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'rag.rebuild', actor }),
    );

    // 模拟重入锁
    (service as unknown as { rebuilding: boolean }).rebuilding = true;
    await expect(service.rebuild(undefined, actor)).rejects.toThrow(ConflictException);
  });
});
