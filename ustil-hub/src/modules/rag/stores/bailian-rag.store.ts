import { createHash } from 'crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig, resolveBailianEndpoint } from '../../../config/configuration';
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
  chunk_text?: string;
  chunk_content?: string;
  score?: number;
  rerank_score?: number;
  rerankScore?: number;
  vector_score?: number;
  semantic_score?: number;
  metadata?: Record<string, unknown>;
  attributes?: Record<string, unknown>;
  document?: {
    text?: string;
    content?: string;
    metadata?: Record<string, unknown>;
  };
  doc_id?: string;
  doc_name?: string;
  file_id?: string;
  file_name?: string;
  filename?: string;
  id?: string;
}

interface UploadLeaseParam {
  method?: string;
  url?: string;
  headers?: Record<string, string> | Array<{ name?: string; key?: string; value?: string }>;
}

interface DatasetTarget {
  datasetId: string;
  categoryId: string;
}

const VALID_SOURCE_TYPES: RagSourceType[] = [
  'ARTICLE',
  'ANNOUNCEMENT',
  'ISSUE',
  'ISSUE_REPLY',
  'RESOURCE',
  'ASSIGNMENT',
];

const CATEGORY_ID_RE = /^cate_[A-Za-z0-9_-]+$/;

function extractDocMetaFromText(text: string): {
  sourceType?: RagSourceType;
  sourceId?: string;
  slug?: string;
  title?: string;
} {
  const typeMatch = /来源标识[：:]\s*([A-Z_]+):([0-9a-f-]{36})/i.exec(text);
  const slugMatch =
    /(?:^|\n)-\s*站内路径[：:]\s*([^\n\r#]+)/.exec(text) ??
    /站内路径[：:]\s*([^\n\r#]+?)(?=(?:作者[：:]|标签[：:]|更新时间[：:]|$))/.exec(text);
  const titleMatch = /^#\s+(.+)$/m.exec(text);
  const rawType = typeMatch?.[1]?.toUpperCase() as RagSourceType | undefined;
  return {
    sourceType: rawType && VALID_SOURCE_TYPES.includes(rawType) ? rawType : undefined,
    sourceId: typeMatch?.[2],
    slug: slugMatch?.[1]?.trim(),
    title: titleMatch?.[1]?.trim(),
  };
}

function extractDocMetaFromFilename(filename: string): {
  sourceType?: RagSourceType;
  sourceId?: string;
} {
  const base = filename.split(/[/\\]/).pop() ?? filename;
  const match = /^([A-Z_]+)_([0-9a-f-]{36})(?:\.md)?$/i.exec(base.trim());
  if (!match) return {};
  const rawType = match[1].toUpperCase() as RagSourceType;
  if (!VALID_SOURCE_TYPES.includes(rawType)) return {};
  return { sourceType: rawType, sourceId: match[2] };
}

function safeFilenameOf(docKey: string): string {
  return `${docKey.replace(/[^A-Za-z0-9_-]/g, '_')}.md`;
}

function normalizeLeaseHeaders(
  raw: UploadLeaseParam['headers'],
  fallbackContentType: string,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const k = (item.name ?? item.key ?? '').trim();
      const v = item.value ?? '';
      if (!k || k.toLowerCase() === 'host') continue;
      out[k] = v;
    }
  } else if (raw && typeof raw === 'object') {
    for (const [k, v] of Object.entries(raw)) {
      if (!k || k.toLowerCase() === 'host' || v === undefined || v === null) continue;
      out[k] = String(v);
    }
  }
  const hasContentType = Object.keys(out).some((k) => k.toLowerCase() === 'content-type');
  if (!hasContentType) {
    out['Content-Type'] = fallbackContentType;
  }
  return out;
}

/**
 * 阿里云百炼（Model Studio MaaS Knowledge API）知识库 RAG 驱动（原生 fetch，零重型云 SDK）
 *
 * 官方接口规范（业务空间专属域名 https://{workspace_id}.cn-beijing.maas.aliyuncs.com）：
 * - 语义检索：POST /api/v1/indices/rag/index/retrieve（{ index_id, query, rerank_top_n }）
 * - 数据集上传三步流：
 *     1) POST /api/v1/connector/dash/applyFileUploadLease（申请 OSS 上传租约）
 *     2) PUT 上传文件至租约返回的预签名 URL（不携带 Bearer 与 Workspace 头）
 *     3) POST /api/v1/connector/dash/addFile（用 leaseId + 真实 categoryId 注册文件）
 * - 可选手动建索引（未开启自动同步时）：POST /api/v1/indices/rag/index/job/create
 * - 删除文件：POST /api/v1/connector/dash/deleteFile（{ fileId }）
 * - 真实探活：health() 实际发起 retrieve 探活并校验数据集类目配置，绝不假报正常。
 *
 * 隔离机制：
 * - PUBLIC_ALL → BAILIAN_KB_PUBLIC_ID / BAILIAN_DATASET_PUBLIC_ID / BAILIAN_CATEGORY_PUBLIC
 * - MEMBER_PLUS → BAILIAN_KB_MEMBER_ID / BAILIAN_DATASET_MEMBER_ID / BAILIAN_CATEGORY_MEMBER
 * VISITOR 检索物理上绝不触达成员知识库。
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
  private readonly enableIndexJob: boolean;
  private readonly searchTimeoutMs: number;
  private readonly isTestEnv = process.env.NODE_ENV === 'test' || Boolean(process.env.JEST_WORKER_ID);
  private lastRequestAt = 0;

  constructor(configService: ConfigService) {
    const cfg = configService.get<AppConfig['rag']>('app.rag');
    this.apiKey = (cfg?.dashscopeApiKey ?? '').trim();
    this.workspaceId = (cfg?.workspaceId ?? '').trim();
    this.endpoint = resolveBailianEndpoint(cfg?.endpoint, this.workspaceId);
    this.kbPublicId = (cfg?.kbPublicId ?? '').trim();
    this.kbMemberId = (cfg?.kbMemberId ?? '').trim();
    this.datasetPublicId = (cfg?.datasetPublicId ?? '').trim();
    this.datasetMemberId = (cfg?.datasetMemberId ?? '').trim();
    this.categoryPublic = (cfg?.categoryPublic ?? '').trim();
    this.categoryMember = (cfg?.categoryMember ?? '').trim();
    this.enableIndexJob = Boolean(cfg?.enableIndexJob);
    this.searchTimeoutMs = cfg?.searchTimeoutMs ?? 6000;
  }

  private kbIdFor(visibility: RagVisibility): string {
    return visibility === 'MEMBER_PLUS' ? this.kbMemberId : this.kbPublicId;
  }

  private datasetTargetFor(visibility: RagVisibility): DatasetTarget | null {
    if (visibility === 'MEMBER_PLUS') {
      return this.datasetMemberId
        ? { datasetId: this.datasetMemberId, categoryId: this.categoryMember }
        : null;
    }
    return this.datasetPublicId
      ? { datasetId: this.datasetPublicId, categoryId: this.categoryPublic }
      : null;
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

  private sanitizeErrorText(raw: string): string {
    if (!raw) return '';
    let text = raw;
    if (this.apiKey) {
      text = text.split(this.apiKey).join('***');
    }
    return text.replace(/Bearer\s+\S+/gi, 'Bearer ***').slice(0, 240);
  }

  private sleep(ms: number): Promise<void> {
    if (ms <= 0) return Promise.resolve();
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  private isThrottledResponse(res: { status: number; body: unknown }): boolean {
    if (res.status === 429) return true;
    if (res.body && typeof res.body === 'object') {
      const b = res.body as Record<string, unknown>;
      const statusCode = Number(b.status_code ?? b.status ?? 0);
      const code = typeof b.code === 'string' ? b.code.toLowerCase() : '';
      return statusCode === 429 || code.includes('throttling') || code.includes('ratelimit');
    }
    return false;
  }

  private async requestJson(
    path: string,
    init: RequestInit,
    timeoutMs = this.searchTimeoutMs,
  ): Promise<{ ok: boolean; status: number; body: unknown }> {
    const minGapMs = this.isTestEnv ? 0 : 135;
    const maxRetries = 3;
    const retryDelaysMs = this.isTestEnv ? [1, 2, 4] : [1000, 2000, 4000];

    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      if (minGapMs > 0 && this.lastRequestAt > 0) {
        const wait = minGapMs - (Date.now() - this.lastRequestAt);
        if (wait > 0) {
          await this.sleep(wait);
        }
      }
      this.lastRequestAt = Date.now();

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let result: { ok: boolean; status: number; body: unknown; retryAfterSec?: number };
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
        const retryAfterRaw = res.headers?.get?.('retry-after');
        const retryAfterSec = retryAfterRaw ? Number(retryAfterRaw) : undefined;
        result = {
          ok: res.ok,
          status: res.status,
          body,
          retryAfterSec: Number.isFinite(retryAfterSec) && retryAfterSec! > 0 ? retryAfterSec : undefined,
        };
      } finally {
        clearTimeout(timer);
      }

      if (!this.isThrottledResponse(result) || attempt === maxRetries) {
        return { ok: result.ok, status: result.status, body: result.body };
      }

      const backoffMs =
        !this.isTestEnv && result.retryAfterSec
          ? Math.min(result.retryAfterSec * 1000, 8000)
          : retryDelaysMs[attempt];
      this.logger.warn(`bailian 429 throttled path=${path} attempt=${attempt + 1}, retry in ${backoffMs}ms`);
      await this.sleep(backoffMs);
    }

    return { ok: false, status: 429, body: null };
  }

  private assertBailianSuccess(
    res: { ok: boolean; status: number; body: unknown },
    label: string,
  ): Record<string, unknown> {
    const body =
      res.body && typeof res.body === 'object' ? (res.body as Record<string, unknown>) : null;
    const code = typeof body?.code === 'string' ? body.code : '';
    const message = typeof body?.message === 'string' ? body.message : '';
    const bizFailed =
      body?.success === false ||
      (code.length > 0 && code !== 'Success' && code !== '200' && code !== 'OK');

    if (!res.ok || bizFailed) {
      const detailParts: string[] = [];
      if (code) detailParts.push(code);
      if (message) detailParts.push(this.sanitizeErrorText(message));
      const detail = detailParts.length > 0 ? `，${detailParts.join(': ')}` : '';
      throw new Error(`${label}（HTTP ${res.status}${detail}）`);
    }
    return body ?? {};
  }

  private extractDataObject(body: Record<string, unknown>): Record<string, unknown> {
    if (body.data && typeof body.data === 'object' && !Array.isArray(body.data)) {
      return body.data as Record<string, unknown>;
    }
    if (body.output && typeof body.output === 'object' && !Array.isArray(body.output)) {
      return body.output as Record<string, unknown>;
    }
    return body;
  }

  private async applyFileUploadLease(
    filename: string,
    buffer: Buffer,
    categoryId: string,
  ): Promise<{ leaseId: string; param: UploadLeaseParam }> {
    // 阿里云百炼 Knowledge API：sizeBytes 为字符串，contentMd5 为 16 字节 MD5 的 Base64，类目字段名为 category
    const contentMd5 = createHash('md5').update(buffer).digest('base64');
    const res = await this.requestJson(
      '/api/v1/connector/dash/applyFileUploadLease',
      {
        method: 'POST',
        headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          category: categoryId,
          fileName: filename,
          sizeBytes: String(buffer.length),
          contentMd5,
          categoryType: 'UNSTRUCTURED',
        }),
      },
      Math.max(this.searchTimeoutMs, 15000),
    );
    const body = this.assertBailianSuccess(res, '百炼申请上传租约失败');
    const data = this.extractDataObject(body);
    const leaseId = String(data.leaseId ?? data.lease_id ?? body.leaseId ?? body.lease_id ?? '').trim();
    const rawParam = (data.param ?? body.param ?? null) as UploadLeaseParam | null;

    if (!leaseId || !rawParam?.url) {
      throw new Error('百炼上传租约响应缺少 leaseId 或预签名 URL');
    }
    return { leaseId, param: rawParam };
  }

  private async uploadToPresignedUrl(param: UploadLeaseParam, buffer: Buffer): Promise<void> {
    const uploadUrl = param.url as string;
    const method = (param.method || 'PUT').toUpperCase();
    const headers = normalizeLeaseHeaders(param.headers, 'text/markdown; charset=utf-8');

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(this.searchTimeoutMs, 20000));
    try {
      // OSS 预签名 URL 严禁携带 Authorization 与 X-DashScope-WorkSpace 请求头
      const res = await fetch(uploadUrl, {
        method,
        headers,
        body: new Uint8Array(buffer),
        signal: controller.signal,
      });
      if (!res.ok) {
        throw new Error(`百炼 OSS 文件上传失败（HTTP ${res.status}）`);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private async addFileFromLease(leaseId: string, categoryId: string): Promise<{ fileId: string; chunkCount?: number }> {
    // 阿里云百炼 Knowledge API：类目字段名为 category，parser 必填
    const res = await this.requestJson(
      '/api/v1/connector/dash/addFile',
      {
        method: 'POST',
        headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          leaseId,
          category: categoryId,
          categoryType: 'UNSTRUCTURED',
          parser: 'AUTO_SELECT',
        }),
      },
      Math.max(this.searchTimeoutMs, 15000),
    );
    const body = this.assertBailianSuccess(res, '百炼数据集写入失败');
    const data = this.extractDataObject(body);
    const fileId = String(data.fileId ?? data.file_id ?? data.id ?? '').trim();
    if (!fileId) {
      throw new Error('百炼数据集写入响应缺少 fileId');
    }
    const chunkRaw = data.chunkCount ?? data.chunk_count;
    const chunkCount = typeof chunkRaw === 'number' && Number.isFinite(chunkRaw) ? chunkRaw : undefined;
    return { fileId, chunkCount };
  }

  private async waitForFileParsed(fileId: string): Promise<void> {
    const maxRounds = this.isTestEnv ? 1 : 15;
    const delayMs = this.isTestEnv ? 0 : 1500;
    for (let round = 0; round < maxRounds; round += 1) {
      const res = await this.requestJson(
        '/api/v1/connector/dash/describeFile',
        {
          method: 'POST',
          headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ fileId }),
        },
        Math.max(this.searchTimeoutMs, 10000),
      );
      const body = this.assertBailianSuccess(res, '百炼文件解析状态查询失败');
      const data = this.extractDataObject(body);
      const status = String(data.status ?? '').toUpperCase();
      if (status === 'PARSE_SUCCESS') return;
      if (status === 'FAIL') {
        throw new Error(`百炼文件解析失败（fileId=${fileId}）`);
      }
      if (round < maxRounds - 1) {
        await this.sleep(delayMs);
      }
    }
    throw new Error(`百炼文件解析超时（fileId=${fileId}）`);
  }

  private async createIndexJob(kbId: string, fileId: string): Promise<void> {
    const res = await this.requestJson(
      '/api/v1/indices/rag/index/job/create',
      {
        method: 'POST',
        headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          indexId: kbId,
          sourceType: 'DATA_CENTER_FILE',
          docIds: [fileId],
        }),
      },
      Math.max(this.searchTimeoutMs, 15000),
    );
    this.assertBailianSuccess(res, '百炼知识库索引任务创建失败');
  }

  async upsertDocument(
    input: RagDocumentInput,
    existingExternalId?: string | null,
  ): Promise<{ externalDocId: string; chunkCount: number }> {
    if (!this.apiKey) {
      throw new Error('百炼 API Key 未配置');
    }

    const filename = safeFilenameOf(input.docKey);
    const buffer = Buffer.from(input.content, 'utf8');
    const datasetTarget = this.datasetTargetFor(input.visibility);

    if (!datasetTarget) {
      throw new Error(`未配置 ${input.visibility} 对应的百炼数据集 ID（BAILIAN_DATASET_*_ID）`);
    }
    if (!CATEGORY_ID_RE.test(datasetTarget.categoryId)) {
      throw new Error(
        `未配置有效的 ${input.visibility} 百炼数据集类目 ID（当前为 "${datasetTarget.categoryId || '空'}"，须为 cate_... 格式）`,
      );
    }

    // 百炼官方三步上传流程：1) applyFileUploadLease → 2) PUT 预签名 URL → 3) addFile
    const { leaseId, param } = await this.applyFileUploadLease(filename, buffer, datasetTarget.categoryId);
    await this.uploadToPresignedUrl(param, buffer);
    const { fileId, chunkCount } = await this.addFileFromLease(leaseId, datasetTarget.categoryId);

    // 若显式开启手动建索引，等待解析完成后触发 /api/v1/indices/rag/index/job/create
    const kbId = this.kbIdFor(input.visibility);
    if (this.enableIndexJob && kbId) {
      await this.waitForFileParsed(fileId);
      await this.createIndexJob(kbId, fileId);
    }

    // 更新文档时清理旧 fileId，防止知识库残留旧切片（失败仅告警不阻断本次成功写入）
    if (existingExternalId && existingExternalId !== fileId) {
      await this.deleteRemoteFile(existingExternalId, input.visibility).catch((err: unknown) => {
        this.logger.warn(
          `bailian old file cleanup warn docKey=${input.docKey}: ${err instanceof Error ? err.message : 'unknown'}`,
        );
      });
    }

    return {
      externalDocId: fileId,
      chunkCount: chunkCount ?? Math.max(1, Math.ceil(input.content.length / 800)),
    };
  }

  private async deleteRemoteFile(fileId: string, visibility: RagVisibility = 'PUBLIC_ALL'): Promise<void> {
    const kbId = this.kbIdFor(visibility);
    if (kbId) {
      const kbRes = await this.requestJson(
        '/api/v1/indices/rag/index/delete_file',
        {
          method: 'POST',
          headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ index_id: kbId, doc_ids: [fileId] }),
        },
        Math.max(this.searchTimeoutMs, 10000),
      );
      if (kbRes.status !== 404) {
        const kbBody =
          kbRes.body && typeof kbRes.body === 'object' ? (kbRes.body as Record<string, unknown>) : null;
        const kbCode = typeof kbBody?.code === 'string' ? kbBody.code : '';
        const kbMessage = typeof kbBody?.message === 'string' ? kbBody.message : '';
        const kbNotFound =
          kbCode.toLowerCase().includes('notfound') ||
          kbCode.toLowerCase().includes('notexist') ||
          /不存在|not\s*exist|cant\s*find/i.test(kbMessage);
        if (!kbNotFound) {
          this.assertBailianSuccess(kbRes, '百炼知识库删除文档失败');
        }
      }
    }

    const res = await this.requestJson(
      '/api/v1/connector/dash/deleteFile',
      {
        method: 'POST',
        headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ fileId }),
      },
      Math.max(this.searchTimeoutMs, 10000),
    );

    if (res.status === 404) {
      return;
    }
    const body =
      res.body && typeof res.body === 'object' ? (res.body as Record<string, unknown>) : null;
    const code = typeof body?.code === 'string' ? body.code : '';
    const message = typeof body?.message === 'string' ? body.message : '';
    if (
      code.toLowerCase().includes('notfound') ||
      code.toLowerCase().includes('notexist') ||
      /不存在|not\s*exist|cant\s*find/i.test(message)
    ) {
      return;
    }
    this.assertBailianSuccess(res, '百炼数据集删除失败');
  }

  async removeDocument(
    _docKey: string,
    externalDocId?: string | null,
    visibility: RagVisibility = 'PUBLIC_ALL',
  ): Promise<void> {
    if (!this.apiKey || !externalDocId) return;
    await this.deleteRemoteFile(externalDocId, visibility);
  }

  private async searchSingleKb(
    kbId: string,
    visibility: RagVisibility,
    query: string,
    topK: number,
    timeoutMs = this.searchTimeoutMs,
  ): Promise<RagSearchHit[]> {
    const res = await this.requestJson(
      '/api/v1/indices/rag/index/retrieve',
      {
        method: 'POST',
        headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          index_id: kbId,
          query,
          rerank_top_n: topK,
        }),
      },
      timeoutMs,
    );
    const body = this.assertBailianSuccess(res, '百炼语义检索失败');
    const data =
      body.data && typeof body.data === 'object' && !Array.isArray(body.data)
        ? (body.data as Record<string, unknown>)
        : this.extractDataObject(body);

    const rawList = (
      Array.isArray(body.data)
        ? body.data
        : Array.isArray(data.nodes)
          ? data.nodes
          : Array.isArray(data.chunks)
            ? data.chunks
            : Array.isArray(data.results)
              ? data.results
              : Array.isArray(body.nodes)
                ? body.nodes
                : Array.isArray(body.chunks)
                  ? body.chunks
                  : []
    ) as BailianRawChunk[];

    const hits: RagSearchHit[] = [];

    for (const item of rawList) {
      const text = String(
        item.text ??
          item.content ??
          item.chunk_text ??
          item.chunk_content ??
          item.document?.text ??
          item.document?.content ??
          '',
      );
      const meta = item.metadata ?? item.attributes ?? item.document?.metadata ?? {};
      const parsedText = extractDocMetaFromText(text);
      const rawFilename = String(
        meta.doc_name ?? meta.file_name ?? meta.filename ?? item.doc_name ?? item.file_name ?? item.filename ?? '',
      );
      const parsedFile = rawFilename ? extractDocMetaFromFilename(rawFilename) : {};

      const metaType = typeof meta.sourceType === 'string' ? (meta.sourceType as RagSourceType) : undefined;
      const candidateType =
        (metaType && VALID_SOURCE_TYPES.includes(metaType) ? metaType : undefined) ??
        parsedText.sourceType ??
        parsedFile.sourceType;
      const sourceType = candidateType ?? 'ARTICLE';

      const metaSourceId = typeof meta.sourceId === 'string' ? meta.sourceId : undefined;
      const sourceId = metaSourceId || parsedText.sourceId || parsedFile.sourceId || '';
      if (!sourceId) continue;

      const slug = (typeof meta.slug === 'string' ? meta.slug : parsedText.slug) || '';
      const title = (typeof meta.title === 'string' ? meta.title : parsedText.title) || '站内内容';
      const docKey = (typeof meta.docKey === 'string' ? meta.docKey : undefined) || `${sourceType}:${sourceId}`;
      const rawScore =
        item.rerank_score ??
        item.rerankScore ??
        item.score ??
        item.vector_score ??
        item.semantic_score;
      const score = typeof rawScore === 'number' && Number.isFinite(rawScore) ? rawScore : 0.5;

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

    // 物理隔离：只调用 opts.visibility 允许的知识库（VISITOR 绝不触达成员库）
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
    if (this.endpoint.includes('maas.aliyuncs.com') && !this.workspaceId) {
      return { driver: 'bailian', ok: false, detail: '未配置 BAILIAN_WORKSPACE_ID', checkedAt };
    }

    // 真实探活：调用一次 retrieve 验证鉴权、业务空间域名与公开知识库可达性
    try {
      await this.searchSingleKb(
        this.kbPublicId,
        'PUBLIC_ALL',
        '健康检查',
        1,
        Math.min(this.searchTimeoutMs, 4000),
      );
    } catch (err) {
      let reason = err instanceof Error ? err.message : '未知错误';
      const cause = err && typeof err === 'object' ? (err as { cause?: unknown }).cause : undefined;
      if (reason === 'fetch failed' && cause instanceof Error) {
        reason = `fetch failed（${cause.message}）`;
      }
      return {
        driver: 'bailian',
        ok: false,
        detail: `百炼连接探活失败（${this.endpoint}）：${this.sanitizeErrorText(reason)}`,
        checkedAt,
      };
    }

    const warnings: string[] = [];
    if (this.datasetPublicId && !CATEGORY_ID_RE.test(this.categoryPublic)) {
      warnings.push('公开库类目 ID 非 cate_... 格式');
    }
    if (this.datasetMemberId && !CATEGORY_ID_RE.test(this.categoryMember)) {
      warnings.push('成员库类目 ID 非 cate_... 格式');
    }

    const kbSummary = `公开库(${this.kbPublicId})检索可达${this.kbMemberId ? `，成员库(${this.kbMemberId})已配置` : '，成员库未配置'}`;
    const modeSummary = this.datasetPublicId
      ? this.enableIndexJob
        ? '数据集+显式建索引模式'
        : '数据集+自动索引模式'
      : '知识库检索模式';
    const warnSuffix = warnings.length > 0 ? `；注意：${warnings.join('、')}` : '';

    return {
      driver: 'bailian',
      ok: true,
      detail: `百炼连接正常：${kbSummary}，${modeSummary}${warnSuffix}`,
      checkedAt,
    };
  }
}
