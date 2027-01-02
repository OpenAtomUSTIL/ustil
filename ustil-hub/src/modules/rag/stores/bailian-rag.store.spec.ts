import { createHash } from 'crypto';
import { ConfigService } from '@nestjs/config';
import { resolveBailianEndpoint } from '../../../config/configuration';
import { BailianRagStore } from './bailian-rag.store';

describe('BailianRagStore', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  function makeStore(
    overrides: Partial<{
      dashscopeApiKey: string;
      workspaceId: string;
      endpoint: string;
      kbPublicId: string;
      kbMemberId: string;
      datasetPublicId: string;
      datasetMemberId: string;
      categoryPublic: string;
      categoryMember: string;
      enableIndexJob: boolean;
    }> = {},
  ) {
    const workspaceId = overrides.workspaceId ?? 'llm-testws123';
    const cfg = {
      driver: 'bailian' as const,
      dashscopeApiKey: overrides.dashscopeApiKey ?? 'sk-secret-test-key',
      workspaceId,
      endpoint: overrides.endpoint ?? resolveBailianEndpoint(undefined, workspaceId),
      kbPublicId: overrides.kbPublicId ?? '279h2wwg6z',
      kbMemberId: overrides.kbMemberId ?? 'msc7batuhz',
      datasetPublicId: overrides.datasetPublicId ?? '',
      datasetMemberId: overrides.datasetMemberId ?? '',
      categoryPublic: overrides.categoryPublic ?? '',
      categoryMember: overrides.categoryMember ?? '',
      enableIndexJob: overrides.enableIndexJob ?? false,
      searchTimeoutMs: 3000,
      syncBatchSize: 20,
    };
    const configService = {
      get: jest.fn(() => cfg),
    } as unknown as ConfigService;
    return new BailianRagStore(configService);
  }

  it('resolveBailianEndpoint：配置了 workspaceId 且端点为旧默认值时自动派生 MaaS 专属域名', () => {
    expect(resolveBailianEndpoint('https://dashscope.aliyuncs.com', 'llm-abc123')).toBe(
      'https://llm-abc123.cn-beijing.maas.aliyuncs.com',
    );
    expect(resolveBailianEndpoint('', 'llm-abc123')).toBe(
      'https://llm-abc123.cn-beijing.maas.aliyuncs.com',
    );
    expect(resolveBailianEndpoint('https://custom.cn-shanghai.maas.aliyuncs.com/', 'llm-abc123')).toBe(
      'https://custom.cn-shanghai.maas.aliyuncs.com',
    );
    expect(resolveBailianEndpoint(undefined, '')).toBe('https://dashscope.aliyuncs.com');
  });

  it('双知识库物理隔离：仅允许 PUBLIC_ALL 时请求 /api/v1/indices/rag/index/retrieve 且绝不请求成员库', async () => {
    const calledUrls: string[] = [];
    const calledBodies: Array<Record<string, unknown>> = [];
    const calledHeaders: Array<Record<string, string>> = [];
    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calledUrls.push(String(url));
      calledBodies.push(JSON.parse(String(init?.body ?? '{}')));
      calledHeaders.push((init?.headers ?? {}) as Record<string, string>);
      return new Response(
        JSON.stringify({
          code: 'Success',
          success: true,
          data: {
            nodes: [
              {
                text: '# 文章标题\n- 来源标识：ARTICLE:01890a5d-ac96-7000-8000-000000000001\n- 站内路径：art-1\n正文内容',
                rerank_score: 0.92,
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

    expect(calledUrls).toEqual([
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/indices/rag/index/retrieve',
    ]);
    expect(calledHeaders[0]['X-DashScope-WorkSpace']).toBe('llm-testws123');
    expect(calledBodies).toHaveLength(1);
    expect(calledBodies[0]).toEqual({
      index_id: '279h2wwg6z',
      query: '社区公约',
      rerank_top_n: 5,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0].sourceType).toBe('ARTICLE');
    expect(hits[0].sourceId).toBe('01890a5d-ac96-7000-8000-000000000001');
    expect(hits[0].score).toBe(0.92);
  });

  it('同时允许 PUBLIC_ALL 与 MEMBER_PLUS 时查询双库并兼容从 doc_name 还原来源标识', async () => {
    global.fetch = jest.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const req = JSON.parse(String(init?.body ?? '{}'));
      if (req.index_id === 'msc7batuhz') {
        return new Response(
          JSON.stringify({
            code: 'Success',
            success: true,
            data: {
              chunks: [
                {
                  content: '实现词法分析器',
                  rerank_score: 0.95,
                  metadata: { doc_name: 'ASSIGNMENT_01890a5d-ac96-7000-8000-000000000002.md' },
                },
              ],
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          code: 'Success',
          success: true,
          data: {
            nodes: [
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

  it('上游返回 429 时退避重试，持续失败时抛出错误且不泄露 API Key', async () => {
    global.fetch = jest.fn(async () => new Response('Too Many Requests', { status: 429 })) as typeof fetch;
    const store = makeStore({ dashscopeApiKey: 'sk-super-secret-value' });

    await expect(store.search('测试', { visibility: ['PUBLIC_ALL'], topK: 5 })).rejects.toThrow(/HTTP 429/);
    expect(global.fetch).toHaveBeenCalledTimes(4);
    try {
      await store.search('测试', { visibility: ['PUBLIC_ALL'], topK: 5 });
    } catch (err) {
      expect(String(err)).not.toContain('sk-super-secret-value');
    }
  });

  it('数据集模式走官方三步流程 applyFileUploadLease → PUT 预签名 URL → addFile，且支持旧文件清理', async () => {
    const calls: Array<{ url: string; method: string; headers: Record<string, string>; body?: unknown }> = [];
    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      const method = (init?.method ?? 'GET').toUpperCase();
      calls.push({
        url: u,
        method,
        headers: (init?.headers ?? {}) as Record<string, string>,
        body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body,
      });
      if (u.endsWith('/api/v1/connector/dash/applyFileUploadLease')) {
        return new Response(
          JSON.stringify({
            code: 'Success',
            success: true,
            data: {
              leaseId: 'lease-001',
              param: {
                method: 'PUT',
                url: 'https://bucket.oss-cn-beijing.aliyuncs.com/upload/doc.md?sig=1',
                headers: {
                  Host: 'bucket.oss-cn-beijing.aliyuncs.com',
                  'Content-Type': 'text/markdown; charset=utf-8',
                  'x-oss-meta-tag': 'ustil',
                },
              },
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (u.startsWith('https://bucket.oss-cn-beijing.aliyuncs.com/')) {
        return new Response('', { status: 200 });
      }
      if (u.endsWith('/api/v1/connector/dash/addFile')) {
        return new Response(
          JSON.stringify({
            code: 'Success',
            success: true,
            data: { fileId: 'file-new-99', chunkCount: 3 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (u.endsWith('/api/v1/indices/rag/index/delete_file')) {
        return new Response(
          JSON.stringify({ code: 'Success', success: true, data: { deleted: ['file-old-01'] } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (u.endsWith('/api/v1/connector/dash/deleteFile')) {
        return new Response(
          JSON.stringify({ code: 'Success', success: true, data: {} }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    const store = makeStore({
      datasetPublicId: 'conn_file_pub_1',
      categoryPublic: 'cate_febc326714764fa7a57ec054b33a88dc_13912041',
    });

    const res = await store.upsertDocument(
      {
        docKey: 'ARTICLE:01890a5d-ac96-7000-8000-000000000001',
        sourceType: 'ARTICLE',
        sourceId: '01890a5d-ac96-7000-8000-000000000001',
        slug: 'a',
        title: '标题',
        content: '正文内容',
        visibility: 'PUBLIC_ALL',
        updatedAt: new Date().toISOString(),
        metadata: {},
      },
      'file-old-01',
    );

    expect(res).toEqual({ externalDocId: 'file-new-99', chunkCount: 3 });
    expect(calls.map((c) => c.url)).toEqual([
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/connector/dash/applyFileUploadLease',
      'https://bucket.oss-cn-beijing.aliyuncs.com/upload/doc.md?sig=1',
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/connector/dash/addFile',
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/indices/rag/index/delete_file',
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/connector/dash/deleteFile',
    ]);
    // OSS PUT 不得携带 Authorization 或 Host
    expect(calls[1].headers.Authorization).toBeUndefined();
    expect(calls[1].headers.Host).toBeUndefined();
    expect(calls[1].headers['x-oss-meta-tag']).toBe('ustil');
    // applyFileUploadLease 携带官方字段 category / sizeBytes 字符串 / contentMd5 Base64
    expect(calls[0].body).toEqual({
      fileName: 'ARTICLE_01890a5d-ac96-7000-8000-000000000001.md',
      category: 'cate_febc326714764fa7a57ec054b33a88dc_13912041',
      categoryType: 'UNSTRUCTURED',
      sizeBytes: String(Buffer.byteLength('正文内容', 'utf8')),
      contentMd5: createHash('md5').update(Buffer.from('正文内容', 'utf8')).digest('base64'),
    });
    // addFile 携带官方字段 leaseId / category / categoryType / parser
    expect(calls[2].body).toEqual({
      leaseId: 'lease-001',
      category: 'cate_febc326714764fa7a57ec054b33a88dc_13912041',
      categoryType: 'UNSTRUCTURED',
      parser: 'AUTO_SELECT',
    });
    // 旧文件先从知识库移除，再从数据集 deleteFile 删除
    expect(calls[3].body).toEqual({ index_id: '279h2wwg6z', doc_ids: ['file-old-01'] });
    expect(calls[4].body).toEqual({ fileId: 'file-old-01' });
  });

  it('开启 enableIndexJob 时等待 describeFile PARSE_SUCCESS 并按官方字段调用 job/create', async () => {
    const calls: Array<{ url: string; body?: unknown }> = [];
    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, body: typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body });
      if (u.endsWith('/api/v1/connector/dash/applyFileUploadLease')) {
        return new Response(
          JSON.stringify({
            code: 'Success',
            success: true,
            data: { leaseId: 'lease-2', param: { method: 'PUT', url: 'https://bucket.oss-cn-beijing.aliyuncs.com/u.md', headers: {} } },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (u.startsWith('https://bucket.oss-cn-beijing.aliyuncs.com/')) return new Response('', { status: 200 });
      if (u.endsWith('/api/v1/connector/dash/addFile')) {
        return new Response(JSON.stringify({ code: 'Success', success: true, data: { fileId: 'file-2' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.endsWith('/api/v1/connector/dash/describeFile')) {
        return new Response(JSON.stringify({ code: 'Success', success: true, data: { fileId: 'file-2', status: 'PARSE_SUCCESS' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (u.endsWith('/api/v1/indices/rag/index/job/create')) {
        return new Response(JSON.stringify({ code: 'Success', success: true, data: { ingestionId: 'job-2' } }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    const store = makeStore({
      datasetMemberId: 'conn_file_mem_1',
      categoryMember: 'cate_1d5c9beebed34fe5af9c2406104b16b5_13912041',
      enableIndexJob: true,
    });

    await store.upsertDocument({
      docKey: 'ASSIGNMENT:01890a5d-ac96-7000-8000-000000000009',
      sourceType: 'ASSIGNMENT',
      sourceId: '01890a5d-ac96-7000-8000-000000000009',
      slug: 'hw1',
      title: '作业一',
      content: '作业说明',
      visibility: 'MEMBER_PLUS',
      updatedAt: new Date().toISOString(),
      metadata: {},
    });

    expect(calls.map((c) => c.url)).toEqual([
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/connector/dash/applyFileUploadLease',
      'https://bucket.oss-cn-beijing.aliyuncs.com/u.md',
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/connector/dash/addFile',
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/connector/dash/describeFile',
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/indices/rag/index/job/create',
    ]);
    expect(calls[4].body).toEqual({
      indexId: 'msc7batuhz',
      sourceType: 'DATA_CENTER_FILE',
      docIds: ['file-2'],
    });
  });

  it('数据集类目 ID 非 cate_... 格式时直接抛出可读错误，不发无效请求', async () => {
    global.fetch = jest.fn() as typeof fetch;
    const store = makeStore({ datasetPublicId: 'conn_file_pub_1', categoryPublic: 'default' });

    await expect(
      store.upsertDocument({
        docKey: 'ARTICLE:1',
        sourceType: 'ARTICLE',
        sourceId: '01890a5d-ac96-7000-8000-000000000001',
        slug: 'a',
        title: '标题',
        content: '正文',
        visibility: 'PUBLIC_ALL',
        updatedAt: new Date().toISOString(),
        metadata: {},
      }),
    ).rejects.toThrow(/cate_\.\.\./);
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('health() 真实探活：成功时返回 ok: true，上游 404/403 时返回 ok: false 并携带失败原因', async () => {
    global.fetch = jest.fn(async () =>
      new Response(JSON.stringify({ code: 'Success', success: true, data: { nodes: [] } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as typeof fetch;

    const store = makeStore({
      datasetPublicId: 'conn_file_pub_1',
      datasetMemberId: 'conn_file_mem_1',
      categoryPublic: 'cate_febc326714764fa7a57ec054b33a88dc_13912041',
      categoryMember: 'cate_1d5c9beebed34fe5af9c2406104b16b5_13912041',
    });
    const okHealth = await store.health();
    expect(okHealth.ok).toBe(true);
    expect(okHealth.detail).toContain('百炼连接正常');
    expect(global.fetch).toHaveBeenCalledTimes(1);

    global.fetch = jest.fn(async () =>
      new Response(JSON.stringify({ code: 'NotFound', message: 'Endpoint not found' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      }),
    ) as typeof fetch;
    const badHealth = await store.health();
    expect(badHealth.ok).toBe(false);
    expect(badHealth.detail).toContain('HTTP 404');
  });

  it('removeDocument 先调用知识库 delete_file，再调用数据集 deleteFile，404 视为幂等成功', async () => {
    const urls: string[] = [];
    const bodies: unknown[] = [];
    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      urls.push(String(url));
      bodies.push(JSON.parse(String(init?.body ?? '{}')));
      return new Response('Not Found', { status: 404 });
    }) as typeof fetch;

    const store = makeStore();
    await expect(store.removeDocument('ARTICLE:1', 'file-gone-1', 'PUBLIC_ALL')).resolves.toBeUndefined();
    expect(urls).toEqual([
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/indices/rag/index/delete_file',
      'https://llm-testws123.cn-beijing.maas.aliyuncs.com/api/v1/connector/dash/deleteFile',
    ]);
    expect(bodies).toEqual([{ index_id: '279h2wwg6z', doc_ids: ['file-gone-1'] }, { fileId: 'file-gone-1' }]);
  });
});
