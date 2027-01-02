// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import SettingsView from '../SettingsView.vue'
import { useAuthStore } from '@/stores/auth'
import { useNotificationsStore } from '@/stores/notifications'
import { aiApi, articlesApi, issuesApi, resourcesApi, usersApi } from '@/api/request'

vi.mock('@/api/error', () => ({
  describeError: (err: unknown) => (err instanceof Error ? err.message : '请求失败'),
  isForbidden: () => false,
}))

vi.mock('@/api/request', () => ({
  aiApi: {
    quota: vi.fn(),
    clearConversations: vi.fn(),
  },
  articlesApi: { list: vi.fn() },
  issuesApi: { list: vi.fn() },
  resourcesApi: { list: vi.fn() },
  usersApi: {
    getProfile: vi.fn(),
    getNotificationPrefs: vi.fn(),
    getAiConfig: vi.fn(),
    getAiUsage: vi.fn(),
  },
}))

const Blank = { template: '<div />' }

describe('SettingsView 账号与设置界面', () => {
  let unmountFn: (() => void) | null = null

  beforeEach(() => {
    document.body.innerHTML = ''
    vi.mocked(usersApi.getProfile).mockResolvedValue({
      id: 'u1',
      username: 'alice',
      nickname: '爱丽丝',
      avatarUrl: null,
      role: 'MEMBER',
      bio: '开源爱好者',
      profileReadme: '# Hello',
      company: 'USTC',
      location: '合肥',
      link: 'alice.dev',
      socials: ['github.com/alice'],
      skillTags: ['vue', 'ts'],
      pinnedItems: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      stats: { articles: 1, issues: 0, replies: 2, submissions: 1 },
      isSelf: true,
      isFollowing: false,
      followerCount: 1,
      followingCount: 2,
      email: 'alice@example.com',
    })
    vi.mocked(usersApi.getNotificationPrefs).mockResolvedValue({ emailNoticeEnabled: true })
    vi.mocked(usersApi.getAiConfig).mockResolvedValue({
      mode: 'general',
      enabled: false,
      configured: false,
      apiKeyMasked: null,
      provider: 'openai_compat',
      baseUrl: '',
      model: '',
      temperature: 0.7,
      maxTokens: 1024,
      presets: [
        { id: 'openai_compat', label: 'OpenAI 兼容自定义', baseUrl: '', defaultModel: '' },
        { id: 'deepseek', label: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1', defaultModel: 'deepseek-chat' },
      ],
      updatedAt: null,
    })
    vi.mocked(aiApi.quota).mockResolvedValue({
      role: 'MEMBER',
      preferredMode: 'general',
      personalConfigured: false,
      personalEnabled: false,
      personalModel: null,
      generalConfigured: true,
      generalModel: 'qwen-plus',
      dailyCallUsed: 3,
      dailyCallLimit: 15,
      dailyTokenUsed: 450,
      dailyTokenLimit: 30000,
      globalCircuitOpen: false,
      globalCallUsed: 3,
      globalCallLimit: 500,
      globalTokenUsed: 450,
      globalTokenLimit: 300000,
      personalDailyCallUsed: 2,
      personalDailyCallLimit: 200,
      personalDailyTokenUsed: 600,
    })
    vi.mocked(usersApi.getAiUsage).mockResolvedValue({
      days: 30,
      totalCalls: 5,
      totalTokens: 1050,
      generalCalls: 3,
      generalTokens: 450,
      personalCalls: 2,
      personalTokens: 600,
      byDay: [],
    })
    vi.mocked(articlesApi.list).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 })
    vi.mocked(issuesApi.list).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 })
    vi.mocked(resourcesApi.list).mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 50 })
  })

  afterEach(() => {
    unmountFn?.()
    unmountFn = null
    document.body.innerHTML = ''
  })

  async function mountSettings(initialQuery: Record<string, string> = {}) {
    const pinia = createPinia()
    setActivePinia(pinia)
    const auth = useAuthStore(pinia)
    auth.setUser({
      id: 'u1',
      username: 'alice',
      nickname: '爱丽丝',
      avatarUrl: '',
      role: 'MEMBER',
      status: 'ACTIVE',
      email: 'alice@example.com',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
    })
    auth.ready = true
    const notifications = useNotificationsStore(pinia)
    notifications.unreadCount = 2

    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/settings', name: 'settings', component: Blank },
        { path: '/users/:id', name: 'user-profile', component: Blank },
        { path: '/notifications', name: 'notifications', component: Blank },
        { path: '/ai', name: 'ai-assistant', component: Blank },
      ],
    })
    await router.push({ path: '/settings', query: initialQuery })
    await router.isReady()

    const container = document.createElement('div')
    document.body.appendChild(container)
    const app = createApp(SettingsView)
    app.use(pinia)
    app.use(router)
    app.mount(container)

    unmountFn = () => {
      app.unmount()
      container.remove()
    }

    await new Promise((resolve) => setTimeout(resolve, 25))
    await nextTick()
    return { container, router }
  }

  it('渲染身份概览卡、带图标的五分区导航及个人资料初始态', async () => {
    const { container } = await mountSettings()

    expect(container.textContent).toContain('爱丽丝')
    expect(container.textContent).toContain('@alice')
    expect(container.textContent).toContain('头像与主页地址')
    expect(container.textContent).toContain('基础资料与公开链接')
    expect(container.textContent).toContain('主页置顶内容')
    expect(container.textContent).toContain('所有个人主页资料已同步')

    const navButtons = container.querySelectorAll<HTMLButtonElement>('.settings-tab-btn')
    expect(navButtons).toHaveLength(5)
    expect(container.textContent).toContain('个人资料与主页')
    expect(container.textContent).toContain('账号与安全')
    expect(container.textContent).toContain('通知偏好')
    expect(container.textContent).toContain('外观与主题')
    expect(container.textContent).toContain('AI 助手')
  })

  it('切换至账号安全、通知偏好、外观主题与 AI 助手各分区均正确渲染', async () => {
    const { container } = await mountSettings()

    const navButtons = Array.from(container.querySelectorAll<HTMLButtonElement>('.settings-tab-btn'))

    // 账号与安全
    navButtons[1].click()
    await nextTick()
    expect(container.textContent).toContain('账号身份与安全状态')
    expect(container.textContent).toContain('修改登录密码')
    expect(container.textContent).toContain('绑定 / 换绑邮箱与手机号')

    // 通知偏好
    navButtons[2].click()
    await nextTick()
    expect(container.textContent).toContain('接收通知邮件副本')
    expect(container.textContent).toContain('2 条未读')

    // 外观与主题
    navButtons[3].click()
    await nextTick()
    expect(container.textContent).toContain('界面主题模式')
    expect(container.textContent).toContain('双套色板构成')

    // AI 助手
    navButtons[4].click()
    await new Promise((resolve) => setTimeout(resolve, 25))
    await nextTick()
    expect(container.textContent).toContain('模型模式与实时配额')
    expect(container.textContent).toContain('DeepSeek')
    expect(container.textContent).toContain('站点通用模型')
    expect(container.textContent).toContain('个人 BYOK')
  })
})
