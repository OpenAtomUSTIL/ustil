/* 悬浮球导航拖拽、自动贴边、坐标钳制、位置记忆与滚动弱化组合式函数 */

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import {
  ORB_DEFAULT_POS,
  clampOrbPoint,
  getOrbMetrics,
  isDragGesture,
  readStoredOrbPos,
  resolveOrbCoords,
  saveStoredOrbPos,
  snapOrbPosition,
  type OrbPos,
  type SafeInsets,
  type ViewportSize,
} from '@/utils/orb-position'

function parseCssPx(value: string): number {
  const parsed = Number.parseFloat(value)
  return Number.isFinite(parsed) ? parsed : 0
}

export function useDraggableOrb(options: {
  /** 面板是否展开（展开时取消滚动弱化） */
  isOpen: () => boolean
  /** 是否存在未读通知（有未读时保持满不透明度） */
  hasUnread: () => boolean
  /** 轻点（位移 < 5px）回调 */
  onTap: () => void
}) {
  const pos = ref<OrbPos>(readStoredOrbPos() ?? { ...ORB_DEFAULT_POS })
  const viewport = ref<ViewportSize>({
    width: typeof window !== 'undefined' ? window.innerWidth : 1280,
    height: typeof window !== 'undefined' ? window.innerHeight : 800,
  })
  const safeInsets = ref<SafeInsets>({ top: 0, right: 0, bottom: 0, left: 0 })
  const coords = ref<{ x: number; y: number }>({ x: 0, y: 0 })
  const isDragging = ref(false)
  const isSnapping = ref(false)
  const isScrollingDown = ref(false)
  const isHovered = ref(false)
  const isFocused = ref(false)

  let pointerId: number | null = null
  let startPointerX = 0
  let startPointerY = 0
  let startOrbX = 0
  let startOrbY = 0
  let movedDuringGesture = false
  let suppressNextClick = false
  let snapTimer: ReturnType<typeof setTimeout> | null = null

  let lastScrollY = 0
  let scrollStopTimer: ReturnType<typeof setTimeout> | null = null
  let safeProbe: HTMLElement | null = null

  const metrics = computed(() => getOrbMetrics(viewport.value, safeInsets.value))

  const shouldDimOnScroll = computed(
    () =>
      isScrollingDown.value &&
      !isDragging.value &&
      !options.isOpen() &&
      !options.hasUnread() &&
      !isHovered.value &&
      !isFocused.value,
  )

  function measureSafeInsets(): SafeInsets {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      return { top: 0, right: 0, bottom: 0, left: 0 }
    }
    if (!safeProbe) {
      safeProbe = document.createElement('div')
      safeProbe.style.cssText =
        'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px);'
      document.body.appendChild(safeProbe)
    }
    const cs = getComputedStyle(safeProbe)
    return {
      top: parseCssPx(cs.paddingTop),
      right: parseCssPx(cs.paddingRight),
      bottom: parseCssPx(cs.paddingBottom),
      left: parseCssPx(cs.paddingLeft),
    }
  }

  function syncViewportAndClamp(): void {
    if (typeof window === 'undefined') return
    const vv = window.visualViewport
    viewport.value = {
      width: Math.round(vv?.width ?? window.innerWidth),
      height: Math.round(vv?.height ?? window.innerHeight),
    }
    safeInsets.value = measureSafeInsets()
    if (!isDragging.value) {
      coords.value = resolveOrbCoords(pos.value, metrics.value)
    } else {
      coords.value = clampOrbPoint(coords.value.x, coords.value.y, metrics.value)
    }
  }

  function onPointerDown(event: PointerEvent): void {
    if (event.button !== 0 && event.pointerType === 'mouse') return
    pointerId = event.pointerId
    startPointerX = event.clientX
    startPointerY = event.clientY
    startOrbX = coords.value.x
    startOrbY = coords.value.y
    movedDuringGesture = false
    isSnapping.value = false

    const target = event.currentTarget as HTMLElement | null
    if (target && typeof target.setPointerCapture === 'function') {
      try {
        target.setPointerCapture(event.pointerId)
      } catch {
        // 某些环境不支持捕获指针时忽略
      }
    }
  }

  function onPointerMove(event: PointerEvent): void {
    if (pointerId !== event.pointerId) return
    const dx = event.clientX - startPointerX
    const dy = event.clientY - startPointerY

    if (!movedDuringGesture && isDragGesture(dx, dy)) {
      movedDuringGesture = true
      isDragging.value = true
    }
    if (!movedDuringGesture) return

    event.preventDefault()
    coords.value = clampOrbPoint(startOrbX + dx, startOrbY + dy, metrics.value)
  }

  function finishPointer(event: PointerEvent, allowTap: boolean): void {
    if (pointerId !== event.pointerId) return
    const target = event.currentTarget as HTMLElement | null
    if (target && typeof target.releasePointerCapture === 'function') {
      try {
        target.releasePointerCapture(event.pointerId)
      } catch {
        // 已释放则忽略
      }
    }

    const wasDragging = movedDuringGesture
    pointerId = null
    movedDuringGesture = false
    isDragging.value = false

    if (wasDragging) {
      // 松手自动吸附到最近的左/右边缘并持久化
      pos.value = snapOrbPosition(coords.value.x, coords.value.y, metrics.value)
      coords.value = resolveOrbCoords(pos.value, metrics.value)
      saveStoredOrbPos(pos.value)
      suppressNextClick = true
      isSnapping.value = true
      if (snapTimer !== null) clearTimeout(snapTimer)
      snapTimer = setTimeout(() => {
        isSnapping.value = false
        snapTimer = null
      }, 240)
      return
    }

    if (allowTap) {
      options.onTap()
    }
  }

  function onPointerUp(event: PointerEvent): void {
    finishPointer(event, true)
  }

  function onPointerCancel(event: PointerEvent): void {
    finishPointer(event, false)
  }

  /** 点击事件（含键盘 Enter/Space 激活）：拖拽后的合成 click 忽略，键盘激活直接响应 */
  function onClick(event: MouseEvent): void {
    if (suppressNextClick) {
      suppressNextClick = false
      event.preventDefault()
      return
    }
    // PointerUp 已处理鼠标/触控轻点，此处只接管键盘触发的 click（detail === 0）
    if (event.detail === 0) {
      options.onTap()
    }
  }

  function onScroll(): void {
    const currentY = window.scrollY
    const delta = currentY - lastScrollY
    lastScrollY = currentY

    if (currentY < 48) {
      isScrollingDown.value = false
    } else if (delta > 4) {
      isScrollingDown.value = true
    } else if (delta < -4) {
      isScrollingDown.value = false
    }

    if (scrollStopTimer !== null) clearTimeout(scrollStopTimer)
    scrollStopTimer = setTimeout(() => {
      isScrollingDown.value = false
      scrollStopTimer = null
    }, 650)
  }

  onMounted(() => {
    lastScrollY = window.scrollY
    syncViewportAndClamp()
    window.addEventListener('resize', syncViewportAndClamp)
    window.visualViewport?.addEventListener('resize', syncViewportAndClamp)
    window.addEventListener('scroll', onScroll, { passive: true })
  })

  onBeforeUnmount(() => {
    window.removeEventListener('resize', syncViewportAndClamp)
    window.visualViewport?.removeEventListener('resize', syncViewportAndClamp)
    window.removeEventListener('scroll', onScroll)
    if (snapTimer !== null) clearTimeout(snapTimer)
    if (scrollStopTimer !== null) clearTimeout(scrollStopTimer)
    if (safeProbe && safeProbe.parentNode) {
      safeProbe.parentNode.removeChild(safeProbe)
      safeProbe = null
    }
  })

  return {
    pos,
    coords,
    viewport,
    safeInsets,
    metrics,
    isDragging,
    isSnapping,
    isHovered,
    isFocused,
    shouldDimOnScroll,
    syncViewportAndClamp,
    handlers: {
      onPointerDown,
      onPointerMove,
      onPointerUp,
      onPointerCancel,
      onClick,
    },
  }
}
