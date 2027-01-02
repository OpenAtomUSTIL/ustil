/* 管理后台导航结构定义（5 大业务域分组，供 AdminHeader / AdminLayout 共享） */

export interface AdminNavItem {
  routeName: string
  label: string
  icon: string
  group: string
  keywords: string[]
}

export interface AdminNavGroup {
  id: string
  label: string
  items: AdminNavItem[]
}

export const ADMIN_NAV_GROUPS: AdminNavGroup[] = [
  {
    id: 'overview',
    label: '概览',
    items: [
      { routeName: 'admin-dashboard', label: '工作台', icon: '◱', group: '概览', keywords: ['概览', '工作台', '首页', '统计'] },
    ],
  },
  {
    id: 'members',
    label: '成员与权限',
    items: [
      { routeName: 'admin-users', label: '用户管理', icon: '◉', group: '成员与权限', keywords: ['成员', '用户', '角色', '封禁', '剔除'] },
      { routeName: 'admin-invite-codes', label: '邀请码', icon: '✦', group: '成员与权限', keywords: ['邀请', '转正', '注册码'] },
    ],
  },
  {
    id: 'content',
    label: '内容治理',
    items: [
      { routeName: 'admin-article-review', label: '文章审核', icon: '✔', group: '内容治理', keywords: ['文章', '审核', '待审'] },
      { routeName: 'admin-announcements', label: '公告管理', icon: '✉', group: '内容治理', keywords: ['公告', '置顶'] },
      { routeName: 'admin-resources', label: '资源管理', icon: '❖', group: '内容治理', keywords: ['资料', '资源', '链接'] },
      { routeName: 'admin-comments', label: '评论管理', icon: '✎', group: '内容治理', keywords: ['讨论', '回复', '评论'] },
      { routeName: 'admin-trash', label: '回收站', icon: '↺', group: '内容治理', keywords: ['回收站', '恢复', '软删'] },
    ],
  },
  {
    id: 'ops',
    label: '日志与运维',
    items: [
      { routeName: 'admin-online-users', label: '在线用户', icon: '◍', group: '日志与运维', keywords: ['在线', '活跃', '状态'] },
      { routeName: 'admin-login-logs', label: '登录日志', icon: '◷', group: '日志与运维', keywords: ['登录', '失败', '日志'] },
      { routeName: 'admin-audit-logs', label: '操作日志', icon: '☰', group: '日志与运维', keywords: ['审计', '操作', '记录'] },
      { routeName: 'admin-request-logs', label: '接口日志', icon: '↯', group: '日志与运维', keywords: ['请求', '接口', '耗时'] },
      { routeName: 'admin-files', label: '文件管理', icon: '▤', group: '日志与运维', keywords: ['文件', '附件', '头像'] },
      { routeName: 'admin-api-registry', label: '接口总览', icon: '⊞', group: '日志与运维', keywords: ['API', '权限', '接口'] },
    ],
  },
  {
    id: 'rag',
    label: '知识与 AI',
    items: [
      { routeName: 'admin-rag', label: 'RAG 知识库', icon: '◎', group: '知识与 AI', keywords: ['RAG', '知识库', '百炼', '向量', '同步', '检索'] },
      { routeName: 'admin-ai', label: 'AI 配额与用量', icon: '✧', group: '知识与 AI', keywords: ['AI', '配额', '限额', '熔断', '用量', 'Token', '模型'] },
    ],
  },
]

export const ADMIN_NAV_ITEMS: AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap((g) => g.items)

export function findAdminNavItem(routeName: string | symbol | null | undefined): { label: string; group: string } {
  const name = typeof routeName === 'string' ? routeName : ''
  const found = ADMIN_NAV_ITEMS.find((item) => item.routeName === name)
  return found ? { label: found.label, group: found.group } : { label: '管理后台', group: '概览' }
}
