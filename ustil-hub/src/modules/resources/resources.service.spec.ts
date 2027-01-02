import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role } from '../../common/decorators/roles.decorator';
import { AuditLogService } from '../audit/audit-log.service';
import { NotificationsService } from '../notifications/notifications.service';
import { UploadsService } from '../storage/uploads.service';
import { TagsService } from '../tags/tags.service';
import { UsersService } from '../users/users.service';
import { ResourceRow, ResourcesRepository } from './resources.repository';
import { ResourcesService } from './resources.service';

const now = new Date('2026-01-01T00:00:00.000Z');
const RES_ID = '01890a5d-ac96-7000-8000-0000000000a1';
const WHEEL_ID = '01890a5d-ac96-7000-8000-000000000001';
const MEMBER_ID = '01890a5d-ac96-7000-8000-000000000002';
const ATT_ID = '01890a5d-ac96-7000-8000-0000000000b1';

function row(overrides: Partial<ResourceRow> = {}): ResourceRow {
  return {
    id: RES_ID,
    slug: 'drizzle-文档',
    title: 'Drizzle 文档',
    description: 'ORM 文档',
    url: 'https://orm.drizzle.team',
    category: 'DOCUMENT',
    status: 'PUBLISHED',
    reviewNote: null,
    reviewedBy: null,
    reviewedAt: null,
    pinned: false,
    pinnedAt: null,
    attachmentId: null,
    deletedAt: null,
    creatorId: WHEEL_ID,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

describe('ResourcesService', () => {
  let service: ResourcesService;

  const resourcesRepository = {
    list: jest.fn(),
    countPublishedByCategory: jest.fn(),
    findById: jest.fn(),
    findByAttachmentId: jest.fn(),
    findByIdIncludingDeleted: jest.fn(),
    findByIdOrSlug: jest.fn(),
    slugExists: jest.fn(),
    insert: jest.fn(),
    update: jest.fn(),
    softDeleteById: jest.fn(),
    listDeleted: jest.fn(),
    restoreById: jest.fn(),
    listUsedAttachmentIds: jest.fn(),
  };
  const usersService = {
    getPublicByIds: jest.fn(),
    resolveRowByIdentifier: jest.fn(),
    listUserIdsByRoles: jest.fn(),
  };
  const tagsService = {
    normalizeTags: jest.fn((tags?: string[]) => tags),
    syncTags: jest.fn(),
    cleanup: jest.fn(),
    getNamesByTargets: jest.fn(),
    findTargetIds: jest.fn(),
  };
  const auditLogService = {
    record: jest.fn(),
  };
  const uploadsService = {
    saveResourceFile: jest.fn(),
    getAttachmentViews: jest.fn(),
    removeAttachment: jest.fn(),
    readAttachment: jest.fn(),
  };
  const notificationsService = {
    notifyUser: jest.fn(),
    notifyUsers: jest.fn(),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    resourcesRepository.slugExists.mockResolvedValue(false);
    resourcesRepository.findByIdOrSlug.mockImplementation((v) => resourcesRepository.findById(v));
    uploadsService.getAttachmentViews.mockResolvedValue(new Map());
    usersService.listUserIdsByRoles.mockResolvedValue([WHEEL_ID]);
    usersService.getPublicByIds.mockResolvedValue(
      new Map([
        [
          WHEEL_ID,
          { id: WHEEL_ID, username: 'wheel', nickname: '负责人', avatarUrl: null, role: Role.WHEEL },
        ],
        [
          MEMBER_ID,
          { id: MEMBER_ID, username: 'alice', nickname: '学习成员', avatarUrl: null, role: Role.MEMBER },
        ],
      ]),
    );
    tagsService.getNamesByTargets.mockResolvedValue(new Map([[RES_ID, ['docs']]]));

    const moduleRef = await Test.createTestingModule({
      providers: [
        ResourcesService,
        { provide: ResourcesRepository, useValue: resourcesRepository },
        { provide: UsersService, useValue: usersService },
        { provide: TagsService, useValue: tagsService },
        { provide: AuditLogService, useValue: auditLogService },
        { provide: UploadsService, useValue: uploadsService },
        { provide: NotificationsService, useValue: notificationsService },
      ],
    }).compile();
    service = moduleRef.get(ResourcesService);
  });

  it('WHEEL 创建资源直接发布并支持置顶，返回含 tags 的 ResourceItem', async () => {
    const pinnedRow = row({ pinned: true, pinnedAt: now });
    resourcesRepository.insert.mockResolvedValue(pinnedRow);
    resourcesRepository.findById.mockResolvedValue(pinnedRow);

    const result = await service.create(
      { id: WHEEL_ID, role: Role.WHEEL },
      {
        title: 'Drizzle 文档',
        description: 'ORM 文档',
        url: 'https://orm.drizzle.team',
        category: 'DOCUMENT',
        tags: ['docs'],
        pinned: true,
      },
    );

    expect(result.tags).toEqual(['docs']);
    expect(result.status).toBe('PUBLISHED');
    expect(result.pinned).toBe(true);
    expect(result.creatorName).toBe('负责人');
    expect(tagsService.syncTags).toHaveBeenCalledWith('RESOURCE', RES_ID, ['docs']);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'resource.create' }),
    );
  });

  it('MEMBER 投稿资料进入 PENDING 待审状态并通知 WHEEL/ADMIN；VISITOR 投稿返回 403', async () => {
    await expect(
      service.create(
        { id: 'visitor-1', role: Role.VISITOR },
        { title: '访客资源', url: 'https://example.com', category: 'OTHER' },
      ),
    ).rejects.toThrow(ForbiddenException);

    const pendingRow = row({ creatorId: MEMBER_ID, status: 'PENDING', title: '学习路线' });
    resourcesRepository.insert.mockResolvedValue(pendingRow);
    resourcesRepository.findById.mockResolvedValue(pendingRow);

    const res = await service.create(
      { id: MEMBER_ID, role: Role.MEMBER },
      { title: '学习路线', url: 'https://example.com/roadmap', category: 'ROADMAP' },
    );

    expect(res.status).toBe('PENDING');
    expect(resourcesRepository.insert).toHaveBeenCalledWith(expect.objectContaining({ status: 'PENDING' }));
    expect(notificationsService.notifyUsers).toHaveBeenCalledWith(
      [WHEEL_ID],
      expect.objectContaining({ title: '新资料投稿待审核' }),
    );
  });

  it('既未提供外链也未上传文件时返回 400；仅上传文件可成功创建资料', async () => {
    await expect(
      service.create(
        { id: WHEEL_ID, role: Role.WHEEL },
        { title: '空资料', category: 'EBOOK' },
      ),
    ).rejects.toThrow(BadRequestException);

    const attachmentView = {
      id: ATT_ID,
      key: 'resource-01890a5d-ac96-7000-8000-0000000000b1.md',
      originalName: 'notes.md',
      url: `/api/v1/resources/files/${ATT_ID}`,
      mime: 'text/markdown; charset=utf-8',
      size: 128,
    };
    uploadsService.saveResourceFile.mockResolvedValue(attachmentView);
    const fileRow = row({ url: null, attachmentId: ATT_ID, category: 'EBOOK' });
    resourcesRepository.insert.mockResolvedValue(fileRow);
    resourcesRepository.findById.mockResolvedValue(fileRow);
    uploadsService.getAttachmentViews.mockResolvedValue(new Map([[ATT_ID, attachmentView]]));

    const res = await service.create(
      { id: WHEEL_ID, role: Role.WHEEL },
      { title: '电子书', category: 'EBOOK' },
      { buffer: Buffer.from('# hello'), originalname: 'notes.md', size: 7, mimetype: 'text/markdown' },
    );

    expect(res.url).toBeNull();
    expect(res.attachment?.originalName).toBe('notes.md');
  });

  it('ALUMNI 创建资料直接发布', async () => {
    const published = row({ creatorId: 'alumni-1', status: 'PUBLISHED' });
    usersService.getPublicByIds.mockResolvedValue(
      new Map([['alumni-1', { id: 'alumni-1', username: 'alum', nickname: '校友', avatarUrl: null, role: Role.ALUMNI }]]),
    );
    resourcesRepository.insert.mockResolvedValue(published);
    resourcesRepository.findById.mockResolvedValue(published);

    const res = await service.create(
      { id: 'alumni-1', role: Role.ALUMNI },
      { title: '校友分享', url: 'https://example.com/a', category: 'TUTORIAL' },
    );
    expect(res.status).toBe('PUBLISHED');
  });

  it('MEMBER 不可编辑已发布资料；被拒资料重新编辑后回到 PENDING', async () => {
    resourcesRepository.findById.mockResolvedValue(row({ creatorId: MEMBER_ID, status: 'PUBLISHED' }));
    await expect(
      service.update(RES_ID, { id: MEMBER_ID, role: Role.MEMBER }, { title: '改标题' }),
    ).rejects.toThrow(ForbiddenException);

    const rejected = row({ creatorId: MEMBER_ID, status: 'REJECTED', reviewNote: '说明不完整' });
    const resubmitted = row({ creatorId: MEMBER_ID, status: 'PENDING', reviewNote: null });
    resourcesRepository.findById.mockResolvedValueOnce(rejected).mockResolvedValueOnce(resubmitted);
    resourcesRepository.update.mockResolvedValue(resubmitted);

    const updated = await service.update(RES_ID, { id: MEMBER_ID, role: Role.MEMBER }, { title: '完善后的标题' });
    expect(updated.status).toBe('PENDING');
    expect(resourcesRepository.update).toHaveBeenCalledWith(
      RES_ID,
      expect.objectContaining({ status: 'PENDING', reviewNote: null }),
    );
  });

  it('审核与置顶：MEMBER 调用返回 403；WHEEL 可置顶与通过/拒绝审核并通知投稿人', async () => {
    resourcesRepository.findById.mockResolvedValue(row({ creatorId: MEMBER_ID, status: 'PENDING' }));

    await expect(
      service.setPinned(RES_ID, { id: MEMBER_ID, role: Role.MEMBER }, true),
    ).rejects.toThrow(ForbiddenException);
    await expect(
      service.review(RES_ID, { id: MEMBER_ID, role: Role.MEMBER }, { action: 'approve' }),
    ).rejects.toThrow(ForbiddenException);

    // 拒绝时必须填写原因
    await expect(
      service.review(RES_ID, { id: WHEEL_ID, role: Role.WHEEL }, { action: 'reject' }),
    ).rejects.toThrow(BadRequestException);

    const approved = row({ creatorId: MEMBER_ID, status: 'PUBLISHED', reviewedBy: WHEEL_ID, reviewedAt: now });
    resourcesRepository.findById.mockResolvedValueOnce(row({ creatorId: MEMBER_ID, status: 'PENDING' })).mockResolvedValueOnce(approved);
    resourcesRepository.update.mockResolvedValue(approved);

    const res = await service.review(RES_ID, { id: WHEEL_ID, role: Role.WHEEL }, { action: 'approve' });
    expect(res.status).toBe('PUBLISHED');
    expect(notificationsService.notifyUser).toHaveBeenCalledWith(
      MEMBER_ID,
      expect.objectContaining({ title: '资料投稿已通过审核' }),
    );
  });

  it('未发布资料详情对他人返回 404，仅投稿人与 WHEEL/ADMIN 可见', async () => {
    resourcesRepository.findById.mockResolvedValue(row({ creatorId: MEMBER_ID, status: 'PENDING' }));
    await expect(service.getDetail(RES_ID, { id: 'other-user', role: Role.MEMBER })).rejects.toThrow(NotFoundException);
    await expect(service.getDetail(RES_ID)).rejects.toThrow(NotFoundException);
    const detail = await service.getDetail(RES_ID, { id: MEMBER_ID, role: Role.MEMBER });
    expect(detail.id).toBe(RES_ID);
  });

  it('非创建者且非 WHEEL/ADMIN 编辑资源返回 403', async () => {
    resourcesRepository.findById.mockResolvedValue(row());

    await expect(
      service.update(RES_ID, { id: 'someone-else', role: Role.ALUMNI }, { title: '新标题' }),
    ).rejects.toThrow(ForbiddenException);
    expect(resourcesRepository.update).not.toHaveBeenCalled();
  });

  it('删除资源为软删除：保留 taggings 并写审计', async () => {
    resourcesRepository.findById.mockResolvedValue(row());

    await service.remove(RES_ID, { id: WHEEL_ID, role: Role.WHEEL });

    expect(resourcesRepository.softDeleteById).toHaveBeenCalled();
    expect(tagsService.cleanup).not.toHaveBeenCalled();
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'resource.delete' }),
    );
  });

  it('WHEEL 恢复回收站资源并写审计；重复恢复返回 409', async () => {
    const deleted = { ...row(), deletedAt: new Date('2026-01-02T00:00:00.000Z') };
    resourcesRepository.findByIdIncludingDeleted.mockResolvedValue(deleted);

    await service.restore(RES_ID, { id: 'wheel-1', role: Role.WHEEL });
    expect(resourcesRepository.restoreById).toHaveBeenCalledWith(RES_ID);
    expect(auditLogService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'resource.restore' }),
    );

    resourcesRepository.findByIdIncludingDeleted.mockResolvedValue(row());
    await expect(
      service.restore(RES_ID, { id: 'wheel-1', role: Role.WHEEL }),
    ).rejects.toThrow(ConflictException);
  });

  it('按 tag 过滤：标签无引用时返回空页；普通列表强制只查 PUBLISHED', async () => {
    tagsService.findTargetIds.mockResolvedValue([]);
    resourcesRepository.list.mockResolvedValue({ rows: [], total: 0 });

    const result = await service.list({ page: 1, pageSize: 20, tag: 'nope' });

    expect(result.items).toEqual([]);
    expect(result.total).toBe(0);
    expect(resourcesRepository.list).toHaveBeenCalledWith(1, 20, {
      category: undefined,
      keyword: undefined,
      creatorId: undefined,
      tagTargetIds: [],
      status: 'PUBLISHED',
      sort: undefined,
    });
  });

  it('列表按 creatorId 过滤：解析式寻址命中后按 userId 过滤', async () => {
    usersService.resolveRowByIdentifier.mockResolvedValue({ id: WHEEL_ID });
    resourcesRepository.list.mockResolvedValue({ rows: [], total: 0 });

    await service.list({ page: 1, pageSize: 20, creatorId: '13800138000' });

    expect(usersService.resolveRowByIdentifier).toHaveBeenCalledWith('13800138000');
    expect(resourcesRepository.list).toHaveBeenCalledWith(1, 20, {
      category: undefined,
      keyword: undefined,
      creatorId: WHEEL_ID,
      tagTargetIds: undefined,
      status: 'PUBLISHED',
      sort: undefined,
    });
  });

  it('列表 creatorId 解析不到：返回空列表（过滤语义不报错）', async () => {
    usersService.resolveRowByIdentifier.mockResolvedValue(null);

    const result = await service.list({ page: 1, pageSize: 20, creatorId: 'ghost@example.com' });

    expect(result).toEqual({ items: [], total: 0, page: 1, pageSize: 20 });
    expect(resourcesRepository.list).not.toHaveBeenCalled();
  });

  it('仅清空标签不会生成空数据库更新', async () => {
    const resource = row();
    resourcesRepository.findById.mockResolvedValue(resource);
    tagsService.getNamesByTargets.mockResolvedValue(new Map());
    await service.update(resource.id, { id: resource.creatorId, role: Role.WHEEL }, { tags: [] });
    expect(resourcesRepository.update).toHaveBeenCalledWith(
      resource.id,
      expect.objectContaining({ updatedAt: expect.any(Date) }),
    );
    expect(tagsService.syncTags).toHaveBeenCalledWith('RESOURCE', resource.id, []);
  });
});
