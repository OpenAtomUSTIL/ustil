import { ForbiddenException, HttpException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '../../common/decorators/roles.decorator';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { AiRepository } from './ai.repository';
import { AiQuotaService } from './ai-quota.service';

describe('AiQuotaService', () => {
  const repo = { listQuotaConfigs: jest.fn() };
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

  it('个人 BYOK 模式不扣站点通用额度，超个人日上限 429', async () => {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    store.set(`ai:personal:day:${day}:${member.id}`, 200);

    await expect(service.assertCanConsume(member, 'personal')).rejects.toBeInstanceOf(HttpException);
    expect(store.get(`ai:quota:global:calls:${day}`)).toBeUndefined();
  });
});
