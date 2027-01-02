import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '../../common/decorators/roles.decorator';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { CryptoService } from '../../common/crypto/crypto.service';
import { AiRepository } from './ai.repository';
import { AiConfigService } from './ai-config.service';
import { AiQuotaService } from './ai-quota.service';
import { LlmProvider } from './ai.types';

describe('AiConfigService', () => {
  const member: CurrentAuthUser = { id: 'm1', role: Role.MEMBER };
  const visitor: CurrentAuthUser = { id: 'v1', role: Role.VISITOR };
  const crypto = new CryptoService('MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=');
  const cryptoId = crypto.newCryptoId();

  const repo = {
    findUserConfig: jest.fn(),
    upsertUserConfig: jest.fn(),
    listAssistantMessagesSince: jest.fn(),
    deleteAllConversations: jest.fn(),
  };
  const quotaService = {
    assertNotVisitor: jest.fn((u: CurrentAuthUser) => {
      if (u.role === Role.VISITOR) throw new ForbiddenException('临时访客无权使用 AI 助手');
    }),
    getUsageSnapshot: jest.fn(),
  };
  const llmProvider = { complete: jest.fn(), streamComplete: jest.fn() };
  const configService = { get: jest.fn(() => ({ allowHttpBaseUrl: false, allowedBaseHosts: [] })) };

  let service: AiConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AiConfigService(
      repo as unknown as AiRepository,
      quotaService as unknown as AiQuotaService,
      crypto,
      configService as unknown as ConfigService,
      llmProvider as unknown as LlmProvider,
    );
    service.setCryptoIdResolver(async () => cryptoId);
  });

  it('写入 API Key 经信封加密入库，读取仅返回脱敏 Key 严禁回显明文', async () => {
    const state: { stored: Record<string, unknown> | null } = { stored: null };
    repo.findUserConfig.mockImplementation(async () => state.stored);
    repo.upsertUserConfig.mockImplementation(async (_uid: string, patch: Record<string, unknown>) => {
      state.stored = {
        userId: 'm1',
        mode: patch.mode ?? 'personal',
        enabled: patch.enabled ?? true,
        provider: patch.provider ?? 'openai_compat',
        baseUrl: patch.baseUrl ?? 'https://8.8.8.8/v1',
        apiKeyEncrypted: patch.apiKeyEncrypted ?? null,
        model: patch.model ?? 'qwen-plus',
        temperature: 0.7,
        maxTokens: 1024,
        updatedAt: new Date(),
      };
      return state.stored;
    });

    const view = await service.updateConfig(member, {
      mode: 'personal',
      enabled: true,
      baseUrl: 'https://8.8.8.8/v1',
      apiKey: 'sk-secret-1234567890abcd',
      model: 'qwen-plus',
    });

    expect(String(state.stored?.apiKeyEncrypted)).toMatch(/^v1\./);
    expect(String(state.stored?.apiKeyEncrypted)).not.toContain('sk-secret-1234567890abcd');
    expect(view.configured).toBe(true);
    expect(view.apiKeyMasked).toBe('sk-****abcd');
    expect(JSON.stringify(view)).not.toContain('sk-secret-1234567890abcd');
  });

  it('保存含 SSRF 风险的 baseUrl 返回 400 拒绝', async () => {
    repo.findUserConfig.mockResolvedValue(null);
    await expect(
      service.updateConfig(member, {
        baseUrl: 'http://127.0.0.1:5432',
        apiKey: 'sk-123456',
        model: 'qwen-plus',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('VISITOR 读写个人 AI 配置均 403', async () => {
    await expect(service.getUserConfig(visitor)).rejects.toThrow(ForbiddenException);
    await expect(service.updateConfig(visitor, { model: 'qwen' })).rejects.toThrow(ForbiddenException);
  });
});
