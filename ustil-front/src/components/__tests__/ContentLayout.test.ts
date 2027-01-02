// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, defineComponent, h, nextTick } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import ContentLayout from '../layout/ContentLayout.vue'
import { setTheme } from '@/utils/theme'

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

describe('ContentLayout 移动端右侧栏抽屉与双主题适配', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  for (const theme of ['light', 'dark'] as const) {
    it(`${theme} 主题下可打开与关闭移动端右侧栏抽屉，并支持 ESC 关闭`, async () => {
      setTheme(theme)
      expect(document.documentElement.dataset.theme).toBe(theme)

      const router = createRouter({
        history: createMemoryHistory(),
        routes: [{ path: '/', name: 'home', component: { template: '<div />' } }],
      })
      await router.push('/')
      await router.isReady()

      const Host = defineComponent({
        setup() {
          return () =>
            h(
              ContentLayout,
              { variant: 'home' },
              {
                default: () => h('div', { class: 'main-slot' }, '主内容区'),
                aside: () => h('div', { class: 'aside-slot' }, '右侧栏卡片内容'),
              },
            )
        },
      })

      const container = document.createElement('div')
      document.body.appendChild(container)
      const app = createApp(Host)
      app.use(router)
      app.mount(container)
      await nextTick()

      const trigger = container.querySelector('.mobile-aside-trigger') as HTMLButtonElement
      expect(trigger).toBeTruthy()

      // 打开移动端抽屉
      trigger.click()
      await nextTick()
      const drawer = document.body.querySelector('.aside-drawer')
      expect(drawer).toBeTruthy()
      expect(drawer?.textContent).toContain('侧栏与快捷面板')
      expect(drawer?.textContent).toContain('右侧栏卡片内容')

      // 点击关闭按钮（等待 200ms 离场过渡完成）
      const closeBtn = document.body.querySelector('.aside-drawer-close') as HTMLButtonElement
      closeBtn.click()
      await nextTick()
      await waitMs(240)
      expect(document.body.querySelector('.aside-drawer')).toBeNull()

      // 再次打开并通过 Escape 关闭
      trigger.click()
      await nextTick()
      expect(document.body.querySelector('.aside-drawer')).toBeTruthy()
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      await nextTick()
      await waitMs(240)
      expect(document.body.querySelector('.aside-drawer')).toBeNull()

      app.unmount()
    })
  }
})
