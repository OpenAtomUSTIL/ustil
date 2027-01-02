/* eslint-disable vue/one-component-per-file */
// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, h, nextTick } from 'vue'
import ThemeModeSwitch from '../ThemeModeSwitch.vue'
import { setTheme, themeMode } from '@/utils/theme'

describe('ThemeModeSwitch', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
    localStorage.clear()
    setTheme('system')
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('紧凑段控模式提供跟随系统 / 浅色 / 深色三选项，点击后同步切换 data-theme 与 localStorage', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const app = createApp({
      render: () => h(ThemeModeSwitch, { variant: 'segmented' }),
    })
    app.mount(container)
    await nextTick()

    const buttons = Array.from(container.querySelectorAll<HTMLButtonElement>('.theme-seg-btn'))
    expect(buttons.map((b) => b.textContent?.trim())).toEqual(['系统', '浅色', '深色'])

    buttons[2].click() // 深色
    await nextTick()
    expect(themeMode.value).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(buttons[2].getAttribute('aria-checked')).toBe('true')

    buttons[1].click() // 浅色
    await nextTick()
    expect(themeMode.value).toBe('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(localStorage.getItem('theme')).toBe('light')

    buttons[0].click() // 跟随系统
    await nextTick()
    expect(themeMode.value).toBe('system')
    expect(localStorage.getItem('theme')).toBe('system')

    app.unmount()
  })

  it('卡片预览模式渲染三张主题预览卡并标出当前生效项', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const app = createApp({
      render: () => h(ThemeModeSwitch, { variant: 'cards' }),
    })
    app.mount(container)
    await nextTick()

    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>('.theme-preview-card'))
    expect(cards).toHaveLength(3)
    expect(container.textContent).toContain('跟随系统')
    expect(container.textContent).toContain('浅色模式')
    expect(container.textContent).toContain('深色模式')
    expect(container.textContent).toContain('当前生效')

    cards[2].click()
    await nextTick()
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(cards[2].classList.contains('is-active')).toBe(true)

    app.unmount()
  })
})
