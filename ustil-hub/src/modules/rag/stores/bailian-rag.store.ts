import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../../../config/configuration';
import { extractSnippet } from '../rag-chunker';
import {
  RagDocumentInput,
  RagHealthView,
  RagSearchHit,
  RagSourceType,
  RagStore,
  RagVisibility,
  urlPathForSource,
  visibilityForSourceType,
} from '../rag.types';

interface BailianRawChunk {
  text?: string;
  content?: string;
  score?: number;
  metadata?: Record<string, unknown>;
  doc_id?: string;
  file_id?: string;
  id?: string;
}

function extractDocMetaFromText(text: string): {
  sourceType?: RagSourceType;
  sourceId?: string;
  slug?: string;
  title?: string;
} {
  const typeMatch = /-\s*来源标识：\s*([A-Z_]+):([0-9a-f-]{36})/i.exec(text);
  const slugMatch = /-\s*站内路径：\s*([^\n\r]+)/.exec(text);
  const titleMatch = /^#\s+(.+)$/m.exec(text);
  const validTypes: RagSourceType[] = ['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE', 'ASSIGNMENT'];
  const rawType = typeMatch?.[1]?.toUpperCase() as RagSourceType | undefined;
  return {
    sourceType: rawType && validTypes.includes(rawType) ? rawType : undefined,
    sourceId: typeMatch?.[2],
    slug: slugMatch?.[1]?.trim(),
    title: titleMatch?.[1]?.trim(),
  };
}

function safeFilenameOf(docKey: string): string {
  return `${docKey.replace(/[^A-Za-z0-9_-]/g, '_')}.md`;
}

/**
 * 阿里云百炼（Model Studio / DashScope）知识库 RAG 驱动（原生 fetch，零重型云 SDK）
 *
 * 隔离与同步机制：
 * 1. 双知识库物理隔离：
 *    - PUBLIC_ALL → BAILIAN_KB_PUBLIC_ID / BAILIAN_DATASET_PUBLIC_ID
 *    - MEMBER_PLUS → BAILIAN_KB_MEMBER_ID / BAILIAN_DATASET_MEMBER_ID
 *    VISITOR 检索物理上绝不触达成员知识库。
 * 2. 新版数据集模式（rag.console.aliyun.com，已开启「自动同步知识索引」）：
 *    - 配置了 BAILIAN_DATASET_PUBLIC_ID / BAILIAN_DATASET_MEMBER_ID 时，优先走数据集类目文档写入/删除，
 *      由百炼自动同步重建对应知识库索引。
 * 3. 经典知识库文件模式（未配 DATASET_ID 时）：
 *    - 回退至百炼知识库 add_file / delete_file 接口。
 * 红线：API Key 仅存内存用于请求头，绝不落日志、不进异常信息。
 */
@Injectable()
export class BailianRagStore implements RagStore {
  readonly driver = 'bailian' as const;
  private readonly logger = new Logger(BailianRagStore.name);

  private readonly apiKey: string;
  private readonly workspaceId: string;
  private readonly endpoint: string;
  private readonly kbPublicId: string;
  private readonly kbMemberId: string;
  private readonly datasetPublicId: string;
  private readonly datasetMemberId: string;
  private readonly categoryPublic: string;
  private readonly categoryMember: string;
  private readonly searchTimeoutMs: number;

  constructor(configService: ConfigService) {
    const cfg = configService.get<AppConfig['rag']>('app.rag');
    this.apiKey = cfg?.dashscopeApiKey ?? '';
    this.workspaceId = cfg?.workspaceId ?? '';
    this.endpoint = (cfg?.endpoint || 'https://dashscope.aliyuncs.com').replace(/\/$/, '');
    this.kbPublicId = cfg?.kbPublicId ?? '';
    this.kbMemberId = cfg?.kbMemberId ?? '';
    this.datasetPublicId = cfg?.datasetPublicId ?? '';
    this.datasetMemberId = cfg?.datasetMemberId ?? '';
    this.categoryPublic = cfg?.categoryPublic || 'default';
    this.categoryMember = cfg?.categoryMember || 'default';
    this.searchTimeoutMs = cfg?.searchTimeoutMs ?? 6000;
  }

  private kbIdFor(visibility: RagVisibility): string {
    return visibility === 'MEMBER_PLUS' ? this.kbMemberId : this.kbPublicId;
  }

  private datasetTargetFor(visibility: RagVisibility): { datasetId: string; categoryId: string } | null {
    if (visibility === 'MEMBER_PLUS') {
      return this.datasetMemberId ? { datasetId: this.datasetMemberId, categoryId: this.categoryMember } : null;
    }
    return this.datasetPublicId ? { datasetId: this.datasetPublicId, categoryId: this.categoryPublic } : null;
  }

  private buildHeaders(extra: Record<string, string> = {}): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.apiKey}`,
      ...extra,
    };
    if (this.workspaceId) {
      headers['X-DashScope-WorkSpace'] = this.workspaceId;
    }
    return headers;
  }

  private async requestJson(
    path: string,
    init: RequestInit,
    timeoutMs = this.searchTimeoutMs,
  ): Promise<{ ok: boolean; status: number; body: unknown }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${this.endpoint}${path}`, {
        ...init,
        signal: controller.signal,
      });
      let body: unknown = null;
      const text = await res.text();
      if (text) {
        try {
          body = JSON.parse(text);
        } catch {
          body = { raw: text.slice(0, 200) };
        }
      }
      return { ok: res.ok, status: res.status, body };
    } finally {
      clearTimeout(timer);
    }
  }

  async upsertDocument(
    input: RagDocumentInput,
    existingExternalId?: string | null,
  ): Promise<{ externalDocId: string; chunkCount: number }> {
    if (!this.apiKey) {
      throw new Error('百炼 API Key 未配置');
    }

    const filename = safeFilenameOf(input.docKey);
    const datasetTarget = this.datasetTargetFor(input.visibility);

    // 模式 1：新版数据集 + 类目（控制台开启「自动同步知识索引」后自动重建索引）
    if (datasetTarget) {
      const form = new FormData();
      form.append('file', new Blob([input.content], { type: 'text/markdown;charset=utf-8' }), filename);
      form.append('category_id', datasetTarget.categoryId);
      if (existingExternalId) {
        form.append('file_id', existingExternalId);
      }

      const res = await this.requestJson(
        `/api/v1/datasets/${encodeURIComponent(datasetTarget.datasetId)}/documents`,
        {
          method: 'POST',
          headers: this.buildHeaders(),
          body: form,
        },
        Math.max(this.searchTimeoutMs, 15000),
      );
      if (!res.ok) {
        throw new Error(`百炼数据集写入失败（HTTP ${res.status}）`);
      }
      const body = (res.body ?? {}) as Record<string, unknown>;
      const data = (body.data ?? body.output ?? body) as Record<string, unknown>;
      const externalDocId =
        String(data.file_id ?? data.document_id ?? data.id ?? existingExternalId ?? filename);
      const chunkCount = typeof data.chunk_count === 'number' ? data.chunk_count : Math.max(1, Math.ceil(input.content.length / 800));
      return { externalDocId, chunkCount };
    }

    // 模式 2：经典百炼知识库文件上传与索引
    const kbId = this.kbIdFor(input.visibility);
    if (!kbId) {
      throw new Error(`未配置 ${input.visibility} 对应的百炼知识库 ID`);
    }

    // 更新前若已有旧文件 ID，先删旧文件避免同名重复切片
    if (existingExternalId) {
      await this.removeDocument(input.docKey, existingExternalId, input.visibility).catch((err: unknown) => {
        this.logger.warn(`bailian replace cleanup warn docKey=${input.docKey}: ${err instanceof Error ? err.message : 'unknown'}`);
      });
    }

    const form = new FormData();
    form.append('file', new Blob([input.content], { type: 'text/markdown;charset=utf-8' }), filename);
    form.append('knowledge_base_id', kbId);

    const res = await this.requestJson(
      `/api/v1/knowledgebases/${encodeURIComponent(kbId)}/files`,
      {
        method: 'POST',
        headers: this.buildHeaders(),
        body: form,
      },
      Math.max(this.searchTimeoutMs, 15000),
    );
    if (!res.ok) {
      throw new Error(`百炼知识库写入失败（HTTP ${res.status}）`);
    }
    const body = (res.body ?? {}) as Record<string, unknown>;
    const data = (body.data ?? body.output ?? body) as Record<string, unknown>;
    const externalDocId = String(data.file_id ?? data.id ?? filename);
    const chunkCount = typeof data.chunk_count === 'number' ? data.chunk_count : Math.max(1, Math.ceil(input.content.length / 800));
    return { externalDocId, chunkCount };
  }

  async removeDocument(
    docKey: string,
    externalDocId?: string | null,
    visibility: RagVisibility = 'PUBLIC_ALL',
  ): Promise<void> {
    if (!this.apiKey) return;
    const targetId = externalDocId || safeFilenameOf(docKey);
    const datasetTarget = this.datasetTargetFor(visibility);

    if (datasetTarget) {
      const res = await this.requestJson(
        `/api/v1/datasets/${encodeURIComponent(datasetTarget.datasetId)}/documents/${encodeURIComponent(targetId)}`,
        {
          method: 'DELETE',
          headers: this.buildHeaders(),
        },
        Math.max(this.searchTimeoutMs, 10000),
      );
      // 404 视为已删除，幂等成功
      if (!res.ok && res.status !== 404) {
        throw new Error(`百炼数据集删除失败（HTTP ${res.status}）`);
      }
      return;
    }

    const kbId = this.kbIdFor(visibility);
    if (!kbId) return;
    const res = await this.requestJson(
      `/api/v1/knowledgebases/${encodeURIComponent(kbId)}/files/${encodeURIComponent(targetId)}`,
      {
        method: 'DELETE',
        headers: this.buildHeaders(),
      },
      Math.max(this.searchTimeoutMs, 10000),
    );
    if (!res.ok && res.status !== 404) {
      throw new Error(`百炼知识库删除失败（HTTP ${res.status}）`);
    }
  }

  private async searchSingleKb(
    kbId: string,
    visibility: RagVisibility,
    query: string,
    topK: number,
  ): Promise<RagSearchHit[]> {
    const res = await this.requestJson('/api/v1/retrieve', {
      method: 'POST',
      headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        knowledge_base_id: kbId,
        query,
        top_k: topK,
        rerank: true,
      }),
    });
    if (!res.ok) {
      throw new Error(`百炼语义检索失败（HTTP ${res.status}）`);
    }
    const body = (res.body ?? {}) as Record<string, unknown>;
    const data = (body.data ?? body.output ?? body) as Record<string, unknown>;
    const rawList = (
      Array.isArray(data.nodes)
        ? data.nodes
        : Array.isArray(data.chunks)
          ? data.chunks
          : Array.isArray(data.results)
            ? data.results
            : []
    ) as BailianRawChunk[];

    const validTypes: RagSourceType[] = ['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE', 'ASSIGNMENT'];
    const hits: RagSearchHit[] = [];

    for (const item of rawList) {
      const text = String(item.text ?? item.content ?? '');
      const meta = item.metadata ?? {};
      const parsed = extractDocMetaFromText(text);

      const metaType = typeof meta.sourceType === 'string' ? (meta.sourceType as RagSourceType) : undefined;
      const sourceType = (metaType && validTypes.includes(metaType) ? metaType : parsed.sourceType) ?? 'ARTICLE';
      const metaSourceId = typeof meta.sourceId === 'string' ? meta.sourceId : undefined;
      const sourceId = metaSourceId || parsed.sourceId || '';
      if (!sourceId) continue;

      const slug = (typeof meta.slug === 'string' ? meta.slug : parsed.slug) || '';
      const title = (typeof meta.title === 'string' ? meta.title : parsed.title) || '站内内容';
      const docKey = (typeof meta.docKey === 'string' ? meta.docKey : undefined) || `${sourceType}:${sourceId}`;
      const score = typeof item.score === 'number' && Number.isFinite(item.score) ? item.score : 0.5;

      hits.push({
        docKey,
        sourceType,
        sourceId,
        slug,
        title,
        excerpt: extractSnippet(text, query, 180),
        score,
        visibility: visibilityForSourceType(sourceType) === 'MEMBER_PLUS' ? 'MEMBER_PLUS' : visibility,
      });
    }
    return hits;
  }

  async search(
    query: string,
    opts: { visibility: RagVisibility[]; topK: number; sourceTypes?: RagSourceType[] },
  ): Promise<RagSearchHit[]> {
    if (!this.apiKey) {
      throw new Error('百炼 API Key 未配置');
    }

    // 物理隔离：只调用 opts.visibility 允许的知识库
    const targets: Array<{ kbId: string; visibility: RagVisibility }> = [];
    if (opts.visibility.includes('PUBLIC_ALL') && this.kbPublicId) {
      targets.push({ kbId: this.kbPublicId, visibility: 'PUBLIC_ALL' });
    }
    if (opts.visibility.includes('MEMBER_PLUS') && this.kbMemberId) {
      targets.push({ kbId: this.kbMemberId, visibility: 'MEMBER_PLUS' });
    }
    if (targets.length === 0) {
      return [];
    }

    const perKbTopK = targets.length > 1 ? Math.max(3, Math.ceil(opts.topK * 0.75)) : opts.topK;
    const settled = await Promise.all(
      targets.map((t) => this.searchSingleKb(t.kbId, t.visibility, query, perKbTopK)),
    );

    let merged = settled.flat();
    if (opts.sourceTypes && opts.sourceTypes.length > 0) {
      const allowed = new Set(opts.sourceTypes);
      merged = merged.filter((h) => allowed.has(h.sourceType));
    }

    // 按 docKey 去重取最高分，再按相关性降序截断至 topK
    const byKey = new Map<string, RagSearchHit>();
    for (const hit of merged) {
      const prev = byKey.get(hit.docKey);
      if (!prev || hit.score > prev.score) {
        byKey.set(hit.docKey, hit);
      }
    }

    return [...byKey.values()]
      .sort((a, b) => b.score - a.score)
      .slice(0, opts.topK)
      .map((hit) => ({
        ...hit,
        slug: hit.slug || urlPathForSource(hit.sourceType, '').replace(/^\/[a-z]+/, ''),
      }));
  }

  async health(): Promise<RagHealthView> {
    const checkedAt = new Date().toISOString();
    if (!this.apiKey) {
      return { driver: 'bailian', ok: false, detail: '未配置 DASHSCOPE_API_KEY', checkedAt };
    }
    if (!this.kbPublicId) {
      return { driver: 'bailian', ok: false, detail: '未配置 BAILIAN_KB_PUBLIC_ID', checkedAt };
    }
    const modeDesc = this.datasetPublicId
      ? `新版数据集+自动索引模式（公开库已配置${this.datasetMemberId ? '，成员库已配置' : '，成员库未配置'}）`
      : `经典知识库模式（公开库已配置${this.kbMemberId ? '，成员库已配置' : '，成员库未配置'}）`;
    return {
      driver: 'bailian',
      ok: true,
      detail: `百炼驱动已就绪：${modeDesc}`,
      checkedAt,
    };
  }
}
