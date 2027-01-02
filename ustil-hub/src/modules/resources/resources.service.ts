import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { Page } from '../../common/dto/page';
import { Role } from '../../common/decorators/roles.decorator';
import { requireRole } from '../../common/permissions';
import { ResourceCategory, ResourceStatus, TagTargetType } from '../../db/schema';
import { insertWithUniqueSlug } from '../../common/utils/identifiers';
import { AuditLogService } from '../audit/audit-log.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RagOutboxService } from '../rag/rag-outbox.service';
import { AttachmentView } from '../storage/storage.types';
import { UploadedFileInput, UploadsService } from '../storage/uploads.service';
import { TagsService } from '../tags/tags.service';
import { UsersService } from '../users/users.service';
import { CreateResourceDto, ReviewResourceDto, UpdateResourceDto } from './dto/resources.dto';
import { RESOURCE_CATEGORIES, ResourcesQueryDto } from './dto/resources-query.dto';
import { ResourceRow, ResourcesRepository } from './resources.repository';
import { ResourceDetail, ResourceItem } from './resources.views';

export const RESOURCE_CATEGORY_LABELS: Record<ResourceCategory, string> = {
  ROADMAP: '学习路线',
  TUTORIAL: '教程课程',
  GITHUB: '开源仓库',
  COMPETITION: '竞赛与 CTF',
  DOCUMENT: '技术文档',
  EBOOK: '电子书',
  EXAM: '考试与题库',
  TOOL: '开发工具',
  OTHER: '其他',
};

@Injectable()
export class ResourcesService {
  constructor(
    private readonly resourcesRepository: ResourcesRepository,
    private readonly usersService: UsersService,
    private readonly tagsService: TagsService,
    private readonly auditLogService: AuditLogService,
    @Optional() private readonly uploadsService?: UploadsService,
    @Optional() private readonly notificationsService?: NotificationsService,
    @Optional() private readonly ragOutbox?: RagOutboxService,
  ) {}

  private isStaff(user?: CurrentAuthUser): boolean {
    return user?.role === Role.WHEEL || user?.role === Role.ADMIN;
  }

  private toItem(
    row: ResourceRow,
    creatorName: string,
    creatorUsername: string,
    tags: string[],
    attachment: AttachmentView | null,
  ): ResourceItem {
    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      url: row.url,
      category: row.category,
      status: row.status,
      reviewNote: row.reviewNote,
      reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
      pinned: row.pinned,
      pinnedAt: row.pinnedAt ? row.pinnedAt.toISOString() : null,
      tags,
      creatorId: row.creatorId,
      creatorName,
      creatorUsername,
      attachment,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async toItems(rows: ResourceRow[]): Promise<ResourceItem[]> {
    if (rows.length === 0) return [];
    const creators = await this.usersService.getPublicByIds(rows.map((row) => row.creatorId));
    const tagsByTarget = await this.tagsService.getNamesByTargets(
      TagTargetType.RESOURCE,
      rows.map((row) => row.id),
    );
    const attachmentIds = rows.map((row) => row.attachmentId).filter((id): id is string => Boolean(id));
    const attachments = this.uploadsService && attachmentIds.length > 0
      ? await this.uploadsService.getAttachmentViews(attachmentIds)
      : new Map<string, AttachmentView>();

    return rows.map((row) => {
      const creator = creators.get(row.creatorId);
      if (!creator) {
        throw new NotFoundException('用户不存在');
      }
      const attachment = row.attachmentId ? (attachments.get(row.attachmentId) ?? null) : null;
      return this.toItem(row, creator.nickname, creator.username, tagsByTarget.get(row.id) ?? [], attachment);
    });
  }

  async list(query: ResourcesQueryDto, user?: CurrentAuthUser): Promise<Page<ResourceItem>> {
    // 解析式寻址（v6.0）：creatorId 支持 uuid / 用户名 / 邮箱 / 手机号；未命中→空列表（过滤语义）
    let creatorId = query.creatorId;
    if (creatorId) {
      const creatorRow = await this.usersService.resolveRowByIdentifier(creatorId);
      if (!creatorRow) {
        return { items: [], total: 0, page: query.page, pageSize: query.pageSize };
      }
      creatorId = creatorRow.id;
    }
    const tagTargetIds = query.tag
      ? await this.tagsService.findTargetIds(TagTargetType.RESOURCE, query.tag)
      : undefined;

    // 仅查看本人投稿或管理角色查指定作者时可见未发布资料，普通列表一律只返回 PUBLISHED
    const canViewUnpublished =
      Boolean(creatorId && user && (creatorId === user.id || this.isStaff(user)));
    const statusFilter: ResourceStatus | undefined = canViewUnpublished ? undefined : 'PUBLISHED';

    const { rows, total } = await this.resourcesRepository.list(query.page, query.pageSize, {
      category: query.category,
      keyword: query.keyword,
      creatorId,
      tagTargetIds,
      status: statusFilter,
      sort: query.sort,
    });
    return {
      items: await this.toItems(rows),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }

  /** 我的资料投稿列表（MEMBER+ 可见本人全部状态） */
  async listMine(user: CurrentAuthUser, page: number, pageSize: number): Promise<Page<ResourceItem>> {
    if (user.role === Role.VISITOR) {
      throw new ForbiddenException('临时访客无权投稿资料');
    }
    const { rows, total } = await this.resourcesRepository.list(page, pageSize, {
      creatorId: user.id,
    });
    return {
      items: await this.toItems(rows),
      total,
      page,
      pageSize,
    };
  }

  /** 待审资料投稿队列（WHEEL / ADMIN） */
  async listPending(actor: CurrentAuthUser, page: number, pageSize: number): Promise<Page<ResourceItem>> {
    requireRole(actor, Role.WHEEL, Role.ADMIN);
    const { rows, total } = await this.resourcesRepository.list(page, pageSize, {
      status: 'PENDING',
      sort: 'oldest',
    });
    return {
      items: await this.toItems(rows),
      total,
      page,
      pageSize,
    };
  }

  /** 9 个分类实时已发布计数 */
  async getCategoryCounts(): Promise<Record<ResourceCategory, number>> {
    return this.resourcesRepository.countPublishedByCategory();
  }

  async getDetail(id: string, user?: CurrentAuthUser): Promise<ResourceDetail> {
    const row = await this.resourcesRepository.findByIdOrSlug(id);
    if (!row) {
      throw new NotFoundException('资源不存在');
    }
    if (row.status !== 'PUBLISHED') {
      const isAuthor = Boolean(user && row.creatorId === user.id);
      if (!isAuthor && !this.isStaff(user)) {
        throw new NotFoundException('资源不存在');
      }
    }
    const [item] = await this.toItems([row]);
    return item;
  }

  async create(
    user: CurrentAuthUser,
    dto: CreateResourceDto,
    file?: UploadedFileInput,
  ): Promise<ResourceDetail> {
    requireRole(user, Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN);
    const url = dto.url?.trim() || null;
    if (!url && !file) {
      throw new BadRequestException('请至少填写外部链接或上传资料文件');
    }

    let attachment: AttachmentView | null = null;
    if (file) {
      if (!this.uploadsService) {
        throw new BadRequestException('存储服务暂不可用');
      }
      attachment = await this.uploadsService.saveResourceFile(file, user.id);
    }

    const canDirectPublish =
      user.role === Role.ALUMNI || user.role === Role.WHEEL || user.role === Role.ADMIN;
    const status: ResourceStatus = canDirectPublish ? 'PUBLISHED' : 'PENDING';
    const canPin = this.isStaff(user) && Boolean(dto.pinned);
    const names = this.tagsService.normalizeTags(dto.tags) ?? [];

    try {
      const row = await insertWithUniqueSlug(
        dto.title,
        (slug) => this.resourcesRepository.slugExists(slug),
        (slug) =>
          this.resourcesRepository.insert({
            title: dto.title,
            slug,
            description: dto.description?.trim() || null,
            url,
            category: dto.category,
            attachmentId: attachment?.id ?? null,
            status,
            pinned: canPin,
            pinnedAt: canPin ? new Date() : null,
            creatorId: user.id,
          }),
      );
      await this.tagsService.syncTags(TagTargetType.RESOURCE, row.id, names);
      await this.auditLogService.record({
        actor: user,
        action: 'resource.create',
        targetType: 'RESOURCE',
        targetId: row.id,
        detail: { title: row.title, category: row.category, status, hasFile: Boolean(attachment) },
      });

      if (status === 'PUBLISHED') {
        void this.ragOutbox?.enqueueUpsert('RESOURCE', row.id);
      } else if (this.notificationsService) {
        // 通知 WHEEL/ADMIN 有新资料投稿待审核
        const staffIds = await this.usersService.listUserIdsByRoles([Role.WHEEL, Role.ADMIN]);
        const targets = staffIds.filter((id) => id !== user.id);
        if (targets.length > 0) {
          await this.notificationsService.notifyUsers(targets, {
            type: 'SYSTEM',
            title: '新资料投稿待审核',
            body: `成员提交了资料「${row.title}」（${RESOURCE_CATEGORY_LABELS[row.category]}），请前往审核。`,
            link: '/resources',
          });
        }
      }
      return this.getDetail(row.id, user);
    } catch (error) {
      if (attachment && this.uploadsService) {
        await this.uploadsService.removeAttachment(attachment.id).catch(() => undefined);
      }
      throw error;
    }
  }

  async update(
    id: string,
    user: CurrentAuthUser,
    dto: UpdateResourceDto,
    file?: UploadedFileInput,
  ): Promise<ResourceDetail> {
    requireRole(user, Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN);
    const row = await this.resourcesRepository.findById(id);
    if (!row) {
      throw new NotFoundException('资源不存在');
    }
    const isAuthor = row.creatorId === user.id;
    const staff = this.isStaff(user);
    const isMember = user.role === Role.MEMBER;

    if (!isAuthor && !staff) {
      throw new ForbiddenException('无权访问该资源');
    }
    if (isMember && !staff && row.status === 'PUBLISHED') {
      throw new ForbiddenException('已发布的资料需联系管理员修改');
    }

    let newAttachment: AttachmentView | null = null;
    if (file) {
      if (!this.uploadsService) {
        throw new BadRequestException('存储服务暂不可用');
      }
      newAttachment = await this.uploadsService.saveResourceFile(file, user.id);
    }

    const nextUrl = dto.url !== undefined ? (dto.url.trim() || null) : row.url;
    const nextAttachmentId = newAttachment
      ? newAttachment.id
      : dto.removeAttachment
        ? null
        : row.attachmentId;

    if (!nextUrl && !nextAttachmentId) {
      if (newAttachment && this.uploadsService) {
        await this.uploadsService.removeAttachment(newAttachment.id).catch(() => undefined);
      }
      throw new BadRequestException('请至少保留外部链接或上传资料文件之一');
    }

    const names = this.tagsService.normalizeTags(dto.tags);
    let nextStatus: ResourceStatus = row.status;
    let nextReviewNote = row.reviewNote;
    let nextReviewedBy = row.reviewedBy;
    let nextReviewedAt = row.reviewedAt;

    // 被拒资料由投稿人重新编辑提交 → 回到待审状态并清空旧驳回意见
    if (row.status === 'REJECTED' && isAuthor) {
      nextStatus = user.role === Role.ALUMNI || staff ? 'PUBLISHED' : 'PENDING';
      nextReviewNote = null;
      nextReviewedBy = null;
      nextReviewedAt = null;
    }

    const pinnedPatch =
      staff && dto.pinned !== undefined && dto.pinned !== row.pinned
        ? { pinned: dto.pinned, pinnedAt: dto.pinned ? new Date() : null }
        : {};

    try {
      await this.resourcesRepository.update(id, {
        updatedAt: new Date(),
        ...(dto.title !== undefined ? { title: dto.title } : {}),
        ...(dto.description !== undefined ? { description: dto.description.trim() || null } : {}),
        ...(dto.url !== undefined ? { url: nextUrl } : {}),
        ...(dto.category !== undefined ? { category: dto.category } : {}),
        ...(newAttachment || dto.removeAttachment ? { attachmentId: nextAttachmentId } : {}),
        status: nextStatus,
        reviewNote: nextReviewNote,
        reviewedBy: nextReviewedBy,
        reviewedAt: nextReviewedAt,
        ...pinnedPatch,
      });
      if (names !== undefined) {
        await this.tagsService.syncTags(TagTargetType.RESOURCE, id, names);
      }
      if (newAttachment && row.attachmentId && this.uploadsService) {
        await this.uploadsService.removeAttachment(row.attachmentId).catch(() => undefined);
      }
      await this.auditLogService.record({
        actor: user,
        action: 'resource.update',
        targetType: 'RESOURCE',
        targetId: id,
        detail: { title: dto.title ?? row.title, status: nextStatus },
      });

      if (nextStatus === 'PUBLISHED') {
        void this.ragOutbox?.enqueueUpsert('RESOURCE', id);
      } else {
        void this.ragOutbox?.enqueueDelete('RESOURCE', id);
      }
      return this.getDetail(id, user);
    } catch (error) {
      if (newAttachment && this.uploadsService) {
        await this.uploadsService.removeAttachment(newAttachment.id).catch(() => undefined);
      }
      throw error;
    }
  }

  /** 切换置顶状态（仅 WHEEL / ADMIN） */
  async setPinned(id: string, user: CurrentAuthUser, pinned: boolean): Promise<ResourceDetail> {
    requireRole(user, Role.WHEEL, Role.ADMIN);
    const row = await this.resourcesRepository.findById(id);
    if (!row) {
      throw new NotFoundException('资源不存在');
    }
    await this.resourcesRepository.update(id, {
      pinned,
      pinnedAt: pinned ? new Date() : null,
      updatedAt: new Date(),
    });
    await this.auditLogService.record({
      actor: user,
      action: pinned ? 'resource.pin' : 'resource.unpin',
      targetType: 'RESOURCE',
      targetId: id,
      detail: { title: row.title, pinned },
    });
    return this.getDetail(id, user);
  }

  /** 审核资料投稿（approve 通过 / reject 拒绝 / unpublish 下架，WHEEL / ADMIN） */
  async review(
    id: string,
    user: CurrentAuthUser,
    dto: ReviewResourceDto,
  ): Promise<ResourceDetail> {
    requireRole(user, Role.WHEEL, Role.ADMIN);
    const row = await this.resourcesRepository.findById(id);
    if (!row) {
      throw new NotFoundException('资源不存在');
    }
    if (dto.action === 'reject' && !dto.note?.trim()) {
      throw new BadRequestException('拒绝资料投稿时必须填写原因');
    }

    const now = new Date();
    const nextStatus: ResourceStatus =
      dto.action === 'approve' ? 'PUBLISHED' : dto.action === 'reject' ? 'REJECTED' : 'PENDING';
    const reviewNote = dto.action === 'reject' ? (dto.note?.trim() ?? null) : null;

    await this.resourcesRepository.update(id, {
      status: nextStatus,
      reviewedBy: user.id,
      reviewedAt: now,
      reviewNote,
      updatedAt: now,
    });

    await this.auditLogService.record({
      actor: user,
      action: `resource.review.${dto.action}`,
      targetType: 'RESOURCE',
      targetId: id,
      detail: { title: row.title, from: row.status, to: nextStatus, note: reviewNote },
    });

    if (nextStatus === 'PUBLISHED') {
      void this.ragOutbox?.enqueueUpsert('RESOURCE', id);
    } else {
      void this.ragOutbox?.enqueueDelete('RESOURCE', id);
    }

    if (this.notificationsService && row.creatorId !== user.id) {
      const title =
        dto.action === 'approve'
          ? '资料投稿已通过审核'
          : dto.action === 'reject'
            ? '资料投稿未通过审核'
            : '资料已下架待审核';
      const body =
        dto.action === 'approve'
          ? `你提交的资料「${row.title}」已通过审核并在资料库公开。`
          : dto.action === 'reject'
            ? `你提交的资料「${row.title}」未通过审核：${reviewNote}`
            : `你提交的资料「${row.title}」已被管理员转为待审状态。`;
      await this.notificationsService.notifyUser(row.creatorId, {
        type: 'SYSTEM',
        title,
        body,
        link: `/resources/${row.slug}`,
      });
    }

    return this.getDetail(id, user);
  }

  /** 下载资料库附件（已发布资源全员可下；未发布资源仅投稿人与 WHEEL/ADMIN 可下） */
  async downloadAttachment(
    attachmentId: string,
    user: CurrentAuthUser,
  ): Promise<{ data: Buffer; contentType: string; fileName: string }> {
    if (!this.uploadsService) {
      throw new NotFoundException('文件不存在');
    }
    const resource = await this.resourcesRepository.findByAttachmentId(attachmentId);
    if (!resource) {
      throw new NotFoundException('附件不存在');
    }
    if (resource.status !== 'PUBLISHED') {
      const isAuthor = resource.creatorId === user.id;
      if (!isAuthor && !this.isStaff(user)) {
        throw new ForbiddenException('无权下载未发布的资料附件');
      }
    }
    return this.uploadsService.readAttachment(attachmentId);
  }

  async remove(id: string, user: CurrentAuthUser): Promise<void> {
    requireRole(user, Role.MEMBER, Role.ALUMNI, Role.WHEEL, Role.ADMIN);
    const row = await this.resourcesRepository.findById(id);
    if (!row) {
      throw new NotFoundException('资源不存在');
    }
    const staff = this.isStaff(user);
    const isAuthor = row.creatorId === user.id;
    if (!staff) {
      if (!isAuthor || row.status === 'PUBLISHED') {
        throw new ForbiddenException('无权访问该资源');
      }
    }
    await this.resourcesRepository.softDeleteById(id);
    // 软删除保留 taggings，恢复后完整可见
    await this.auditLogService.record({
      actor: user,
      action: 'resource.delete',
      targetType: 'RESOURCE',
      targetId: id,
      detail: { title: row.title, content: (row.description ?? '').slice(0, 200) },
    });
    void this.ragOutbox?.enqueueDelete('RESOURCE', id);
  }

  // ===== 回收站 =====

  async listDeleted(
    page: number,
    pageSize: number,
  ): Promise<{ rows: ResourceRow[]; total: number }> {
    return this.resourcesRepository.listDeleted(page, pageSize);
  }

  async restore(id: string, user: CurrentAuthUser): Promise<void> {
    requireRole(user, Role.WHEEL, Role.ADMIN);
    const row = await this.resourcesRepository.findByIdIncludingDeleted(id);
    if (!row) {
      throw new NotFoundException('资源不存在');
    }
    if (!row.deletedAt) {
      throw new ConflictException('内容未被删除，无需恢复');
    }
    await this.resourcesRepository.restoreById(id);
    await this.auditLogService.record({
      actor: user,
      action: 'resource.restore',
      targetType: 'RESOURCE',
      targetId: id,
      detail: { title: row.title },
    });
    if (row.status === 'PUBLISHED') {
      void this.ragOutbox?.enqueueUpsert('RESOURCE', id);
    }
  }

  // ===== RAG 只读数据出口 =====

  async findRagRowById(id: string): Promise<ResourceRow | null> {
    return this.resourcesRepository.findById(id);
  }

  async findActiveRagRowsByIds(ids: string[]): Promise<ResourceRow[]> {
    return this.resourcesRepository.findActiveByIds(ids);
  }

  async listActiveRagRows(limit: number, offset: number): Promise<ResourceRow[]> {
    return this.resourcesRepository.listActive(limit, offset);
  }

  async getTagsByResourceId(id: string): Promise<string[]> {
    const map = await this.tagsService.getNamesByTargets(TagTargetType.RESOURCE, [id]);
    return map.get(id) ?? [];
  }

  async listUsedAttachmentIds(attachmentIds: string[]): Promise<Set<string>> {
    return this.resourcesRepository.listUsedAttachmentIds(attachmentIds);
  }

  /** AI 助手引用资料库上下文读取（未发布资料仅投稿人与 WHEEL/ADMIN 可见） */
  async findVisibleContextForAi(
    id: string,
    user: CurrentAuthUser,
  ): Promise<{ title: string; content: string } | null> {
    const row = await this.resourcesRepository.findByIdOrSlug(id);
    if (!row) return null;
    if (row.status !== 'PUBLISHED') {
      const isAuthor = row.creatorId === user.id;
      if (!isAuthor && !this.isStaff(user)) return null;
    }
    const parts: string[] = [];
    if (row.description?.trim()) parts.push(row.description.trim());
    if (row.url) parts.push(`外部链接：${row.url}`);
    return {
      title: row.title,
      content: parts.join('\n\n') || row.title,
    };
  }

  getAllCategories(): readonly ResourceCategory[] {
    return RESOURCE_CATEGORIES;
  }
}
