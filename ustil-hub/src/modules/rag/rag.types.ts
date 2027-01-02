import { Role } from '../../common/decorators/roles.decorator';
import { RagSourceType, RagVisibility } from '../../db/schema';

export type { RagSourceType, RagVisibility };

export const RAG_STORE = Symbol('RAG_STORE');

export const ALL_RAG_SOURCE_TYPES: readonly RagSourceType[] = [
  'ARTICLE',
  'ANNOUNCEMENT',
  'ISSUE',
  'ISSUE_REPLY',
  'RESOURCE',
  'ASSIGNMENT',
] as const;

export interface RagDocumentInput {
  docKey: string;
  sourceType: RagSourceType;
  sourceId: string;
  slug: string;
  title: string;
  /** 组装后的结构化文本（含标题、类型、slug、正文），绝不携带用户 PII 或作业私有提交 */
  content: string;
  visibility: RagVisibility;
  updatedAt: string;
  metadata: Record<string, string | number | boolean>;
}

export interface RagSearchHit {
  docKey: string;
  sourceType: RagSourceType;
  sourceId: string;
  slug: string;
  title: string;
  excerpt: string;
  score: number;
  visibility: RagVisibility;
}

export interface RagSearchResult {
  hits: RagSearchHit[];
  /** 是否处于降级模式（如百炼未启用、429 限流、超时或不可达而回退站内关键词检索） */
  degraded: boolean;
  degradedReason: string | null;
  message: string | null;
}

export interface RagHealthView {
  driver: 'bailian' | 'none';
  ok: boolean;
  detail: string;
  checkedAt: string;
}

export interface RagStore {
  readonly driver: 'bailian' | 'none';
  upsertDocument(
    input: RagDocumentInput,
    existingExternalId?: string | null,
  ): Promise<{ externalDocId: string; chunkCount: number }>;
  removeDocument(
    docKey: string,
    externalDocId?: string | null,
    visibility?: RagVisibility,
  ): Promise<void>;
  search(
    query: string,
    opts: {
      visibility: RagVisibility[];
      topK: number;
      sourceTypes?: RagSourceType[];
    },
  ): Promise<RagSearchHit[]>;
  health(): Promise<RagHealthView>;
}

/** 确定性文档键，如 ARTICLE:<uuid> / ISSUE_REPLY:<uuid> */
export function docKeyOf(sourceType: RagSourceType, sourceId: string): string {
  return `${sourceType}:${sourceId}`;
}

/** 按内容类型决定目标可见性分桶（作业题面归 MEMBER_PLUS，其余归 PUBLIC_ALL） */
export function visibilityForSourceType(sourceType: RagSourceType): RagVisibility {
  return sourceType === 'ASSIGNMENT' ? 'MEMBER_PLUS' : 'PUBLIC_ALL';
}

/** 服务端强约束：按用户角色返回允许检索的可见性命名空间（不依赖前端传参） */
export function allowedVisibilitiesForRole(role: Role): RagVisibility[] {
  if (role === Role.VISITOR) {
    return ['PUBLIC_ALL'];
  }
  return ['PUBLIC_ALL', 'MEMBER_PLUS'];
}

/** 服务端强约束：按用户角色返回允许检索的源类型（VISITOR 绝不可检索 ASSIGNMENT） */
export function allowedSourceTypesForRole(role: Role): RagSourceType[] {
  if (role === Role.VISITOR) {
    return ['ARTICLE', 'ANNOUNCEMENT', 'ISSUE', 'ISSUE_REPLY', 'RESOURCE'];
  }
  return [...ALL_RAG_SOURCE_TYPES];
}

/** 站内前端直达路径（可点击站内引用卡片） */
export function urlPathForSource(sourceType: RagSourceType, slug: string): string {
  switch (sourceType) {
    case 'ARTICLE':
      return `/articles/${slug}`;
    case 'ANNOUNCEMENT':
      return `/announcements/${slug}`;
    case 'ISSUE':
    case 'ISSUE_REPLY':
      return `/issues/${slug}`;
    case 'ASSIGNMENT':
      return `/assignments/${slug}`;
    case 'RESOURCE':
      return slug ? `/resources/${slug}` : '/resources';
  }
}
