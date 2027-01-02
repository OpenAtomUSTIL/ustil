import { describe, expect, it } from 'vitest'
import {
  ORB_DEFAULT_POS,
  ORB_STORAGE_KEY,
  clampOrbPoint,
  computePanelPlacement,
  computePanelRect,
  getOrbMetrics,
  isDragGesture,
  readStoredOrbPos,
  resolveOrbCoords,
  saveStoredOrbPos,
  snapOrbPosition,
} from '../orb-position'

describe('orb-position', () => {
  it('桌面与移动端尺寸、边距及安全区计算正确', () => {
    const desktop = getOrbMetrics({ width: 1512, height: 900 })
    expect(desktop.size).toBe(52)
    expect(desktop.margin).toBe(24)
    expect(desktop.minX).toBe(24)
    expect(desktop.maxX).toBe(1512 - 24 - 52)
    expect(desktop.maxY).toBe(900 - 24 - 52)

    const mobile = getOrbMetrics(
      { width: 390, height: 844 },
      { top: 44, right: 0, bottom: 34, left: 0 },
    )
    expect(mobile.size).toBe(56)
    expect(mobile.margin).toBe(16)
    expect(mobile.minY).toBe(60)
    expect(mobile.maxY).toBe(844 - 34 - 16 - 56)
  })

  it('坐标钳制保证任意极端坐标均不越界', () => {
    const metrics = getOrbMetrics({ width: 800, height: 600 })
    expect(clampOrbPoint(-999, -50, metrics)).toEqual({ x: metrics.minX, y: metrics.minY })
    expect(clampOrbPoint(5000, 5000, metrics)).toEqual({ x: metrics.maxX, y: metrics.maxY })
    expect(clampOrbPoint(200, 150, metrics)).toEqual({ x: 200, y: 150 })
  })

  it('默认停靠右下角，拖拽松手自动吸附到最近左/右边缘', () => {
    const metrics = getOrbMetrics({ width: 1280, height: 800 })
    const defCoords = resolveOrbCoords(ORB_DEFAULT_POS, metrics)
    expect(defCoords).toEqual({ x: metrics.maxX, y: metrics.maxY })

    const snappedLeft = snapOrbPosition(120, 400, metrics)
    expect(snappedLeft.side).toBe('left')
    expect(snappedLeft.yRatio).toBeGreaterThan(0.4)
    expect(snappedLeft.yRatio).toBeLessThan(0.6)
    expect(resolveOrbCoords(snappedLeft, metrics).x).toBe(metrics.minX)

    const snappedRight = snapOrbPosition(1100, 0, metrics)
    expect(snappedRight.side).toBe('right')
    expect(snappedRight.yRatio).toBe(0)
  })

  it('严格区分轻点（< 5px）与拖拽（≥ 5px）', () => {
    expect(isDragGesture(0, 0)).toBe(false)
    expect(isDragGesture(3, 3)).toBe(false) // hypot ≈ 4.24 < 5
    expect(isDragGesture(4, 4)).toBe(true)  // hypot ≈ 5.66 >= 5
    expect(isDragGesture(5, 0)).toBe(true)  // hypot = 5 >= 5
    expect(isDragGesture(0, 5)).toBe(true)  // hypot = 5 >= 5
  })

  it('localStorage 位置恢复与损坏数据回退默认值', () => {
    const store = new Map<string, string>()
    const fakeStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
    }

    expect(readStoredOrbPos(fakeStorage)).toEqual(ORB_DEFAULT_POS)

    saveStoredOrbPos({ side: 'left', yRatio: 0.35 }, fakeStorage)
    expect(store.get(ORB_STORAGE_KEY)).toBe('{"side":"left","yRatio":0.35}')
    expect(readStoredOrbPos(fakeStorage)).toEqual({ side: 'left', yRatio: 0.35 })

    store.set(ORB_STORAGE_KEY, '{broken json')
    expect(readStoredOrbPos(fakeStorage)).toEqual(ORB_DEFAULT_POS)

    store.set(ORB_STORAGE_KEY, JSON.stringify({ side: 'top', yRatio: 'abc' }))
    expect(readStoredOrbPos(fakeStorage)).toEqual(ORB_DEFAULT_POS)

    const throwingStorage = {
      getItem: () => { throw new Error('blocked') },
      setItem: () => { throw new Error('blocked') },
    }
    expect(readStoredOrbPos(throwingStorage)).toEqual(ORB_DEFAULT_POS)
    expect(() => saveStoredOrbPos({ side: 'left', yRatio: 0.5 }, throwingStorage)).not.toThrow()
  })

  it('面板自适应朝向：左/右内侧展开 + 上/下翻转，且任意位置均不溢出视口', () => {
    const vp = { width: 1280, height: 800 }
    const metrics = getOrbMetrics(vp)

    // 右下角停靠 → 向左、向上展开
    const bottomRight = resolveOrbCoords({ side: 'right', yRatio: 1 }, metrics)
    const brPlacement = computePanelPlacement(bottomRight, vp)
    expect(brPlacement).toEqual({ side: 'right', vertical: 'up' })
    const brRect = computePanelRect(bottomRight, vp)
    expect(brRect.left + brRect.maxWidth).toBeLessThanOrEqual(vp.width)
    expect(brRect.top).toBeGreaterThanOrEqual(0)

    // 左上角停靠 → 向右、向下展开
    const topLeft = resolveOrbCoords({ side: 'left', yRatio: 0 }, metrics)
    const tlPlacement = computePanelPlacement(topLeft, vp)
    expect(tlPlacement).toEqual({ side: 'left', vertical: 'down' })
    const tlRect = computePanelRect(topLeft, vp)
    expect(tlRect.left).toBeGreaterThanOrEqual(0)
    expect(tlRect.top + tlRect.maxHeight).toBeLessThanOrEqual(vp.height)

    // 窄屏 390×640 任意停靠点均严格在视口边界内
    const mobileVp = { width: 390, height: 640 }
    const mobileMetrics = getOrbMetrics(mobileVp, { top: 20, bottom: 20 })
    for (const side of ['left', 'right'] as const) {
      for (const yRatio of [0, 0.25, 0.5, 0.75, 1]) {
        const c = resolveOrbCoords({ side, yRatio }, mobileMetrics)
        const rect = computePanelRect(c, mobileVp, { top: 20, bottom: 20 })
        expect(rect.left).toBeGreaterThanOrEqual(0)
        expect(rect.left + rect.maxWidth).toBeLessThanOrEqual(mobileVp.width)
        expect(rect.top).toBeGreaterThanOrEqual(0)
        expect(rect.top + rect.maxHeight).toBeLessThanOrEqual(mobileVp.height)
      }
    }
  })
})
