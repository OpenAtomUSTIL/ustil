import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CurrentAuthUser } from '../../common/decorators/current-user.decorator';
import { CryptoService } from '../../common/crypto/crypto.service';
import { AppConfig } from '../../config/configuration';
import { AiRepository, UserAiConfigRow } from './ai.repository';
import { AiQuotaService } from './ai-quota.service';
import {
  AI_INPUT_MAX_CHARS,
  AI_PROVIDER_PRESETS,
  AiModelMode,
  AiProviderPreset,
  AiQuotaSnapshot,
  AiUsageDailyPoint,
  AiUsageView,
  AiUserConfigView,
  LLM_PROVIDER,
  LlmProvider,
} from './ai.types';
import { TestAiConfigDto, UpdateAiConfigDto } from './dto/ai.dto';
import { assertSafeAiBaseUrl } from './ssrf-guard';

/** 脱敏展示 API Key：如 sk-****abcd（严禁回显明文） */
export function maskApiKey(plain: string): string {
  const trimmed = plain.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 6) return `${trimmed.slice(0, 2)}****`;
  return `${trimmed.slice(0, 3)}****${trimmed.slice(-4)}`;
}

@Injectable()
export class AiConfigService {
  private readonly aiConfig: AppConfig['ai'];

  constructor(
    private readonly aiRepository: AiRepository,
    private readonly aiQuotaService: AiQuotaService,
    private readonly crypto: CryptoService,
    private readonly configService: ConfigService,
    @Inject(LLM_PROVIDER) private readonly llmProvider: LlmProvider,
  ) {
    this.aiConfig = this.configService.get<AppConfig['ai']>('app.ai')!;
  }

  isGeneralConfigured(): boolean {
    return Boolean(this.aiConfig?.defaultBaseUrl && this.aiConfig?.defaultApiKey && this.aiConfig?.defaultModel);
  }

  // 由 AiModule 注入 UsersService.getCryptoId，遵守 AGENTS.md §7 不跨模块直查对方表
  private usersCryptoIdResolver: ((userId: string) => Promise<string | null>) | null = null;
  setCryptoIdResolver(fn: (userId: string) => Promise<string | null>): void {
    this.usersCryptoIdResolver = fn;
  }

  private async requireCryptoId(userId: string): Promise<string> {
    const cryptoId = this.usersCryptoIdResolver ? await this.usersCryptoIdResolver(userId) : null;
    if (!cryptoId) {
      throw new BadRequestException('用户加密标识不存在，无法保存个人模型密钥');
    }
    return cryptoId;
  }

  /** 解密用户个人 API Key（仅内部调用模型时使用，绝不进响应或日志） */
  async resolvePersonalCredentials(row: UserAiConfigRow): Promise<{
    baseUrl: string;
    apiKey: string;
    model: string;
    temperature: number;
    maxTokens: number;
  } | null> {
    if (!row.enabled || !row.baseUrl || !row.apiKeyEncrypted || !row.model) return null;
    const cryptoId = await this.requireCryptoId(row.userId);
    const plainKey = this.crypto.open('ai_api_key', row.apiKeyEncrypted, cryptoId);
    if (!plainKey) return null;
    return {
      baseUrl: row.baseUrl,
      apiKey: plainKey,
      model: row.model,
      temperature: row.temperature,
      maxTokens: row.maxTokens,
    };
  }

  async getUserConfig(user: CurrentAuthUser): Promise<AiUserConfigView> {
    this.aiQuotaService.assertNotVisitor(user);
    const row = await this.aiRepository.findUserConfig(user.id);
    let apiKeyMasked: string | null = null;
    if (row?.apiKeyEncrypted) {
      try {
        const cryptoId = await this.requireCryptoId(user.id);
        const plain = this.crypto.open('ai_api_key', row.apiKeyEncrypted, cryptoId);
        apiKeyMasked = plain ? maskApiKey(plain) : '****';
      } catch {
        apiKeyMasked = '****';
      }
    }
    const configured = Boolean(row?.baseUrl && row?.apiKeyEncrypted && row?.model);
    return {
      mode: row?.mode ?? 'general',
      enabled: row?.enabled ?? false,
      configured,
      apiKeyMasked,
      provider: row?.provider ?? 'openai_compat',
      baseUrl: row?.baseUrl ?? '',
      model: row?.model ?? '',
      temperature: row?.temperature ?? 0.7,
      maxTokens: row?.maxTokens ?? 1024,
      presets: AI_PROVIDER_PRESETS.map((p) => ({ ...p })) as AiProviderPreset[],
      updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
    };
  }

  async getQuotaSnapshot(user: CurrentAuthUser): Promise<AiQuotaSnapshot> {
    this.aiQuotaService.assertNotVisitor(user);
    const [usage, cfg] = await Promise.all([
      this.aiQuotaService.getUsageSnapshot(user),
      this.aiRepository.findUserConfig(user.id),
    ]);
    const personalConfigured = Boolean(cfg?.baseUrl && cfg?.apiKeyEncrypted && cfg?.model);
    const personalEnabled = Boolean(cfg?.enabled && personalConfigured);
    const preferredMode: AiModelMode = personalEnabled && cfg?.mode === 'personal' ? 'personal' : 'general';
    return {
      role: user.role,
      preferredMode,
      personalConfigured,
      personalEnabled,
      personalModel: cfg?.model || null,
      generalConfigured: this.isGeneralConfigured(),
      generalModel: this.isGeneralConfigured() ? this.aiConfig.defaultModel : null,
      dailyCallUsed: usage.dailyCallUsed,
      dailyCallLimit: usage.roleRule.dailyCallLimit,
      dailyTokenUsed: usage.dailyTokenUsed,
      dailyTokenLimit: usage.roleRule.dailyTokenLimit,
      globalCircuitOpen: usage.globalCircuitOpen,
      globalCallUsed: usage.globalCallUsed,
      globalCallLimit: usage.globalRule.dailyCallLimit,
      globalTokenUsed: usage.globalTokenUsed,
      globalTokenLimit: usage.globalRule.dailyTokenLimit,
      personalDailyCallUsed: usage.personalDailyCallUsed,
      personalDailyCallLimit: usage.personalDailyCallLimit,
      personalDailyTokenUsed: usage.personalDailyTokenUsed,
    };
  }

  async updateConfig(user: CurrentAuthUser, dto: UpdateAiConfigDto): Promise<AiUserConfigView> {
    this.aiQuotaService.assertNotVisitor(user);
    const existing = await this.aiRepository.findUserConfig(user.id);

    const patch: Parameters<AiRepository['upsertUserConfig']>[1] = {};
    if (dto.mode !== undefined) patch.mode = dto.mode;
    if (dto.provider !== undefined) patch.provider = dto.provider.trim() || 'openai_compat';
    if (dto.model !== undefined) patch.model = dto.model.trim();
    if (dto.temperature !== undefined) patch.temperature = dto.temperature;
    if (dto.maxTokens !== undefined) patch.maxTokens = dto.maxTokens;

    if (dto.baseUrl !== undefined) {
      const trimmed = dto.baseUrl.trim();
      if (trimmed) {
        patch.baseUrl = await assertSafeAiBaseUrl(trimmed, {
          allowHttp: this.aiConfig?.allowHttpBaseUrl ?? false,
          allowedHosts: this.aiConfig?.allowedBaseHosts ?? [],
        });
      } else {
        patch.baseUrl = '';
      }
    }

    if (dto.clearApiKey) {
      patch.apiKeyEncrypted = null;
      patch.enabled = false;
      patch.mode = 'general';
    } else if (typeof dto.apiKey === 'string' && dto.apiKey.trim().length > 0) {
      const cryptoId = await this.requireCryptoId(user.id);
      patch.apiKeyEncrypted = this.crypto.seal('ai_api_key', dto.apiKey.trim(), cryptoId);
    }

    if (dto.enabled !== undefined && !dto.clearApiKey) {
      patch.enabled = dto.enabled;
    }

    // 若要求启用 personal 模式，确认配置完整有效
    const nextBaseUrl = patch.baseUrl !== undefined ? patch.baseUrl : (existing?.baseUrl ?? '');
    const nextKeyEnc = patch.apiKeyEncrypted !== undefined ? patch.apiKeyEncrypted : (existing?.apiKeyEncrypted ?? null);
    const nextModel = patch.model !== undefined ? patch.model : (existing?.model ?? '');
    const nextMode = patch.mode !== undefined ? patch.mode : (existing?.mode ?? 'general');
    const nextEnabled = patch.enabled !== undefined ? patch.enabled : (existing?.enabled ?? false);

    if ((nextMode === 'personal' || nextEnabled) && (!nextBaseUrl || !nextKeyEnc || !nextModel)) {
      throw new BadRequestException('启用个人模型 API 前，请完整填写 Base URL、API Key 与模型名称');
    }

    await this.aiRepository.upsertUserConfig(user.id, patch);
    return this.getUserConfig(user);
  }

  /** 连通性自检（短超时 10s，执行 SSRF 校验，不回传原始上游错误栈或 key） */
  async testConnection(
    user: CurrentAuthUser,
    dto: TestAiConfigDto,
  ): Promise<{ ok: boolean; model: string; latencyMs: number; replyPreview: string }> {
    this.aiQuotaService.assertNotVisitor(user);
    const existing = await this.aiRepository.findUserConfig(user.id);

    const rawBaseUrl = dto.baseUrl?.trim() || existing?.baseUrl || '';
    if (!rawBaseUrl) {
      throw new BadRequestException('请填写 Base URL');
    }
    const safeBaseUrl = await assertSafeAiBaseUrl(rawBaseUrl, {
      allowHttp: this.aiConfig?.allowHttpBaseUrl ?? false,
      allowedHosts: this.aiConfig?.allowedBaseHosts ?? [],
    });

    let plainKey = dto.apiKey?.trim() || '';
    if (!plainKey && existing?.apiKeyEncrypted) {
      const cryptoId = await this.requireCryptoId(user.id);
      plainKey = this.crypto.open('ai_api_key', existing.apiKeyEncrypted, cryptoId) ?? '';
    }
    if (!plainKey) {
      throw new BadRequestException('请填写 API Key');
    }

    const start = Date.now();
    try {
      const res = await this.llmProvider.complete({
        baseUrl: safeBaseUrl,
        apiKey: plainKey,
        model: dto.model.trim(),
        messages: [
          { role: 'system', content: '你是连通性测试助手，请仅回复 OK。' },
          { role: 'user', content: 'ping' },
        ],
        temperature: 0,
        maxTokens: 16,
        timeoutMs: 10_000,
      });
      return {
        ok: true,
        model: res.model,
        latencyMs: Date.now() - start,
        replyPreview: res.content.slice(0, 60),
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '连通性测试失败';
      throw new BadRequestException(msg.includes(plainKey) ? '连通性测试失败，请检查 Base URL、API Key 与模型名称' : msg);
    }
  }

  /**
   * 查询近 N 天个人 AI 用量（读取独立账本 ai_usage_logs，严格区分 general 与 personal）。
   * 用户删除单条对话或清空对话历史均不会导致历史用量消失。
   */
  async getUserUsage(user: CurrentAuthUser, days = 30): Promise<AiUsageView> {
    this.aiQuotaService.assertNotVisitor(user);
    const safeDays = Math.min(30, Math.max(1, days));
    const todayUtc = new Date();
    todayUtc.setUTCHours(0, 0, 0, 0);
    const since = new Date(todayUtc.getTime() - (safeDays - 1) * 24 * 3600 * 1000);

    const rows = await this.aiRepository.listUsageLogsSince(since, { userId: user.id });
    const map = new Map<string, AiUsageDailyPoint>();
    for (let i = 0; i < safeDays; i += 1) {
      const d = new Date(since.getTime() + i * 24 * 3600 * 1000).toISOString().slice(0, 10);
      map.set(d, {
        date: d,
        calls: 0,
        tokens: 0,
        generalCalls: 0,
        generalTokens: 0,
        personalCalls: 0,
        personalTokens: 0,
      });
    }

    let totalCalls = 0;
    let totalTokens = 0;
    let generalCalls = 0;
    let generalTokens = 0;
    let personalCalls = 0;
    let personalTokens = 0;
    for (const row of rows) {
      const d = row.createdAt.toISOString().slice(0, 10);
      const entry = map.get(d);
      const tokens = Math.max(0, row.totalTokens);
      const isPersonal = row.modelMode === 'personal';
      totalCalls += 1;
      totalTokens += tokens;
      if (isPersonal) {
        personalCalls += 1;
        personalTokens += tokens;
      } else {
        generalCalls += 1;
        generalTokens += tokens;
      }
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
    }

    return {
      days: safeDays,
      totalCalls,
      totalTokens,
      generalCalls,
      generalTokens,
      personalCalls,
      personalTokens,
      byDay: [...map.values()].sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  /** 清空个人对话历史：仅删除 ai_conversations / ai_messages，绝不清除 ai_usage_logs 与当日配额 */
  async clearHistory(user: CurrentAuthUser): Promise<{ deletedConversations: number }> {
    this.aiQuotaService.assertNotVisitor(user);
    const deletedConversations = await this.aiRepository.deleteAllConversations(user.id);
    return { deletedConversations };
  }

  getInputMaxChars(): number {
    return AI_INPUT_MAX_CHARS;
  }
}
