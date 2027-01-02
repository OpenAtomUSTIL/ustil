// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

function matchMediaStub(reduceMotion: boolean, systemDark = false): (query: string) => MediaQueryList {
  return (query: string) =>
    ({
      matches: query.includes('prefers-reduced-motion') ? reduceMotion : query.includes('prefers-color-scheme: dark') ? systemDark : false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as unknown as MediaQueryList
}

// theme.ts 模块级读取 matchMedia，须在 import 前装桩
window.matchMedia = matchMediaStub(false, false)
const { THEME_MODE_OPTIONS, THEME_TRANSITION_MS, cycleTheme, resolvedTheme, setTheme, themeMode } = await import('../theme')

describe('theme', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    window.matchMedia = matchMediaStub(false, false)
    localStorage.clear()
    document.documentElement.classList.remove('theme-anim')
    document.documentElement.removeAttribute('data-theme')
    document.documentElement.style.colorScheme = ''
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('setTheme 应用 data-theme、color-scheme 并持久化至 localStorage', () => {
    setTheme('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(resolvedTheme.value).toBe('dark')

    setTheme('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(document.documentElement.style.colorScheme).toBe('light')
    expect(localStorage.getItem('theme')).toBe('light')
    expect(resolvedTheme.value).toBe('light')
  })

  it('默认跟随系统（prefers-color-scheme），切回 system 按系统偏好解析', () => {
    window.matchMedia = matchMediaStub(false, true)
    setTheme('system')
    expect(themeMode.value).toBe('system')
    expect(resolvedTheme.value).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
    expect(document.documentElement.style.colorScheme).toBe('dark')
  })

  it('切换主题挂 theme-anim 过渡类，180ms 后自动移除', () => {
    expect(THEME_TRANSITION_MS).toBe(180)
    setTheme('dark')
    expect(document.documentElement.classList.contains('theme-anim')).toBe(true)
    vi.advanceTimersByTime(180)
    expect(document.documentElement.classList.contains('theme-anim')).toBe(false)
  })

  it('连续切换只保留一个过渡计时器，不提前移除', () => {
    setTheme('dark')
    vi.advanceTimersByTime(120)
    setTheme('light')
    vi.advanceTimersByTime(120)
    expect(document.documentElement.classList.contains('theme-anim')).toBe(true)
    vi.advanceTimersByTime(60)
    expect(document.documentElement.classList.contains('theme-anim')).toBe(false)
  })

  it('prefers-reduced-motion 时不挂过渡类', () => {
    window.matchMedia = matchMediaStub(true)
    setTheme('dark')
    expect(document.documentElement.classList.contains('theme-anim')).toBe(false)
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('cycleTheme 浅 → 深 → 跟随系统 循环，并暴露三选项元数据', () => {
    expect(THEME_MODE_OPTIONS.map((o) => o.value)).toEqual(['system', 'light', 'dark'])
    setTheme('light')
    cycleTheme()
    expect(themeMode.value).toBe('dark')
    cycleTheme()
    expect(themeMode.value).toBe('system')
    cycleTheme()
    expect(themeMode.value).toBe('light')
  })
})
