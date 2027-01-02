import { ConfigService } from '@nestjs/config';
import { Role } from '../../common/decorators/roles.decorator';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { AuditLogService } from '../audit/audit-log.service';
import { AiRepository } from './ai.repository';
import { AiConfigService } from './ai-config.service';
import { AiQuotaService } from './ai-quota.service';
import { AiAdminService } from './ai-admin.service';

describe('AiAdminService 配额与统计隔离', () => {
  const admin: CurrentAuthUser = { id: 'admin-1', role: Role.ADMIN };
  const now = new Date();

  const repo = {
    listUsageLogsSince: jest.fn(),
    countActivePersonalConfigs: jest.fn(),
    listQuotaConfigs: jest.fn(),
    upsertQuotaConfigs: jest.fn(),
  };
  const quotaService = {
    getEffectiveQuotaRules: jest.fn(),
    getTodayGeneralRoleCountsForAdmin: jest.fn(),
  };
  const configServiceAi = {
    isGeneralConfigured: jest.fn(() => true),
  };
  const auditLogService = { record: jest.fn() };
  const configService = {
    get: jest.fn(() => ({
      defaultBaseUrl: 'https://8.8.8.8/v1',
      defaultApiKey: 'sk-general',
      defaultModel: 'qwen-plus',
      globalDailyCallLimit: 500,
      globalDailyTokenLimit: 300000,
    })),
  };

  let service: AiAdminService;

  beforeEach(() => {
    jest.clearAllMocks();
    repo.countActivePersonalConfigs.mockResolvedValue(2);
    quotaService.getEffectiveQuotaRules.mockResolvedValue({
      MEMBER: { dailyCallLimit: 15, dailyTokenLimit: 30000 },
      ALUMNI: { dailyCallLimit: 30, dailyTokenLimit: 60000 },
      WHEEL: { dailyCallLimit: 100, dailyTokenLimit: 200000 },
      ADMIN: { dailyCallLimit: 200, dailyTokenLimit: 500000 },
      GLOBAL: { dailyCallLimit: 5, dailyTokenLimit: 10000 },
    });
    quotaService.getTodayGeneralRoleCountsForAdmin.mockResolvedValue({
      byRole: {
        MEMBER: { calls: 2, tokens: 300 },
        ALUMNI: { calls: 0, tokens: 0 },
        WHEEL: { calls: 0, tokens: 0 },
        ADMIN: { calls: 1, tokens: 200 },
      },
      globalCalls: 3,
      globalTokens: 500,
    });

    service = new AiAdminService(
      repo as unknown as AiRepository,
      quotaService as unknown as AiQuotaService,
      configServiceAi as unknown as AiConfigService,
      auditLogService as unknown as AuditLogService,
      configService as unknown as ConfigService,
    );
  });

  it('个人 BYOK 调用绝不计入通用配额、角色用量与全站熔断', async () => {
    quotaService.getTodayGeneralRoleCountsForAdmin.mockResolvedValue({
      byRole: {
        MEMBER: { calls: 0, tokens: 0 },
        ALUMNI: { calls: 0, tokens: 0 },
        WHEEL: { calls: 0, tokens: 0 },
        ADMIN: { calls: 1, tokens: 200 },
      },
      globalCalls: 1,
      globalTokens: 200,
    });
    // 1 条 ADMIN 通用 + 10 条 MEMBER 个人 BYOK（超出 GLOBAL 熔断阈值 5 次，但绝不能触发通用熔断！）
    const logs = [
      { userId: 'admin-1', userRole: 'ADMIN', modelMode: 'general', totalTokens: 200, createdAt: now },
      ...Array.from({ length: 10 }, () => ({
        userId: 'm1',
        userRole: 'MEMBER',
        modelMode: 'personal',
        totalTokens: 400,
        createdAt: now,
      })),
    ];
    repo.listUsageLogsSince.mockResolvedValue(logs);

    const stats = await service.getStats();
    const quotas = await service.getQuotas();

    // 通用模型口径：仅 1 次 / 200 tokens，未触发全站熔断
    expect(stats.generalToday).toEqual({ calls: 1, tokens: 200, circuitOpen: false });
    expect(stats.globalCircuitOpen).toBe(false);
    expect(stats.byRole.ADMIN).toEqual({ calls: 1, tokens: 200 });
    expect(stats.byRole.MEMBER).toEqual({ calls: 0, tokens: 0 });

    // 个人 BYOK 独立统计：10 次 / 4000 tokens
    expect(stats.personalToday).toEqual({ calls: 10, tokens: 4000 });
    expect(stats.today.calls).toBe(11);
    expect(stats.today.generalCalls).toBe(1);
    expect(stats.today.personalCalls).toBe(10);

    // 配额接口同样严格排除个人 BYOK
    expect(quotas.globalToday).toEqual({ calls: 1, tokens: 200, circuitOpen: false });
    expect(quotas.usedTodayByRole.MEMBER).toEqual({ calls: 0, tokens: 0 });
    expect(quotas.usedTodayByRole.ADMIN).toEqual({ calls: 1, tokens: 200 });
    expect(admin.role).toBe(Role.ADMIN);
  });

  it('用户删除对话后独立账本 ai_usage_logs 仍完整保留，后台统计次数不消失', async () => {
    quotaService.getTodayGeneralRoleCountsForAdmin.mockResolvedValue({
      byRole: {
        MEMBER: { calls: 1, tokens: 350 },
        ALUMNI: { calls: 0, tokens: 0 },
        WHEEL: { calls: 0, tokens: 0 },
        ADMIN: { calls: 0, tokens: 0 },
      },
      globalCalls: 1,
      globalTokens: 350,
    });
    repo.listUsageLogsSince.mockResolvedValue([
      { userId: 'm1', userRole: 'MEMBER', modelMode: 'general', totalTokens: 350, createdAt: now },
      { userId: 'm1', userRole: 'MEMBER', modelMode: 'personal', totalTokens: 500, createdAt: now },
    ]);

    const stats = await service.getStats();
    expect(stats.generalToday.calls).toBe(1);
    expect(stats.personalToday.calls).toBe(1);
    expect(stats.byRole.MEMBER).toEqual({ calls: 1, tokens: 350 });
  });
});
