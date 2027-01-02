import { Role } from '../../common/decorators/roles.decorator';
import { db } from '../../db';
import { RagService } from './rag.service';
import { RagSourceLoaderService } from './rag-source-loader.service';
import { RagSearchHit, RagStore } from './rag.types';

jest.mock('../../db', () => ({
  db: {
    select: jest.fn(),
  },
}));

describe('RagService', () => {
  const sourceLoader = {
    verifyAndHydrateHits: jest.fn(),
  };
  const ragStore: { driver: 'bailian' | 'none'; upsertDocument: jest.Mock; removeDocument: jest.Mock; search: jest.Mock; health: jest.Mock } = {
    driver: 'bailian',
    upsertDocument: jest.fn(),
    removeDocument: jest.fn(),
    search: jest.fn(),
    health: jest.fn(),
  };

  let service: RagService;

  beforeEach(() => {
    jest.clearAllMocks();
    ragStore.driver = 'bailian';
    service = new RagService(sourceLoader as unknown as RagSourceLoaderService, ragStore as unknown as RagStore);
  });

  it('RBAC 纵深防御：VISITOR 检索即使外部库误返回 ASSIGNMENT，二次校验与类型过滤也绝不返回', async () => {
    const assignmentHit: RagSearchHit = {
      docKey: 'ASSIGNMENT:a1',
      sourceType: 'ASSIGNMENT',
      sourceId: '01890a5d-ac96-7000-8000-000000000010',
      slug: 'secret-hw',
      title: '机密作业题面',
      excerpt: '绝密作业内容',
      score: 0.99,
      visibility: 'MEMBER_PLUS',
    };
    const articleHit: RagSearchHit = {
      docKey: 'ARTICLE:art1',
      sourceType: 'ARTICLE',
      sourceId: '01890a5d-ac96-7000-8000-000000000011',
      slug: 'open-article',
      title: '公开文章',
      excerpt: '公开摘要',
      score: 0.85,
      visibility: 'PUBLIC_ALL',
    };

    ragStore.search.mockResolvedValue([assignmentHit, articleHit]);
    // sourceLoader.verifyAndHydrateHits 按角色过滤掉 ASSIGNMENT，只留公开文章
    sourceLoader.verifyAndHydrateHits.mockImplementation(async (hits: RagSearchHit[], role: Role) =>
      hits.filter((h) => role !== Role.VISITOR || h.sourceType !== 'ASSIGNMENT'),
    );

    const result = await service.search('作业', { role: Role.VISITOR, topK: 5 });

    // 传给底层 store 的可见范围严格限定为 ['PUBLIC_ALL']
    expect(ragStore.search).toHaveBeenCalledWith('作业', {
      visibility: ['PUBLIC_ALL'],
      topK: 5,
      sourceTypes: ['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE'],
    });
    expect(result.degraded).toBe(false);
    expect(result.hits.map((h) => h.sourceType)).toEqual(['ARTICLE']);
    expect(result.hits.some((h) => h.sourceType === 'ASSIGNMENT')).toBe(false);
  });

  it('MEMBER 检索允许 PUBLIC_ALL + MEMBER_PLUS 且返回二次校验后的结果', async () => {
    const hit: RagSearchHit = {
      docKey: 'ASSIGNMENT:a1',
      sourceType: 'ASSIGNMENT',
      sourceId: '01890a5d-ac96-7000-8000-000000000010',
      slug: 'hw-1',
      title: '第一周作业',
      excerpt: '实现词法分析器',
      score: 0.9,
      visibility: 'MEMBER_PLUS',
    };
    ragStore.search.mockResolvedValue([hit]);
    sourceLoader.verifyAndHydrateHits.mockResolvedValue([hit]);

    const result = await service.search('词法分析器', { role: Role.MEMBER, topK: 5 });
    expect(ragStore.search).toHaveBeenCalledWith('词法分析器', {
      visibility: ['PUBLIC_ALL', 'MEMBER_PLUS'],
      topK: 5,
      sourceTypes: ['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE', 'ASSIGNMENT'],
    });
    expect(result.hits).toEqual([hit]);
  });

  it('百炼上游 429 或超时异常时自动降级到站内关键词检索并标记 degraded: true', async () => {
    ragStore.search.mockRejectedValue(new Error('百炼语义检索失败（HTTP 429）'));

    // mock Drizzle 链式查询返回一篇匹配文章
    const chain = {
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([
        {
          id: '01890a5d-ac96-7000-8000-000000000099',
          slug: 'vue-guide',
          title: 'Vue 指南',
          content: 'Vue 3 组合式函数介绍',
          authorId: 'u1',
        },
      ]),
    };
    (db.select as jest.Mock).mockReturnValue(chain);

    const result = await service.search('Vue', { role: Role.VISITOR, topK: 3 });
    expect(result.degraded).toBe(true);
    expect(result.degradedReason).toContain('429');
    expect(result.message).toContain('关键词检索');
    // VISITOR 仅查 5 张公开表 + 1 次作者子查询（共 6 次；绝不查 assignments）
    expect(db.select).toHaveBeenCalledTimes(6);
    expect(result.hits.length).toBeGreaterThanOrEqual(1);
    expect(result.hits.some((h) => h.sourceType === 'ARTICLE')).toBe(true);
    expect(result.hits.some((h) => h.sourceType === 'ASSIGNMENT')).toBe(false);
  });

  it('RAG_DRIVER=none 时直接走关键词降级且不调用外部 store', async () => {
    ragStore.driver = 'none';
    const chain = {
      from: jest.fn().mockReturnThis(),
      innerJoin: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      orderBy: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([]),
    };
    (db.select as jest.Mock).mockReturnValue(chain);

    const result = await service.search('测试', { role: Role.MEMBER, topK: 5 });
    expect(ragStore.search).not.toHaveBeenCalled();
    expect(result.degraded).toBe(true);
    expect(result.degradedReason).toBe('driver_none');
  });
});
