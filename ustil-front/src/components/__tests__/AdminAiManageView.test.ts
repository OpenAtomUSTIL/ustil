// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import AdminAiManageView from '@/views/admin/AdminAiManageView.vue'
import { adminApi } from '@/api/request'

vi.mock('@/api/request', () => ({
  adminApi: {
    aiQuotas: vi.fn(),
    updateAiQuotas: vi.fn(),
    aiStats: vi.fn(),
  },
}))

const Blank = { template: '<div />' }

describe('AdminAiManageView', () => {
  let unmountFn: (() => void) | null = null

  beforeEach(() => {
    vi.mocked(adminApi.aiQuotas).mockResolvedValue({
      roles: {
        MEMBER: { dailyCallLimit: 15, dailyTokenLimit: 30000 },
        ALUMNI: { dailyCallLimit: 30, dailyTokenLimit: 60000 },
        WHEEL: { dailyCallLimit: 100, dailyTokenLimit: 200000 },
        ADMIN: { dailyCallLimit: 200, dailyTokenLimit: 500000 },
        GLOBAL: { dailyCallLimit: 500, dailyTokenLimit: 300000 },
      },
      usedTodayByRole: {
        MEMBER: { calls: 3, tokens: 450 },
        ALUMNI: { calls: 0, tokens: 0 },
        WHEEL: { calls: 1, tokens: 200 },
        ADMIN: { calls: 0, tokens: 0 },
      },
      globalToday: { calls: 4, tokens: 650, circuitOpen: false },
      visitorDisabled: true,
    })
    vi.mocked(adminApi.aiStats).mockResolvedValue({
      generalConfigured: true,
      generalModel: 'qwen-plus',
      globalCircuitOpen: false,
      generalToday: { calls: 4, tokens: 650, circuitOpen: false },
      personalToday: { calls: 2, tokens: 900 },
      today: {
        calls: 6,
        tokens: 1550,
        generalCalls: 4,
        generalTokens: 650,
        personalCalls: 2,
        personalTokens: 900,
        generalRatio: 67,
        personalRatio: 33,
      },
      byRole: {
        MEMBER: { calls: 3, tokens: 450 },
        ALUMNI: { calls: 0, tokens: 0 },
        WHEEL: { calls: 1, tokens: 200 },
        ADMIN: { calls: 0, tokens: 0 },
      },
      last7Days: [
        {
          date: '2027-01-01',
          calls: 6,
          tokens: 1550,
          generalCalls: 4,
          generalTokens: 650,
          personalCalls: 2,
          personalTokens: 900,
        },
      ],
      activePersonalConfigs: 2,
      visitorDisabled: true,
    })
  })

  afterEach(() => {
    unmountFn?.()
    unmountFn = null
    document.body.innerHTML = ''
  })

  it('分别渲染通用模型与个人 BYOK 统计、VISITOR 固定禁用说明及通用配额表单', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', name: 'home', component: Blank }],
    })
    await router.push('/')
    await router.isReady()

    const container = document.createElement('div')
    document.body.appendChild(container)
    const app = createApp(AdminAiManageView)
    app.use(createPinia())
    app.use(router)
    app.mount(container)

    unmountFn = () => {
      app.unmount()
      container.remove()
    }

    await new Promise((resolve) => setTimeout(resolve, 20))
    await nextTick()

    expect(container.textContent).toContain('AI 配额与用量')
    expect(container.textContent).toContain('qwen-plus')
    expect(container.textContent).toContain('今日通用模型调用')
    expect(container.textContent).toContain('今日个人 BYOK 调用')
    expect(container.textContent).toContain('不占通用额度')
    expect(container.textContent).toContain('临时访客（VISITOR）')
    expect(container.textContent).toContain('已拍板完全禁用')
  })
})
