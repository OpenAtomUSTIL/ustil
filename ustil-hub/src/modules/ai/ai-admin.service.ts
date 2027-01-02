import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { AppConfig } from '../../config/configuration';
import { AuditLogService } from '../audit/audit-log.service';
import { AiRepository } from './ai.repository';
import { AiConfigService } from './ai-config.service';
import { AiQuotaService } from './ai-quota.service';
import {
  AdminAiQuotasView,
  AdminAiStatsView,
  ConfigurableAiRole,
  QuotaScopeKey,
} from './ai.types';
import { UpdateAdminAiQuotasDto } from './dto/ai.dto';

@Injectable()
export class AiAdminService {
  private readonly aiConfig: AppConfig['ai'];

  constructor(
    private readonly aiRepository: AiRepository,
    private readonly aiQuotaService: AiQuotaService,
    private readonly aiConfigService: AiConfigService,
    private readonly auditLogService: AuditLogService,
    private readonly configService: ConfigService,
  ) {
    this.aiConfig = this.configService.get<AppConfig['ai']>('app.ai')!;
  }

  async getQuotas(): Promise<AdminAiQuotasView> {
    const [roles, globalToday] = await Promise.all([
      this.aiQuotaService.getEffectiveQuotaRules(),
      this.getStats(),
    ]);
    return {
      roles,
      // 严格仅统计站点通用模型（modelMode = 'general'），不含个人 BYOK
      usedTodayByRole: globalToday.byRole,
      // 严格仅统计站点通用模型（modelMode = 'general'），与全站熔断口径完全一致
      globalToday: {
        calls: globalToday.generalToday.calls,
        tokens: globalToday.generalToday.tokens,
        circuitOpen: globalToday.generalToday.circuitOpen,
      },
      visitorDisabled: true,
    };
  }

  async updateQuotas(actor: CurrentAuthUser, dto: UpdateAdminAiQuotasDto): Promise<AdminAiQuotasView> {
    const entries: Array<{ role: QuotaScopeKey; dailyCallLimit: number; dailyTokenLimit: number; updatedBy: string }> = [];
    if (dto.roles) {
      for (const item of dto.roles) {
        entries.push({
          role: item.role,
          dailyCallLimit: item.dailyCallLimit,
          dailyTokenLimit: item.dailyTokenLimit,
          updatedBy: actor.id,
        });
      }
    }
    if (dto.globalDailyCallLimit !== undefined || dto.globalDailyTokenLimit !== undefined) {
      const current = await this.aiQuotaService.getEffectiveQuotaRules();
      entries.push({
        role: 'GLOBAL',
        dailyCallLimit: dto.globalDailyCallLimit ?? current.GLOBAL.dailyCallLimit,
        dailyTokenLimit: dto.globalDailyTokenLimit ?? current.GLOBAL.dailyTokenLimit,
        updatedBy: actor.id,
      });
    }
    await this.aiRepository.upsertQuotaConfigs(entries);
    await this.auditLogService.record({
      actor,
      action: 'ai.quota.update',
      targetType: 'AI_QUOTA',
      targetId: 'ALL',
      detail: {
        roles: dto.roles ?? [],
        globalDailyCallLimit: dto.globalDailyCallLimit,
        globalDailyTokenLimit: dto.globalDailyTokenLimit,
      },
    });
    return this.getQuotas();
  }

  /**
   * 读取管理后台 AI 用量统计（基于独立账本 ai_usage_logs，删除用户对话绝不会使次数消失）。
   * 严格区分站点通用模型（general）与个人 BYOK（personal）两套口径：
   * - 角色配额消耗（byRole）、全站通用熔断（generalToday / globalCircuitOpen）仅计 general；
   * - 个人 BYOK（personalToday）独立展示，绝不计入通用配额与全站熔断。
   */
  async getStats(): Promise<AdminAiStatsView> {
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setUTCHours(0, 0, 0, 0);
    const sevenDaysStart = new Date(todayStart.getTime() - 6 * 24 * 3600 * 1000);

    const [quotaRules, adminGeneralCounts, usageLogs, activePersonalConfigs] = await Promise.all([
      this.aiQuotaService.getEffectiveQuotaRules(),
      this.aiQuotaService.getTodayGeneralRoleCountsForAdmin(),
      this.aiRepository.listUsageLogsSince(sevenDaysStart),
      this.aiRepository.countActivePersonalConfigs(),
    ]);

    const byRole: Record<ConfigurableAiRole, { calls: number; tokens: number }> = {
      MEMBER: { calls: 0, tokens: 0 },
      ALUMNI: { calls: 0, tokens: 0 },
      WHEEL: { calls: 0, tokens: 0 },
      ADMIN: { calls: 0, tokens: 0 },
    };

    const dayMap = new Map<
      string,
      {
        date: string;
        calls: number;
        tokens: number;
        generalCalls: number;
        generalTokens: number;
        personalCalls: number;
        personalTokens: number;
      }
    >();
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(sevenDaysStart.getTime() + i * 24 * 3600 * 1000).toISOString().slice(0, 10);
      dayMap.set(d, {
        date: d,
        calls: 0,
        tokens: 0,
        generalCalls: 0,
        generalTokens: 0,
        personalCalls: 0,
        personalTokens: 0,
      });
    }

    const todayStr = todayStart.toISOString().slice(0, 10);
    let dbTodayGeneralCalls = 0;
    let dbTodayGeneralTokens = 0;
    let todayPersonalCalls = 0;
    let todayPersonalTokens = 0;

    for (const row of usageLogs) {
      const d = row.createdAt.toISOString().slice(0, 10);
      const entry = dayMap.get(d);
      const isPersonal = row.modelMode === 'personal';
      const tokens = Math.max(0, row.totalTokens);

      if (entry) {
        entry.calls += 1;
        entry.tokens += tokens;
        if (isPersonal) {
          entry.personalCalls += 1;
          entry.personalTokens += tokens;
        } else {
          entry.generalCalls += 1;
          entry.generalTokens += tokens;
        }
      }

      if (d === todayStr) {
        if (isPersonal) {
          todayPersonalCalls += 1;
          todayPersonalTokens += tokens;
        } else {
          dbTodayGeneralCalls += 1;
          dbTodayGeneralTokens += tokens;
          if (row.userRole in byRole) {
            const roleKey = row.userRole as ConfigurableAiRole;
            byRole[roleKey].calls += 1;
            byRole[roleKey].tokens += tokens;
          }
        }
      }
    }

    // 站点通用模型今日汇总（以 DB 账本与 Redis 通用熔断计数取大值，绝不包含个人 BYOK）
    const effectiveGeneralCalls = Math.max(dbTodayGeneralCalls, adminGeneralCounts.globalCalls);
    const effectiveGeneralTokens = Math.max(dbTodayGeneralTokens, adminGeneralCounts.globalTokens);
    const globalCircuitOpen =
      effectiveGeneralCalls >= quotaRules.GLOBAL.dailyCallLimit ||
      effectiveGeneralTokens >= quotaRules.GLOBAL.dailyTokenLimit;

    const totalTodayCalls = effectiveGeneralCalls + todayPersonalCalls;
    const totalTodayTokens = effectiveGeneralTokens + todayPersonalTokens;
    const totalForRatio = totalTodayCalls;
    const generalRatio = totalForRatio > 0 ? Math.round((effectiveGeneralCalls / totalForRatio) * 100) : 0;
    const personalRatio = totalForRatio > 0 ? 100 - generalRatio : 0;

    return {
      generalConfigured: this.aiConfigService.isGeneralConfigured(),
      generalModel: this.aiConfigService.isGeneralConfigured() ? this.aiConfig.defaultModel : null,
      globalCircuitOpen,
      generalToday: {
        calls: effectiveGeneralCalls,
        tokens: effectiveGeneralTokens,
        circuitOpen: globalCircuitOpen,
      },
      personalToday: {
        calls: todayPersonalCalls,
        tokens: todayPersonalTokens,
      },
      today: {
        calls: totalTodayCalls,
        tokens: totalTodayTokens,
        generalCalls: effectiveGeneralCalls,
        generalTokens: effectiveGeneralTokens,
        personalCalls: todayPersonalCalls,
        personalTokens: todayPersonalTokens,
        generalRatio,
        personalRatio,
      },
      byRole,
      last7Days: [...dayMap.values()],
      activePersonalConfigs,
      visitorDisabled: true,
    };
  }
}
