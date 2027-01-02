/* 深浅色模式：light / dark / system 三态，默认跟随系统（prefers-color-scheme）；
   手动切换写入 localStorage；index.html <head> 有同逻辑内联脚本防止首屏闪烁（FOUC）；
   切换过渡 180ms ease-out（尊重 prefers-reduced-motion）；跨标签页经 storage 事件同步。 */

import { computed, ref } from 'vue'

export type ThemeMode = 'light' | 'dark' | 'system'
export type ResolvedTheme = 'light' | 'dark'

export interface ThemeOptionMeta {
  value: ThemeMode
  label: string
  shortLabel: string
  description: string
}

export const THEME_MODE_OPTIONS: readonly ThemeOptionMeta[] = [
  { value: 'system', label: '跟随系统', shortLabel: '系统', description: '自动匹配设备的深浅模式设置' },
  { value: 'light', label: '浅色模式', shortLabel: '浅色', description: '柔和暖米白（#F6F4EF）配暖珊瑚橙' },
  { value: 'dark', label: '深色模式', shortLabel: '深色', description: '低眩光炭黑（#17181A）配提亮暖橙' },
] as const

const STORAGE_KEY = 'theme'

function readStored(): ThemeMode | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' || value === 'system' ? value : null
  } catch {
    return null
  }
}

function systemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-color-scheme: dark)').matches
}

/** 用户偏好（三态）；未持久化时默认 'system' */
export const themeMode = ref<ThemeMode>(readStored() ?? 'system')

const systemDark = ref(systemPrefersDark())

/** 实际生效的主题（system 解析后），组件按此取色/换资源 */
export const resolvedTheme = computed<ResolvedTheme>(() => {
  if (themeMode.value === 'system') {
    const isDark = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : systemDark.value
    return isDark ? 'dark' : 'light'
  }
  return themeMode.value
})

/** 主题切换过渡时长（ms），与 tokens.css 中 --t-theme: 180ms 对齐 */
export const THEME_TRANSITION_MS = 180

let animTimer: ReturnType<typeof setTimeout> | null = null

function apply(animate = false): void {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  const prefersReduced =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches

  if (animate && !prefersReduced) {
    root.classList.add('theme-anim')
    if (animTimer !== null) clearTimeout(animTimer)
    animTimer = setTimeout(() => {
      root.classList.remove('theme-anim')
      animTimer = null
    }, THEME_TRANSITION_MS)
  }

  const next = resolvedTheme.value
  root.dataset.theme = next
  root.style.colorScheme = next
}

function persist(mode: ThemeMode): void {
  try {
    localStorage.setItem(STORAGE_KEY, mode)
  } catch {
    // 存储不可用时仅本次会话生效
  }
}

let initialized = false

export function initTheme(): void {
  apply(false)
  if (initialized || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
  initialized = true

  const mql = window.matchMedia('(prefers-color-scheme: dark)')
  mql.addEventListener('change', (event) => {
    systemDark.value = event.matches
    if (themeMode.value === 'system') apply(true)
  })

  // 跨标签页同步：其他标签页切换主题后本页即时跟随
  window.addEventListener('storage', (event) => {
    if (event.key !== STORAGE_KEY) return
    themeMode.value = readStored() ?? 'system'
    apply(true)
  })
}

export function setTheme(mode: ThemeMode): void {
  themeMode.value = mode
  persist(mode)
  apply(true)
}

/** 三态循环：浅色 → 深色 → 跟随系统 */
export function cycleTheme(): void {
  const next: ThemeMode = themeMode.value === 'light' ? 'dark' : themeMode.value === 'dark' ? 'system' : 'light'
  setTheme(next)
}
