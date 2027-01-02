// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import AdminRagView from '@/views/admin/AdminRagView.vue'
import { adminApi } from '@/api/request'

vi.mock('@/api/request', () => ({
  adminApi: {
    ragStatus: vi.fn(),
    ragRecords: vi.fn(),
    retryRagRecord: vi.fn(),
    rebuildRag: vi.fn(),
    testRagSearch: vi.fn(),
  },
}))

const Blank = { template: '<div />' }

describe('AdminRagView', () => {
  let unmountFn: (() => void) | null = null

  beforeEach(() => {
    vi.mocked(adminApi.ragStatus).mockResolvedValue({
      driver: 'bailian',
      health: {
        driver: 'bailian',
        ok: true,
        detail: '百炼驱动已就绪：新版数据集+自动索引模式',
        checkedAt: '2026-12-31T00:00:00.000Z',
      },
      counts: { SYNCED: 12, PENDING: 1, FAILED: 0, DELETED: 2 },
      pendingTasks: 1,
      bySourceType: { ARTICLE: 8, ANNOUNCEMENT: 2, ISSUE: 2, ISSUE_REPLY: 0, RESOURCE: 0, ASSIGNMENT: 0 },
      rebuilding: false,
    })
    vi.mocked(adminApi.ragRecords).mockResolvedValue({
      items: [
        {
          id: 'r1',
          docKey: 'ARTICLE:a1',
          sourceType: 'ARTICLE',
          sourceId: 'a1',
          visibility: 'PUBLIC_ALL',
          title: '开源入门指南',
          slug: 'open-source-guide',
          chunkCount: 3,
          syncStatus: 'SYNCED',
          lastError: null,
          syncedAt: '2026-12-31T00:00:00.000Z',
          updatedAt: '2026-12-31T00:00:00.000Z',
        },
      ],
      total: 1,
      page: 1,
      pageSize: 20,
    })
    vi.mocked(adminApi.testRagSearch).mockResolvedValue({
      role: 'VISITOR',
      query: '作业',
      degraded: true,
      degradedReason: 'driver_none',
      message: '语义检索暂不可用，已启用站内关键词检索',
      hits: [],
    })
  })

  afterEach(() => {
    unmountFn?.()
    unmountFn = null
    document.body.innerHTML = ''
  })

  it('渲染驱动健康状态与同步明细，并可执行 VISITOR 角色模拟检索', async () => {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/', name: 'home', component: Blank },
        { path: '/articles/:id', name: 'article-detail', component: Blank },
        { path: '/announcements/:id', name: 'announcement-detail', component: Blank },
        { path: '/issues/:id', name: 'issue-detail', component: Blank },
        { path: '/assignments/:id', name: 'assignment-detail', component: Blank },
        { path: '/resources', name: 'resources', component: Blank },
      ],
    })
    await router.push('/')
    await router.isReady()

    const container = document.createElement('div')
    document.body.appendChild(container)
    const app = createApp(AdminRagView)
    app.use(createPinia())
    app.use(router)
    app.mount(container)

    unmountFn = () => {
      app.unmount()
      container.remove()
    }

    await nextTick()
    await nextTick()

    expect(container.textContent).toContain('百炼知识库')
    expect(container.textContent).toContain('开源入门指南')

    const input = container.querySelector('.tp-form input') as HTMLInputElement
    input.value = '作业'
    input.dispatchEvent(new Event('input'))
    await nextTick()

    const form = container.querySelector('.tp-form') as HTMLFormElement
    form.dispatchEvent(new Event('submit'))
    await nextTick()
    await nextTick()

    expect(adminApi.testRagSearch).toHaveBeenCalledWith({ query: '作业', role: 'VISITOR', topK: 5 })
    expect(container.textContent).toContain('语义检索暂不可用')
    expect(container.textContent).toContain('未命中可见内容')
  })
})
