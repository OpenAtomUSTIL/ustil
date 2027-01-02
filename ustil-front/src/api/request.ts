/* ============================================================
   全站唯一请求出口
   - 组件 / store 禁止直接 fetch / axios / XMLHttpRequest，一律调用本文件
   - baseURL = import.meta.env.VITE_API_BASE_URL + '/api/v1'
   - 鉴权走 httpOnly cookie（credentials: 'include'），禁读写 token
   - 非 2xx 解析统一错误体并抛出 ApiError；401 统一续期，失效后重新登录
   - pageSize > 100 本地拦截（与后端约定一致）
   - 错误类与错误判定见 ./error
   ============================================================ */

import type {
  UserProfile,
  ActivityView,
  AdminAiQuotas,
  AdminAiStats,
  AdminStats,
  AdminUser,
  AiChatResult,
  AiCitation,
  AiConversationDetail,
  AiConversationSummary,
  AiMessageItem,
  AiModelMode,
  AiQuotaSnapshot,
  AiUsage,
  AiUsageView,
  AiUserConfig,
  AnnouncementCreateRequest,
  AnnouncementItem,
  AnnouncementUpdateRequest,
  ApiRegistryItem,
  ArticleDetail,
  ArticleListItem,
  ArticleWriteRequest,
  AssignmentItem,
  AssignmentWriteRequest,
  AuditLogItem,
  BanResult,
  CaptchaResponse,
  CommentItem,
  CreateIssueRequest,
  CreateReplyRequest,
  EmailCodeRequest,
  FileItem,
  FileKind,
  FollowUserItem,
  ForgotPasswordRequest,
  GenerateInviteCodesRequest,
  InviteCode,
  IssueDetail,
  IssueListItem,
  IssueStatus,
  LoginLogItem,
  LoginRequest,
  MySubmissionItem,
  NotificationItem,
  NotificationPrefs,
  OnlineUsersResult,
  Page,
  PageQuery,
  PasswordChangeRequest,
  ProfileReplyItem,
  RedeemInviteCodeRequest,
  RegisterRequest,
  RequestLogItem,
  ResetPasswordRequest,
  RagRebuildResult,
  RagSourceType,
  RagStatusView,
  RagSyncRecordItem,
  RagSyncStatus,
  RagTestSearchResult,
  ResourceCategory,
  ResourceItem,
  ResourceReviewRequest,
  ResourceSort,
  ResourceWriteRequest,
  Role,
  SubmissionView,
  TagItem,
  TestAiConfigRequest,
  TestAiConfigResult,
  TrashItem,
  TrashType,
  UnsubscribeRequest,
  UpdateAdminAiQuotasRequest,
  UpdateAiConfigRequest,
  UpdateIdentifierRequest,
  UpdateIssueStatusRequest,
  UpdateProfilePageRequest,
  UpdateProfileRequest,
  UpdateUserRoleRequest,
  UserPublic,
  UserSelf,
} from './types'
import { ApiError, isUnauthorized, localError, triggerUnauthorized, triggerSessionRestored, type ErrorBody } from './error'

const API_BASE = `${(import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '')}/api/v1`
const PAGE_SIZE_MAX = 100

/* ============ 基础请求 ============ */

export type QueryValue = string | number | boolean | undefined | null
export type QueryParams = Record<string, QueryValue>

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE'
  query?: QueryParams
  body?: unknown
  /** 登录/注册/探测登录态等场景收到 401 不触发跳登录 */
  skipAuthHandler?: boolean
  /** 登录、注册、登出不自动续期，避免旧会话干扰身份切换。 */
  retryAuth?: boolean
}

function buildUrl(path: string, query?: QueryParams): string {
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') continue
    qs.set(key, String(value))
  }
  const suffix = qs.toString()
  return `${API_BASE}${path}${suffix ? `?${suffix}` : ''}`
}

function assertPageSize(query: QueryParams | undefined, path: string): void {
  const raw = query?.pageSize
  if (raw === undefined || raw === null) return
  const pageSize = Number(raw)
  if (Number.isFinite(pageSize) && pageSize > PAGE_SIZE_MAX) {
    throw localError(400, `pageSize 不能超过 ${PAGE_SIZE_MAX}`, path)
  }
}

async function handleResponse<T>(res: Response, path: string): Promise<T> {
  if (!res.ok) {
    let body: ErrorBody | null = null
    try {
      body = (await res.json()) as ErrorBody
    } catch {
      /* 非 JSON 错误体时使用 HTTP 状态兜底 */
    }
    throw body ? new ApiError(body) : localError(res.status, `请求失败（HTTP ${res.status}）`, path)
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  try {
    return (text ? JSON.parse(text) : undefined) as T
  } catch {
    throw localError(502, '服务器返回了无效的数据', path)
  }
}

let refreshPromise: Promise<UserSelf> | null = null
let sessionGeneration = 0

async function refreshSession(): Promise<UserSelf> {
  if (!refreshPromise) {
    const recover = async (): Promise<UserSelf> => {
      // 同源多个标签页共用 cookie。拿到锁后先探测，避免再次消费已轮换的 refresh。
      const current = await fetch(buildUrl('/auth/me'), { credentials: 'include' })
      let user: UserSelf
      if (current.status === 401) {
        const refreshed = await fetch(buildUrl('/auth/refresh'), {
          method: 'POST', credentials: 'include',
        })
        await handleResponse(refreshed, '/auth/refresh')
        const me = await fetch(buildUrl('/auth/me'), { credentials: 'include' })
        user = await handleResponse<UserSelf>(me, '/auth/me')
      } else {
        user = await handleResponse<UserSelf>(current, '/auth/me')
      }
      sessionGeneration += 1
      triggerSessionRestored(user)
      return user
    }
    const pending: Promise<UserSelf> = (async () => {
      if (typeof navigator !== 'undefined' && navigator.locks) {
        return await navigator.locks.request('ustil-auth-refresh', recover)
      }
      return recover()
    })()
    refreshPromise = pending.finally(() => { refreshPromise = null })
  }
  return refreshPromise
}

async function withSessionResponse(
  path: string,
  send: () => Promise<Response>,
  skipAuthHandler: boolean,
  retryAuth = true,
): Promise<Response> {
  const generation = sessionGeneration
  let res = await send()
  if (res.status === 401 && retryAuth) {
    try {
      // 如果另一个请求已经刷新完成，只重发当前请求，不重复轮换 token。
      if (generation === sessionGeneration) await refreshSession()
    } catch (error) {
      if (isUnauthorized(error) && !skipAuthHandler) triggerUnauthorized()
      throw error
    }
    res = await send()
  }
  if (res.status === 401 && !skipAuthHandler) triggerUnauthorized()
  if (!res.ok) await handleResponse<never>(res, path)
  return res
}

async function withSession<T>(
  path: string,
  send: () => Promise<Response>,
  skipAuthHandler: boolean,
  retryAuth = true,
): Promise<T> {
  return handleResponse<T>(await withSessionResponse(path, send, skipAuthHandler, retryAuth), path)
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', query, body, skipAuthHandler = false, retryAuth = true } = options
  assertPageSize(query, path)
  const headers: Record<string, string> = {}
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  return withSession<T>(path, () => fetch(buildUrl(path, query), {
    method, credentials: 'include', headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }), skipAuthHandler, retryAuth)
}

export interface SseEvent {
  event: string
  data: string
}

/** 解析 SSE 文本块为结构化事件列表（纯函数，便于单测） */
export function parseSseChunk(raw: string): { events: SseEvent[]; rest: string } {
  const normalized = raw.replace(/\r\n/g, '\n')
  const blocks = normalized.split('\n\n')
  const rest = blocks.pop() ?? ''
  const events: SseEvent[] = []
  for (const block of blocks) {
    const lines = block.split('\n')
    let event = 'message'
    const dataLines: string[] = []
    for (const line of lines) {
      if (line.startsWith('event:')) {
        event = line.slice(6).trim()
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart())
      }
    }
    if (dataLines.length > 0) {
      events.push({ event, data: dataLines.join('\n') })
    }
  }
  return { events, rest }
}

export interface StreamPostHandlers {
  onEvent: (event: string, data: string) => void
  signal?: AbortSignal
}

/** SSE 流式 POST 统一封装（复用 credentials: 'include'、401 续期与 ApiError 解析，严禁组件裸 fetch） */
export async function streamPost(
  path: string,
  body: unknown,
  handlers: StreamPostHandlers,
): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  const res = await withSessionResponse(
    path,
    () =>
      fetch(buildUrl(path), {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(body),
        signal: handlers.signal,
      }),
    false,
    true,
  )
  if (!res.body) {
    throw localError(502, '服务器未返回流式响应', path)
  }
  const reader = res.body.getReader()
  const decoder = new TextDecoder('utf-8')
  let buffer = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const parsed = parseSseChunk(buffer)
    buffer = parsed.rest
    for (const item of parsed.events) {
      handlers.onEvent(item.event, item.data)
    }
  }
  const flushed = parseSseChunk(`${buffer}\n\n`)
  for (const item of flushed.events) {
    handlers.onEvent(item.event, item.data)
  }
}

/** multipart 与普通请求共用续期和错误解析，401 时最多重发一次。 */
function upload<T>(
  path: string,
  form: FormData,
  onProgress?: (percent: number) => void,
  skipAuthHandler = false,
): Promise<T> {
  const send = (): Promise<Response> => new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', buildUrl(path))
    xhr.withCredentials = true
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100))
    }
    xhr.onload = () => {
      if (xhr.status === 0) {
        reject(localError(0, '网络异常，上传失败', path))
        return
      }
      resolve(new Response(xhr.status === 204 ? null : xhr.responseText, {
        status: xhr.status,
        headers: { 'Content-Type': xhr.getResponseHeader('Content-Type') ?? 'application/json' },
      }))
    }
    xhr.onerror = () => reject(localError(0, '网络异常，上传失败', path))
    xhr.onabort = () => reject(localError(0, '上传已取消', path))
    xhr.send(form)
  })
  return withSession<T>(path, send, skipAuthHandler)
}

/* ============ 接口封装（与后端契约逐字对齐） ============ */

export const authApi = {
  /** 拉取验证码图片（data URI）；未登录可调，不触发 401 跳转。theme 透传 query，仅 'dark' 出深色调色板，缺省浅色 */
  getCaptcha: (theme?: 'light' | 'dark') =>
    request<CaptchaResponse>('/auth/captcha', { query: { theme }, skipAuthHandler: true, retryAuth: false }),
  /** 拉取邮件验证码（发往该邮箱，10 分钟有效）；图形验证码一次性消费，成功/失败后均需刷新 */
  emailCode: (payload: EmailCodeRequest) =>
    request<void>('/auth/email-code', { method: 'POST', body: payload, skipAuthHandler: true, retryAuth: false }),
  /** 注册并种下 httpOnly cookie（identifier 仅邮箱，携带发往该邮箱的 emailCode） */
  register: (payload: RegisterRequest) =>
    request<UserSelf>('/auth/register', { method: 'POST', body: payload, skipAuthHandler: true, retryAuth: false }),
  login: (payload: LoginRequest) =>
    request<UserSelf>('/auth/login', { method: 'POST', body: payload, skipAuthHandler: true, retryAuth: false }),
  refresh: () => refreshSession(),
  logout: () => request<void>('/auth/logout', { method: 'POST', skipAuthHandler: true, retryAuth: false }),
  changePassword: (payload: PasswordChangeRequest) =>
    request<void>('/auth/password', { method: 'POST', body: payload }),
  /** 忘记密码：无论账号是否存在均 204（防枚举），前端不得据此提示「账号不存在」 */
  forgotPassword: (payload: ForgotPasswordRequest) =>
    request<void>('/auth/password/forgot', { method: 'POST', body: payload, skipAuthHandler: true, retryAuth: false }),
  /** 重置密码（token 来自邮件链接），失败 400「链接无效或已过期」 */
  resetPassword: (payload: ResetPasswordRequest) =>
    request<void>('/auth/password/reset', { method: 'POST', body: payload, skipAuthHandler: true, retryAuth: false }),
  /** 退订（token 来自邮件链接），失败 400「链接无效或已过期」 */
  unsubscribe: (payload: UnsubscribeRequest) =>
    request<void>('/auth/unsubscribe', { method: 'POST', body: payload, skipAuthHandler: true, retryAuth: false }),
  /** 恢复登录态的唯一来源；未登录返回 401，不触发跳转 */
  me: () => request<UserSelf>('/auth/me', { skipAuthHandler: true }),
  /** 持码转正：VISITOR 提交邀请码升级为 MEMBER，换发双 token */
  redeemInviteCode: (payload: RedeemInviteCodeRequest) =>
    request<UserSelf>('/auth/invite-code', { method: 'POST', body: payload }),
}

export const usersApi = {
  /** id 或 username 寻址（URL 不暴露裸 id，旧 id 链接兼容） */
  getUser: (idOrUsername: string) => request<UserPublic>(`/users/${idOrUsername}`),
  /** 个人主页（含统计/标签/置顶/关注态） */
  getProfile: (idOrUsername: string) => request<UserProfile>(`/users/${idOrUsername}/profile`),
  /** 更新个人主页（bio/公司/所在地/链接/社交/README/置顶） */
  updateProfilePage: (payload: UpdateProfilePageRequest) =>
    request<void>('/users/me/profile-page', { method: 'PUT', body: payload }),
  /** 改主页用户名（handle） */
  updateUsername: (payload: { username: string }) =>
    request<UserSelf>('/users/me/username', { method: 'PUT', body: payload }),
  /** 活跃热力图 */
  getActivity: (idOrUsername: string) => request<ActivityView>(`/users/${idOrUsername}/activity`),
  /** 个人主页 · 回复 Tab */
  getReplies: (idOrUsername: string, query: PageQuery) =>
    request<Page<ProfileReplyItem>>(`/users/${idOrUsername}/replies`, { query }),
  /** 关注（幂等） */
  follow: (idOrUsername: string) =>
    request<{ following: boolean }>(`/users/${idOrUsername}/follow`, { method: 'POST' }),
  /** 取关（幂等） */
  unfollow: (idOrUsername: string) =>
    request<{ following: boolean }>(`/users/${idOrUsername}/follow`, { method: 'DELETE' }),
  /** 粉丝列表 */
  getFollowers: (idOrUsername: string, query: PageQuery) =>
    request<Page<FollowUserItem>>(`/users/${idOrUsername}/followers`, { query }),
  /** 关注列表 */
  getFollowing: (idOrUsername: string, query: PageQuery) =>
    request<Page<FollowUserItem>>(`/users/${idOrUsername}/following`, { query }),
  /** 人员搜索：昵称/用户名模糊匹配（keyword 必填，trim 后非空、≤100），排除封禁 */
  search: (query: PageQuery & { keyword: string }) =>
    request<Page<FollowUserItem>>('/users', { query }),
  updateMe: (payload: UpdateProfileRequest) =>
    request<UserSelf>('/users/me', { method: 'PATCH', body: payload }),
  /** 换绑邮箱/手机号（type='email' 时 body 必带发往新邮箱的 emailCode） */
  updateIdentifier: (payload: UpdateIdentifierRequest) =>
    request<UserSelf>('/users/me/identifier', { method: 'PUT', body: payload }),
  /** 通知偏好 */
  getNotificationPrefs: () => request<NotificationPrefs>('/users/me/notification-prefs'),
  updateNotificationPrefs: (payload: NotificationPrefs) =>
    request<NotificationPrefs>('/users/me/notification-prefs', { method: 'PUT', body: payload }),
  /** 上传头像：png / jpg / jpeg，≤10MB（前端预检见 utils/upload.ts，后端仍会拒） */
  uploadAvatar: (file: File, onProgress?: (percent: number) => void) => {
    const form = new FormData()
    form.append('file', file)
    return upload<UserSelf>('/users/me/avatar', form, onProgress)
  },
  ban: (id: string) => request<BanResult>(`/users/${id}/ban`, { method: 'POST' }),
  unban: (id: string) => request<BanResult>(`/users/${id}/unban`, { method: 'POST' }),
  /** 个人 AI 助手配置与用量（MEMBER+，VISITOR 403） */
  getAiConfig: () => request<AiUserConfig>('/users/me/ai-config'),
  updateAiConfig: (payload: UpdateAiConfigRequest) =>
    request<AiUserConfig>('/users/me/ai-config', { method: 'PUT', body: payload }),
  testAiConfig: (payload: TestAiConfigRequest) =>
    request<TestAiConfigResult>('/users/me/ai-config/test', { method: 'POST', body: payload }),
  getAiUsage: (days = 30) => request<AiUsageView>('/users/me/ai-usage', { query: { days } }),
  clearAiUsage: () => request<{ deletedConversations: number }>('/users/me/ai-usage', { method: 'DELETE' }),
}

export const articlesApi = {
  /** authorId 可选：按作者过滤（「我的文章」）；tag 可选：按标签过滤 */
  list: (query: PageQuery & { keyword?: string; authorId?: string; tag?: string }) =>
    request<Page<ArticleListItem>>('/articles', { query }),
  get: (id: string) => request<ArticleDetail>(`/articles/${id}`),
  create: (payload: ArticleWriteRequest) =>
    request<void>('/articles', { method: 'POST', body: payload }),
  update: (id: string, payload: ArticleWriteRequest) =>
    request<void>(`/articles/${id}`, { method: 'PATCH', body: payload }),
  remove: (id: string) => request<void>(`/articles/${id}`, { method: 'DELETE' }),
  /** 审核队列（WHEEL/ADMIN） */
  listPending: (query: PageQuery) =>
    request<Page<ArticleListItem>>('/articles/pending', { query }),
  /** 审核操作：approve/reject/hide/unhide */
  review: (id: string, payload: { action: 'approve' | 'reject' | 'hide' | 'unhide'; note?: string }) =>
    request<ArticleDetail>(`/articles/${id}/review`, { method: 'POST', body: payload }),
}

export const assignmentsApi = {
  downloadAttachment: async (id: string): Promise<{ blob: Blob; contentDisposition: string | null }> => {
    const path = `/assignments/files/${encodeURIComponent(id)}`
    const res = await withSessionResponse(path, () => fetch(buildUrl(path), {
      credentials: 'include',
    }), false)
    return {
      blob: await res.blob(),
      contentDisposition: res.headers.get('Content-Disposition'),
    }
  },
  /** keyword 可选：按标题/描述模糊搜索 */
  list: (query: PageQuery & { keyword?: string }) => request<Page<AssignmentItem>>('/assignments', { query }),
  get: (id: string) => request<AssignmentItem>(`/assignments/${id}`),
  create: (payload: AssignmentWriteRequest) =>
    request<void>('/assignments', { method: 'POST', body: payload }),
  update: (id: string, payload: AssignmentWriteRequest) =>
    request<void>(`/assignments/${id}`, { method: 'PATCH', body: payload }),
  /** 软删除作业（WHEEL/ADMIN）：移入后台回收站，不连带删提交 */
  remove: (id: string) => request<void>(`/assignments/${id}`, { method: 'DELETE' }),
  /** 提交作业：file 必填、note 选填；是否可提交以接口 canSubmit 为准 */
  submit: (
    id: string,
    file: File,
    note: string | undefined,
    onProgress?: (percent: number) => void,
  ) => {
    const form = new FormData()
    form.append('file', file)
    if (note) form.append('note', note)
    return upload<SubmissionView>(`/assignments/${id}/submissions`, form, onProgress)
  },
  submissions: (id: string, query: PageQuery) =>
    request<Page<SubmissionView>>(`/assignments/${id}/submissions`, { query }),
  /** 我的作业提交（updatedAt 倒序），VISITOR 403 */
  mySubmissions: (query: PageQuery) =>
    request<Page<MySubmissionItem>>('/assignments/submissions/mine', { query }),
}

export const issuesApi = {
  /** tag 可选：按标签过滤；authorId 可选：按作者过滤（个人主页讨论 Tab） */
  list: (query: PageQuery & { status?: IssueStatus; keyword?: string; tag?: string; authorId?: string }) =>
    request<Page<IssueListItem>>('/issues', { query }),
  get: (id: string) => request<IssueDetail>(`/issues/${id}`),
  create: (payload: CreateIssueRequest) => request<void>('/issues', { method: 'POST', body: payload }),
  reply: (id: string, payload: CreateReplyRequest) =>
    request<void>(`/issues/${id}/replies`, { method: 'POST', body: payload }),
  updateStatus: (id: string, payload: UpdateIssueStatusRequest) =>
    request<void>(`/issues/${id}/status`, { method: 'PATCH', body: payload }),
  /** 软删除讨论（WHEEL/ADMIN）：移入后台回收站，回复随讨论一并隐藏 */
  remove: (id: string) => request<void>(`/issues/${id}`, { method: 'DELETE' }),
}

export const adminApi = {
  stats: () => request<AdminStats>('/admin/stats'),
  generateInviteCodes: (payload: GenerateInviteCodesRequest) =>
    request<{ items: InviteCode[] }>('/admin/invite-codes', { method: 'POST', body: payload }),
  listInviteCodes: (query: PageQuery & { status?: string }) =>
    request<Page<InviteCode>>('/admin/invite-codes', { query }),
  revokeInviteCode: (id: string) =>
    request<void>(`/admin/invite-codes/${id}/revoke`, { method: 'POST' }),
  listUsers: (query: PageQuery & { keyword?: string; role?: string; status?: string }) =>
    request<Page<AdminUser>>('/admin/users', { query }),
  updateUserRole: (id: string, payload: UpdateUserRoleRequest) =>
    request<AdminUser>(`/admin/users/${id}/role`, { method: 'PATCH', body: payload }),
  promoteUser: (id: string) => request<AdminUser>(`/admin/users/${id}/promote`, { method: 'POST' }),
  deleteUser: (id: string) => request<void>(`/admin/users/${id}`, { method: 'DELETE' }),
  /** 接口请求日志（createdAt desc） */
  listRequestLogs: (query: PageQuery & { userId?: string; method?: string }) =>
    request<Page<RequestLogItem>>('/admin/request-logs', { query }),
  /** 操作审计日志（createdAt desc） */
  listAuditLogs: (query: PageQuery & { action?: string; targetType?: string; actorId?: string }) =>
    request<Page<AuditLogItem>>('/admin/audit-logs', { query }),
  /** 登录日志（success 可选 true/false 过滤） */
  listLoginLogs: (query: PageQuery & { email?: string; success?: boolean }) =>
    request<Page<LoginLogItem>>('/admin/login-logs', { query }),
  /** 在线用户（minutes 1-1440，最近活跃窗口） */
  getOnlineUsers: (minutes: number) =>
    request<OnlineUsersResult>('/admin/online-users', { query: { minutes } }),
  /** 文件列表（kind 过滤 ATTACHMENT/AVATAR + keyword） */
  listFiles: (query: PageQuery & { kind?: FileKind; keyword?: string }) =>
    request<Page<FileItem>>('/admin/files', { query }),
  /** 删除孤儿文件（referenced=true 时后端 409「文件使用中，不可删除」） */
  deleteFile: (id: string) => request<void>(`/admin/files/${id}`, { method: 'DELETE' }),
  /** 评论列表（含已软删除） */
  listComments: (query: PageQuery & { keyword?: string }) =>
    request<Page<CommentItem>>('/admin/comments', { query }),
  /** 软删除评论（移入回收站） */
  deleteComment: (id: string) => request<void>(`/admin/comments/${id}`, { method: 'DELETE' }),
  /** 回收站（type 过滤，deletedAt desc） */
  listTrash: (query: PageQuery & { type?: TrashType }) =>
    request<Page<TrashItem>>('/admin/trash', { query }),
  /** 从回收站恢复 */
  restoreTrash: (type: TrashType, id: string) =>
    request<void>(`/admin/trash/${type}/${id}/restore`, { method: 'POST' }),
  /** 全站接口 + 权限总览 */
  apiRegistry: () => request<ApiRegistryItem[]>('/admin/api-registry'),
  /** 文章审核队列 */
  listPendingArticles: (query: PageQuery) =>
    request<Page<ArticleListItem>>('/articles/pending', { query }),
  /** 审核文章 */
  reviewArticle: (id: string, payload: { action: 'approve' | 'reject' | 'hide' | 'unhide'; note?: string }) =>
    request<ArticleDetail>(`/articles/${id}/review`, { method: 'POST', body: payload }),
  /** RAG 知识库状态与健康探测 */
  ragStatus: () => request<RagStatusView>('/admin/rag/status'),
  /** RAG 同步明细分页 */
  ragRecords: (query: PageQuery & { sourceType?: RagSourceType; syncStatus?: RagSyncStatus; keyword?: string }) =>
    request<Page<RagSyncRecordItem>>('/admin/rag/records', { query }),
  /** 单条同步记录重试 */
  retryRagRecord: (id: string) =>
    request<RagSyncRecordItem>(`/admin/rag/records/${id}/retry`, { method: 'POST' }),
  /** 全量或按类型触发 RAG 重建 */
  rebuildRag: (payload: { sourceType?: RagSourceType } = {}) =>
    request<RagRebuildResult>('/admin/rag/rebuild', { method: 'POST', body: payload }),
  /** 管理员检索测试器（可模拟指定角色验证 RBAC 隔离） */
  testRagSearch: (payload: { query: string; role: Role; topK?: number; sourceTypes?: RagSourceType[] }) =>
    request<RagTestSearchResult>('/admin/rag/test-search', { method: 'POST', body: payload }),
  /** 后台 AI 治理：查看与调整每日配额及全站熔断阈值 */
  aiQuotas: () => request<AdminAiQuotas>('/admin/ai/quotas'),
  updateAiQuotas: (payload: UpdateAdminAiQuotasRequest) =>
    request<AdminAiQuotas>('/admin/ai/quotas', { method: 'PUT', body: payload }),
  aiStats: () => request<AdminAiStats>('/admin/ai/stats'),
}

/** 文件内容预览地址（同源 <img> 直接加载，带 cookie，不经 JS 读写）
    走管理端统一出口 /admin/files/:id/content；附件仍受作业归属权限约束。 */
export function fileContentUrl(id: string): string {
  return `${API_BASE}/admin/files/${encodeURIComponent(id)}/content`
}

export const announcementsApi = {
  list: (query: PageQuery & { keyword?: string }) =>
    request<Page<AnnouncementItem>>('/announcements', { query }),
  get: (id: string) => request<AnnouncementItem>(`/announcements/${id}`),
  create: (payload: AnnouncementCreateRequest) =>
    request<void>('/announcements', { method: 'POST', body: payload }),
  update: (id: string, payload: AnnouncementUpdateRequest) =>
    request<void>(`/announcements/${id}`, { method: 'PATCH', body: payload }),
  remove: (id: string) => request<void>(`/announcements/${id}`, { method: 'DELETE' }),
}

export const notificationsApi = {
  list: (query: PageQuery & { unreadOnly?: boolean }) =>
    request<Page<NotificationItem>>('/notifications', { query }),
  unreadCount: () => request<{ count: number }>('/notifications/unread-count'),
  markRead: (id: string) => request<void>(`/notifications/${id}/read`, { method: 'PATCH' }),
  readAll: () => request<void>('/notifications/read-all', { method: 'POST' }),
}

function buildResourcePayload(
  payload: ResourceWriteRequest,
): { isMultipart: true; form: FormData } | { isMultipart: false; body: Record<string, unknown> } {
  const { file, ...rest } = payload
  if (file) {
    const form = new FormData()
    form.append('title', rest.title)
    form.append('category', rest.category)
    if (rest.description !== undefined) form.append('description', rest.description)
    if (rest.url !== undefined) form.append('url', rest.url)
    if (rest.tags !== undefined) form.append('tags', JSON.stringify(rest.tags))
    if (rest.pinned !== undefined) form.append('pinned', String(rest.pinned))
    if (rest.removeAttachment !== undefined) form.append('removeAttachment', String(rest.removeAttachment))
    form.append('file', file)
    return { isMultipart: true, form }
  }
  return { isMultipart: false, body: rest }
}

export const resourcesApi = {
  /** creatorId 可选：按创建者过滤（个人主页资源 Tab）；sort 可选 latest | oldest | title */
  list: (
    query: PageQuery & {
      category?: ResourceCategory | ''
      keyword?: string
      tag?: string
      creatorId?: string
      sort?: ResourceSort
    },
  ) => request<Page<ResourceItem>>('/resources', { query }),
  /** 9 个分类实时已发布计数 */
  getCategoryCounts: () => request<Record<ResourceCategory, number>>('/resources/categories'),
  get: (idOrSlug: string) => request<ResourceItem>(`/resources/${encodeURIComponent(idOrSlug)}`),
  /** 我的资料投稿列表（MEMBER+ 可见本人全部状态） */
  listMine: (query: PageQuery = {}) => request<Page<ResourceItem>>('/resources/mine', { query }),
  /** 待审资料投稿队列（WHEEL / ADMIN） */
  listPending: (query: PageQuery = {}) => request<Page<ResourceItem>>('/resources/pending', { query }),
  create: (payload: ResourceWriteRequest, onProgress?: (percent: number) => void) => {
    const built = buildResourcePayload(payload)
    if (built.isMultipart) {
      return upload<ResourceItem>('/resources', built.form, onProgress)
    }
    return request<ResourceItem>('/resources', { method: 'POST', body: built.body })
  },
  update: (id: string, payload: ResourceWriteRequest, onProgress?: (percent: number) => void) => {
    const built = buildResourcePayload(payload)
    if (built.isMultipart) {
      return upload<ResourceItem>(`/resources/${encodeURIComponent(id)}`, built.form, onProgress)
    }
    return request<ResourceItem>(`/resources/${encodeURIComponent(id)}`, { method: 'PATCH', body: built.body })
  },
  /** 置顶 / 取消置顶（WHEEL / ADMIN） */
  setPinned: (id: string, pinned: boolean) =>
    request<ResourceItem>(`/resources/${encodeURIComponent(id)}/pin`, { method: 'POST', body: { pinned } }),
  /** 审核资料投稿（WHEEL / ADMIN） */
  review: (id: string, payload: ResourceReviewRequest) =>
    request<ResourceItem>(`/resources/${encodeURIComponent(id)}/review`, { method: 'POST', body: payload }),
  remove: (id: string) => request<void>(`/resources/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}

export const tagsApi = {
  list: () => request<TagItem[]>('/tags'),
}

/* ============ AI 助手接口（MEMBER+，VISITOR 403） ============ */

export interface AiChatStreamPayload {
  conversationId?: string
  message: string
  useRag?: boolean
  modelMode?: AiModelMode
  sourceContext?: {
    type: 'ARTICLE' | 'ISSUE' | 'ASSIGNMENT' | 'ANNOUNCEMENT' | 'RESOURCE'
    id: string
  }
}

export const aiApi = {
  quota: () => request<AiQuotaSnapshot>('/ai/quota'),
  chat: (payload: AiChatStreamPayload) =>
    request<AiChatResult>('/ai/chat', { method: 'POST', body: { ...payload, stream: false } }),
  streamChat: (
    payload: AiChatStreamPayload,
    handlers: {
      onMeta?: (data: {
        conversationId: string
        citations: AiCitation[]
        model: string
        modelMode: AiModelMode
        degradedRag: boolean
        degradedRagMessage: string | null
      }) => void
      onDelta?: (text: string) => void
      onDone?: (data: {
        conversationId: string
        messageId: string
        model: string
        modelMode: AiModelMode
        usage: AiUsage
      }) => void
      onError?: (message: string) => void
      signal?: AbortSignal
    },
  ) =>
    streamPost(
      '/ai/chat',
      { ...payload, stream: true },
      {
        signal: handlers.signal,
        onEvent: (event, raw) => {
          try {
            const parsed = JSON.parse(raw) as unknown
            if (event === 'meta') handlers.onMeta?.(parsed as Parameters<NonNullable<typeof handlers.onMeta>>[0])
            else if (event === 'delta') handlers.onDelta?.(String((parsed as { text?: string }).text ?? ''))
            else if (event === 'done') handlers.onDone?.(parsed as Parameters<NonNullable<typeof handlers.onDone>>[0])
            else if (event === 'error') handlers.onError?.(String((parsed as { message?: string }).message ?? '对话生成失败'))
          } catch {
            // 忽略畸形帧
          }
        },
      },
    ),
  conversations: (query: PageQuery = {}) =>
    request<Page<AiConversationSummary>>('/ai/conversations', { query }),
  getConversation: (id: string) => request<AiConversationDetail>(`/ai/conversations/${id}`),
  deleteConversation: (id: string) => request<void>(`/ai/conversations/${id}`, { method: 'DELETE' }),
  clearConversations: () => request<{ deletedConversations: number }>('/ai/conversations', { method: 'DELETE' }),
}

export type { AiMessageItem }

/* 文件下载/预览直接使用 AttachmentView.url（GET /assignments/files/:attachmentId，同源带 cookie），不经 JS 读写 */
