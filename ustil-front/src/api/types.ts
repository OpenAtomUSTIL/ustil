/* ============================================================
   跨端契约 DTO —— 与 ustil-hub/AGENTS.md §4 逐字对齐
   禁止凭想象增减字段；字段名一律 camelCase；时间一律 ISO 8601 UTC 字符串。
   ============================================================ */

/** 角色：临时访客 / 学习成员 / 校友 / 负责人 / 管理员 */
export type Role = 'VISITOR' | 'MEMBER' | 'ALUMNI' | 'WHEEL' | 'ADMIN'

/** Issue 状态：未解决 / 已解答 / 搁置 */
export type IssueStatus = 'OPEN' | 'ANSWERED' | 'ON_HOLD'

/** 文章审核状态：待审 / 已发布 / 已拒绝 / 已隐藏 */
export type ArticleStatus = 'PENDING' | 'PUBLISHED' | 'REJECTED' | 'HIDDEN'

/** 作业状态：未开始 / 进行中 / 已截止（由服务端时间派生） */
export type AssignmentState = 'NOT_STARTED' | 'OPEN' | 'CLOSED'

/** 当前登录用户完整资料 */
export interface UserSelf {
  id: string
  username: string
  nickname: string
  avatarUrl: string
  role: Role
  /** 账号状态（契约未枚举取值，不猜测，按字符串处理） */
  status: string
  email?: string
  phone?: string
  createdAt: string
  updatedAt: string
}

/** 他人公开资料（只含 handle/昵称/头像/角色） */
export interface UserPublic {
  id: string
  username: string
  nickname: string
  avatarUrl: string
  role: Role
}

/** 附件视图 */
export interface AttachmentView {
  id: string
  key: string
  originalName: string
  size: number
  mime: string
  url: string
}

/** 分页响应体 */
export interface Page<T> {
  items: T[]
  total: number
  page: number
  pageSize: number
}

/** 文章列表项 */
export interface ArticleListItem {
  id: string
  slug: string
  title: string
  /** 后端根据完整正文估算的阅读分钟数。 */
  readingMinutes: number
  excerpt: string
  author: UserPublic
  tags: string[]
  status: ArticleStatus
  createdAt: string
  updatedAt: string
}

/** 文章详情（content 为 markdown 原文） */
export interface ArticleDetail {
  id: string
  slug: string
  title: string
  /** 后端根据完整正文估算的阅读分钟数。 */
  readingMinutes: number
  content: string
  author: UserPublic
  tags: string[]
  status: ArticleStatus
  reviewNote: string | null
  createdAt: string
  updatedAt: string
}

/** 作业列表项 / 详情 */
export interface AssignmentItem {
  id: string
  slug: string
  title: string
  description: string
  startAt: string
  deadlineAt: string
  state: AssignmentState
  /** 能否提交以接口返回为准，前端不得用本地时间推算 */
  canSubmit: boolean
  publisher: UserPublic
  mySubmission: SubmissionView | null
  createdAt: string
  updatedAt: string
}

/** 作业提交视图 */
export interface SubmissionView {
  id: string
  assignmentId: string
  submitter: UserPublic
  note: string | null
  attachment: AttachmentView
  createdAt: string
  updatedAt: string
}

/** 我的作业提交列表项（GET /assignments/submissions/mine，updatedAt 倒序） */
export interface MySubmissionItem {
  id: string
  assignmentId: string
  assignmentSlug: string
  assignmentTitle: string
  startAt: string
  deadlineAt: string
  /** 作业窗口状态（与 AssignmentItem.state 同源，由服务端时间派生） */
  state: AssignmentState
  note: string | null
  attachment: { id: string; fileName: string } | null
  createdAt: string
  updatedAt: string
}

/** Issue 列表项 */
export interface IssueListItem {
  id: string
  slug: string
  title: string
  status: IssueStatus
  author: UserPublic
  replyCount: number
  answeredBy: UserPublic | null
  answeredAt: string | null
  tags: string[]
  createdAt: string
  updatedAt: string
}

/** Issue 详情：列表项字段 + 正文与回复 */
export interface IssueDetail extends IssueListItem {
  content: string
  replies: ReplyView[]
}

/** 回复视图 */
export interface ReplyView {
  id: string
  content: string
  author: UserPublic
  createdAt: string
}

/* ============ 请求体 ============ */

/** 验证码图片（GET /auth/captcha）；image 为 data:image/png;base64,... data URI，可直接作 <img src> */
export interface CaptchaResponse {
  captchaId: string
  image: string
}

/** 邮件验证码用途：注册 / 换绑 / 修改密码 */
export type EmailCodePurpose = 'register' | 'rebind' | 'password'

/** 拉取邮件验证码（POST /auth/email-code） */
export interface EmailCodeRequest {
  /** 验证码发往的邮箱 */
  email: string
  purpose: EmailCodePurpose
  /** 图形验证码（一次性消费，调用后需重新拉取） */
  captchaId: string
  captchaCode: string
}

export interface RegisterRequest {
  /** 注册邮箱（仅邮箱，不再支持手机号注册） */
  identifier: string
  password: string
  /** 重复密码，与 password 不一致时后端 400「两次输入的密码不一致」 */
  passwordConfirm: string
  nickname: string
  /** 可选邀请码：有效则注册为 MEMBER，无码注册为 VISITOR */
  inviteCode?: string
  /** 发往该邮箱的注册验证码（10 分钟有效） */
  emailCode: string
  /** 验证码（一次性消费，提交失败后需重新拉取） */
  captchaId: string
  captchaCode: string
}

/** 忘记密码（POST /auth/password/forgot）：无论账号是否存在均 204，防枚举，前端不得据此提示「账号不存在」 */
export interface ForgotPasswordRequest {
  identifier: string
  /** 验证码（一次性消费，提交失败后需重新拉取） */
  captchaId: string
  captchaCode: string
}

/** 重置密码（POST /auth/password/reset，token 来自邮件链接），失败 400「链接无效或已过期」 */
export interface ResetPasswordRequest {
  token: string
  newPassword: string
  newPasswordConfirm: string
}

/** 退订（POST /auth/unsubscribe，token 来自邮件链接），失败 400「链接无效或已过期」 */
export interface UnsubscribeRequest {
  token: string
}

export interface LoginRequest {
  identifier: string
  password: string
  /** 验证码（一次性消费，提交失败后需重新拉取） */
  captchaId: string
  captchaCode: string
}

export interface PasswordChangeRequest {
  currentPassword: string
  newPassword: string
  /** 图形验证码（一次性消费，提交失败后需重新拉取） */
  captchaId: string
  captchaCode: string
  /** 邮件验证码（purpose=password，发往当前绑定邮箱） */
  emailCode: string
}

export interface UpdateProfileRequest {
  nickname?: string
  avatarUrl?: string
}

export interface UpdateIdentifierRequest {
  type: 'email' | 'phone'
  value: string
  password: string
  /** 验证码（一次性消费，提交失败后需重新拉取） */
  captchaId: string
  captchaCode: string
  /** 发往新邮箱的验证码（type='email' 时必填；type='phone' 时不要携带该字段） */
  emailCode?: string
}

/** 邀请码转正请求体（POST /auth/invite-code） */
export interface RedeemInviteCodeRequest {
  inviteCode: string
  /** 验证码（一次性消费，提交失败后需重新拉取） */
  captchaId: string
  captchaCode: string
}

export interface ArticleWriteRequest {
  title: string
  content: string
  tags?: string[]
}

export interface AssignmentWriteRequest {
  title: string
  description: string
  startAt: string
  deadlineAt: string
}

export interface CreateIssueRequest {
  title: string
  content: string
  tags?: string[]
}

export interface CreateReplyRequest {
  content: string
}

export interface UpdateIssueStatusRequest {
  status: IssueStatus
}

/** 通用分页查询参数 */
export type PageQuery = {
  page?: number
  pageSize?: number
}

/** 封禁/解封响应体（status 取值契约未枚举，按字符串处理） */
export interface BanResult {
  id: string
  status: string
}

/* ============ 管理后台 ============ */

/** 邀请码（status 取值：ACTIVE / REVOKED） */
export interface InviteCode {
  id: string
  code: string
  status: string
  maxUses: number
  usedCount: number
  remaining: number
  expiresAt: string | null
  createdAt: string
}

/** 管理后台用户视图（联系方式脱敏） */
export interface AdminUser {
  id: string
  nickname: string
  contact: string | null
  role: Role
  status: string
  createdAt: string
}

/** 概览统计 */
export interface AdminStats {
  users: Record<Role, number>
  activeInviteCodes: number
  visitorPendingCleanup: number
}

export interface GenerateInviteCodesRequest {
  count: number
  maxUses?: number
  expiresAt?: string
}

export interface UpdateUserRoleRequest {
  role: 'VISITOR' | 'MEMBER' | 'ALUMNI' | 'WHEEL'
}

/* ============ 管理日志 ============ */

/** 接口请求日志（GET /admin/request-logs，createdAt desc） */
export interface RequestLogItem {
  id: string
  method: string
  path: string
  statusCode: number
  userId: string | null
  userEmail: string | null
  ip: string
  durationMs: number
  createdAt: string
}

/** 操作审计日志（GET /admin/audit-logs，createdAt desc） */
export interface AuditLogItem {
  id: string
  actorId: string
  actorEmail: string | null
  action: string
  targetType: string
  targetId: string | null
  detail: Record<string, unknown> | null
  createdAt: string
}

/* ============ 公告 ============ */

export interface AnnouncementItem {
  id: string
  slug: string
  title: string
  content: string
  pinned: boolean
  authorId: string
  authorName: string
  authorUsername: string
  createdAt: string
  updatedAt: string
}

export interface AnnouncementCreateRequest {
  title: string
  content: string
  pinned?: boolean
  /** 通知全体成员 */
  notify?: boolean
}

export interface AnnouncementUpdateRequest {
  title?: string
  content?: string
  pinned?: boolean
}

/* ============ 通知 ============ */

export type NotificationType =
  | 'ANNOUNCEMENT'
  | 'ASSIGNMENT'
  | 'ISSUE_REPLY'
  | 'ROLE'
  | 'SYSTEM'
  | 'FOLLOW'

/** 通知偏好（GET/PUT /users/me/notification-prefs） */
export interface NotificationPrefs {
  emailNoticeEnabled: boolean
}

export interface NotificationItem {
  id: string
  type: NotificationType
  title: string
  body: string | null
  link: string | null
  readAt: string | null
  createdAt: string
}

/* ============ 资源库 ============ */

export type ResourceCategory =
  | 'ROADMAP'
  | 'TUTORIAL'
  | 'GITHUB'
  | 'COMPETITION'
  | 'DOCUMENT'
  | 'EBOOK'
  | 'EXAM'
  | 'TOOL'
  | 'OTHER'

export type ResourceStatus = 'PENDING' | 'PUBLISHED' | 'REJECTED'

export type ResourceSort = 'latest' | 'oldest' | 'title'

export interface ResourceItem {
  id: string
  slug: string
  title: string
  description: string | null
  url: string | null
  category: ResourceCategory
  status: ResourceStatus
  reviewNote: string | null
  reviewedAt: string | null
  pinned: boolean
  pinnedAt: string | null
  tags: string[]
  creatorId: string
  creatorName: string
  creatorUsername: string
  attachment: AttachmentView | null
  createdAt: string
  updatedAt: string
}

export interface ResourceWriteRequest {
  title: string
  description?: string
  url?: string
  category: ResourceCategory
  tags?: string[]
  pinned?: boolean
  removeAttachment?: boolean
  file?: File | null
}

export interface ResourceReviewRequest {
  action: 'approve' | 'reject' | 'unpublish'
  note?: string
}

/* ============ 标签 ============ */

export interface TagItem {
  id: string
  name: string
  count: number
}

/* ============ 管理后台 · 登录日志 / 在线用户 ============ */

/** 登录日志（GET /admin/login-logs，可按 email、success 过滤） */
export interface LoginLogItem {
  id: string
  /** 未命中账号的失败登录可能没有用户 ID */
  userId: string | null
  /** 仅邮箱标识的登录有值；手机号标识登录为 null */
  email: string | null
  ip: string
  userAgent: string
  success: boolean
  /** 失败原因，成功登录为 null */
  failReason: string | null
  createdAt: string
}

/** 在线用户（GET /admin/online-users） */
export interface OnlineUserItem {
  userId: string
  email: string | null
  nickname: string
  role: Role
  lastSeenAt: string
}

export interface OnlineUsersResult {
  minutes: number
  total: number
  items: OnlineUserItem[]
}

/* ============ 管理后台 · 文件 / 评论 / 回收站 / 接口总览 ============ */

export type FileKind = 'ATTACHMENT' | 'AVATAR'

/** 文件（GET /admin/files） */
export interface FileItem {
  id: string
  fileName: string
  sizeBytes: number
  kind: FileKind
  uploaderId: string
  uploaderEmail: string | null
  isImage: boolean
  /** 是否被内容引用；仅孤立文件可删（referenced=false） */
  referenced: boolean
  createdAt: string
}

/** 评论（GET /admin/comments，含已软删除） */
export interface CommentItem {
  id: string
  issueId: string
  issueTitle: string
  authorId: string
  authorName: string
  content: string
  createdAt: string
  /** 软删除时间，未删除为 null */
  deletedAt: string | null
}

export type TrashType = 'ARTICLE' | 'ANNOUNCEMENT' | 'RESOURCE' | 'ISSUE' | 'ASSIGNMENT' | 'COMMENT'

/** 回收站项（GET /admin/trash；restore 按 type + id 恢复） */
export interface TrashItem {
  id: string
  type: TrashType
  title: string
  summary: string | null
  deletedAt: string
  /** 被软删除记录的原始快照（结构随类型不同，不展开） */
  original: Record<string, unknown>
}

/** 接口权限总览（GET /admin/api-registry） */
export interface ApiRegistryItem {
  method: string
  path: string
  isPublic: boolean
  /** 有值表示限定角色；空数组表示登录即可 */
  roles: Role[]
  controller: string
  handler: string
}

/** 个人主页 · 置顶内容项（跨文章/讨论/资源，顺序即展示顺序） */
export interface PinnedItem {
  type: 'ARTICLE' | 'ISSUE' | 'RESOURCE'
  id: string
  slug: string
  title: string
  /** RESOURCE 目标的外链；文章/讨论或纯文件资源可为空 */
  url?: string | null
}

/** 更新个人主页请求（PUT /users/me/profile-page；长度校验镜像后端契约） */
export interface UpdateProfilePageRequest {
  bio?: string | null
  profileReadme?: string | null
  pinnedItems?: Pick<PinnedItem, 'type' | 'id'>[]
  /** 公司/学校（≤100） */
  company?: string | null
  /** 所在地（≤100） */
  location?: string | null
  /** 个人链接（≤200，可裸域名；展示时无协议自动补 https://） */
  link?: string | null
  /** 社交账户链接（≤4 条、每条 ≤200，可裸域名） */
  socials?: string[]
  /** 擅长标签（≤10 个、每个 ≤30 字符；服务端小写归一 + 去重，[] 清空） */
  skillTags?: string[]
}

/** 个人主页视图 */
export interface UserProfile {
  id: string
  username: string
  nickname: string
  avatarUrl: string | null
  role: Role
  bio: string | null
  /** 公司/学校（≤100，公开可见） */
  company?: string | null
  /** 所在地（≤100，公开可见） */
  location?: string | null
  /** 个人链接（≤200，可裸域名，公开可见） */
  link?: string | null
  /** 社交账户链接（≤4 条、每条 ≤200，可裸域名，公开可见） */
  socials?: string[]
  profileReadme: string | null
  createdAt: string
  stats: {
    articles: number
    issues: number
    replies: number
    submissions: number
  }
  /** 擅长标签（本人自配置；空数组 = 未配置，展示层隐藏该区块） */
  skillTags: string[]
  pinnedItems: PinnedItem[]
  isSelf: boolean
  isFollowing: boolean
  followerCount: number
  followingCount: number
  email?: string
  phone?: string
}

/** 关注/粉丝列表用户卡 */
export interface FollowUserItem {
  id: string
  username: string
  nickname: string
  avatarUrl: string | null
  role: Role
  bio: string | null
  isSelf: boolean
  isFollowing: boolean
}

/** 活跃热力图数据 */
export interface ActivityDay {
  date: string
  count: number
}

export interface ActivityView {
  days: ActivityDay[]
}

/** 个人主页 · 回复 Tab 列表项 */
export interface ProfileReplyItem {
  id: string
  issueId: string
  issueSlug: string
  issueTitle: string
  content: string
  createdAt: string
}

/* ============ 管理后台 · RAG 知识库（v13.0 阶段二，与后端 modules/rag 契约逐字对齐） ============ */

export type RagSourceType =
  | 'ARTICLE'
  | 'ANNOUNCEMENT'
  | 'ISSUE'
  | 'ISSUE_REPLY'
  | 'RESOURCE'
  | 'ASSIGNMENT'

export type RagVisibility = 'PUBLIC_ALL' | 'MEMBER_PLUS'

export type RagSyncStatus = 'PENDING' | 'SYNCED' | 'FAILED' | 'DELETED'

export interface RagHealthView {
  driver: 'bailian' | 'none'
  ok: boolean
  detail: string
  checkedAt: string
}

export interface RagStatusView {
  driver: 'bailian' | 'none'
  health: RagHealthView
  counts: Record<RagSyncStatus, number>
  pendingTasks: number
  bySourceType: Record<RagSourceType, number>
  rebuilding: boolean
}

export interface RagSyncRecordItem {
  id: string
  docKey: string
  sourceType: RagSourceType
  sourceId: string
  visibility: RagVisibility
  title: string
  slug: string
  chunkCount: number
  syncStatus: RagSyncStatus
  lastError: string | null
  syncedAt: string | null
  updatedAt: string
}

export interface RagRebuildResult {
  enqueued: number
  sourceTypes: RagSourceType[]
}

export interface RagTestSearchHit {
  docKey: string
  sourceType: RagSourceType
  sourceId: string
  slug: string
  title: string
  excerpt: string
  score: number
  visibility: RagVisibility
  urlPath: string
}

export interface RagTestSearchResult {
  role: Role
  query: string
  degraded: boolean
  degradedReason: string | null
  message: string | null
  hits: RagTestSearchHit[]
}

/* ============ AI 助手与后台 AI 治理（v13.0 阶段三，与后端 modules/ai 逐字对齐） ============ */

export type AiModelMode = 'general' | 'personal'

export interface AiProviderPreset {
  id: string
  label: string
  baseUrl: string
  defaultModel: string
}

export interface AiCitation {
  index: number
  sourceType: string
  sourceId: string
  title: string
  slug: string
  urlPath: string
  excerpt: string
}

export interface AiUsage {
  promptTokens: number
  completionTokens: number
  totalTokens: number
}

export interface AiQuotaSnapshot {
  role: Role
  preferredMode: AiModelMode
  personalConfigured: boolean
  personalEnabled: boolean
  personalModel: string | null
  generalConfigured: boolean
  generalModel: string | null
  /** 站点通用模型今日已用次数（仅 modelMode = 'general'） */
  dailyCallUsed: number
  dailyCallLimit: number
  /** 站点通用模型今日已用 Token（仅 modelMode = 'general'） */
  dailyTokenUsed: number
  dailyTokenLimit: number
  globalCircuitOpen: boolean
  globalCallUsed: number
  globalCallLimit: number
  globalTokenUsed: number
  globalTokenLimit: number
  /** 个人 BYOK 今日已用次数与防滥用上限（独立于通用额度，仅 modelMode = 'personal'） */
  personalDailyCallUsed: number
  personalDailyCallLimit: number
  /** 个人 BYOK 今日已用 Token（仅 modelMode = 'personal'） */
  personalDailyTokenUsed: number
}

export interface AiChatResult {
  conversationId: string
  messageId: string
  reply: string
  citations: AiCitation[]
  model: string
  modelMode: AiModelMode
  usage: AiUsage
  degradedRag: boolean
  degradedRagMessage: string | null
}

export interface AiConversationSummary {
  id: string
  title: string
  modelMode: AiModelMode
  sourceContextType: string | null
  sourceContextId: string | null
  messageCount: number
  createdAt: string
  updatedAt: string
}

export interface AiMessageItem {
  id: string
  role: 'user' | 'assistant'
  content: string
  citations: AiCitation[]
  model: string | null
  modelMode: AiModelMode | null
  totalTokens: number
  createdAt: string
}

export interface AiConversationDetail extends AiConversationSummary {
  messages: AiMessageItem[]
}

export interface AiUserConfig {
  mode: AiModelMode
  enabled: boolean
  configured: boolean
  apiKeyMasked: string | null
  provider: string
  baseUrl: string
  model: string
  temperature: number
  maxTokens: number
  presets: AiProviderPreset[]
  updatedAt: string | null
}

export interface UpdateAiConfigRequest {
  mode?: AiModelMode
  enabled?: boolean
  provider?: string
  baseUrl?: string
  apiKey?: string
  clearApiKey?: boolean
  model?: string
  temperature?: number
  maxTokens?: number
}

export interface TestAiConfigRequest {
  provider?: string
  baseUrl?: string
  apiKey?: string
  model: string
}

export interface TestAiConfigResult {
  ok: boolean
  model: string
  latencyMs: number
  replyPreview: string
}

export interface AiUsageDailyPoint {
  date: string
  calls: number
  tokens: number
  generalCalls: number
  generalTokens: number
  personalCalls: number
  personalTokens: number
}

export interface AiUsageView {
  days: number
  totalCalls: number
  totalTokens: number
  generalCalls: number
  generalTokens: number
  personalCalls: number
  personalTokens: number
  byDay: AiUsageDailyPoint[]
}

export type ConfigurableAiRole = 'MEMBER' | 'ALUMNI' | 'WHEEL' | 'ADMIN'
export type QuotaScopeKey = ConfigurableAiRole | 'GLOBAL'

export interface QuotaLimitRule {
  dailyCallLimit: number
  dailyTokenLimit: number
}

export interface AdminAiQuotas {
  roles: Record<QuotaScopeKey, QuotaLimitRule>
  usedTodayByRole: Record<ConfigurableAiRole, { calls: number; tokens: number }>
  globalToday: { calls: number; tokens: number; circuitOpen: boolean }
  visitorDisabled: true
}

export interface UpdateAdminAiQuotasRequest {
  roles?: Array<{ role: ConfigurableAiRole; dailyCallLimit: number; dailyTokenLimit: number }>
  globalDailyCallLimit?: number
  globalDailyTokenLimit?: number
}

export interface AdminAiStats {
  generalConfigured: boolean
  generalModel: string | null
  /** 仅由站点通用模型触发，个人 BYOK 绝不影响 */
  globalCircuitOpen: boolean
  /** 站点通用模型今日汇总（不含个人 BYOK） */
  generalToday: {
    calls: number
    tokens: number
    circuitOpen: boolean
  }
  /** 个人 BYOK 今日汇总（独立监控，不计入通用配额与熔断） */
  personalToday: {
    calls: number
    tokens: number
  }
  today: {
    calls: number
    tokens: number
    generalCalls: number
    generalTokens: number
    personalCalls: number
    personalTokens: number
    generalRatio: number
    personalRatio: number
  }
  /** 仅统计站点通用模型（modelMode = 'general'） */
  byRole: Record<ConfigurableAiRole, { calls: number; tokens: number }>
  last7Days: Array<{
    date: string
    calls: number
    tokens: number
    generalCalls: number
    generalTokens: number
    personalCalls: number
    personalTokens: number
  }>
  activePersonalConfigs: number
  visitorDisabled: true
}
