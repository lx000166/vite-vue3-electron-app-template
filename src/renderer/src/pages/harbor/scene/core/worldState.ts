/**
 * 港景运行时动态状态 — 原版上下文 c 的动态部分与天气调度
 *
 * - weather：原版 Ag：雨势/日照波形 + 彩虹、灯塔事件的自动调度（R/L 键手动触发）
 * - onUpdate：各模块注册的每帧更新（船摇、缆绳、海鸥、雨、涟漪等）
 * - addPerch / addDrip：屋顶/栏杆停栖点与滴水点，由 fx 模块消费
 * - boats：船只模块注册的动态条目
 *
 * 由 HarborRuntime 持有并每帧驱动；卸载时 reset 清理。不含渲染器/场景。
 */
import { Vector3, type Object3D } from 'three'
import { HARBOR_UNIFORMS } from '../materials/uniforms'
import type { HarborBoatSpec } from '../data/layout'

/** 天气/事件状态（原版 weather.state；同时可由 FX 模块读取） */
export interface HarborWeatherState {
  /** 雨量 0–1（彩虹出现时降至约 0.2） */
  rain: number
  /** 日照强度约 0.9–1.08 */
  sun: number
  /** 彩虹强度 0–1 */
  rainbow: number
  /** 灯塔事件强度 0–1 */
  lighthouse: number
}

/** 海鸥停栖点（原版 perches） */
export interface HarborPerch {
  /** 所属模型根（局部坐标相对它） */
  object: Object3D
  local: Vector3
  /** rail / roof 等类别 */
  kind: string
}

/** 滴水点（原版 drips） */
export interface HarborDrip {
  object: Object3D
  local: Vector3
  /** 滴水间隔（秒） */
  interval: number
}

/** 船只模块注册的动态条目（原版 boats） */
export interface HarborBoatRuntime {
  group: Object3D
  def: HarborBoatSpec
}

/** 每帧更新回调（原版 onUpdate）：time 为累计秒，delta 为本帧秒 */
export type HarborUpdate = (time: number, delta: number) => void

/** 港景动态世界状态 */
export interface HarborWorldState {
  readonly weather: HarborWeatherState
  readonly perches: HarborPerch[]
  readonly drips: HarborDrip[]
  readonly boats: HarborBoatRuntime[]
  /** 注册每帧更新 */
  onUpdate(fn: HarborUpdate): void
  /** 每帧执行更新（单个回调异常会被移除，不阻断其余回调） */
  runUpdates(time: number, delta: number): void
  /** 注册海鸥停栖点 */
  addPerch(object: Object3D, x: number, y: number, z: number, kind?: string): void
  /** 注册滴水点 */
  addDrip(object: Object3D, x: number, y: number, z: number, interval?: number): void
  /** 立即触发彩虹事件 */
  triggerRainbow(): void
  /** 立即触发灯塔事件 */
  triggerLighthouse(): void
  /** 每帧推进天气与事件强度，同步 uRain/uSun */
  updateWeather(time: number): void
  /** 清空动态状态并恢复初始天气 */
  reset(): void
}

/** 原版缓入缓出（smoothstep 0→1） */
function smoothRange(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** 原版窗口脉冲 Ud：在 [0,total] 的 rise 段升、末尾 fall 段降 */
function pulseWindow(x: number, total: number, rise: number, fall: number): number {
  if (x < 0 || x > total) return 0
  return smoothRange(0, rise, x) * (1 - smoothRange(total - fall, total, x))
}

/**
 * 创建动态世界状态（每次运行时挂载一份）。
 *
 * @param params 可选 URL 参数（支持 ?rainbow / ?lighthouse 强制事件常亮，便于截图/调试）
 */
export function createHarborWorldState(params?: URLSearchParams): HarborWorldState {
  const search =
    params ??
    (typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : new URLSearchParams())
  /** URL 强制天气事件（原版 t = {rainbow: s.has('rainbow'), lighthouse: s.has('lighthouse')}) */
  const forced = { rainbow: search.has('rainbow'), lighthouse: search.has('lighthouse') }
  const weather: HarborWeatherState = { rain: 1, sun: 1, rainbow: 0, lighthouse: 0 }
  /** 下次彩虹事件时间（秒） */
  let nextRainbow = 45
  /** 下次灯塔事件时间（秒） */
  let nextLighthouse = 95
  /** 当前累计时间 */
  let time = 0
  let updates: HarborUpdate[] = []
  let perches: HarborPerch[] = []
  let drips: HarborDrip[] = []
  let boats: HarborBoatRuntime[] = []

  /** 推进天气调度并与原版 Ag 的公式/初值一致 */
  function updateWeather(t: number): void {
    const now = t
    time = now
    if (now > nextRainbow + 18) nextRainbow = now + 140 + Math.random() * 110
    if (now > nextLighthouse + 9) nextLighthouse = now + 170 + Math.random() * 150
    const rainbowPulse = pulseWindow(now - nextRainbow, 17, 3.5, 4)
    weather.rainbow = forced.rainbow ? 1 : pulseWindow(now - nextRainbow - 3, 12, 3, 4)
    weather.lighthouse = forced.lighthouse ? 1 : pulseWindow(now - nextLighthouse, 8, 0.6, 1.5)
    weather.rain = 1 - 0.8 * rainbowPulse
    weather.sun =
      0.97 + 0.07 * Math.sin(now * 0.11) * Math.sin(now * 0.047 + 1.3) + 0.04 * rainbowPulse
    HARBOR_UNIFORMS.uRain.value = weather.rain
    HARBOR_UNIFORMS.uSun.value = weather.sun
  }

  /** 执行所有每帧回调 */
  function runUpdates(t: number, delta: number): void {
    for (const update of updates) {
      try {
        update(t, delta)
      } catch (error) {
        console.error(error instanceof Error ? error.stack || error : error)
        updates = updates.filter((entry) => entry !== update)
      }
    }
  }

  /** 注册更新回调 */
  function onUpdate(fn: HarborUpdate): void {
    updates.push(fn)
  }

  /** 注册停栖点 */
  function addPerch(object: Object3D, x: number, y: number, z: number, kind = 'rail'): void {
    perches.push({ object, local: new Vector3(x, y, z), kind })
  }

  /** 注册滴水点 */
  function addDrip(object: Object3D, x: number, y: number, z: number, interval = 2.5): void {
    drips.push({ object, local: new Vector3(x, y, z), interval })
  }

  /** 立即触发彩虹 */
  function triggerRainbow(): void {
    nextRainbow = time
  }

  /** 立即触发灯塔事件 */
  function triggerLighthouse(): void {
    nextLighthouse = time
  }

  /** 恢复初始状态（重新挂载/卸载时） */
  function reset(): void {
    forced.rainbow = false
    forced.lighthouse = false
    nextRainbow = 45
    nextLighthouse = 95
    time = 0
    updates = []
    perches = []
    drips = []
    boats = []
    weather.rain = 1
    weather.sun = 1
    weather.rainbow = 0
    weather.lighthouse = 0
    HARBOR_UNIFORMS.uRain.value = 1
    HARBOR_UNIFORMS.uSun.value = 1
  }

  return {
    weather,
    get perches() {
      return perches
    },
    get drips() {
      return drips
    },
    get boats() {
      return boats
    },
    onUpdate,
    runUpdates,
    addPerch,
    addDrip,
    triggerRainbow,
    triggerLighthouse,
    updateWeather,
    reset
  }
}
