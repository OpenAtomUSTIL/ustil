import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '../../common/decorators/roles.decorator';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { AiRepository } from './ai.repository';
import { AiChatService } from './ai-chat.service';
import { AiConfigService } from './ai-config.service';
import { AiQuotaService } from './ai-quota.service';
import { LlmProvider } from './ai.types';
import { RagService } from '../rag/rag.service';
import { ArticlesService } from '../articles/articles.service';
import { IssuesService } from '../issues/issues.service';
import { AnnouncementsService } from '../announcements/announcements.service';
import { AssignmentsService } from '../assignments/assignments.service';
import { ResourcesService } from '../resources/resources.service';

describe('AiChatService', () => {
  const member: CurrentAuthUser = { id: 'm1', role: Role.MEMBER };
  const visitor: CurrentAuthUser = { id: 'v1', role: Role.VISITOR };

  const repo = {
    findUserConfig: jest.fn(),
    findConversationById: jest.fn(),
    listMessagesByConversation: jest.fn(),
    insertConversation: jest.fn(),
    insertMessage: jest.fn(),
    updateConversationMeta: jest.fn(),
    deleteConversation: jest.fn(),
    deleteAllConversations: jest.fn(),
    insertUsageLog: jest.fn(),
  };
  const configServiceAi = {
    isGeneralConfigured: jest.fn(() => true),
    resolvePersonalCredentials: jest.fn(),
  };
  const quotaService = {
    assertNotVisitor: jest.fn((u: CurrentAuthUser) => {
      if (u.role === Role.VISITOR) throw new ForbiddenException('临时访客无权使用 AI 助手');
    }),
    assertCanConsume: jest.fn(),
    recordUsage: jest.fn(),
  };
  const ragService = { search: jest.fn() };
  const articlesService = { findVisibleContextForAi: jest.fn() };
  const issuesService = { findVisibleContextForAi: jest.fn() };
  const announcementsService = { findVisibleContextForAi: jest.fn() };
  const assignmentsService = { findVisibleContextForAi: jest.fn() };
  const resourcesService = { findVisibleContextForAi: jest.fn() };
  const llmProvider = { complete: jest.fn(), streamComplete: jest.fn() };
  const configService = {
    get: jest.fn(() => ({
      defaultProvider: 'openai_compat',
      defaultBaseUrl: 'https://8.8.8.8/v1',
      defaultApiKey: 'sk-general',
      defaultModel: 'general-model',
      providerTimeoutMs: 5000,
    })),
  };

  let service: AiChatService;

  beforeEach(() => {
    jest.clearAllMocks();
    repo.findUserConfig.mockResolvedValue(null);
    repo.insertConversation.mockResolvedValue({
      id: '01890a5d-ac96-7000-8000-000000000010',
      userId: 'm1',
      title: '测试提问',
      modelMode: 'general',
      messageCount: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    repo.insertMessage.mockImplementation(async (d: Record<string, unknown>) => ({
      id: '01890a5d-ac96-7000-8000-000000000020',
      ...d,
      createdAt: new Date(),
    }));
    repo.insertUsageLog.mockImplementation(async (d: Record<string, unknown>) => ({
      id: '01890a5d-ac96-7000-8000-000000000099',
      ...d,
      createdAt: new Date(),
    }));
    ragService.search.mockResolvedValue({
      hits: [
        {
          docKey: 'ARTICLE:a1',
          sourceType: 'ARTICLE',
          sourceId: '01890a5d-ac96-7000-8000-000000000001',
          slug: 'rule-1',
          title: '社区公约',
          excerpt: '友善讨论',
          score: 0.9,
          visibility: 'PUBLIC_ALL',
        },
      ],
      degraded: false,
      message: null,
    });
    service = new AiChatService(
      repo as unknown as AiRepository,
      configServiceAi as unknown as AiConfigService,
      quotaService as unknown as AiQuotaService,
      ragService as unknown as RagService,
      articlesService as unknown as ArticlesService,
      issuesService as unknown as IssuesService,
      announcementsService as unknown as AnnouncementsService,
      assignmentsService as unknown as AssignmentsService,
      configService as unknown as ConfigService,
      llmProvider as unknown as LlmProvider,
      resourcesService as unknown as ResourcesService,
    );
  });

  it('VISITOR 调用 AI 对话直接 403', async () => {
    await expect(service.chat(visitor, { message: '你好' })).rejects.toThrow(ForbiddenException);
  });

  it('RAG 问答正常路径：注入引用片段、写入独立用量账本 ai_usage_logs 并累计通用配额', async () => {
    llmProvider.complete.mockResolvedValue({
      content: '根据社区公约 [1]，请友善讨论。',
      model: 'general-model',
      usage: { promptTokens: 50, completionTokens: 20, totalTokens: 70 },
    });

    const res = await service.chat(member, { message: '社区有什么规范？', useRag: true });
    expect(res.citations).toHaveLength(1);
    expect(res.citations[0].urlPath).toBe('/articles/rule-1');
    expect(res.modelMode).toBe('general');
    expect(repo.insertUsageLog).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'm1',
        userRole: 'MEMBER',
        conversationId: '01890a5d-ac96-7000-8000-000000000010',
        modelMode: 'general',
        totalTokens: 70,
      }),
    );
    expect(quotaService.recordUsage).toHaveBeenCalledWith(member, 'general', 70);
  });

  it('删除单条对话与清空全部历史仅删会话，不清除独立用量账本与配额计数', async () => {
    repo.findConversationById.mockResolvedValue({ id: 'conv-1', userId: 'm1' });
    repo.deleteConversation.mockResolvedValue(true);
    repo.deleteAllConversations.mockResolvedValue(3);

    await service.deleteConversation(member, 'conv-1');
    const cleared = await service.clearConversations(member);

    expect(repo.deleteConversation).toHaveBeenCalledWith('conv-1');
    expect(cleared).toEqual({ deletedConversations: 3 });
    expect(repo.insertUsageLog).not.toHaveBeenCalled();
    expect(quotaService.recordUsage).not.toHaveBeenCalled();
  });

  it('未配个人模型 API 时显式要求 personal 模式返回 400', async () => {
    await expect(
      service.chat(member, { message: '你好', modelMode: 'personal' }),
    ).rejects.toThrow(BadRequestException);
  });

  it('个人 BYOK 上游报错时明确抛错、清理新建空会话，绝不静默偷跑站点通用额度', async () => {
    repo.findUserConfig.mockResolvedValue({ userId: 'm1', mode: 'personal', enabled: true, baseUrl: 'https://1.1.1.1/v1', apiKeyEncrypted: 'enc', model: 'my-model' });
    configServiceAi.resolvePersonalCredentials.mockResolvedValue({
      baseUrl: 'https://1.1.1.1/v1',
      apiKey: 'sk-my',
      model: 'my-model',
      temperature: 0.7,
      maxTokens: 512,
    });
    llmProvider.complete.mockRejectedValue(new Error('HTTP 401'));

    await expect(
      service.chat(member, { message: '你好', modelMode: 'personal' }),
    ).rejects.toThrow(/不会自动回退使用站点通用额度/);

    expect(llmProvider.complete).toHaveBeenCalledTimes(1);
    expect(repo.deleteConversation).toHaveBeenCalledWith('01890a5d-ac96-7000-8000-000000000010');
    expect(repo.insertUsageLog).not.toHaveBeenCalled();
    expect(quotaService.recordUsage).not.toHaveBeenCalled();
  });
});
