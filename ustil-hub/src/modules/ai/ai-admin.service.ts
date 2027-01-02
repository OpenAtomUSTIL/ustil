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

const CONFIGURABLE_ROLES: ConfigurableAiRole[] = ['MEMBER', 'ALUMNI', 'WHEEL', 'ADMIN'];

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
      usedTodayByRole: globalToday.byRole,
      globalToday: {
        calls: globalToday.today.calls,
        tokens: globalToday.today.tokens,
        circuitOpen: globalToday.globalCircuitOpen,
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

  async getStats(): Promise<AdminAiStatsView> {
    const now = new Date();
    const todayStart = new Date(now);
    todayStart.setUTCHours(0, 0, 0, 0);
    const sevenDaysStart = new Date(todayStart.getTime() - 6 * 24 * 3600 * 1000);

    const [quotaRules, adminCounts, messages, activePersonalConfigs] = await Promise.all([
      this.aiQuotaService.getEffectiveQuotaRules(),
      this.aiQuotaService.getTodayRoleCountsForAdmin(),
      this.aiRepository.listAssistantMessagesSince(sevenDaysStart),
      this.aiRepository.countActivePersonalConfigs(),
    ]);

    const byRole: Record<ConfigurableAiRole, { calls: number; tokens: number }> = {
      MEMBER: { calls: 0, tokens: 0 },
      ALUMNI: { calls: 0, tokens: 0 },
      WHEEL: { calls: 0, tokens: 0 },
      ADMIN: { calls: 0, tokens: 0 },
    };

    const dayMap = new Map<string, { date: string; calls: number; tokens: number; generalCalls: number; personalCalls: number }>();
    for (let i = 0; i < 7; i += 1) {
      const d = new Date(sevenDaysStart.getTime() + i * 24 * 3600 * 1000).toISOString().slice(0, 10);
      dayMap.set(d, { date: d, calls: 0, tokens: 0, generalCalls: 0, personalCalls: 0 });
    }

    const todayStr = todayStart.toISOString().slice(0, 10);
    let todayCalls = 0;
    let todayTokens = 0;
    let todayGeneralCalls = 0;
    let todayPersonalCalls = 0;
    const todayUserIds = new Set<string>();

    for (const row of messages) {
      const d = row.createdAt.toISOString().slice(0, 10);
      const entry = dayMap.get(d);
      const isPersonal = row.modelMode === 'personal';
      if (entry) {
        entry.calls += 1;
        entry.tokens += row.totalTokens;
        if (isPersonal) entry.personalCalls += 1;
        else entry.generalCalls += 1;
      }
      if (d === todayStr) {
        todayCalls += 1;
        todayTokens += row.totalTokens;
        if (isPersonal) todayPersonalCalls += 1;
        else todayGeneralCalls += 1;
        todayUserIds.add(row.userId);
      }
    }

    // 按角色聚合今日分布
    const roleByUser = await this.aiRepository.listUserRolesByIds([...todayUserIds]);
    for (const row of messages) {
      if (row.createdAt.toISOString().slice(0, 10) !== todayStr) continue;
      const role = roleByUser.get(row.userId) as ConfigurableAiRole | undefined;
      if (role && CONFIGURABLE_ROLES.includes(role)) {
        byRole[role].calls += 1;
        byRole[role].tokens += row.totalTokens;
      }
    }

    const effectiveTodayCalls = Math.max(todayCalls, adminCounts.globalCalls);
    const effectiveTodayTokens = Math.max(todayTokens, adminCounts.globalTokens);
    const totalForRatio = Math.max(1, todayGeneralCalls + todayPersonalCalls);
    const globalCircuitOpen =
      adminCounts.globalCalls >= quotaRules.GLOBAL.dailyCallLimit ||
      adminCounts.globalTokens >= quotaRules.GLOBAL.dailyTokenLimit;

    return {
      generalConfigured: this.aiConfigService.isGeneralConfigured(),
      generalModel: this.aiConfigService.isGeneralConfigured() ? this.aiConfig.defaultModel : null,
      globalCircuitOpen,
      today: {
        calls: effectiveTodayCalls,
        tokens: effectiveTodayTokens,
        generalCalls: todayGeneralCalls,
        personalCalls: todayPersonalCalls,
        generalRatio: Math.round((todayGeneralCalls / totalForRatio) * 100),
        personalRatio: Math.round((todayPersonalCalls / totalForRatio) * 100),
      },
      byRole,
      last7Days: [...dayMap.values()],
      activePersonalConfigs,
      visitorDisabled: true,
    };
  }
}
