<script setup lang="ts">
/**
 * HarborRuntime — 港景全局运行时（TresCanvas 内层容器组件）
 *
 * 职责：
 * - 默认插槽承载世界组件（HarborBase / HarborLandscape / HarborBuildings / HarborProps / HarborBoats / HarborFx）
 * - 提供原版全局光照：半球光 + 暖色平行光（3072² 阴影、每 3 帧更新、预热两帧）
 * - 通过 useTresContext / useLoop 接管全部渲染：
 *   天气与 onUpdate → 平面反射（水/地隔帧交替）→ 阴影节奏 → 主 RT →
 *   Bloom 横/纵 → 描边调色合成 → 画质（原版 5 档 DPR/MSAA：默认自动，手动选档后固定）
 * - 拥有共享资源（材质库 / 几何缓存 / 反射 RT / 动态世界状态）的创建与释放
 * - R / L 键触发彩虹 / 灯塔事件（与 t= 捕获模式、?q= 固定档位一致）
 * - 页面加载门禁：sceneComplete=false 时不渲染/不计画质；场景模块全部挂载后完成预热帧并 emit('ready')
 * - 主画面合成之后，用同一 renderer 在左下角叠加做旧黄铜风玫瑰指南针（独立 HUD 小场景）
 */
import { useLoop, useTresContext } from '@tresjs/core'
import {
  Color,
  PCFShadowMap,
  SRGBColorSpace,
  Vector3,
  type Camera,
  type DirectionalLight,
  type PerspectiveCamera,
  type WebGLRenderer
} from 'three'
import {
  HARBOR_DEFAULT_AUTO_QUALITY_LEVEL,
  HARBOR_QUALITY_LEVELS,
  type HarborQualityApplyMode,
  type HarborQualityLevel,
  type HarborQualityMode,
  type HarborQualityState
} from './core/quality'
import { HARBOR_UNIFORMS } from './materials/uniforms'
import { batchReadyHarborRoots, disposeHarborBatching } from './core/batching'
import { createHarborPostPipeline, type HarborPostPipeline } from './core/postfx'
import { createHarborCompassHud, type HarborCompassHud } from './hud/compassHud'
import { disposeHarborBuildContext, getHarborBuildContext, setHarborCamera } from './resources'

const ctx = useTresContext()
const loop = useLoop()
/** TresCanvas 托管的渲染器实例（所有 pass 共用） */
const renderer = ctx.renderer.instance as unknown as WebGLRenderer
/** 本挂载周期的共享资源与 TS builder 上下文 */
const harbor = getHarborBuildContext()
const camera = ctx.camera.activeCamera as unknown as { value: PerspectiveCamera | undefined }
const scene = ctx.scene

// ── 页面加载门禁 ─────────────────────────────
/**
 * sceneComplete 由页面 loading 编排传入：所有场景组件（含异步贴图）挂载完成前为 false。
 * 此时 runtime 不渲染、不推进时间/天气、不采集画质样本；避免加载卡顿造成自适应降档。
 * 完成后先跑 4 个预热帧再 emit('ready')，页面据此淡出 loading 遮罩。
 * qualityMode 控制画质：auto 沿用原版 5 档自适应；手动 0–4 档会关闭自动升降。
 */
const props = withDefaults(
  defineProps<{
    sceneComplete?: boolean
    /** 画质模式：auto = 5 档自适应；0–4 = 手动固定档位（?q= 调试参数始终优先） */
    qualityMode?: HarborQualityMode
  }>(),
  { sceneComplete: false, qualityMode: 'auto' }
)
const emit = defineEmits<{
  ready: []
  /** 当前实际画质快照：档位、实际像素比、MSAA 与生效模式 */
  'quality-state': [state: HarborQualityState]
}>()

// 每次进入页面从 0 开始时间，避免重复进入时继承上次的天气/风摆相位
HARBOR_UNIFORMS.uTime.value = 0

// ── 原版画质档位（共享 5 档定义见 scene/core/quality.ts）与自适应阈值 ─────
/** 主渲染像素上限（对应原版 5.2M） */
const MAX_PIXELS = 5_200_000
/** 尺寸变化后保持静止多久才恢复自适应画质采样（毫秒） */
const VIEWPORT_SETTLE_MS = 250
/** 读取查询参数（兼容 location.search 与 Hash 路由内 query） */
function readSearchParams(): URLSearchParams {
  const params = new URLSearchParams(window.location.search)
  const hash = window.location.hash
  const questionMark = hash.indexOf('?')
  if (questionMark >= 0) {
    const hashParams = new URLSearchParams(hash.slice(questionMark + 1))
    for (const [key, value] of hashParams) {
      if (!params.has(key)) params.set(key, value)
    }
  }
  return params
}
const searchParams = readSearchParams()
/** ?nobatch 关闭静态合批（原版调试口，亦用于对照合批前后画面） */
const noBatch = searchParams.has('nobatch')
/** ?q=0..4 调试固定画质档位；未提供为 -1（由容器下发的 qualityMode 决定自动/手动） */
const fixedQuality: number = searchParams.has('q')
  ? Math.max(0, Math.min(4, Number(searchParams.get('q')) || 0))
  : -1
/** 解析画质模式对应的目标档位：auto 从原版默认 2 档开始，数字即手动固定档位 */
function resolveModeLevel(mode: HarborQualityMode): HarborQualityLevel {
  return mode === 'auto' ? HARBOR_DEFAULT_AUTO_QUALITY_LEVEL : mode
}

/** 当前实际生效的画质模式（?q= 调试固定优先级最高） */
function resolveApplyMode(): HarborQualityApplyMode {
  if (fixedQuality >= 0) return 'url'
  return props.qualityMode === 'auto' ? 'auto' : 'manual'
}

/** 当前画质档位（自动模式从 2 开始与原版一致；手动由 qualityMode 固定） */
let qualityLevel: HarborQualityLevel =
  fixedQuality >= 0 ? (fixedQuality as HarborQualityLevel) : resolveModeLevel(props.qualityMode)
/** 自动升级的上限（原版 g=4；降档后把上限压到当前档） */
let qualityCeiling: HarborQualityLevel = 4
let qualityWindowTime = 0
let qualityWindowFrames = 0
let qualityCooldown = 1.5
/** 画质快照是否需要回传给页面（档位/DPR/MSAA/模式变化后置 true，避免每帧 emit） */
let qualityStateDirty = true
/** 当前帧的原始 delta（秒，未截断；供自适应画质窗口使用） */
let frameDelta = 0
/** 上一次成功应用的视口/画质 key（CSS 尺寸 + 有效像素比 + MSAA） */
let appliedViewportKey = ''
/** 最近一次视口或画质变更的时间（performance.now） */
let lastViewportChangeAt = -Infinity
/** 本帧是否必须同时刷新两路反射（尺寸/像素比/采样或 MSAA 变更导致 RT 刚重建） */
let forceReflectionRender = false

/** 重置自动画质的统计窗口与冷却时间（重新进入、切换模式时调用） */
function resetQualitySampling(cooldown: number): void {
  qualityWindowTime = 0
  qualityWindowFrames = 0
  qualityCooldown = cooldown
}

/** 向页面回传当前实际画质快照（仅在状态变化后的渲染帧调用） */
function publishQualityState(): void {
  if (!qualityStateDirty) return
  qualityStateDirty = false
  emit('quality-state', {
    level: qualityLevel,
    pixelRatio: renderer.getPixelRatio(),
    samples: HARBOR_QUALITY_LEVELS[qualityLevel].samples,
    mode: resolveApplyMode()
  })
}

// ── 渲染器与后处理 ────────────────────────────────────────────
renderer.shadowMap.enabled = true
renderer.shadowMap.type = PCFShadowMap
renderer.shadowMap.autoUpdate = false
renderer.outputColorSpace = SRGBColorSpace
renderer.info.autoReset = false
renderer.setClearColor(new Color(harbor.PAL.skyMid), 1)
const post: HarborPostPipeline = createHarborPostPipeline(renderer)
/**
 * 左下角做旧黄铜风玫瑰 HUD：同一 WebGLRenderer 在主画面合成之后用 scissor 叠加。
 * 创建/构建失败只记录错误并跳过 HUD，不影响港景主体加载。
 */
let compassHud: HarborCompassHud | null = null
try {
  compassHud = createHarborCompassHud(harbor.mats, harbor.PAL)
} catch (error) {
  console.error('[harbor] 指南针 HUD 创建失败', error)
}

// ── 全局光照参数（原版） ────────────────────────
/** 平行光位置：原版太阳方向（归一化后 × 90） */
const sunPosition = new Vector3(...harbor.L.SUN_DIR).normalize().multiplyScalar(90)

/** 在挂载后把方向光配置成原版太阳：3072² 阴影、覆盖港区的正交范围、每 3 帧更新 */
function configureSunLight(): void {
  const light = scene.value.getObjectByName('harbor-sun') as DirectionalLight | undefined
  if (!light) return
  light.castShadow = true
  light.shadow.mapSize.set(3072, 3072)
  Object.assign(light.shadow.camera, {
    left: -46,
    right: 46,
    top: 46,
    bottom: -46,
    near: 20,
    far: 170
  })
  light.shadow.camera.updateProjectionMatrix()
  light.shadow.bias = -0.0004
  light.shadow.normalBias = 0.035
  light.shadow.radius = 2.5
}

/** 主相机需要启用 layer 1（NOREFLECT 小件不参与反射，但主视图可见）；并同步给 FX 读取 */
function syncActiveCamera(active: Camera | undefined): void {
  active?.layers.enable(harbor.LAYER_NOREFLECT)
  setHarborCamera(active as PerspectiveCamera | undefined)
}

// ── 画质：像素比/尺寸/RT 重建 ────────────────────────────────
/**
 * 从 TresJS 托管的容器尺寸与当前画质档位，计算一次完整的视口配置。
 *
 * @returns 视口配置；容器尺寸尚未就绪时返回 null
 */
function resolveViewport(): {
  width: number
  height: number
  pixelRatio: number
  samples: number
  key: string
} | null {
  const width = ctx.sizes.width.value || window.innerWidth
  const height = ctx.sizes.height.value || window.innerHeight
  if (!width || !height) return null
  const quality = HARBOR_QUALITY_LEVELS[qualityLevel]
  // 最高档跟随系统 DPR（限制在 1.5–2），其余档位使用固定像素比
  const targetPixelRatio =
    qualityLevel === HARBOR_QUALITY_LEVELS.length - 1
      ? Math.min(2, Math.max(1.5, window.devicePixelRatio || 1))
      : quality.pr
  const pixelRatio = Math.min(targetPixelRatio, Math.sqrt(MAX_PIXELS / (width * height)))
  return {
    width,
    height,
    pixelRatio,
    samples: quality.samples,
    key: `${width}|${height}|${pixelRatio}|${quality.samples}`
  }
}

/**
 * 在帧首同步视口与画质对应的全部渲染资源。
 *
 * - 尺寸只认 TresJS 的 ctx.sizes（其 setSize / 相机 aspect 也使用同一来源），不再单独监听
 *   window.resize；尺寸、宽高比、像素比和后处理/两路反射 RT 一次算完，避免一帧内混用新旧值。
 * - TresJS 的设备 DPR watcher 若回写了 renderer 的像素比，下一帧这里也会检测并纠正。
 * - 任何 RT 重建都会清空其内容，而反射是隔帧交替渲染的；因此标记本帧强制重绘两路反射，
 *   否则某一路会在当前帧采样到刚清空的反射纹理，表现为水面/地面闪烁。
 * - 尺寸或画质变更时重置画质采样窗口，并在窗口稳定前冻结升降档，避免缩放掉帧引发画质抖动。
 *
 * @returns 本次是否重新应用了视口/画质设置
 */
function syncViewport(): boolean {
  const viewport = resolveViewport()
  if (!viewport) return false
  const rendererPixelRatio = renderer.getPixelRatio()
  if (
    viewport.key === appliedViewportKey &&
    Math.abs(rendererPixelRatio - viewport.pixelRatio) < 1e-4
  ) {
    return false
  }

  renderer.setPixelRatio(viewport.pixelRatio)
  renderer.setSize(viewport.width, viewport.height)
  const active = camera.value
  if (active) {
    active.aspect = viewport.width / viewport.height
    active.updateProjectionMatrix()
  }
  const pixelWidth = Math.floor(viewport.width * viewport.pixelRatio)
  const pixelHeight = Math.floor(viewport.height * viewport.pixelRatio)
  post.setSize(pixelWidth, pixelHeight, viewport.pixelRatio, viewport.samples)
  harbor.reflect.water.setSize(pixelWidth, pixelHeight)
  harbor.reflect.ground.setSize(pixelWidth, pixelHeight)

  appliedViewportKey = viewport.key
  lastViewportChangeAt = performance.now()
  forceReflectionRender = true
  qualityWindowTime = 0
  qualityWindowFrames = 0
  qualityCooldown = Math.max(qualityCooldown, 0.6)
  qualityStateDirty = true
  return true
}

/** 原版自适应画质：仅在自动模式且无 ?q= 固定时，按 1.5s 平均帧时间在 1/28 与 1/52 阈值间升降档 */
function adjustQuality(rawDelta: number): void {
  if (fixedQuality >= 0 || props.qualityMode !== 'auto' || document.hidden) return
  // 窗口尺寸/画质刚变化：等画面稳定后再重新统计，避免拖动窗口时的重分配掉帧触发降档
  if (performance.now() - lastViewportChangeAt < VIEWPORT_SETTLE_MS) return
  if (qualityCooldown > 0) {
    qualityCooldown -= rawDelta
    return
  }
  qualityWindowTime += rawDelta
  qualityWindowFrames++
  if (qualityWindowTime < 1.5) return
  const average = qualityWindowTime / qualityWindowFrames
  qualityWindowTime = 0
  qualityWindowFrames = 0
  let next: HarborQualityLevel = qualityLevel
  if (average > 1 / 28 && qualityLevel > 0) {
    next = (qualityLevel - 1) as HarborQualityLevel
    qualityCeiling = next
  } else if (average < 1 / 52 && qualityLevel < qualityCeiling) {
    next = (qualityLevel + 1) as HarborQualityLevel
  }
  if (next !== qualityLevel) {
    qualityLevel = next
    qualityCooldown = 0.6
    qualityStateDirty = true
    // 新档位在下一帧由 syncViewport 统一应用，并随之强制同步两路反射
  }
}

// ── 共享着色器时间 / 天气 / 各模块更新 ────────────────────────
/** 每帧的原始 delta，来自 Tres 循环 */
const stopClock = loop.onBeforeRender(({ delta }) => {
  if (!props.sceneComplete) return
  frameDelta = Math.min(0.2, Math.max(0, delta))
  // 与原版更新节奏一致：动画/材质时间单帧上限 0.05s，避免切回窗口时突变
  const step = Math.min(0.05, frameDelta)
  HARBOR_UNIFORMS.uTime.value += step
  const time = HARBOR_UNIFORMS.uTime.value
  // 原版顺序：推进时间/天气 → 更新世界矩阵 → 执行各模块 onUpdate
  harbor.world.updateWeather(time)
  scene.value.updateMatrixWorld()
  harbor.world.runUpdates(time, step)
})

// ── 全流程渲染接管（单循环：反射 → 阴影节奏 → 主 RT → 后处理） ──────────
let frameIndex = 0
/** 是否已向页面发出 ready（每个挂载周期只发一次） */
let readyEmitted = false
/** 原版预热：前两帧两路反射都更新、阴影连续更新；之后反射隔帧、阴影每 3 帧 */
const restoreRender = loop.render((notifySuccess) => {
  // 场景模块未全部挂载前保持静默：不渲染半成品，也不测画质
  if (!props.sceneComplete) {
    notifySuccess()
    return
  }
  const active = camera.value
  const mainScene = scene.value
  if (!active) {
    notifySuccess()
    return
  }
  renderer.info.reset()
  // 帧首统一应用尺寸/画质：此后本帧内不再重建主 RT、后处理 RT 或任何一路反射 RT
  syncViewport()
  // 视口/档位/DPR 变化后回传实际画质；仅状态变化时 emit
  publishQualityState()
  // 原版静态合批：对刚挂载完成的模块根组合并 painted 小件（每根组只处理一次）
  if (!noBatch) {
    batchReadyHarborRoots(mainScene, harbor.mats)
  }
  const warmup = frameIndex < 2
  // RT 刚重建/画质刚变化时两路都重画，绝不让水或湿地面采样到清空后的反射纹理
  const renderBothReflections = warmup || forceReflectionRender
  if (renderBothReflections || frameIndex % 2 === 0) {
    harbor.reflect.water.render(renderer, mainScene, active)
  }
  if (renderBothReflections || frameIndex % 2 === 1) {
    harbor.reflect.ground.render(renderer, mainScene, active)
  }
  forceReflectionRender = false
  renderer.shadowMap.needsUpdate = warmup || frameIndex % 3 === 0
  post.render(mainScene, active)
  // 主画面合成后再叠加风玫瑰指南针：共用 renderer，不参与主场景反射/阴影/遮挡
  compassHud?.render(renderer, active.quaternion, HARBOR_UNIFORMS.uTime.value)
  adjustQuality(frameDelta)
  frameIndex++

  // 与原版一致：第 4 帧后暴露统计；同时通知页面首帧/预热已就绪
  if (!readyEmitted && frameIndex >= 4) {
    readyEmitted = true
    const debugWindow = window as Window & {
      __stats?: { calls: number; triangles: number }
      __quality?: () => {
        level: HarborQualityLevel
        pr: number
        samples: number
        mode: HarborQualityApplyMode
      }
      __ready?: boolean
    }
    debugWindow.__quality = () => ({
      level: qualityLevel,
      pr: renderer.getPixelRatio(),
      samples: HARBOR_QUALITY_LEVELS[qualityLevel].samples,
      mode: resolveApplyMode()
    })
    debugWindow.__stats = {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
    }
    debugWindow.__ready = true
    emit('ready')
  }
  notifySuccess()
})

// 所有模块挂载完成：重置预热帧与画质窗口，再开始正式渲染（输出 ready 后由页面揭示）
watch(
  () => props.sceneComplete,
  (complete) => {
    if (!complete) return
    frameIndex = 0
    readyEmitted = false
    resetQualitySampling(1.5)
    appliedViewportKey = ''
    forceReflectionRender = true
    qualityStateDirty = true
  },
  { immediate: true }
)

/**
 * 面板画质模式变化：
 * - 手动档位：切到所选 0–4 档并停止自动升降（下一帧由 syncViewport 应用并强制双路反射）
 * - 恢复自动：保留当前档位作为起点，重置统计窗口/上限后重新进入 5 档自适应
 * - ?q= 调试固定期间忽略面板模式变化
 */
watch(
  () => props.qualityMode,
  (mode) => {
    if (fixedQuality >= 0) return
    if (mode === 'auto') {
      qualityCeiling = 4
      resetQualitySampling(1.5)
    } else {
      qualityLevel = mode
      resetQualitySampling(0)
    }
    qualityStateDirty = true
  }
)

// ── 事件与窗口处理 ────────────────────────────────────────────
/** R 触发彩虹、L 触发灯塔（原版键盘事件） */
function handleKeydown(event: KeyboardEvent): void {
  if (!props.sceneComplete) return
  if (event.key === 'r' || event.key === 'R') harbor.world.triggerRainbow()
  if (event.key === 'l' || event.key === 'L') harbor.world.triggerLighthouse()
}
// 相机切替（Tres 可切换活动相机）时确保 layer 1 可用
watch(() => ctx.camera.activeCamera.value, syncActiveCamera, { immediate: true })

onMounted(() => {
  configureSunLight()
  window.addEventListener('keydown', handleKeydown)
})

// ── 卸载清理 ──────────────────────────────────────────────────
onUnmounted(() => {
  // 先解除渲染接管与循环钩子，再释放后处理与全部共享资源
  window.removeEventListener('keydown', handleKeydown)
  stopClock.off()
  restoreRender()
  compassHud?.dispose()
  compassHud = null
  post.dispose()
  disposeHarborBatching()
  setHarborCamera(undefined)
  disposeHarborBuildContext()
})
</script>

<!--
  HarborRuntime — 全局光照与完整渲染管线 + 世界组件插槽

  默认插槽承载各场景组件（HarborBase / HarborLandscape / HarborBuildings / HarborProps /
  HarborBoats / HarborFx 等）；半球光与方向光直接加入场景。
  反射、阴影节奏、Bloom、描边/调色、自适应画质均集中在本组件与其 core 模块中。
-->
<template>
  <slot />
  <TresHemisphereLight :args="['#d5f3f7', '#86bcc0', 1.75]" />
  <TresDirectionalLight
    name="harbor-sun"
    :position="sunPosition"
    :intensity="1.95"
    color="#fff0d6"
  />
</template>
