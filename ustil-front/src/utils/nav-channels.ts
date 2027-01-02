/* 悬浮球导航频道与权限显隐计算（纯函数，便于单测） */

import type { Role } from '@/api/types'

export type NavIconKey =
  | 'logo'
  | 'home'
  | 'articles'
  | 'issues'
  | 'assignments'
  | 'announcements'
  | 'resources'
  | 'notifications'
  | 'profile'
  | 'settings'
  | 'admin'
  | 'search'
  | 'ai'
  | 'docs'
  | 'login'
  | 'register'

export interface NavChannelItem {
  key: Exclude<NavIconKey, 'logo' | 'login' | 'register' | 'settings' | 'admin' | 'docs' | 'ai' | 'notifications' | 'profile' | 'search'>
  label: string
  routeName: string
  pathPrefix: string
  visible: boolean
}

export interface NavVisibilityContext {
  isLoggedIn: boolean
  role: Role | null
}

export interface NavCapabilities {
  isLoggedIn: boolean
  canViewAssignments: boolean
  canCreateIssue: boolean
  canPublishArticle: boolean
  canManageContent: boolean
  canAccessAdmin: boolean
  canUseAi: boolean
  canSeeDocs: boolean
}

export function computeNavCapabilities(ctx: NavVisibilityContext): NavCapabilities {
  const role = ctx.role
  const isLoggedIn = ctx.isLoggedIn && role !== null
  const notVisitor = isLoggedIn && role !== 'VISITOR'
  const canManageContent = role === 'ADMIN' || role === 'ALUMNI' || role === 'WHEEL'
  const canAccessAdmin = role === 'ADMIN' || role === 'WHEEL'
  return {
    isLoggedIn,
    canViewAssignments: notVisitor,
    canCreateIssue: notVisitor,
    canPublishArticle: role === 'ADMIN' || role === 'ALUMNI' || role === 'WHEEL' || role === 'MEMBER',
    canManageContent,
    canAccessAdmin,
    // v13.0 已拍板：VISITOR 完全禁用全部 AI 能力
    canUseAi: notVisitor,
    canSeeDocs: notVisitor,
  }
}

/** 主频道宫格列表（已登录态 2×3，补齐「公告」；VISITOR 隐藏「作业」） */
export function getMainChannels(caps: NavCapabilities): NavChannelItem[] {
  if (!caps.isLoggedIn) return []
  const all: NavChannelItem[] = [
    { key: 'home', label: '首页', routeName: 'home', pathPrefix: '/', visible: true },
    { key: 'articles', label: '文章', routeName: 'articles', pathPrefix: '/articles', visible: true },
    { key: 'issues', label: '讨论', routeName: 'issues', pathPrefix: '/issues', visible: true },
    { key: 'assignments', label: '作业', routeName: 'assignments', pathPrefix: '/assignments', visible: caps.canViewAssignments },
    { key: 'announcements', label: '公告', routeName: 'announcements', pathPrefix: '/announcements', visible: true },
    { key: 'resources', label: '资料库', routeName: 'resources', pathPrefix: '/resources', visible: true },
  ]
  return all.filter((item) => item.visible)
}

/** 根据当前路由名解析当前激活频道标签与球面图标 */
export function resolveActiveChannel(
  routeName: string | symbol | null | undefined,
  caps: NavCapabilities,
): { label: string; icon: NavIconKey; isPrimaryChannel: boolean } {
  if (!caps.isLoggedIn) {
    if (routeName === 'login') return { label: '登录', icon: 'login', isPrimaryChannel: false }
    if (routeName === 'register') return { label: '注册', icon: 'register', isPrimaryChannel: false }
    if (routeName === 'forgot-password' || routeName === 'reset-password') {
      return { label: '找回密码', icon: 'profile', isPrimaryChannel: false }
    }
    return { label: '访客模式', icon: 'logo', isPrimaryChannel: false }
  }

  const name = typeof routeName === 'string' ? routeName : ''
  if (name === 'home') return { label: '首页', icon: 'home', isPrimaryChannel: true }
  if (name === 'articles' || name === 'article-detail' || name === 'article-new' || name === 'article-edit' || name === 'my-articles') {
    return { label: '文章', icon: 'articles', isPrimaryChannel: true }
  }
  if (name === 'issues' || name === 'issue-detail' || name === 'issue-new') {
    return { label: '讨论', icon: 'issues', isPrimaryChannel: true }
  }
  if (name === 'assignments' || name === 'assignment-detail' || name === 'assignment-new' || name === 'assignment-edit' || name === 'my-submissions') {
    return { label: '作业', icon: 'assignments', isPrimaryChannel: caps.canViewAssignments }
  }
  if (name === 'announcements' || name === 'announcement-detail' || name === 'announcement-new' || name === 'announcement-edit') {
    return { label: '公告', icon: 'announcements', isPrimaryChannel: true }
  }
  if (name === 'resources' || name === 'resource-new' || name === 'resource-edit') {
    return { label: '资料库', icon: 'resources', isPrimaryChannel: true }
  }
  if (name === 'notifications') return { label: '通知', icon: 'notifications', isPrimaryChannel: false }
  if (name === 'user-profile' || name === 'profile') return { label: '个人主页', icon: 'profile', isPrimaryChannel: false }
  if (name === 'settings') return { label: '账号与设置', icon: 'settings', isPrimaryChannel: false }
  if (name === 'ai-assistant' && caps.canUseAi) return { label: 'AI 助手', icon: 'ai', isPrimaryChannel: false }
  if (name === 'search') return { label: '搜索', icon: 'search', isPrimaryChannel: false }
  if (name.startsWith('admin')) return { label: '管理后台', icon: 'admin', isPrimaryChannel: false }

  return { label: 'USTIL 导航', icon: 'logo', isPrimaryChannel: false }
}

/** 构建球体无障碍标签（含当前页与未读数提示） */
export function buildOrbAriaLabel(
  isOpen: boolean,
  activeLabel: string,
  unreadCount: number,
): string {
  const state = isOpen ? '关闭站内导航' : '打开站内导航'
  const parts = [state, `当前所在：${activeLabel}`]
  if (unreadCount > 0) {
    parts.push(`${unreadCount > 99 ? '99+' : unreadCount} 条未读通知`)
  }
  return parts.join('，')
}
