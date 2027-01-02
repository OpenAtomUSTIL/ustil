import { describe, expect, it } from 'vitest'
import {
  buildOrbAriaLabel,
  computeNavCapabilities,
  getMainChannels,
  resolveActiveChannel,
} from '../nav-channels'

describe('nav-channels', () => {
  it('未登录游客模式不展示主频道与任何管理/AI 入口', () => {
    const caps = computeNavCapabilities({ isLoggedIn: false, role: null })
    expect(caps.isLoggedIn).toBe(false)
    expect(caps.canViewAssignments).toBe(false)
    expect(caps.canCreateIssue).toBe(false)
    expect(caps.canAccessAdmin).toBe(false)
    expect(caps.canUseAi).toBe(false)
    expect(getMainChannels(caps)).toEqual([])
    expect(resolveActiveChannel('login', caps).label).toBe('登录')
    expect(resolveActiveChannel('register', caps).label).toBe('注册')
    expect(resolveActiveChannel('forbidden', caps).icon).toBe('logo')
  })

  it('VISITOR 隐藏作业、隐藏 AI 助手、隐藏创作与后台，保留公告', () => {
    const caps = computeNavCapabilities({ isLoggedIn: true, role: 'VISITOR' })
    expect(caps.isLoggedIn).toBe(true)
    expect(caps.canViewAssignments).toBe(false)
    expect(caps.canCreateIssue).toBe(false)
    expect(caps.canPublishArticle).toBe(false)
    expect(caps.canManageContent).toBe(false)
    expect(caps.canAccessAdmin).toBe(false)
    expect(caps.canUseAi).toBe(false)
    expect(caps.canSeeDocs).toBe(false)

    const keys = getMainChannels(caps).map((c) => c.key)
    expect(keys).toContain('announcements')
    expect(keys).not.toContain('assignments')
    expect(keys).toHaveLength(5)
  })

  it('MEMBER 显示全部 6 大频道（含作业与公告）及 AI 入口，无后台权限', () => {
    const caps = computeNavCapabilities({ isLoggedIn: true, role: 'MEMBER' })
    expect(caps.canViewAssignments).toBe(true)
    expect(caps.canCreateIssue).toBe(true)
    expect(caps.canPublishArticle).toBe(true)
    expect(caps.canManageContent).toBe(false)
    expect(caps.canAccessAdmin).toBe(false)
    expect(caps.canUseAi).toBe(true)

    const keys = getMainChannels(caps).map((c) => c.key)
    expect(keys).toEqual(['home', 'articles', 'issues', 'assignments', 'announcements', 'resources'])
  })

  it('WHEEL / ADMIN 具备内容管理与管理后台入口', () => {
    const wheel = computeNavCapabilities({ isLoggedIn: true, role: 'WHEEL' })
    expect(wheel.canManageContent).toBe(true)
    expect(wheel.canAccessAdmin).toBe(true)
    expect(wheel.canUseAi).toBe(true)

    const admin = computeNavCapabilities({ isLoggedIn: true, role: 'ADMIN' })
    expect(admin.canManageContent).toBe(true)
    expect(admin.canAccessAdmin).toBe(true)
    expect(admin.canUseAi).toBe(true)
  })

  it('当前路由激活频道与球体无障碍标签格式正确', () => {
    const caps = computeNavCapabilities({ isLoggedIn: true, role: 'MEMBER' })
    expect(resolveActiveChannel('article-detail', caps)).toEqual({ label: '文章', icon: 'articles', isPrimaryChannel: true })
    expect(resolveActiveChannel('announcement-detail', caps)).toEqual({ label: '公告', icon: 'announcements', isPrimaryChannel: true })
    expect(resolveActiveChannel('settings', caps)).toEqual({ label: '账号与设置', icon: 'settings', isPrimaryChannel: false })

    expect(buildOrbAriaLabel(false, '文章', 0)).toBe('打开站内导航，当前所在：文章')
    expect(buildOrbAriaLabel(true, '首页', 120)).toBe('关闭站内导航，当前所在：首页，99+ 条未读通知')
  })
})
