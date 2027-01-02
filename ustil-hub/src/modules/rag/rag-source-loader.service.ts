import { Injectable } from '@nestjs/common';
import { Role } from '../../common/decorators/roles.decorator';
import { ArticlesService } from '../articles/articles.service';
import { AnnouncementsService } from '../announcements/announcements.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { IssuesService } from '../issues/issues.service';
import { ResourcesService } from '../resources/resources.service';
import { UsersService } from '../users/users.service';
import { composeRagText, extractSnippet } from './rag-chunker';
import {
  RagDocumentInput,
  RagSearchHit,
  RagSourceType,
  allowedSourceTypesForRole,
  urlPathForSource,
  visibilityForSourceType,
} from './rag.types';

export interface LiveRagDoc {
  docKey: string;
  sourceType: RagSourceType;
  sourceId: string;
  slug: string;
  title: string;
  updatedAt: string;
  input: RagDocumentInput;
  /** 作者 ID（用于检索二次校验排除被封禁用户；不写入外部文档正文） */
  authorId: string;
}

@Injectable()
export class RagSourceLoaderService {
  constructor(
    private readonly articlesService: ArticlesService,
    private readonly announcementsService: AnnouncementsService,
    private readonly issuesService: IssuesService,
    private readonly resourcesService: ResourcesService,
    private readonly assignmentsService: AssignmentsService,
    private readonly usersService: UsersService,
  ) {}

  /**
   * 从本地 PostgreSQL 读取实时有效内容并组装 RAG 文档输入。
   * 若内容已删除、软删、隐藏、驳回或所属讨论已删除，返回 null（同步层据此转为 DELETE）。
   */
  async loadLiveDocument(sourceType: RagSourceType, sourceId: string): Promise<LiveRagDoc | null> {
    switch (sourceType) {
      case 'ARTICLE': {
        const row = await this.articlesService.findRagRowById(sourceId);
        if (!row || row.deletedAt !== null || row.status !== 'PUBLISHED') return null;
        const [nicknames, tags] = await Promise.all([
          this.usersService.getPublicNicknamesByIds([row.authorId]),
          this.articlesService.getTagsByArticleId(row.id),
        ]);
        const updatedAt = row.updatedAt.toISOString();
        const content = composeRagText({
          sourceType: 'ARTICLE',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          authorNickname: nicknames.get(row.authorId),
          tags,
          body: row.content,
          updatedAt,
        });
        return {
          docKey: `ARTICLE:${row.id}`,
          sourceType: 'ARTICLE',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          updatedAt,
          authorId: row.authorId,
          input: {
            docKey: `ARTICLE:${row.id}`,
            sourceType: 'ARTICLE',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            content,
            visibility: 'PUBLIC_ALL',
            updatedAt,
            metadata: { sourceType: 'ARTICLE', sourceId: row.id, slug: row.slug, title: row.title },
          },
        };
      }

      case 'ANNOUNCEMENT': {
        const row = await this.announcementsService.findRagRowById(sourceId);
        if (!row || row.deletedAt !== null) return null;
        const nicknames = await this.usersService.getPublicNicknamesByIds([row.authorId]);
        const updatedAt = row.updatedAt.toISOString();
        const content = composeRagText({
          sourceType: 'ANNOUNCEMENT',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          authorNickname: nicknames.get(row.authorId),
          extraMetaLines: [`置顶：${row.pinned ? '是' : '否'}`],
          body: row.content,
          updatedAt,
        });
        return {
          docKey: `ANNOUNCEMENT:${row.id}`,
          sourceType: 'ANNOUNCEMENT',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          updatedAt,
          authorId: row.authorId,
          input: {
            docKey: `ANNOUNCEMENT:${row.id}`,
            sourceType: 'ANNOUNCEMENT',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            content,
            visibility: 'PUBLIC_ALL',
            updatedAt,
            metadata: { sourceType: 'ANNOUNCEMENT', sourceId: row.id, slug: row.slug, title: row.title, pinned: row.pinned },
          },
        };
      }

      case 'ISSUE': {
        const row = await this.issuesService.findActiveRagIssueById(sourceId);
        if (!row || row.deletedAt !== null) return null;
        const [nicknames, tags] = await Promise.all([
          this.usersService.getPublicNicknamesByIds([row.authorId]),
          this.issuesService.getTagsByIssueId(row.id),
        ]);
        const updatedAt = row.updatedAt.toISOString();
        const statusLabel = row.status === 'ANSWERED' ? '已解答' : row.status === 'ON_HOLD' ? '搁置' : '未解决';
        const content = composeRagText({
          sourceType: 'ISSUE',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          authorNickname: nicknames.get(row.authorId),
          tags,
          extraMetaLines: [`状态：${statusLabel}`],
          body: row.content,
          updatedAt,
        });
        return {
          docKey: `ISSUE:${row.id}`,
          sourceType: 'ISSUE',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          updatedAt,
          authorId: row.authorId,
          input: {
            docKey: `ISSUE:${row.id}`,
            sourceType: 'ISSUE',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            content,
            visibility: 'PUBLIC_ALL',
            updatedAt,
            metadata: { sourceType: 'ISSUE', sourceId: row.id, slug: row.slug, title: row.title, status: row.status },
          },
        };
      }

      case 'ISSUE_REPLY': {
        const row = await this.issuesService.findActiveRagReplyById(sourceId);
        if (!row || row.deletedAt !== null || row.issueDeletedAt !== null) return null;
        const nicknames = await this.usersService.getPublicNicknamesByIds([row.authorId]);
        const updatedAt = row.updatedAt.toISOString();
        const replyTitle = `Re: ${row.issueTitle}`;
        const content = composeRagText({
          sourceType: 'ISSUE_REPLY',
          sourceId: row.id,
          slug: row.issueSlug,
          title: replyTitle,
          authorNickname: nicknames.get(row.authorId),
          extraMetaLines: [`所属讨论：${row.issueTitle}`],
          body: row.content,
          updatedAt,
        });
        return {
          docKey: `ISSUE_REPLY:${row.id}`,
          sourceType: 'ISSUE_REPLY',
          sourceId: row.id,
          slug: row.issueSlug,
          title: replyTitle,
          updatedAt,
          authorId: row.authorId,
          input: {
            docKey: `ISSUE_REPLY:${row.id}`,
            sourceType: 'ISSUE_REPLY',
            sourceId: row.id,
            slug: row.issueSlug,
            title: replyTitle,
            content,
            visibility: 'PUBLIC_ALL',
            updatedAt,
            metadata: {
              sourceType: 'ISSUE_REPLY',
              sourceId: row.id,
              slug: row.issueSlug,
              title: replyTitle,
              issueId: row.issueId,
            },
          },
        };
      }

      case 'RESOURCE': {
        const row = await this.resourcesService.findRagRowById(sourceId);
        if (!row || row.deletedAt !== null || row.status !== 'PUBLISHED') return null;
        const [nicknames, tags] = await Promise.all([
          this.usersService.getPublicNicknamesByIds([row.creatorId]),
          this.resourcesService.getTagsByResourceId(row.id),
        ]);
        const updatedAt = row.updatedAt.toISOString();
        const extraMetaLines = [`分类：${row.category}`];
        if (row.url) extraMetaLines.push(`链接：${row.url}`);
        if (row.pinned) extraMetaLines.push('置顶：是');
        const content = composeRagText({
          sourceType: 'RESOURCE',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          authorNickname: nicknames.get(row.creatorId),
          tags,
          extraMetaLines,
          body: row.description ?? '',
          updatedAt,
        });
        return {
          docKey: `RESOURCE:${row.id}`,
          sourceType: 'RESOURCE',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          updatedAt,
          authorId: row.creatorId,
          input: {
            docKey: `RESOURCE:${row.id}`,
            sourceType: 'RESOURCE',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            content,
            visibility: 'PUBLIC_ALL',
            updatedAt,
            metadata: { sourceType: 'RESOURCE', sourceId: row.id, slug: row.slug, title: row.title, category: row.category },
          },
        };
      }

      case 'ASSIGNMENT': {
        const row = await this.assignmentsService.findRagRowById(sourceId);
        if (!row || row.deletedAt !== null) return null;
        const nicknames = await this.usersService.getPublicNicknamesByIds([row.publisherId]);
        const updatedAt = row.updatedAt.toISOString();
        const content = composeRagText({
          sourceType: 'ASSIGNMENT',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          authorNickname: nicknames.get(row.publisherId),
          extraMetaLines: [
            `开始时间：${row.startAt.toISOString()}`,
            `截止时间：${row.deadlineAt.toISOString()}`,
          ],
          body: row.description,
          updatedAt,
        });
        return {
          docKey: `ASSIGNMENT:${row.id}`,
          sourceType: 'ASSIGNMENT',
          sourceId: row.id,
          slug: row.slug,
          title: row.title,
          updatedAt,
          authorId: row.publisherId,
          input: {
            docKey: `ASSIGNMENT:${row.id}`,
            sourceType: 'ASSIGNMENT',
            sourceId: row.id,
            slug: row.slug,
            title: row.title,
            content,
            visibility: 'MEMBER_PLUS',
            updatedAt,
            metadata: { sourceType: 'ASSIGNMENT', sourceId: row.id, slug: row.slug, title: row.title },
          },
        };
      }
    }
  }

  /**
   * 双保险检索二次校验：按 sourceType 批量回查 PostgreSQL 实时状态，
   * 剔除已软删、已隐藏/待审/驳回、已封禁作者或当前角色无权读取的条目，并回填最新标题/slug/摘要。
   */
  async verifyAndHydrateHits(
    hits: RagSearchHit[],
    role: Role,
  ): Promise<RagSearchHit[]> {
    if (hits.length === 0) return [];
    const allowedTypes = new Set(allowedSourceTypesForRole(role));
    const safeHits = hits.filter((h) => allowedTypes.has(h.sourceType));
    if (safeHits.length === 0) return [];

    const byType = new Map<RagSourceType, RagSearchHit[]>();
    for (const hit of safeHits) {
      const list = byType.get(hit.sourceType) ?? [];
      list.push(hit);
      byType.set(hit.sourceType, list);
    }

    // 先批量查出各类当前活跃行，再统一过滤封禁作者
    const activeEntries = new Map<string, { hit: RagSearchHit; authorId: string; title: string; slug: string; freshBody: string }>();

    const artHits = byType.get('ARTICLE') ?? [];
    if (artHits.length > 0) {
      const rows = await this.articlesService.findPublishedRagRowsByIds(artHits.map((h) => h.sourceId));
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const hit of artHits) {
        const row = byId.get(hit.sourceId);
        if (!row || row.deletedAt !== null || row.status !== 'PUBLISHED') continue;
        activeEntries.set(hit.docKey, { hit, authorId: row.authorId, title: row.title, slug: row.slug, freshBody: row.content });
      }
    }

    const annHits = byType.get('ANNOUNCEMENT') ?? [];
    if (annHits.length > 0) {
      const rows = await this.announcementsService.findActiveRagRowsByIds(annHits.map((h) => h.sourceId));
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const hit of annHits) {
        const row = byId.get(hit.sourceId);
        if (!row || row.deletedAt !== null) continue;
        activeEntries.set(hit.docKey, { hit, authorId: row.authorId, title: row.title, slug: row.slug, freshBody: row.content });
      }
    }

    const issHits = byType.get('ISSUE') ?? [];
    if (issHits.length > 0) {
      const rows = await this.issuesService.findActiveRagIssuesByIds(issHits.map((h) => h.sourceId));
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const hit of issHits) {
        const row = byId.get(hit.sourceId);
        if (!row || row.deletedAt !== null) continue;
        activeEntries.set(hit.docKey, { hit, authorId: row.authorId, title: row.title, slug: row.slug, freshBody: row.content });
      }
    }

    const repHits = byType.get('ISSUE_REPLY') ?? [];
    if (repHits.length > 0) {
      const rows = await this.issuesService.findActiveRagRepliesByIds(repHits.map((h) => h.sourceId));
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const hit of repHits) {
        const row = byId.get(hit.sourceId);
        if (!row || row.deletedAt !== null || row.issueDeletedAt !== null) continue;
        activeEntries.set(hit.docKey, { hit, authorId: row.authorId, title: `Re: ${row.issueTitle}`, slug: row.issueSlug, freshBody: row.content });
      }
    }

    const resHits = byType.get('RESOURCE') ?? [];
    if (resHits.length > 0) {
      const rows = await this.resourcesService.findActiveRagRowsByIds(resHits.map((h) => h.sourceId));
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const hit of resHits) {
        const row = byId.get(hit.sourceId);
        if (!row || row.deletedAt !== null || row.status !== 'PUBLISHED') continue;
        activeEntries.set(hit.docKey, { hit, authorId: row.creatorId, title: row.title, slug: row.slug, freshBody: row.description ?? row.title });
      }
    }

    const asgHits = byType.get('ASSIGNMENT') ?? [];
    if (asgHits.length > 0 && role !== Role.VISITOR) {
      const rows = await this.assignmentsService.findActiveRagRowsByIds(asgHits.map((h) => h.sourceId));
      const byId = new Map(rows.map((r) => [r.id, r]));
      for (const hit of asgHits) {
        const row = byId.get(hit.sourceId);
        if (!row || row.deletedAt !== null) continue;
        activeEntries.set(hit.docKey, { hit, authorId: row.publisherId, title: row.title, slug: row.slug, freshBody: row.description });
      }
    }

    const authorIds = [...new Set([...activeEntries.values()].map((e) => e.authorId))];
    const activeAuthors = await this.usersService.getActiveUserIdsByIds(authorIds);

    const verified: RagSearchHit[] = [];
    for (const entry of activeEntries.values()) {
      if (!activeAuthors.has(entry.authorId)) continue;
      verified.push({
        ...entry.hit,
        title: entry.title,
        slug: entry.slug,
        excerpt: entry.hit.excerpt || extractSnippet(entry.freshBody),
        visibility: visibilityForSourceType(entry.hit.sourceType),
      });
    }
    return verified;
  }

  /** 分批拉取某类内容的有效 ID 列表（供全量重建与回填脚本使用） */
  async listActiveSourceIdsByType(sourceType: RagSourceType, limit: number, offset: number): Promise<string[]> {
    switch (sourceType) {
      case 'ARTICLE':
        return (await this.articlesService.listPublishedRagRows(limit, offset)).map((r) => r.id);
      case 'ANNOUNCEMENT':
        return (await this.announcementsService.listActiveRagRows(limit, offset)).map((r) => r.id);
      case 'ISSUE':
        return (await this.issuesService.listActiveRagIssues(limit, offset)).map((r) => r.id);
      case 'ISSUE_REPLY':
        return (await this.issuesService.listActiveRagReplies(limit, offset)).map((r) => r.id);
      case 'RESOURCE':
        return (await this.resourcesService.listActiveRagRows(limit, offset)).map((r) => r.id);
      case 'ASSIGNMENT':
        return (await this.assignmentsService.listActiveRagRows(limit, offset)).map((r) => r.id);
    }
  }

  /** 返回源文档的站内直达路径 */
  buildUrlPath(sourceType: RagSourceType, slug: string): string {
    return urlPathForSource(sourceType, slug);
  }
}
