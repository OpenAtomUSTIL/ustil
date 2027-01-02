import Joi from 'joi';

// 启动期环境变量校验（AGENTS.md §19）
export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  PORT: Joi.number().integer().positive().default(3000),
  TRUST_PROXY_HOPS: Joi.number().integer().valid(0, 1).default(0),
  // 逗号分隔多源（v11.0：可加 https://docs.openatomustil.cn 供文档站试调）
  CORS_ORIGIN: Joi.string().default('http://localhost:5173'),
  // cookie 域（可选）：如 .openatomustil.cn，使主站会话对子域可见（文档站试调用）；缺省 host-only
  COOKIE_DOMAIN: Joi.string().allow('').optional(),
  DATABASE_URL: Joi.string().required(),
  REDIS_URL: Joi.string().required(),
  JWT_ACCESS_SECRET: Joi.string().min(16).required(),
  JWT_REFRESH_SECRET: Joi.string().min(16).required(),
  // 个人信息信封加密主密钥（v10.0）：32 字节 base64，生成方式见 .env.example；不入库不进日志
  APP_ENCRYPTION_KEY: Joi.string().base64().length(44)
    .message('APP_ENCRYPTION_KEY 必须是 32 字节 base64（node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'base64\'))"）')
    .required(),
  STORAGE_DRIVER: Joi.string().valid('local', 'r2').default('local'),
  STORAGE_LOCAL_DIR: Joi.string().default('./storage'),
  R2_ENDPOINT: Joi.string().allow('').when('STORAGE_DRIVER', {
    is: 'r2',
    then: Joi.string().required(),
  }),
  R2_ACCESS_KEY_ID: Joi.string().allow('').when('STORAGE_DRIVER', {
    is: 'r2',
    then: Joi.string().required(),
  }),
  R2_SECRET_ACCESS_KEY: Joi.string().allow('').when('STORAGE_DRIVER', {
    is: 'r2',
    then: Joi.string().required(),
  }),
  R2_BUCKET: Joi.string().allow('').when('STORAGE_DRIVER', {
    is: 'r2',
    then: Joi.string().required(),
  }),
  // 兼容旧配置；文件一律经鉴权 API 读取，不再需要公开 bucket URL。
  R2_PUBLIC_BASE_URL: Joi.string().allow('').optional(),
  UPLOAD_MAX_SIZE: Joi.number().integer().positive().default(10485760),
  ADMIN_EMAIL: Joi.string().allow('').optional(),
  ADMIN_PASSWORD: Joi.string().allow('').optional(),
  // —— 事务邮件（v12.0，腾讯云邮件推送 SES）——
  // 注意：deploy compose 白名单透传时未配置项为空串，校验必须 allow('')；
  // driver=api|smtp 时对应项用 alternatives().conditional 严格必填（空串不放行，启动即拒）
  MAIL_DRIVER: Joi.string().valid('api', 'smtp', 'none').default('none'),
  MAIL_FROM: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: Joi.string().valid('api', 'smtp'),
    then: Joi.string().min(1).required(),
    otherwise: Joi.string().allow(''),
  }),
  // 邮件链接固定域名（腾讯模板审核规范）
  MAIL_LINK_BASE: Joi.string().default('https://forum.openatomustil.cn'),
  // 腾讯云 SES 控制台模板 ID（api 驱动必填）
  MAIL_TPL_VERIFY_ID: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'api', then: Joi.number().integer().required(), otherwise: Joi.number().integer().allow(''),
  }),
  MAIL_TPL_RESET_ID: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'api', then: Joi.number().integer().required(), otherwise: Joi.number().integer().allow(''),
  }),
  MAIL_TPL_NOTICE_REPLY_ID: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'api', then: Joi.number().integer().required(), otherwise: Joi.number().integer().allow(''),
  }),
  MAIL_TPL_NOTICE_ID: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'api', then: Joi.number().integer().required(), otherwise: Joi.number().integer().allow(''),
  }),
  MAIL_API_SECRET_ID: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'api', then: Joi.string().min(1).required(), otherwise: Joi.string().allow(''),
  }),
  MAIL_API_SECRET_KEY: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'api', then: Joi.string().min(1).required(), otherwise: Joi.string().allow(''),
  }),
  MAIL_API_REGION: Joi.string().default('ap-guangzhou'),
  SMTP_HOST: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'smtp', then: Joi.string().min(1).required(), otherwise: Joi.string().allow(''),
  }),
  SMTP_PORT: Joi.number().integer().positive().default(465),
  SMTP_USER: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'smtp', then: Joi.string().min(1).required(), otherwise: Joi.string().allow(''),
  }),
  SMTP_PASS: Joi.alternatives().conditional('MAIL_DRIVER', {
    is: 'smtp', then: Joi.string().min(1).required(), otherwise: Joi.string().allow(''),
  }),
  // —— 数据库 RAG（v13.0，阿里云百炼知识库）——
  // RAG_DRIVER=none 时全部可留空；RAG_DRIVER=bailian 时强制必填 API Key 与公开知识库 ID
  RAG_DRIVER: Joi.string().valid('bailian', 'none').default('none'),
  DASHSCOPE_API_KEY: Joi.alternatives().conditional('RAG_DRIVER', {
    is: 'bailian', then: Joi.string().min(1).required(), otherwise: Joi.string().allow(''),
  }),
  BAILIAN_WORKSPACE_ID: Joi.string().allow('').optional(),
  BAILIAN_ENDPOINT: Joi.string().uri().allow('').optional(),
  BAILIAN_KB_PUBLIC_ID: Joi.alternatives().conditional('RAG_DRIVER', {
    is: 'bailian', then: Joi.string().min(1).required(), otherwise: Joi.string().allow(''),
  }),
  BAILIAN_KB_MEMBER_ID: Joi.string().allow('').optional(),
  BAILIAN_DATASET_PUBLIC_ID: Joi.string().allow('').optional(),
  BAILIAN_DATASET_MEMBER_ID: Joi.string().allow('').optional(),
  BAILIAN_CATEGORY_PUBLIC: Joi.string().allow('').optional(),
  BAILIAN_CATEGORY_MEMBER: Joi.string().allow('').optional(),
  BAILIAN_ENABLE_INDEX_JOB: Joi.string().valid('true', 'false').default('false'),
  RAG_SEARCH_TIMEOUT_MS: Joi.number().integer().positive().default(6000),
  RAG_SYNC_BATCH_SIZE: Joi.number().integer().positive().max(200).default(20),
  // —— 简易 AI 助手（v13.0 阶段三，通用 OpenAI 兼容 + BYOK 安全与全局熔断）——
  AI_DEFAULT_PROVIDER: Joi.string().allow('').optional(),
  AI_DEFAULT_BASE_URL: Joi.string().allow('').optional(),
  AI_DEFAULT_API_KEY: Joi.string().allow('').optional(),
  AI_DEFAULT_MODEL: Joi.string().allow('').optional(),
  AI_GLOBAL_DAILY_CALL_LIMIT: Joi.number().integer().positive().default(500),
  AI_GLOBAL_DAILY_TOKEN_LIMIT: Joi.number().integer().positive().default(300000),
  AI_ALLOW_HTTP_BASE_URL: Joi.string().valid('true', 'false').default('false'),
  AI_ALLOWED_BASE_HOSTS: Joi.string().allow('').optional(),
  AI_PROVIDER_TIMEOUT_MS: Joi.number().integer().positive().default(60000),
});
