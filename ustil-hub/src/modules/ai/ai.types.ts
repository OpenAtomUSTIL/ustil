import { Role } from '../../common/decorators/roles.decorator';
import { AiCitationStored } from '../../db/schema';

export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export type AiModelMode = 'general' | 'personal';

export interface LlmMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface LlmChatParams {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: LlmMessage[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface LlmChatResult {
  content: string;
  model: string;
  usage: LlmUsage;
}

export interface LlmStreamCallbacks {
  onDelta: (text: string) => void;
}

export interface LlmProvider {
  complete(params: LlmChatParams): Promise<LlmChatResult>;
  streamComplete(params: LlmChatParams, callbacks: LlmStreamCallbacks): Promise<LlmChatResult>;
}

export interface AiProviderPreset {
  id: string;
  label: string;
  baseUrl: string;
  defaultModel: string;
}

/** 主流 OpenAI 兼容服务商预设模板（不绑定厂商，降低配置门槛） */
export const AI_PROVIDER_PRESETS: readonly AiProviderPreset[] = [
  { id: 'openai_compat', label: 'OpenAI 兼容自定义', baseUrl: '', defaultModel: '' },
  { id: 'bailian', label: '阿里云百炼（DashScope 兼容模式）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', defaultModel: 'qwen-plus' },
  { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat' },
  { id: 'openai', label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', defaultModel: 'gpt-4o-mini' },
  { id: 'moonshot', label: 'Moonshot (Kimi)', baseUrl: 'https://api.moonshot.cn/v1', defaultModel: 'moonshot-v1-8k' },
  { id: 'zhipu', label: '智谱 GLM', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', defaultModel: 'glm-4-flash' },
  { id: 'openrouter', label: 'OpenRouter', baseUrl: 'https://openrouter.ai/api/v1', defaultModel: 'openai/gpt-4o-mini' },
] as const;

export type ConfigurableAiRole = 'MEMBER' | 'ALUMNI' | 'WHEEL' | 'ADMIN';
export type QuotaScopeKey = ConfigurableAiRole | 'GLOBAL';

export interface QuotaLimitRule {
  dailyCallLimit: number;
  dailyTokenLimit: number;
}

/** 默认每日配额（无数据库配置时回落；VISITOR 固定禁用不入表） */
export const DEFAULT_ROLE_QUOTAS: Record<QuotaScopeKey, QuotaLimitRule> = {
  MEMBER: { dailyCallLimit: 15, dailyTokenLimit: 30_000 },
  ALUMNI: { dailyCallLimit: 30, dailyTokenLimit: 60_000 },
  WHEEL: { dailyCallLimit: 100, dailyTokenLimit: 200_000 },
  ADMIN: { dailyCallLimit: 200, dailyTokenLimit: 500_000 },
  GLOBAL: { dailyCallLimit: 500, dailyTokenLimit: 300_000 },
};

export const AI_INPUT_MAX_CHARS = 4000;
export const AI_PERSONAL_DAILY_CALL_LIMIT = 200;
export const AI_PERSONAL_PER_MINUTE_LIMIT = 10;
export const AI_GENERAL_PER_MINUTE_LIMIT = 10;

export interface AiCitationView {
  index: number;
  sourceType: string;
  sourceId: string;
  title: string;
  slug: string;
  urlPath: string;
  excerpt: string;
}

export interface AiQuotaSnapshot {
  role: Role;
  preferredMode: AiModelMode;
  personalConfigured: boolean;
  personalEnabled: boolean;
  personalModel: string | null;
  generalConfigured: boolean;
  generalModel: string | null;
  /** 站点通用模型今日已用次数（仅 modelMode = 'general'） */
  dailyCallUsed: number;
  dailyCallLimit: number;
  /** 站点通用模型今日已用 Token（仅 modelMode = 'general'） */
  dailyTokenUsed: number;
  dailyTokenLimit: number;
  globalCircuitOpen: boolean;
  globalCallUsed: number;
  globalCallLimit: number;
  globalTokenUsed: number;
  globalTokenLimit: number;
  /** 个人 BYOK 今日已用次数与防滥用上限（独立于站点通用额度，仅 modelMode = 'personal'） */
  personalDailyCallUsed: number;
  personalDailyCallLimit: number;
  /** 个人 BYOK 今日已用 Token（仅 modelMode = 'personal'） */
  personalDailyTokenUsed: number;
}

export interface AiChatResultView {
  conversationId: string;
  messageId: string;
  reply: string;
  citations: AiCitationStored[];
  model: string;
  modelMode: AiModelMode;
  usage: LlmUsage;
  degradedRag: boolean;
  degradedRagMessage: string | null;
}

export interface AiConversationSummaryView {
  id: string;
  title: string;
  modelMode: AiModelMode;
  sourceContextType: string | null;
  sourceContextId: string | null;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AiMessageView {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations: AiCitationStored[];
  model: string | null;
  modelMode: AiModelMode | null;
  totalTokens: number;
  createdAt: string;
}

export interface AiConversationDetailView extends AiConversationSummaryView {
  messages: AiMessageView[];
}

export interface AiUserConfigView {
  mode: AiModelMode;
  enabled: boolean;
  configured: boolean;
  apiKeyMasked: string | null;
  provider: string;
  baseUrl: string;
  model: string;
  temperature: number;
  maxTokens: number;
  presets: AiProviderPreset[];
  updatedAt: string | null;
}

export interface AiUsageDailyPoint {
  date: string;
  calls: number;
  tokens: number;
  generalCalls: number;
  generalTokens: number;
  personalCalls: number;
  personalTokens: number;
}

export interface AiUsageView {
  days: number;
  totalCalls: number;
  totalTokens: number;
  generalCalls: number;
  generalTokens: number;
  personalCalls: number;
  personalTokens: number;
  byDay: AiUsageDailyPoint[];
}

export interface AdminAiQuotasView {
  roles: Record<QuotaScopeKey, QuotaLimitRule>;
  /** 仅统计站点通用模型（modelMode = 'general'），不含个人 BYOK */
  usedTodayByRole: Record<ConfigurableAiRole, { calls: number; tokens: number }>;
  /** 仅统计站点通用模型（modelMode = 'general'），与全站熔断口径完全一致 */
  globalToday: { calls: number; tokens: number; circuitOpen: boolean };
  visitorDisabled: true;
}

export interface AdminAiStatsView {
  generalConfigured: boolean;
  generalModel: string | null;
  /** 仅由站点通用模型触发，个人 BYOK 绝不影响 */
  globalCircuitOpen: boolean;
  /** 站点通用模型今日汇总（不含个人 BYOK） */
  generalToday: { calls: number; tokens: number; circuitOpen: boolean };
  /** 个人 BYOK 今日汇总（独立监控，不计入通用配额与熔断） */
  personalToday: { calls: number; tokens: number };
  today: {
    calls: number;
    tokens: number;
    generalCalls: number;
    generalTokens: number;
    personalCalls: number;
    personalTokens: number;
    generalRatio: number;
    personalRatio: number;
  };
  /** 仅统计站点通用模型（modelMode = 'general'） */
  byRole: Record<ConfigurableAiRole, { calls: number; tokens: number }>;
  last7Days: Array<{
    date: string;
    calls: number;
    tokens: number;
    generalCalls: number;
    generalTokens: number;
    personalCalls: number;
    personalTokens: number;
  }>;
  activePersonalConfigs: number;
  visitorDisabled: true;
}
