import { ForbiddenException, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '../../common/decorators/roles.decorator';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { AiRepository } from './ai.repository';
import { AiQuotaService } from './ai-quota.service';

describe('AiQuotaService', () => {
  const repo = {
    listQuotaConfigs: jest.fn(),
    sumUsageSince: jest.fn(),
    listUsageLogsSince: jest.fn(),
  };
  const store = new Map<string, number>();
  const redis = {
    get: jest.fn(async (k: string) => (store.has(k) ? String(store.get(k)) : null)),
    incr: jest.fn(async (k: string) => {
      const next = (store.get(k) ?? 0) + 1;
      store.set(k, next);
      return next;
    }),
    incrby: jest.fn(async (k: string, n: number) => {
      const next = (store.get(k) ?? 0) + n;
      store.set(k, next);
      return next;
    }),
    expire: jest.fn(async () => 1),
  };
  const configService = { get: jest.fn(() => ({ globalDailyCallLimit: 100, globalDailyTokenLimit: 10000 })) };

  let service: AiQuotaService;
  const visitor: CurrentAuthUser = { id: 'v1', role: Role.VISITOR };
  const member: CurrentAuthUser = { id: 'm1', role: Role.MEMBER };
  const admin: CurrentAuthUser = { id: 'a1', role: Role.ADMIN };

  beforeEach(() => {
    store.clear();
    jest.clearAllMocks();
    repo.listQuotaConfigs.mockResolvedValue([]);
    repo.sumUsageSince.mockResolvedValue({ calls: 0, tokens: 0 });
    repo.listUsageLogsSince.mockResolvedValue([]);
    service = new AiQuotaService(
      repo as unknown as AiRepository,
      configService as unknown as ConfigService,
      redis as never,
    );
  });

  it('VISITOR 固定 403 禁止使用任何 AI 能力', async () => {
    expect(() => service.assertNotVisitor(visitor)).toThrow(ForbiddenException);
    await expect(service.assertCanConsume(visitor, 'general')).rejects.toThrow(ForbiddenException);
  });

  it('MEMBER 通用配额每日次数超限返回结构化 429', async () => {
    repo.listQuotaConfigs.mockResolvedValue([
      { role: 'MEMBER', dailyCallLimit: 2, dailyTokenLimit: 10000 },
    ]);
    await service.recordUsage(member, 'general', 100);
    await service.recordUsage(member, 'general', 100);

    await expect(service.assertCanConsume(member, 'general')).rejects.toMatchObject({
      status: 429,
      response: expect.objectContaining({ code: 'DAILY_CALL_QUOTA_EXCEEDED' }),
    });
  });

  it('全站总熔断触顶时普通成员 429，ADMIN 不被总熔断锁死', async () => {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    store.set(`ai:quota:global:calls:${day}`, 100);

    await expect(service.assertCanConsume(member, 'general')).rejects.toMatchObject({
      status: 429,
      response: expect.objectContaining({ code: 'GLOBAL_CIRCUIT_OPEN' }),
    });
    await expect(service.assertCanConsume(admin, 'general')).resolves.toBeUndefined();
  });

  it('个人 BYOK 模式与通用模型完全隔离：个人调用绝不扣通用额度、不触发通用熔断，且不混入通用统计', async () => {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    // 即使通用模型已触发全站熔断，个人 BYOK 仍可正常调用
    store.set(`ai:quota:global:calls:${day}`, 100);
    await expect(service.assertCanConsume(member, 'personal')).resolves.toBeUndefined();

    // 记录 3 次个人 BYOK 调用与 500 tokens
    await service.recordUsage(member, 'personal', 150);
    await service.recordUsage(member, 'personal', 150);
    await service.recordUsage(member, 'personal', 200);

    // 通用模型计数绝不能被个人 BYOK 污染
    expect(store.get(`ai:quota:${day}:${member.id}`)).toBeUndefined();
    expect(store.get(`ai:quota:tokens:${day}:${member.id}`)).toBeUndefined();
    expect(store.get(`ai:quota:global:tokens:${day}`)).toBeUndefined();
    expect(store.get(`ai:personal:day:${day}:${member.id}`)).toBe(3);
    expect(store.get(`ai:personal:tokens:${day}:${member.id}`)).toBe(500);

    // getUsageSnapshot 严格分开返回 general 与 personal
    const snap = await service.getUsageSnapshot(member);
    expect(snap.dailyCallUsed).toBe(0);
    expect(snap.dailyTokenUsed).toBe(0);
    expect(snap.personalDailyCallUsed).toBe(3);
    expect(snap.personalDailyTokenUsed).toBe(500);
    expect(snap.globalCallUsed).toBe(100);
    expect(snap.globalTokenUsed).toBe(0);

    // 个人超日上限 429
    store.set(`ai:personal:day:${day}:${member.id}`, 200);
    await expect(service.assertCanConsume(member, 'personal')).rejects.toBeInstanceOf(HttpException);
  });

  it('管理端角色与全站通用统计仅计入 modelMode=general，排除个人 BYOK', async () => {
    expect(store.size).toBe(0);
    repo.listUsageLogsSince.mockResolvedValue([
      { userId: 'm1', userRole: 'MEMBER', modelMode: 'general', totalTokens: 120 },
      { userId: 'm1', userRole: 'MEMBER', modelMode: 'personal', totalTokens: 999 },
      { userId: 'a1', userRole: 'ADMIN', modelMode: 'general', totalTokens: 80 },
    ]);

    const counts = await service.getTodayGeneralRoleCountsForAdmin();
    expect(counts.globalCalls).toBe(2);
    expect(counts.globalTokens).toBe(200);
    expect(counts.byRole.MEMBER).toEqual({ calls: 1, tokens: 120 });
    expect(counts.byRole.ADMIN).toEqual({ calls: 1, tokens: 80 });
  });
});
