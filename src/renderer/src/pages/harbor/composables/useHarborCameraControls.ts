/**
 * useHarborCameraControls — 港景控制面板 M1 的镜头控制与遥测
 *
 * 职责：
 * - 复用页面现有的 OrbitControls 实例，提供俯仰 / 视距 / 世界 Y 高度的双向同步与重置
 * - 以页面级 rAF 同步相机俯仰/视距/高度读数与滚动 FPS
 * - 用同一采样循环统计最近约 1 秒的滚动 FPS，约每 400ms 发布一次；页面隐藏时暂停
 *
 * 约束：
 * - 不创建新的 WebGL 上下文或渲染循环，只在 phase === 'ready' 时采样与响应写入
 * - 面板写入时以「关闭阻尼 → update 清空遗留惯性 → 修改 → update」应用，
 *   避免鼠标拖动残留的阻尼增量与滑杆互相争抢；写入后立刻对齐读数
 */
import { onBeforeUnmount, ref, watch, type Ref } from 'vue'
import { MathUtils, Vector3, type PerspectiveCamera } from 'three'
import { HARBOR_CAMERA_LIMITS } from './harborCameraLimits'
import type { HarborPhase } from './useHarborLoading'

/** OrbitControls 实例的最小结构（只声明本 composable 依赖的成员，避免直接引用 three-stdlib） */
export interface HarborOrbitControlsLike {
  /** 被控件驱动的相机（即 TresCanvas 的活动相机） */
  object: PerspectiveCamera
  /** 环绕目标点 */
  target: Vector3
  /** 控件当前是否启用 */
  enabled: boolean
  /** 当前是否启用阻尼 */
  enableDamping: boolean
  minDistance: number
  maxDistance: number
  minPolarAngle: number
  maxPolarAngle: number
  /** 立即根据当前位置与增量更新相机姿态 */
  update: () => void
  /** 当前极角（弧度，自 +Y 轴起算） */
  getPolarAngle: () => number
  /** 设置极角（弧度）；内部会立即调用 update */
  setPolarAngle: (polarAngle: number) => void
}

/** OrbitControls 组件模板引用结构：Cientos 暴露 { instance }，父组件中 ref 自动解包 */
export interface HarborControlsHandle {
  instance?: HarborOrbitControlsLike
}

/** useHarborCameraControls 入参 */
export interface UseHarborCameraControlsOptions {
  /** 页面 OrbitControls 组件模板引用 */
  controls: Ref<HarborControlsHandle | null>
  /** 页面加载阶段；仅 ready 时采样与接受写入 */
  phase: Ref<HarborPhase>
  /** 初始环绕目标（重置与高度偏移基准） */
  defaultTarget: Vector3
  /** 初始相机位置（重置用） */
  defaultPosition: Vector3
}

/** useHarborCameraControls 返回值 */
export interface HarborCameraControls {
  /** 相机相对目标点的仰角（度，已按界面精度取整） */
  pitch: Ref<number>
  /** 相机到目标点的距离（米，取整） */
  distance: Ref<number>
  /** 环绕目标的世界 Y 相对初始值的偏移（米，±30 内，1 位小数） */
  height: Ref<number>
  /** 最近滚动窗口的 FPS；未开始采样或页面隐藏时为 null */
  fps: Ref<number | null>
  /** 设置俯仰（度）并立即对齐相机 */
  setPitch: (value: number) => void
  /** 设置视距（米）并立即对齐相机 */
  setDistance: (value: number) => void
  /** 设置世界 Y 高度偏移（米）并立即对齐相机 */
  setHeight: (value: number) => void
  /** 恢复默认机位（位置与目标点） */
  resetCamera: () => void
}

// ── 纯数学辅助 ────────────────────────────────────────────────
/** 数值夹取 */
function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/** 四舍五入到指定小数位 */
function roundTo(value: number, digits: number): number {
  const factor = 10 ** digits
  return Math.round(value * factor) / factor
}

/** FPS 发布间隔（毫秒）；采样窗口约 1 秒 */
const FPS_PUBLISH_INTERVAL = 400
/** FPS 滚动窗口长度（毫秒） */
const FPS_WINDOW = 1000
/**
 * 组合式函数：复用页面 OrbitControls 的镜头控制与遥测
 *
 * @param options 控件引用、加载阶段与默认机位
 * @returns 镜头读数、FPS 与写入方法
 */
export function useHarborCameraControls(
  options: UseHarborCameraControlsOptions
): HarborCameraControls {
  // ── 默认机位（克隆一份，避免外部状态影响重置基准） ──
  const defaultTarget = options.defaultTarget.clone()
  const defaultPosition = options.defaultPosition.clone()

  // ── 初始读数（按默认机位计算，ready 采样前也能给出稳定初值） ──
  const initialOffset = defaultPosition.clone().sub(defaultTarget)

  const pitch = ref(
    roundTo(
      MathUtils.radToDeg(Math.atan2(initialOffset.y, Math.hypot(initialOffset.x, initialOffset.z))),
      1
    )
  )
  const distance = ref(Math.round(initialOffset.length()))
  const height = ref(0)
  const fps = ref<number | null>(null)

  // ── 采样用临时对象（复用以避免每帧分配） ────────────────────
  const workOffset = new Vector3()

  // ── 采样循环状态 ────────────────────────────────────────────
  let rafId = 0
  let running = false
  /** 滚动窗口内的帧时间戳（performance.now 毫秒） */
  const frameTimes: number[] = []
  let lastPublishAt = 0

  /** 读取当前阶段可用且控件已挂载的实例；仅 ready 阶段可用 */
  function getReadyControls(): HarborOrbitControlsLike | null {
    if (options.phase.value !== 'ready') return null
    return options.controls.value?.instance ?? null
  }

  /**
   * 从 OrbitControls 与相机同步全部读数/姿态
   *
   * @param instance OrbitControls 实例
   * @param force 为 true 时忽略变化阈值与取整比较，直接写入
   */
  function syncReadouts(instance: HarborOrbitControlsLike, force: boolean): void {
    const camera = instance.object

    // ── 镜头读数：按实际相机与目标点计算，避免依赖控件内部缓存 ──
    workOffset.copy(camera.position).sub(instance.target)
    const totalDistance = workOffset.length()
    const horizontalDistance = Math.hypot(workOffset.x, workOffset.z)
    const nextPitch = roundTo(MathUtils.radToDeg(Math.atan2(workOffset.y, horizontalDistance)), 1)
    const nextDistance = Math.round(totalDistance)
    const nextHeight = roundTo(
      clamp(
        instance.target.y - defaultTarget.y,
        HARBOR_CAMERA_LIMITS.minHeight,
        HARBOR_CAMERA_LIMITS.maxHeight
      ),
      1
    )
    if (force || nextPitch !== pitch.value) pitch.value = nextPitch
    if (force || nextDistance !== distance.value) distance.value = nextDistance
    if (force || nextHeight !== height.value) height.value = nextHeight
  }

  /**
   * 以无阻尼方式立即应用一次控件写入
   *
   * 先关闭阻尼并 update 一次，把鼠标拖动遗留的惯性增量一次吸收并清零；
   * 再执行修改并 update，使滑杆结果稳定落在目标值，不与残余惯性互相争抢。
   *
   * @param instance OrbitControls 实例
   * @param mutate 修改相机/目标点的动作
   */
  function applyControlChange(instance: HarborOrbitControlsLike, mutate: () => void): void {
    const previousDamping = instance.enableDamping
    instance.enableDamping = false
    try {
      instance.update()
      mutate()
      instance.update()
    } finally {
      instance.enableDamping = previousDamping
    }
  }

  // ── FPS 滚动采样 ───────────────────────────────────────────
  /**
   * 记录一帧并按约 400ms 间隔发布滚动窗口 FPS
   *
   * @param now rAF 提供的时间戳（毫秒）
   */
  function sampleFps(now: number): void {
    if (document.hidden) return
    frameTimes.push(now)
    const cutoff = now - FPS_WINDOW
    while (frameTimes.length > 0 && frameTimes[0] < cutoff) frameTimes.shift()
    if (now - lastPublishAt < FPS_PUBLISH_INTERVAL || frameTimes.length < 2) return
    const span = frameTimes[frameTimes.length - 1] - frameTimes[0]
    if (span <= 0) return
    fps.value = Math.round(((frameTimes.length - 1) * 1000) / span)
    lastPublishAt = now
  }

  /** 页面 rAF 回调：同步镜头读数/姿态并采集 FPS（不执行任何渲染） */
  function sampleFrame(now: number): void {
    if (!running) return
    const instance = getReadyControls()
    if (instance) {
      syncReadouts(instance, false)
      sampleFps(now)
    }
    rafId = requestAnimationFrame(sampleFrame)
  }

  /** 开始采样：清零 FPS 窗口并立即对齐一次镜头读数与姿态 */
  function startSampling(instance: HarborOrbitControlsLike): void {
    if (running) return
    running = true
    frameTimes.length = 0
    fps.value = null
    lastPublishAt = performance.now()
    syncReadouts(instance, true)
    rafId = requestAnimationFrame(sampleFrame)
  }

  /** 停止采样：取消 rAF 并清空 FPS 读数 */
  function stopSampling(): void {
    if (!running) return
    running = false
    cancelAnimationFrame(rafId)
    rafId = 0
    frameTimes.length = 0
    fps.value = null
  }

  /** 页面可见性变化：丢弃后台期间的采样，回到前台后重新开窗 */
  function handleVisibilityChange(): void {
    frameTimes.length = 0
    fps.value = null
    lastPublishAt = performance.now()
  }

  // ── 面板写入（仅 ready 阶段生效） ───────────────────────────
  /**
   * 设置相机仰角（度），保持方位与视距不变
   *
   * @param value 相机相对目标点的仰角
   */
  function setPitch(value: number): void {
    const instance = getReadyControls()
    if (!instance || !Number.isFinite(value)) return
    // 取控件极角约束与面板量程的交集：无论鼠标轨道旋转还是滑杆写入都落在 0°–90°
    const minElevation = Math.max(
      HARBOR_CAMERA_LIMITS.minPitch,
      90 - MathUtils.radToDeg(instance.maxPolarAngle)
    )
    const maxElevation = Math.min(
      HARBOR_CAMERA_LIMITS.maxPitch,
      90 - MathUtils.radToDeg(instance.minPolarAngle)
    )
    const elevation = clamp(value, minElevation, maxElevation)
    const polarAngle = MathUtils.degToRad(90 - elevation)
    applyControlChange(instance, () => {
      instance.setPolarAngle(polarAngle)
    })
    syncReadouts(instance, true)
  }

  /**
   * 设置相机到目标点的距离（米），保持当前方位与俯仰不变
   *
   * @param value 视距
   */
  function setDistance(value: number): void {
    const instance = getReadyControls()
    if (!instance || !Number.isFinite(value)) return
    const camera = instance.object
    const targetDistance = clamp(value, instance.minDistance, instance.maxDistance)
    applyControlChange(instance, () => {
      workOffset.copy(camera.position).sub(instance.target)
      if (workOffset.lengthSq() < 1e-10) workOffset.copy(defaultPosition).sub(defaultTarget)
      workOffset.setLength(targetDistance)
      camera.position.copy(instance.target).add(workOffset)
    })
    syncReadouts(instance, true)
  }

  /**
   * 设置环绕目标的世界 Y 高度偏移（米）；同时平移相机与目标点，保持视距、俯仰与方位不变
   *
   * @param value 相对初始 target.y 的偏移
   */
  function setHeight(value: number): void {
    const instance = getReadyControls()
    if (!instance || !Number.isFinite(value)) return
    const targetY =
      defaultTarget.y + clamp(value, HARBOR_CAMERA_LIMITS.minHeight, HARBOR_CAMERA_LIMITS.maxHeight)
    applyControlChange(instance, () => {
      const delta = targetY - instance.target.y
      instance.target.y += delta
      instance.object.position.y += delta
    })
    syncReadouts(instance, true)
  }

  /** 恢复默认机位：清空阻尼惯性后把目标点与相机位置还原到默认值 */
  function resetCamera(): void {
    const instance = getReadyControls()
    if (!instance) return
    applyControlChange(instance, () => {
      instance.target.copy(defaultTarget)
      instance.object.position.copy(defaultPosition)
    })
    syncReadouts(instance, true)
  }

  // ── 生命周期：仅 ready + 控件存在时采样 ─────────────────────
  watch(
    [() => options.phase.value, () => options.controls.value?.instance ?? null],
    ([phaseValue, instance]) => {
      if (phaseValue === 'ready' && instance) startSampling(instance)
      else stopSampling()
    },
    { immediate: true }
  )

  document.addEventListener('visibilitychange', handleVisibilityChange)
  onBeforeUnmount(() => {
    stopSampling()
    document.removeEventListener('visibilitychange', handleVisibilityChange)
  })

  return {
    pitch,
    distance,
    height,
    fps,
    setPitch,
    setDistance,
    setHeight,
    resetCamera
  }
}
