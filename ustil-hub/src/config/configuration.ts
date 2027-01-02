import { registerAs } from '@nestjs/config';

export const DEFAULT_UPLOAD_MAX_SIZE = 10 * 1024 * 1024;

/**
 * 解析阿里云百炼 MaaS 专属 Endpoint：
 * - 若显式配置了非旧版 dashscope 域名的 BAILIAN_ENDPOINT，则直接采用；
 * - 若仍是默认值/空值但配置了 BAILIAN_WORKSPACE_ID，则自动派生 https://{workspaceId}.cn-beijing.maas.aliyuncs.com；
 * - 均未配置时回退至 https://dashscope.aliyuncs.com。
 */
export function resolveBailianEndpoint(rawEndpoint: string | undefined, workspaceId: string): string {
  const trimmed = (rawEndpoint ?? '').trim().replace(/\/$/, '');
  const ws = workspaceId.trim();
  if (trimmed && trimmed !== 'https://dashscope.aliyuncs.com') {
    return trimmed;
  }
  if (ws) {
    return `https://${ws}.cn-beijing.maas.aliyuncs.com`;
  }
  return 'https://dashscope.aliyuncs.com';
}

export const defaultRagConfig = {
  driver: 'none' as 'bailian' | 'none',
  dashscopeApiKey: '',
  workspaceId: '',
  endpoint: 'https://dashscope.aliyuncs.com',
  kbPublicId: '',
  kbMemberId: '',
  datasetPublicId: '',
  datasetMemberId: '',
  categoryPublic: '',
  categoryMember: '',
  enableIndexJob: false,
  searchTimeoutMs: 6000,
  syncBatchSize: 20,
};

export const defaultAiConfig = {
  defaultProvider: 'openai_compat',
  defaultBaseUrl: '',
  defaultApiKey: '',
  defaultModel: '',
  globalDailyCallLimit: 500,
  globalDailyTokenLimit: 300000,
  allowHttpBaseUrl: false,
  allowedBaseHosts: [] as string[],
  providerTimeoutMs: 60000,
};

export const configuration = registerAs('app', () => {
  const workspaceId = (process.env.BAILIAN_WORKSPACE_ID ?? '').trim();
  return {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: parseInt(process.env.PORT ?? '3000', 10),
    trustProxyHops: Number(process.env.TRUST_PROXY_HOPS ?? '0'),
    corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
    databaseUrl: process.env.DATABASE_URL ?? '',
    redisUrl: process.env.REDIS_URL ?? '',
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET ?? '',
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET ?? '',
    storage: {
      driver: process.env.STORAGE_DRIVER === 'r2' ? ('r2' as const) : ('local' as const),
      localDir: process.env.STORAGE_LOCAL_DIR ?? './storage',
      r2: {
        endpoint: process.env.R2_ENDPOINT ?? '',
        accessKeyId: process.env.R2_ACCESS_KEY_ID ?? '',
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY ?? '',
        bucket: process.env.R2_BUCKET ?? '',
        publicBaseUrl: process.env.R2_PUBLIC_BASE_URL ?? '',
      },
    },
    uploadMaxSize: parseInt(process.env.UPLOAD_MAX_SIZE ?? String(DEFAULT_UPLOAD_MAX_SIZE), 10),
    // 事务邮件（v12.0）：腾讯云邮件推送（SES），MAIL_DRIVER=api|smtp|none
    mail: {
      driver: (process.env.MAIL_DRIVER === 'api' || process.env.MAIL_DRIVER === 'smtp'
        ? process.env.MAIL_DRIVER
        : 'none') as 'api' | 'smtp' | 'none',
      from: process.env.MAIL_FROM ?? '',
      // 邮件链接固定域名（腾讯模板审核规范：变量只承载路径段）
      linkBase: process.env.MAIL_LINK_BASE ?? 'https://forum.openatomustil.cn',
      // 腾讯云 SES 控制台模板 ID（已过审）
      templateIds: {
        'verify-code': Number(process.env.MAIL_TPL_VERIFY_ID ?? 0),
        'reset-password': Number(process.env.MAIL_TPL_RESET_ID ?? 0),
        'notice-reply': Number(process.env.MAIL_TPL_NOTICE_REPLY_ID ?? 0),
        'notice-generic': Number(process.env.MAIL_TPL_NOTICE_ID ?? 0),
      },
      api: {
        secretId: process.env.MAIL_API_SECRET_ID ?? '',
        secretKey: process.env.MAIL_API_SECRET_KEY ?? '',
        region: process.env.MAIL_API_REGION ?? 'ap-guangzhou',
      },
      smtp: {
        host: process.env.SMTP_HOST ?? '',
        port: Number(process.env.SMTP_PORT ?? 465),
        user: process.env.SMTP_USER ?? '',
        pass: process.env.SMTP_PASS ?? '',
      },
    },
    // 数据库 RAG（v13.0）：阿里云百炼知识库（Model Studio MaaS Knowledge API），RAG_DRIVER=bailian|none
    rag: {
      driver: (process.env.RAG_DRIVER === 'bailian' ? 'bailian' : 'none') as 'bailian' | 'none',
      dashscopeApiKey: (process.env.DASHSCOPE_API_KEY ?? '').trim(),
      workspaceId,
      endpoint: resolveBailianEndpoint(process.env.BAILIAN_ENDPOINT, workspaceId),
      kbPublicId: (process.env.BAILIAN_KB_PUBLIC_ID ?? '').trim(),
      kbMemberId: (process.env.BAILIAN_KB_MEMBER_ID ?? '').trim(),
      datasetPublicId: (process.env.BAILIAN_DATASET_PUBLIC_ID ?? '').trim(),
      datasetMemberId: (process.env.BAILIAN_DATASET_MEMBER_ID ?? '').trim(),
      categoryPublic: (process.env.BAILIAN_CATEGORY_PUBLIC ?? '').trim(),
      categoryMember: (process.env.BAILIAN_CATEGORY_MEMBER ?? '').trim(),
      enableIndexJob: process.env.BAILIAN_ENABLE_INDEX_JOB === 'true',
      searchTimeoutMs: parseInt(process.env.RAG_SEARCH_TIMEOUT_MS ?? '6000', 10),
      syncBatchSize: parseInt(process.env.RAG_SYNC_BATCH_SIZE ?? '20', 10),
    },
    // 简易 AI 助手（v13.0 阶段三）：通用 OpenAI 兼容（不绑定厂商）+ BYOK 安全与全局熔断
    ai: {
      defaultProvider: process.env.AI_DEFAULT_PROVIDER || 'openai_compat',
      defaultBaseUrl: (process.env.AI_DEFAULT_BASE_URL ?? '').replace(/\/$/, ''),
      defaultApiKey: process.env.AI_DEFAULT_API_KEY ?? '',
      defaultModel: process.env.AI_DEFAULT_MODEL ?? '',
      globalDailyCallLimit: parseInt(process.env.AI_GLOBAL_DAILY_CALL_LIMIT ?? '500', 10),
      globalDailyTokenLimit: parseInt(process.env.AI_GLOBAL_DAILY_TOKEN_LIMIT ?? '300000', 10),
      allowHttpBaseUrl: process.env.AI_ALLOW_HTTP_BASE_URL === 'true',
      allowedBaseHosts: (process.env.AI_ALLOWED_BASE_HOSTS ?? '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
      providerTimeoutMs: parseInt(process.env.AI_PROVIDER_TIMEOUT_MS ?? '60000', 10),
    },
  };
});

export type AppConfig = ReturnType<typeof configuration>;
