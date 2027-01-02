// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, nextTick } from 'vue'
import { createPinia, type Pinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import FloatingNav from '../FloatingNav.vue'
import { useAuthStore } from '@/stores/auth'
import { ORB_STORAGE_KEY } from '@/utils/orb-position'
import { notificationsApi } from '@/api/request'

vi.mock('@/api/request', () => ({
  authApi: {
    me: vi.fn().mockResolvedValue(null),
    logout: vi.fn().mockResolvedValue(undefined),
  },
  notificationsApi: {
    unreadCount: vi.fn().mockResolvedValue({ count: 0 }),
  },
}))

const Blank = defineComponent({ template: '<div />' })

function makeTestRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: Blank },
      { path: '/articles', name: 'articles', component: Blank },
      { path: '/issues', name: 'issues', component: Blank },
      { path: '/assignments', name: 'assignments', component: Blank },
      { path: '/announcements', name: 'announcements', component: Blank },
      { path: '/resources', name: 'resources', component: Blank },
      { path: '/notifications', name: 'notifications', component: Blank },
      { path: '/settings', name: 'settings', component: Blank },
      { path: '/login', name: 'login', component: Blank },
      { path: '/register', name: 'register', component: Blank },
      { path: '/admin/dashboard', name: 'admin-dashboard', component: Blank },
      { path: '/users/:id', name: 'user-profile', component: Blank },
      { path: '/search', name: 'search', component: Blank },
      { path: '/my/articles', name: 'my-articles', component: Blank },
      { path: '/my/submissions', name: 'my-submissions', component: Blank },
      { path: '/issues/new', name: 'issue-new', component: Blank },
      { path: '/articles/new', name: 'article-new', component: Blank },
      { path: '/assignments/new', name: 'assignment-new', component: Blank },
      { path: '/resources/new', name: 'resource-new', component: Blank },
    ],
  })
}

describe('FloatingNav', () => {
  let unmountFn: (() => void) | null = null

  beforeEach(() => {
    localStorage.clear()
    document.body.innerHTML = ''
    vi.mocked(notificationsApi.unreadCount).mockResolvedValue({ count: 0 })
  })

  afterEach(() => {
    unmountFn?.()
    unmountFn = null
    document.body.innerHTML = ''
  })

  async function mountFloatingNav(
    path: string,
    setupStores?: (pinia: Pinia) => void,
  ): Promise<{ router: Router; pinia: Pinia }> {
    const pinia = createPinia()
    const router = makeTestRouter()
    await router.push(path)
    await router.isReady()
    setupStores?.(pinia)

    const container = document.createElement('div')
    document.body.appendChild(container)
    const app = createApp(FloatingNav)
    app.use(pinia)
    app.use(router)
    app.mount(container)
    await nextTick()

    unmountFn = () => {
      app.unmount()
      container.remove()
    }
    return { router, pinia }
  }

  it('未登录游客模式：展开面板展示登录/注册/首页，隐藏作业与后台', async () => {
    await mountFloatingNav('/login')

    const orb = document.body.querySelector('.fnav-orb') as HTMLButtonElement
    expect(orb).toBeTruthy()
    expect(orb.getAttribute('aria-expanded')).toBe('false')

    orb.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
    await nextTick()

    const panel = document.body.querySelector('#floating-nav-panel')
    expect(panel).toBeTruthy()
    expect(panel?.textContent).toContain('登录')
    expect(panel?.textContent).toContain('注册')
    expect(panel?.textContent).not.toContain('管理后台')
    expect(panel?.textContent).not.toContain('AI 助手')
  })

  it('VISITOR 登录态：隐藏作业、AI 助手与管理后台，显示公告与设置', async () => {
    await mountFloatingNav('/', (pinia) => {
      const auth = useAuthStore(pinia)
      auth.setUser({
        id: 'u1',
        username: 'visitor1',
        nickname: '临时访客',
        avatarUrl: '',
        role: 'VISITOR',
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    })

    const orb = document.body.querySelector('.fnav-orb') as HTMLButtonElement
    orb.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }))
    await nextTick()

    const text = document.body.querySelector('#floating-nav-panel')?.textContent ?? ''
    expect(text).toContain('公告')
    expect(text).toContain('账号与设置')
    expect(text).not.toContain('作业')
    expect(text).not.toContain('AI 助手')
    expect(text).not.toContain('管理后台')
  })

  it('MEMBER 登录态：展示 6 频道、AI 助手、未读角标，Esc 可关闭面板', async () => {
    vi.mocked(notificationsApi.unreadCount).mockResolvedValue({ count: 120 })
    await mountFloatingNav('/articles', (pinia) => {
      const auth = useAuthStore(pinia)
      auth.setUser({
        id: 'u2',
        username: 'member1',
        nickname: '学习成员',
        avatarUrl: '',
        role: 'MEMBER',
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    })
    await nextTick()
    await nextTick()

    const orb = document.body.querySelector('.fnav-orb') as HTMLButtonElement
    expect(orb.getAttribute('aria-label')).toContain('99+')
    expect(document.body.querySelector('.fnav-orb-badge')?.textContent).toBe('99+')

    // ⌘K 呼出面板
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', metaKey: true }))
    await nextTick()

    const panel = document.body.querySelector('#floating-nav-panel')
    expect(panel).toBeTruthy()
    const text = panel?.textContent ?? ''
    expect(text).toContain('作业')
    expect(text).toContain('公告')
    expect(text).toContain('AI 助手')
    expect(text).toContain('账号与设置')
    expect(text).not.toContain('管理后台')

    // Esc 关闭面板（Vue Transition 在 happy-dom 下进入 leave-active 态）
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(orb.getAttribute('aria-expanded')).toBe('false')
    const closingPanel = document.body.querySelector('#floating-nav-panel')
    expect(closingPanel === null || closingPanel.classList.contains('fnav-panel-leave-active')).toBe(true)
  })

  it('拖拽位移 ≥ 5px 松手自动贴边并写入 localStorage，且不误触展开面板', async () => {
    await mountFloatingNav('/', (pinia) => {
      const auth = useAuthStore(pinia)
      auth.setUser({
        id: 'u3',
        username: 'admin1',
        nickname: '管理员',
        avatarUrl: '',
        role: 'ADMIN',
        status: 'ACTIVE',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })
    })

    const orb = document.body.querySelector('.fnav-orb') as HTMLButtonElement
    orb.setPointerCapture = vi.fn()
    orb.releasePointerCapture = vi.fn()

    orb.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: 900, clientY: 600, bubbles: true }))
    orb.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: 50, clientY: 200, bubbles: true }))
    orb.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, clientX: 50, clientY: 200, bubbles: true }))
    orb.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }))
    await nextTick()

    // 拖拽后不应展开面板，且已写入 localStorage 左侧停靠
    expect(document.body.querySelector('#floating-nav-panel')).toBeNull()
    expect(localStorage.getItem(ORB_STORAGE_KEY)).toContain('"left"')
  })
})
