import { createHash } from 'crypto';

const MAX_DOC_CHARS = 32_000;
const DEFAULT_SNIPPET_LEN = 180;

const SOURCE_TYPE_LABELS: Record<string, string> = {
  ARTICLE: '文章',
  ANNOUNCEMENT: '公告',
  ISSUE: '讨论',
  ISSUE_REPLY: '讨论回复',
  RESOURCE: '学习资料',
  ASSIGNMENT: '作业',
};

/** 清洗 Markdown 内容供 RAG 索引：去除图片语法与冗余 HTML 标签，保留层级标题、列表与代码块，超长截断保护 */
export function cleanMarkdownForRag(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n?/g, '\n');
  // 去掉 Markdown 图片 ![alt](url)
  text = text.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_m, alt: string) => (alt ? alt.trim() : ''));
  // 图片型 HTML <img ...> 与 <picture>...</picture>
  text = text.replace(/<picture[\s\S]*?<\/picture>/gi, '');
  text = text.replace(/<img\b[^>]*>/gi, '');
  // 去除其余 HTML 标签但保留内文
  text = text.replace(/<\/?[a-zA-Z][^>]*>/g, '');
  // 压缩连续空行
  text = text.replace(/\n{3,}/g, '\n\n').trim();
  if (text.length > MAX_DOC_CHARS) {
    text = text.slice(0, MAX_DOC_CHARS);
  }
  return text;
}

export interface ComposeRagTextParams {
  sourceType: string;
  sourceId: string;
  slug: string;
  title: string;
  authorNickname?: string;
  tags?: string[];
  extraMetaLines?: string[];
  body: string;
  updatedAt: string;
}

/**
 * 组装送外部百炼知识库的结构化文档文本。
 * 红线：仅传入公开业务字段（标题/正文/slug/作者昵称/标签/时间），严禁传入邮箱、手机号等 PII 或私有提交。
 */
export function composeRagText(params: ComposeRagTextParams): string {
  const typeLabel = SOURCE_TYPE_LABELS[params.sourceType] ?? params.sourceType;
  const lines: string[] = [
    `# ${params.title.trim()}`,
    '',
    `- 类型：${typeLabel}`,
    `- 来源标识：${params.sourceType}:${params.sourceId}`,
  ];
  if (params.slug.trim()) {
    lines.push(`- 站内路径：${params.slug.trim()}`);
  }
  if (params.authorNickname?.trim()) {
    lines.push(`- 作者：${params.authorNickname.trim()}`);
  }
  if (params.tags && params.tags.length > 0) {
    lines.push(`- 标签：${params.tags.map((t) => t.trim()).filter(Boolean).join('、')}`);
  }
  if (params.extraMetaLines) {
    for (const extra of params.extraMetaLines) {
      if (extra.trim()) lines.push(`- ${extra.trim()}`);
    }
  }
  lines.push(`- 更新时间：${params.updatedAt}`);
  lines.push('');
  const cleanedBody = cleanMarkdownForRag(params.body);
  if (cleanedBody) {
    lines.push(cleanedBody);
  }
  const composed = lines.join('\n').trim();
  return composed.length > MAX_DOC_CHARS ? composed.slice(0, MAX_DOC_CHARS) : composed;
}

/** 规范化内容哈希（SHA-256），用于幂等去重跳过未变更文档 */
export function computeContentHash(text: string): string {
  const normalized = text.replace(/\r\n?/g, '\n').trim();
  return createHash('sha256').update(normalized, 'utf8').digest('hex');
}

/** 从纯文本/Markdown 抽取检索摘要片段（自动剥离 RAG 结构化元数据头，优先展示正文） */
export function extractSnippet(
  raw: string,
  keyword?: string,
  maxLen = DEFAULT_SNIPPET_LEN,
): string {
  const withoutMetaHeader = raw
    .replace(/^#\s+.+\n+/, '')
    .replace(/(?:^|\s)-\s*(类型|来源标识|站内路径|作者|标签|更新时间|置顶|状态|所属讨论|分类|链接|开始时间|截止时间)[：:][^\n\r]*/gm, '')
    // 兼容百炼解析器去除换行与列表符号后的内联元数据头
    .replace(/类型[：:]\s*(?:文章|公告|讨论回复|讨论|学习资料|作业)(?=(?:来源标识|站内路径|作者|标签|置顶|状态|所属讨论|分类|链接|开始时间|截止时间|更新时间)[：:])/g, '')
    .replace(/来源标识[：:]\s*[A-Z_]+:[0-9a-f-]{36}/g, '')
    .replace(/站内路径[：:]\s*[^：:\s]+(?=(?:作者|标签|置顶|状态|所属讨论|分类|链接|开始时间|截止时间|更新时间)[：:])/g, '')
    .replace(/作者[：:]\s*[^：:\s]+(?=(?:标签|置顶|状态|所属讨论|分类|链接|开始时间|截止时间|更新时间)[：:])/g, '')
    .replace(/置顶[：:]\s*[是否]/g, '')
    .replace(/状态[：:]\s*(?:已解答|搁置|未解决)/g, '')
    .replace(/更新时间[：:]\s*\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z?/g, '')
    .trim();
  const sourceText = withoutMetaHeader || raw;
  const text = cleanMarkdownForRag(sourceText).replace(/\s+/g, ' ').trim();
  if (!text) return '';
  if (text.length <= maxLen) return text;
  const kw = keyword?.trim().toLowerCase();
  if (kw) {
    const idx = text.toLowerCase().indexOf(kw);
    if (idx >= 0) {
      const start = Math.max(0, idx - Math.floor(maxLen / 3));
      const slice = text.slice(start, start + maxLen);
      return `${start > 0 ? '…' : ''}${slice}${start + maxLen < text.length ? '…' : ''}`;
    }
  }
  return `${text.slice(0, maxLen)}…`;
}
