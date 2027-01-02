import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, ilike, inArray, isNull, or, type SQL } from 'drizzle-orm';
import { Role } from '../../common/decorators/roles.decorator';
import { db } from '../../db';
import { authorIdsMatchingKeyword } from '../../db/keyword-search';
import { announcements, articles, assignments, issueReplies, issues, resources, users } from '../../db/schema';
import { extractSnippet } from './rag-chunker';
import { RagSourceLoaderService } from './rag-source-loader.service';
import {
  RAG_STORE,
  RagSearchHit,
  RagSearchResult,
  RagSourceType,
  RagStore,
  allowedSourceTypesForRole,
  allowedVisibilitiesForRole,
  urlPathForSource,
  visibilityForSourceType,
} from './rag.types';

@Injectable()
export class RagService {
  private readonly logger = new Logger(RagService.name);

  constructor(
    private readonly sourceLoader: RagSourceLoaderService,
    @Inject(RAG_STORE) private readonly ragStore: RagStore,
  ) {}

  /**
   * 站内统一 RAG 语义检索入口（供阶段三 AI 助手与后台检索测试器复用）。
   * 1. 服务端按 role 强制约束可见范围与允许源类型（VISITOR 绝不可检索 ASSIGNMENT）；
   * 2. 向量召回后回查 PostgreSQL 实时状态做二次校验；
   * 3. 百炼不可达 / 429 / 额度耗尽 / RAG_DRIVER=none 时自动降级至站内关键词检索。
   */
  async search(
    query: string,
    opts: { role: Role; topK?: number; sourceTypes?: RagSourceType[] },
  ): Promise<RagSearchResult> {
    const trimmed = query.trim();
    const topK = Math.min(20, Math.max(1, Math.floor(opts.topK ?? 5)));
    const allowedTypes = allowedSourceTypesForRole(opts.role);
    const effectiveTypes = opts.sourceTypes && opts.sourceTypes.length > 0
      ? opts.sourceTypes.filter((t) => allowedTypes.includes(t))
      : allowedTypes;

    if (!trimmed || effectiveTypes.length === 0) {
      return { hits: [], degraded: false, degradedReason: null, message: null };
    }

    const allowedVisibilities = allowedVisibilitiesForRole(opts.role);

    // RAG 未启用时直接降级至站内关键词检索
    if (this.ragStore.driver === 'none') {
      const hits = await this.keywordFallbackSearch(trimmed, opts.role, topK, effectiveTypes);
      return {
        hits,
        degraded: true,
        degradedReason: 'driver_none',
        message: '语义检索暂未启用，已启用站内关键词检索',
      };
    }

    try {
      const rawHits = await this.ragStore.search(trimmed, {
        visibility: allowedVisibilities,
        topK,
        sourceTypes: effectiveTypes,
      });

      // 双保险：回查 PostgreSQL 当前状态，剔除刚软删/隐藏/待审/封禁作者/越权项
      const verified = await this.sourceLoader.verifyAndHydrateHits(rawHits, opts.role);
      return {
        hits: verified.slice(0, topK),
        degraded: false,
        degradedReason: null,
        message: null,
      };
    } catch (err) {
      const reason = err instanceof Error ? err.message : '外部检索不可用';
      this.logger.warn(`rag semantic search degraded to keyword search: ${reason}`);
      const hits = await this.keywordFallbackSearch(trimmed, opts.role, topK, effectiveTypes);
      return {
        hits,
        degraded: true,
        degradedReason: reason,
        message: '语义检索暂不可用，已启用站内关键词检索',
      };
    }
  }

  /** 站内关键词降级检索（复用 keyword-search.ts 作者扩展口径，严格遵守角色隔离与软删排除） */
  private async keywordFallbackSearch(
    keyword: string,
    role: Role,
    topK: number,
    sourceTypes: RagSourceType[],
  ): Promise<RagSearchHit[]> {
    const allowedSet = new Set(allowedSourceTypesForRole(role));
    const requested = new Set(sourceTypes.filter((t) => allowedSet.has(t)));
    const pattern = `%${keyword}%`;
    const hits: RagSearchHit[] = [];

    const scan = Math.max(topK, 5);
    const authorSubquery = authorIdsMatchingKeyword(keyword);

    const tasks: Array<Promise<void>> = [];

    if (requested.has('ARTICLE')) {
      tasks.push((async () => {
        const rows = await db
          .select({ id: articles.id, slug: articles.slug, title: articles.title, content: articles.content, authorId: articles.authorId })
          .from(articles)
          .innerJoin(users, eq(users.id, articles.authorId))
          .where(
            and(
              isNull(articles.deletedAt),
              eq(articles.status, 'PUBLISHED'),
              eq(users.status, 'ACTIVE'),
              or(ilike(articles.title, pattern), ilike(articles.content, pattern), inArray(articles.authorId, authorSubquery)),
            ),
          )
          .orderBy(desc(articles.updatedAt))
          .limit(scan);
        for (const row of rows) {
          hits.push({
            docKey: `ARTICLE:${row.id}`,
            sourceType: 'ARTICLE',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            excerpt: extractSnippet(row.content, keyword),
            score: 0.5,
            visibility: 'PUBLIC_ALL',
          });
        }
      })());
    }

    if (requested.has('ANNOUNCEMENT')) {
      tasks.push((async () => {
        const rows = await db
          .select({ id: announcements.id, slug: announcements.slug, title: announcements.title, content: announcements.content })
          .from(announcements)
          .innerJoin(users, eq(users.id, announcements.authorId))
          .where(
            and(
              isNull(announcements.deletedAt),
              eq(users.status, 'ACTIVE'),
              or(ilike(announcements.title, pattern), ilike(announcements.content, pattern), inArray(announcements.authorId, authorSubquery)),
            ),
          )
          .orderBy(desc(announcements.updatedAt))
          .limit(scan);
        for (const row of rows) {
          hits.push({
            docKey: `ANNOUNCEMENT:${row.id}`,
            sourceType: 'ANNOUNCEMENT',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            excerpt: extractSnippet(row.content, keyword),
            score: 0.5,
            visibility: 'PUBLIC_ALL',
          });
        }
      })());
    }

    if (requested.has('ISSUE')) {
      tasks.push((async () => {
        const rows = await db
          .select({ id: issues.id, slug: issues.slug, title: issues.title, content: issues.content })
          .from(issues)
          .innerJoin(users, eq(users.id, issues.authorId))
          .where(
            and(
              isNull(issues.deletedAt),
              eq(users.status, 'ACTIVE'),
              or(ilike(issues.title, pattern), ilike(issues.content, pattern), inArray(issues.authorId, authorSubquery)),
            ),
          )
          .orderBy(desc(issues.updatedAt))
          .limit(scan);
        for (const row of rows) {
          hits.push({
            docKey: `ISSUE:${row.id}`,
            sourceType: 'ISSUE',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            excerpt: extractSnippet(row.content, keyword),
            score: 0.5,
            visibility: 'PUBLIC_ALL',
          });
        }
      })());
    }

    if (requested.has('ISSUE_REPLY')) {
      tasks.push((async () => {
        const rows = await db
          .select({ id: issueReplies.id, slug: issues.slug, issueTitle: issues.title, content: issueReplies.content })
          .from(issueReplies)
          .innerJoin(issues, eq(issues.id, issueReplies.issueId))
          .innerJoin(users, eq(users.id, issueReplies.authorId))
          .where(
            and(
              isNull(issueReplies.deletedAt),
              isNull(issues.deletedAt),
              eq(users.status, 'ACTIVE'),
              or(ilike(issueReplies.content, pattern), inArray(issueReplies.authorId, authorSubquery)),
            ),
          )
          .orderBy(desc(issueReplies.createdAt))
          .limit(scan);
        for (const row of rows) {
          hits.push({
            docKey: `ISSUE_REPLY:${row.id}`,
            sourceType: 'ISSUE_REPLY',
            sourceId: row.id,
            slug: row.slug,
            title: `Re: ${row.issueTitle}`,
            excerpt: extractSnippet(row.content, keyword),
            score: 0.45,
            visibility: 'PUBLIC_ALL',
          });
        }
      })());
    }

    if (requested.has('RESOURCE')) {
      tasks.push((async () => {
        const rows = await db
          .select({ id: resources.id, slug: resources.slug, title: resources.title, description: resources.description })
          .from(resources)
          .innerJoin(users, eq(users.id, resources.creatorId))
          .where(
            and(
              isNull(resources.deletedAt),
              eq(users.status, 'ACTIVE'),
              or(ilike(resources.title, pattern), ilike(resources.description, pattern), inArray(resources.creatorId, authorSubquery)),
            ),
          )
          .orderBy(desc(resources.updatedAt))
          .limit(scan);
        for (const row of rows) {
          hits.push({
            docKey: `RESOURCE:${row.id}`,
            sourceType: 'RESOURCE',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            excerpt: extractSnippet(row.description ?? row.title, keyword),
            score: 0.5,
            visibility: 'PUBLIC_ALL',
          });
        }
      })());
    }

    // 作业题面：仅非 VISITOR 且允许检索时才查
    if (requested.has('ASSIGNMENT') && role !== Role.VISITOR) {
      tasks.push((async () => {
        const conditions: SQL[] = [
          isNull(assignments.deletedAt),
          eq(users.status, 'ACTIVE'),
        ];
        const kwCond = or(
          ilike(assignments.title, pattern),
          ilike(assignments.description, pattern),
          inArray(assignments.publisherId, authorSubquery),
        );
        if (kwCond) conditions.push(kwCond);
        const rows = await db
          .select({ id: assignments.id, slug: assignments.slug, title: assignments.title, description: assignments.description })
          .from(assignments)
          .innerJoin(users, eq(users.id, assignments.publisherId))
          .where(and(...conditions))
          .orderBy(desc(assignments.updatedAt))
          .limit(scan);
        for (const row of rows) {
          hits.push({
            docKey: `ASSIGNMENT:${row.id}`,
            sourceType: 'ASSIGNMENT',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            excerpt: extractSnippet(row.description, keyword),
            score: 0.5,
            visibility: visibilityForSourceType('ASSIGNMENT'),
          });
        }
      })());
    }

    await Promise.all(tasks);

    // 标题完全命中略微加权，再按分数截断至 topK，并确保链接规范
    const lower = keyword.toLowerCase();
    return hits
      .map((h) => ({
        ...h,
        score: h.title.toLowerCase().includes(lower) ? h.score + 0.2 : h.score,
        slug: h.slug || urlPathForSource(h.sourceType, '').replace(/^\/[a-z]+/, ''),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, topK);
  }
}
