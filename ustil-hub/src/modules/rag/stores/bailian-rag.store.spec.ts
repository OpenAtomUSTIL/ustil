import { ConfigService } from '@nestjs/config';
import { BailianRagStore } from './bailian-rag.store';

describe('BailianRagStore', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function makeStore(overrides: Partial<{
    dashscopeApiKey: string;
    kbPublicId: string;
    kbMemberId: string;
    datasetPublicId: string;
    datasetMemberId: string;
  }> = {}) {
    const cfg = {
      driver: 'bailian' as const,
      dashscopeApiKey: overrides.dashscopeApiKey ?? 'sk-secret-test-key',
      workspaceId: 'ws-123',
      endpoint: 'https://dashscope.aliyuncs.com',
      kbPublicId: overrides.kbPublicId ?? 'kb-pub-1',
      kbMemberId: overrides.kbMemberId ?? 'kb-mem-2',
      datasetPublicId: overrides.datasetPublicId ?? '',
      datasetMemberId: overrides.datasetMemberId ?? '',
      categoryPublic: 'default',
      categoryMember: 'default',
      searchTimeoutMs: 3000,
      syncBatchSize: 20,
    };
    const configService = {
      get: jest.fn(() => cfg),
    } as unknown as ConfigService;
    return new BailianRagStore(configService);
  }

  it('双知识库物理隔离：仅允许 PUBLIC_ALL 时绝不请求成员知识库 kbMemberId', async () => {
    const calledBodies: Array<Record<string, unknown>> = [];
    global.fetch = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      calledBodies.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response(
        JSON.stringify({
          data: {
            nodes: [
              {
                text: '# 文章标题\n- 来源标识：ARTICLE:01890a5d-ac96-7000-8000-000000000001\n- 站内路径：art-1\n正文内容',
                score: 0.92,
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const store = makeStore();
    const hits = await store.search('社区公约', {
      visibility: ['PUBLIC_ALL'],
      topK: 5,
    });

    expect(calledBodies).toHaveLength(1);
    expect(calledBodies[0].knowledge_base_id).toBe('kb-pub-1');
    expect(hits).toHaveLength(1);
    expect(hits[0].sourceType).toBe('ARTICLE');
    expect(hits[0].sourceId).toBe('01890a5d-ac96-7000-8000-000000000001');
  });

  it('同时允许 PUBLIC_ALL 与 MEMBER_PLUS 时查询双库并按分排序', async () => {
    global.fetch = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body ?? '{}'));
      if (req.knowledge_base_id === 'kb-mem-2') {
        return new Response(
          JSON.stringify({
            data: {
              chunks: [
                {
                  text: '# 作业一\n- 来源标识：ASSIGNMENT:01890a5d-ac96-7000-8000-000000000002\n- 站内路径：hw-1\n实现词法分析器',
                  score: 0.95,
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          data: {
            chunks: [
              {
                text: '# 文章一\n- 来源标识：ARTICLE:01890a5d-ac96-7000-8000-000000000001\n- 站内路径：art-1\n介绍',
                score: 0.6,
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }) as typeof fetch;

    const store = makeStore();
    const hits = await store.search('作业', { visibility: ['PUBLIC_ALL', 'MEMBER_PLUS'], topK: 5 });
    expect(hits.map((h) => h.sourceType)).toEqual(['ASSIGNMENT', 'ARTICLE']);
  });

  it('上游返回 429 时抛出错误且不泄露 API Key', async () => {
    global.fetch = jest.fn(async () => new Response('Too Many Requests', { status: 429 })) as typeof fetch;
    const store = makeStore({ dashscopeApiKey: 'sk-super-secret-value' });

    await expect(store.search('测试', { visibility: ['PUBLIC_ALL'], topK: 5 })).rejects.toThrow(/HTTP 429/);
    try {
      await store.search('测试', { visibility: ['PUBLIC_ALL'], topK: 5 });
    } catch (err) {
      expect(String(err)).not.toContain('sk-super-secret-value');
    }
  });

  it('新版数据集模式配置了 datasetPublicId 时走数据集文档上传接口', async () => {
    let calledUrl = '';
    global.fetch = jest.fn(async (url: string | URL | Request) => {
      calledUrl = String(url);
      return new Response(JSON.stringify({ data: { file_id: 'doc-99', chunk_count: 2 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;

    const store = makeStore({ datasetPublicId: 'ds-pub-1' });
    const res = await store.upsertDocument({
      docKey: 'ARTICLE:1',
      sourceType: 'ARTICLE',
      sourceId: '01890a5d-ac96-7000-8000-000000000001',
      slug: 'a',
      title: '标题',
      content: '正文',
      visibility: 'PUBLIC_ALL',
      updatedAt: new Date().toISOString(),
      metadata: {},
    });

    expect(calledUrl).toBe('https://dashscope.aliyuncs.com/api/v1/datasets/ds-pub-1/documents');
    expect(res).toEqual({ externalDocId: 'doc-99', chunkCount: 2 });
  });
});
