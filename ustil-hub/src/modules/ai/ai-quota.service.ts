import { ForbiddenException, HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { Role } from '../../common/decorators/roles.decorator';
import { REDIS_CLIENT } from '../../db/redis';
import { AppConfig } from '../../config/configuration';
import {
  AI_GENERAL_PER_MINUTE_LIMIT,
  AI_PERSONAL_DAILY_CALL_LIMIT,
  AI_PERSONAL_PER_MINUTE_LIMIT,
  ConfigurableAiRole,
  DEFAULT_ROLE_QUOTAS,
  QuotaLimitRule,
  QuotaScopeKey,
} from './ai.types';
import { AiRepository } from './ai.repository';

function utcDayKey(now = new Date()): string {
  return now.toISOString().slice(0, 10).replace(/-/g, '');
}

function utcDayStart(now = new Date()): Date {
  const start = new Date(now);
  start.setUTCHours(0, 0, 0, 0);
  return start;
}

function ttlUntilEndOfUtcDaySeconds(): number {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return Math.max(3600, Math.floor((end.getTime() - now.getTime()) / 1000) + 86400);
}

@Injectable()
export class AiQuotaService {
  private readonly globalDefaultCallLimit: number;
  private readonly globalDefaultTokenLimit: number;

  constructor(
    private readonly aiRepository: AiRepository,
    private readonly configService: ConfigService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {
    const cfg = this.configService.get<AppConfig['ai']>('app.ai');
    this.globalDefaultCallLimit = cfg?.globalDailyCallLimit ?? 500;
    this.globalDefaultTokenLimit = cfg?.globalDailyTokenLimit ?? 300000;
  }

  /** 固定业务规则（已拍板 2026-12-24）：VISITOR 无论是否配个人 API Key 一律 403 */
  assertNotVisitor(user: CurrentAuthUser): void {
    if (user.role === Role.VISITOR) {
      throw new ForbiddenException('临时访客无权使用 AI 助手');
    }
  }

  private scopeKeyForRole(role: Role): ConfigurableAiRole {
    if (role === Role.MEMBER || role === Role.ALUMNI || role === Role.WHEEL || role === Role.ADMIN) {
      return role;
    }
    throw new ForbiddenException('临时访客无权使用 AI 助手');
  }

  /** 读取当前生效的角色与全站通用配额规则（DB 配置优先，无记录回落默认常量） */
  async getEffectiveQuotaRules(): Promise<Record<QuotaScopeKey, QuotaLimitRule>> {
    const rows = await this.aiRepository.listQuotaConfigs();
    const map = new Map(rows.map((r) => [r.role, r]));
    const result: Record<QuotaScopeKey, QuotaLimitRule> = {
      MEMBER: { ...DEFAULT_ROLE_QUOTAS.MEMBER },
      ALUMNI: { ...DEFAULT_ROLE_QUOTAS.ALUMNI },
      WHEEL: { ...DEFAULT_ROLE_QUOTAS.WHEEL },
      ADMIN: { ...DEFAULT_ROLE_QUOTAS.ADMIN },
      GLOBAL: {
        dailyCallLimit: this.globalDefaultCallLimit,
        dailyTokenLimit: this.globalDefaultTokenLimit,
      },
    };
    for (const key of ['MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN', 'GLOBAL'] as QuotaScopeKey[]) {
      const row = map.get(key);
      if (row) {
        result[key] = {
          dailyCallLimit: row.dailyCallLimit,
          dailyTokenLimit: row.dailyTokenLimit,
        };
      }
    }
    return result;
  }

  private async getInt(key: string): Promise<number> {
    try {
      const raw = await this.redis.get(key);
      const n = Number(raw ?? '0');
      return Number.isFinite(n) ? Math.max(0, n) : 0;
    } catch {
      return 0;
    }
  }

  /**
   * 查询当前用户今日配额使用快照（严格分离 general 与 personal 两套口径）：
   * - 通用模型（general）：受角色每日次数/Token 上限与全站总熔断约束；
   * - 个人 BYOK（personal）：独立计量，绝不计入通用配额与全站总熔断。
   * 同时从独立用量账本 ai_usage_logs 取当日聚合值与 Redis 取大值，防 Redis 重启清零或删会话影响。
   */
  async getUsageSnapshot(user: CurrentAuthUser): Promise<{
    roleRule: QuotaLimitRule;
    globalRule: QuotaLimitRule;
    dailyCallUsed: number;
    dailyTokenUsed: number;
    globalCallUsed: number;
    globalTokenUsed: number;
    globalCircuitOpen: boolean;
    personalDailyCallUsed: number;
    personalDailyCallLimit: number;
    personalDailyTokenUsed: number;
  }> {
    this.assertNotVisitor(user);
    const now = new Date();
    const day = utcDayKey(now);
    const todayStart = utcDayStart(now);
    const scope = this.scopeKeyForRole(user.role);
    const rules = await this.getEffectiveQuotaRules();
    const roleRule = rules[scope];
    const globalRule = rules.GLOBAL;

    const [
      redisUserGeneralCalls,
      redisUserGeneralTokens,
      redisGlobalGeneralCalls,
      redisGlobalGeneralTokens,
      redisPersonalCalls,
      redisPersonalTokens,
      dbUserGeneral,
      dbGlobalGeneral,
      dbUserPersonal,
    ] = await Promise.all([
      this.getInt(`ai:quota:${day}:${user.id}`),
      this.getInt(`ai:quota:tokens:${day}:${user.id}`),
      this.getInt(`ai:quota:global:calls:${day}`),
      this.getInt(`ai:quota:global:tokens:${day}`),
      this.getInt(`ai:personal:day:${day}:${user.id}`),
      this.getInt(`ai:personal:tokens:${day}:${user.id}`),
      this.aiRepository.sumUsageSince(todayStart, { userId: user.id, modelMode: 'general' }),
      this.aiRepository.sumUsageSince(todayStart, { modelMode: 'general' }),
      this.aiRepository.sumUsageSince(todayStart, { userId: user.id, modelMode: 'personal' }),
    ]);

    // 严格使用通用模型口径
    const dailyCallUsed = Math.max(redisUserGeneralCalls, dbUserGeneral.calls);
    const dailyTokenUsed = Math.max(redisUserGeneralTokens, dbUserGeneral.tokens);
    const globalCallUsed = Math.max(redisGlobalGeneralCalls, dbGlobalGeneral.calls);
    const globalTokenUsed = Math.max(redisGlobalGeneralTokens, dbGlobalGeneral.tokens);
    const globalCircuitOpen =
      globalCallUsed >= globalRule.dailyCallLimit || globalTokenUsed >= globalRule.dailyTokenLimit;

    // 严格使用个人 BYOK 口径
    const personalDailyCallUsed = Math.max(redisPersonalCalls, dbUserPersonal.calls);
    const personalDailyTokenUsed = Math.max(redisPersonalTokens, dbUserPersonal.tokens);

    return {
      roleRule,
      globalRule,
      dailyCallUsed,
      dailyTokenUsed,
      globalCallUsed,
      globalTokenUsed,
      globalCircuitOpen,
      personalDailyCallUsed,
      personalDailyCallLimit: AI_PERSONAL_DAILY_CALL_LIMIT,
      personalDailyTokenUsed,
    };
  }

  /** 调用前校验配额与防刷限流；general 与 personal 完全独立核算，互不污染 */
  async assertCanConsume(
    user: CurrentAuthUser,
    mode: 'general' | 'personal',
  ): Promise<void> {
    this.assertNotVisitor(user);
    const now = new Date();
    const day = utcDayKey(now);
    const todayStart = utcDayStart(now);
    const ttlDay = ttlUntilEndOfUtcDaySeconds();

    if (mode === 'personal') {
      // 个人 BYOK 不扣站点通用配额、不受全站通用熔断影响，仅施加个人防滥用限流（每分钟 10 次、每日 200 次）
      const [redisPersonalDaily, personalMin, dbPersonal] = await Promise.all([
        this.getInt(`ai:personal:day:${day}:${user.id}`),
        this.getInt(`ai:rate:personal:min:${user.id}`),
        this.aiRepository.sumUsageSince(todayStart, { userId: user.id, modelMode: 'personal' }),
      ]);
      const personalDaily = Math.max(redisPersonalDaily, dbPersonal.calls);
      if (personalDaily >= AI_PERSONAL_DAILY_CALL_LIMIT) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            error: 'Too Many Requests',
            code: 'PERSONAL_DAILY_LIMIT',
            message: `今日个人模型调用已达防滥用上限（${AI_PERSONAL_DAILY_CALL_LIMIT} 次/天），请明日再试`,
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      if (personalMin >= AI_PERSONAL_PER_MINUTE_LIMIT) {
        throw new HttpException(
          {
            statusCode: HttpStatus.TOO_MANY_REQUESTS,
            error: 'Too Many Requests',
            code: 'RATE_LIMIT_MINUTE',
            message: 'AI 请求过于频繁，请稍后再试',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
      return;
    }

    // 通用模型：先查单分钟防刷
    const perMin = await this.getInt(`ai:rate:general:min:${user.id}`);
    if (perMin >= AI_GENERAL_PER_MINUTE_LIMIT) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          code: 'RATE_LIMIT_MINUTE',
          message: 'AI 请求过于频繁，请稍后再试',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const snap = await this.getUsageSnapshot(user);
    // 全站通用总熔断触顶：仅针对通用模型，非 ADMIN 返回 429 并引导配置个人模型 API 或明日再试
    if (snap.globalCircuitOpen && user.role !== Role.ADMIN) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          code: 'GLOBAL_CIRCUIT_OPEN',
          message: '今日站点通用 AI 额度已用尽，请配置个人模型 API 或明日再试',
          quota: {
            dailyCallUsed: snap.dailyCallUsed,
            dailyCallLimit: snap.roleRule.dailyCallLimit,
            dailyTokenUsed: snap.dailyTokenUsed,
            dailyTokenLimit: snap.roleRule.dailyTokenLimit,
            globalCallUsed: snap.globalCallUsed,
            globalCallLimit: snap.globalRule.dailyCallLimit,
            globalTokenUsed: snap.globalTokenUsed,
            globalTokenLimit: snap.globalRule.dailyTokenLimit,
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (snap.dailyCallUsed >= snap.roleRule.dailyCallLimit) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          code: 'DAILY_CALL_QUOTA_EXCEEDED',
          message: `今日通用 AI 对话次数已用完（${snap.dailyCallUsed}/${snap.roleRule.dailyCallLimit}），请配置个人模型 API 或明日再试`,
          quota: {
            dailyCallUsed: snap.dailyCallUsed,
            dailyCallLimit: snap.roleRule.dailyCallLimit,
            dailyTokenUsed: snap.dailyTokenUsed,
            dailyTokenLimit: snap.roleRule.dailyTokenLimit,
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    if (snap.dailyTokenUsed >= snap.roleRule.dailyTokenLimit) {
      throw new HttpException(
        {
          statusCode: HttpStatus.TOO_MANY_REQUESTS,
          error: 'Too Many Requests',
          code: 'DAILY_TOKEN_QUOTA_EXCEEDED',
          message: `今日通用 AI Token 额度已用尽（${snap.dailyTokenUsed}/${snap.roleRule.dailyTokenLimit}），请配置个人模型 API 或明日再试`,
          quota: {
            dailyCallUsed: snap.dailyCallUsed,
            dailyCallLimit: snap.roleRule.dailyCallLimit,
            dailyTokenUsed: snap.dailyTokenUsed,
            dailyTokenLimit: snap.roleRule.dailyTokenLimit,
          },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    // 占用通用单分钟计数（带 TTL）
    try {
      const n = await this.redis.incr(`ai:rate:general:min:${user.id}`);
      if (n === 1) await this.redis.expire(`ai:rate:general:min:${user.id}`, 60);
    } catch {
      // Redis 异常不中断主对话
    }
    void ttlDay;
  }

  /** 对话完成后累计实际调用次数与 Token 消耗（general 与 personal 写入完全隔离的 Redis 键） */
  async recordUsage(
    user: CurrentAuthUser,
    mode: 'general' | 'personal',
    totalTokens: number,
  ): Promise<void> {
    const day = utcDayKey();
    const ttlDay = ttlUntilEndOfUtcDaySeconds();
    const safeTokens = Math.max(0, Math.floor(totalTokens));

    try {
      if (mode === 'personal') {
        const pMin = await this.redis.incr(`ai:rate:personal:min:${user.id}`);
        if (pMin === 1) await this.redis.expire(`ai:rate:personal:min:${user.id}`, 60);
        const pDay = await this.redis.incr(`ai:personal:day:${day}:${user.id}`);
        if (pDay === 1) await this.redis.expire(`ai:personal:day:${day}:${user.id}`, ttlDay);
        if (safeTokens > 0) {
          const pTokens = await this.redis.incrby(`ai:personal:tokens:${day}:${user.id}`, safeTokens);
          if (pTokens === safeTokens) await this.redis.expire(`ai:personal:tokens:${day}:${user.id}`, ttlDay);
        }
        return;
      }

      const calls = await this.redis.incr(`ai:quota:${day}:${user.id}`);
      if (calls === 1) await this.redis.expire(`ai:quota:${day}:${user.id}`, ttlDay);
      if (safeTokens > 0) {
        const tokens = await this.redis.incrby(`ai:quota:tokens:${day}:${user.id}`, safeTokens);
        if (tokens === safeTokens) await this.redis.expire(`ai:quota:tokens:${day}:${user.id}`, ttlDay);
      }

      const gCalls = await this.redis.incr(`ai:quota:global:calls:${day}`);
      if (gCalls === 1) await this.redis.expire(`ai:quota:global:calls:${day}`, ttlDay);
      if (safeTokens > 0) {
        const gTokens = await this.redis.incrby(`ai:quota:global:tokens:${day}`, safeTokens);
        if (gTokens === safeTokens) await this.redis.expire(`ai:quota:global:tokens:${day}`, ttlDay);
      }
    } catch {
      // 计数异常不阻断已完成的回答返回
    }
  }

  /**
   * 管理端获取今日站点通用模型（modelMode = 'general'）按角色分布与全站汇总。
   * 个人 BYOK（modelMode = 'personal'）绝不计入通用配额与全站总熔断。
   */
  async getTodayGeneralRoleCountsForAdmin(): Promise<{
    byRole: Record<ConfigurableAiRole, { calls: number; tokens: number }>;
    globalCalls: number;
    globalTokens: number;
  }> {
    const now = new Date();
    const day = utcDayKey(now);
    const todayStart = utcDayStart(now);

    const [redisGlobalCalls, redisGlobalTokens, dbGeneralLogs] = await Promise.all([
      this.getInt(`ai:quota:global:calls:${day}`),
      this.getInt(`ai:quota:global:tokens:${day}`),
      this.aiRepository.listUsageLogsSince(todayStart, { modelMode: 'general' }),
    ]);

    const byRole: Record<ConfigurableAiRole, { calls: number; tokens: number }> = {
      MEMBER: { calls: 0, tokens: 0 },
      ALUMNI: { calls: 0, tokens: 0 },
      WHEEL: { calls: 0, tokens: 0 },
      ADMIN: { calls: 0, tokens: 0 },
    };

    let dbGeneralCalls = 0;
    let dbGeneralTokens = 0;
    for (const row of dbGeneralLogs) {
      // 纵深防御：即便仓储层意外返回 personal 行，也绝不计入通用配额与全站熔断
      if (row.modelMode !== 'general') continue;
      dbGeneralCalls += 1;
      dbGeneralTokens += row.totalTokens;
      if (row.userRole in byRole) {
        const roleKey = row.userRole as ConfigurableAiRole;
        byRole[roleKey].calls += 1;
        byRole[roleKey].tokens += row.totalTokens;
      }
    }

    return {
      byRole,
      globalCalls: Math.max(redisGlobalCalls, dbGeneralCalls),
      globalTokens: Math.max(redisGlobalTokens, dbGeneralTokens),
    };
  }
}
