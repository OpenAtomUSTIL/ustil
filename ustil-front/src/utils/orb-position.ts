/* 悬浮球导航位置计算、坐标钳制、自动贴边、拖拽阈值与面板自适应朝向（纯函数，便于单测） */

export type OrbSide = 'left' | 'right'

export interface OrbPos {
  /** 停靠侧（默认右侧） */
  side: OrbSide
  /** 球体在可用垂直区间内的归一化位置 [0, 1]（1 = 底部，默认右下角） */
  yRatio: number
}

export interface ViewportSize {
  width: number
  height: number
}

export interface SafeInsets {
  top: number
  right: number
  bottom: number
  left: number
}

export interface OrbMetrics {
  size: number
  margin: number
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface PanelPlacement {
  /** 水平朝向：right = 右对齐向左展开，left = 左对齐向右展开 */
  side: OrbSide
  /** 垂直朝向：up = 向上展开，down = 向下展开 */
  vertical: 'up' | 'down'
}

export interface PanelRect {
  left: number
  top: number
  maxWidth: number
  maxHeight: number
  side: OrbSide
  vertical: 'up' | 'down'
}

export const ORB_STORAGE_KEY = 'ustil_nav_orb_pos'
export const ORB_DEFAULT_POS: OrbPos = { side: 'right', yRatio: 1 }
export const DRAG_THRESHOLD_PX = 5
export const DESKTOP_MARGIN_PX = 24
export const MOBILE_MARGIN_PX = 16
export const DESKTOP_ORB_SIZE_PX = 52
export const MOBILE_ORB_SIZE_PX = 56
export const MOBILE_BREAKPOINT_PX = 820
export const PANEL_DESKTOP_WIDTH_PX = 344 // ~21.5rem
export const PANEL_MAX_HEIGHT_PX = 576 // 36rem
export const PANEL_GAP_PX = 12

export function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(max, Math.max(min, value))
}

export function getOrbMetrics(
  viewport: ViewportSize,
  safeInsets: Partial<SafeInsets> = {},
): OrbMetrics {
  const isMobile = viewport.width <= MOBILE_BREAKPOINT_PX
  const size = isMobile ? MOBILE_ORB_SIZE_PX : DESKTOP_ORB_SIZE_PX
  const margin = isMobile ? MOBILE_MARGIN_PX : DESKTOP_MARGIN_PX
  const topSafe = Math.max(0, safeInsets.top ?? 0)
  const rightSafe = Math.max(0, safeInsets.right ?? 0)
  const bottomSafe = Math.max(0, safeInsets.bottom ?? 0)
  const leftSafe = Math.max(0, safeInsets.left ?? 0)

  const minX = leftSafe + margin
  const minY = topSafe + margin
  const maxX = Math.max(minX, viewport.width - rightSafe - margin - size)
  const maxY = Math.max(minY, viewport.height - bottomSafe - margin - size)

  return { size, margin, minX, maxX, minY, maxY }
}

/** 将任意坐标钳制在可视区内（考虑安全区与边距） */
export function clampOrbPoint(
  x: number,
  y: number,
  metrics: OrbMetrics,
): { x: number; y: number } {
  return {
    x: clamp(x, metrics.minX, metrics.maxX),
    y: clamp(y, metrics.minY, metrics.maxY),
  }
}

/** 根据已保存的停靠侧与垂直比例还原坐标 */
export function resolveOrbCoords(
  pos: OrbPos,
  metrics: OrbMetrics,
): { x: number; y: number } {
  const clampedRatio = clamp(pos.yRatio, 0, 1)
  const x = pos.side === 'left' ? metrics.minX : metrics.maxX
  const y = metrics.minY + clampedRatio * (metrics.maxY - metrics.minY)
  return clampOrbPoint(x, y, metrics)
}

/** 松手时吸附到最近的左/右视口边缘并计算归一化高度比例 */
export function snapOrbPosition(
  x: number,
  y: number,
  metrics: OrbMetrics,
): OrbPos {
  const clamped = clampOrbPoint(x, y, metrics)
  const centerX = clamped.x + metrics.size / 2
  const midpointX = (metrics.minX + metrics.maxX + metrics.size) / 2
  const side: OrbSide = centerX < midpointX ? 'left' : 'right'
  const usableY = Math.max(1, metrics.maxY - metrics.minY)
  const yRatio = clamp((clamped.y - metrics.minY) / usableY, 0, 1)
  return { side, yRatio }
}

/** 区分轻点（< 5px）与拖拽（≥ 5px） */
export function isDragGesture(
  dx: number,
  dy: number,
  threshold = DRAG_THRESHOLD_PX,
): boolean {
  return Math.hypot(dx, dy) >= threshold
}

/** 从 localStorage 安全读取悬浮球位置偏好，异常数据回退默认值 */
export function readStoredOrbPos(
  storage: Pick<Storage, 'getItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null,
): OrbPos {
  if (!storage) return { ...ORB_DEFAULT_POS }
  try {
    const raw = storage.getItem(ORB_STORAGE_KEY)
    if (!raw) return { ...ORB_DEFAULT_POS }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) return { ...ORB_DEFAULT_POS }
    const candidate = parsed as Record<string, unknown>
    const side = candidate.side === 'left' || candidate.side === 'right' ? candidate.side : null
    const yRatio = typeof candidate.yRatio === 'number' && Number.isFinite(candidate.yRatio)
      ? clamp(candidate.yRatio, 0, 1)
      : null
    if (side === null || yRatio === null) return { ...ORB_DEFAULT_POS }
    return { side, yRatio }
  } catch {
    return { ...ORB_DEFAULT_POS }
  }
}

/** 持久化悬浮球位置偏好（仅非敏感布局偏好） */
export function saveStoredOrbPos(
  pos: OrbPos,
  storage: Pick<Storage, 'setItem'> | null = typeof localStorage !== 'undefined' ? localStorage : null,
): void {
  if (!storage) return
  try {
    const safePos: OrbPos = {
      side: pos.side === 'left' ? 'left' : 'right',
      yRatio: clamp(Number.isFinite(pos.yRatio) ? pos.yRatio : 1, 0, 1),
    }
    storage.setItem(ORB_STORAGE_KEY, JSON.stringify(safePos))
  } catch {
    // 存储不可用或隐私模式静默降级
  }
}

/** 计算面板自适应朝向：始终向视口内侧弹出，上方空间不足则向下展开 */
export function computePanelPlacement(
  orbCoords: { x: number; y: number },
  viewport: ViewportSize,
  safeInsets: Partial<SafeInsets> = {},
  estimatedPanelHeight = 420,
  gap = PANEL_GAP_PX,
): PanelPlacement {
  const metrics = getOrbMetrics(viewport, safeInsets)
  const rect = computePanelRect(orbCoords, viewport, safeInsets, estimatedPanelHeight, gap)
  const orbCenterX = orbCoords.x + metrics.size / 2
  const side: OrbSide = orbCenterX <= viewport.width / 2 ? 'left' : 'right'
  return { side, vertical: rect.vertical }
}

/** 计算展开面板的精确坐标与最大尺寸，保证任意拖拽位置均不裁切、不溢出视口 */
export function computePanelRect(
  orbCoords: { x: number; y: number },
  viewport: ViewportSize,
  safeInsets: Partial<SafeInsets> = {},
  preferredHeight = 460,
  gap = PANEL_GAP_PX,
): PanelRect {
  const metrics = getOrbMetrics(viewport, safeInsets)
  const edgePad = viewport.width <= 480 ? 16 : 20
  const minLeft = (safeInsets.left ?? 0) + edgePad
  const maxRight = Math.max(minLeft, viewport.width - (safeInsets.right ?? 0) - edgePad)
  const minTop = (safeInsets.top ?? 0) + edgePad
  const maxBottom = Math.max(minTop, viewport.height - (safeInsets.bottom ?? 0) - edgePad)

  const maxWidth = Math.max(240, Math.min(PANEL_DESKTOP_WIDTH_PX, maxRight - minLeft))
  const orbCenterX = orbCoords.x + metrics.size / 2
  const viewportMidX = viewport.width / 2
  const side: OrbSide = orbCenterX <= viewportMidX ? 'left' : 'right'

  // 左半区停靠 → 面板左对齐向右展开；右半区停靠 → 面板右对齐向左展开
  const desiredLeft = side === 'left'
    ? orbCoords.x
    : orbCoords.x + metrics.size - maxWidth
  const left = clamp(desiredLeft, minLeft, Math.max(minLeft, maxRight - maxWidth))

  const spaceAbove = orbCoords.y - gap - minTop
  const spaceBelow = maxBottom - (orbCoords.y + metrics.size + gap)
  const vertical: 'up' | 'down' =
    spaceAbove >= preferredHeight
      ? 'up'
      : spaceBelow >= preferredHeight
        ? 'down'
        : spaceAbove >= spaceBelow
          ? 'up'
          : 'down'

  const availableHeight = vertical === 'up' ? spaceAbove : spaceBelow
  const maxHeight = Math.max(180, Math.min(PANEL_MAX_HEIGHT_PX, availableHeight))

  const top = vertical === 'up'
    ? clamp(orbCoords.y - gap - maxHeight, minTop, Math.max(minTop, maxBottom - maxHeight))
    : clamp(orbCoords.y + metrics.size + gap, minTop, Math.max(minTop, maxBottom - maxHeight))

  return { left, top, maxWidth, maxHeight, side, vertical }
}
