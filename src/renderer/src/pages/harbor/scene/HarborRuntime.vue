<script setup lang="ts">
/**
 * HarborRuntime — 港景全局运行时（TresCanvas 内层容器组件）
 *
 * 职责：
 * - 默认插槽承载世界组件（HarborBase / HarborLandscape / HarborBuildings / HarborProps / HarborBoats / HarborFx）
 * - 提供全局光照：半球光 + 暖色平行光（阴影 2048²、低档 1024²/1536²，预热后每 12/20 帧低频刷新），参数随光照模式预设切换
 * - 光照 / 天空盒切换：默认港景晴空不加载 EXR；请求晨光时懒加载 Morning Sky EXR 与 PMREM 环境，
 *   失败或加载中切回时保持/回退港景晴空，离场时释放已加载的天空资源
 * - 通过 useTresContext / useLoop 接管全部渲染：
 *   天气与 onUpdate → 水面反射（比例 0.44、每 3 帧更新）→ 阴影低频刷新 → 主 RT（MSAA 最高 2×，低档 FXAA）→
 *   Bloom 横/纵 → 描边调色合成 → 画质（5 档内部渲染比例 0.8–0.95，最高档按系统 DPR 封顶 1.25：默认自动，手动选档后固定）
 * - 性能优化 5.1 第一梯队：阴影降规格与低频刷新、投影白名单、去掉湿地面平面反射、水面反射降档、
 *   分辨率/抗锯齿预算调整；微小几何减量在各模块 builder 内完成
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
import { HARBOR_WATER_REFLECTION_INTERVAL } from './core/reflection'
import { applyHarborRenderBudget } from './core/renderBudget'
import {
  HARBOR_LIGHTING_PRESETS,
  type HarborLightingMode,
  type HarborLightingState,
  type HarborLightingStatus
} from './core/lighting'
import { loadHarborMorningSky, type HarborMorningSky } from './core/skyEnvironment'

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
    /** 请求的光照 / 天空盒模式：harbor = 港景晴空（默认，不加载 EXR）；morning = 晨光天空（首次请求时懒加载） */
    lightingMode?: HarborLightingMode
  }>(),
  { sceneComplete: false, qualityMode: 'auto', lightingMode: 'harbor' }
)
const emit = defineEmits<{
  ready: []
  /** 当前实际画质快照：档位、实际像素比、MSAA 与生效模式 */
  'quality-state': [state: HarborQualityState]
  /** 光照切换状态：加载中为请求目标 morning；失败回退后为实际 harbor 并附可读错误提示 */
  'lighting-state': [state: HarborLightingState]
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
/** 本帧是否必须立即刷新水面反射（尺寸/像素比/抗锯齿或光照切换导致 RT/画面需要重建） */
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
  const spec = HARBOR_QUALITY_LEVELS[qualityLevel]
  emit('quality-state', {
    level: qualityLevel,
    pixelRatio: renderer.getPixelRatio(),
    samples: spec.samples,
    fxaa: spec.fxaa,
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
/** 方向光引用：按画质档位切换阴影图尺寸（5.1：3072² → 2048²，低档 1024²/1536²） */
let sunLight: DirectionalLight | null = null
/** 是否需要在下一帧主画面刷新阴影图（预热、光照/档位/视口变化后置位） */
let shadowRefreshPending = true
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

// ── 光照 / 天空盒切换（港景晴空 ⇄ 晨光天空） ─────────────────────
/** 港景程序化天空穹顶的稳定名称（由 fx/sky.ts 的 createSkyDome 设置） */
const SKY_DOME_NAME = 'harbor-sky-dome'
/** 晨光天空加载失败、回退港景晴空后回传给页面的用户可读提示 */
const MORNING_SKY_ERROR_MESSAGE = '晨光天空加载失败，已保持港景晴空'

/** 当前实际生效的光照模式：只有晨光资源成功加载并应用后才会变为 morning */
const effectiveLightingMode = ref<HarborLightingMode>('harbor')
/** 当前实际生效模式对应的灯光预设（模板半球光 / 主平行光全部由它驱动） */
const activeLightingPreset = computed(() => HARBOR_LIGHTING_PRESETS[effectiveLightingMode.value])
/** 半球光构造参数 [天空色, 地面色, 强度]；args 变化时 Tres 会把新实例的对应属性复制到已有灯光 */
const hemisphereArgs = computed<[string, string, number]>(() => [
  activeLightingPreset.value.hemisphereSky,
  activeLightingPreset.value.hemisphereGround,
  activeLightingPreset.value.hemisphereIntensity
])
/** 平行光位置：预设太阳方向归一化后 × 90（harbor 预设与原版 SUN_DIR 完全一致） */
const sunPosition = computed(() =>
  new Vector3(...activeLightingPreset.value.sunDirection).normalize().multiplyScalar(90)
)

/** 当前光照切换状态（区分重复请求、加载中切回与失败回退后的错误保持） */
let lightingStatus: HarborLightingStatus = 'ready'
/** 已加载完成并缓存的晨光资源（归本运行时所有，卸载时统一释放） */
let morningSky: HarborMorningSky | null = null
/** 在途晨光加载 Promise（重复请求复用同一份；失败后清空以便下次点击重试） */
let morningSkyPromise: Promise<HarborMorningSky> | null = null
/** 本运行时是否已卸载：卸载后迟到的 Promise 闭包不得再触碰已卸载的 scene / emit */
let lightingDisposed = false

/**
 * 向页面回传光照状态快照并同步内部状态；卸载后忽略。
 *
 * @param mode 状态对应的模式（loading 为请求目标 morning；error 为回退后的实际 harbor）
 * @param status 切换状态
 */
function emitLightingState(mode: HarborLightingMode, status: HarborLightingStatus): void {
  if (lightingDisposed) return
  lightingStatus = status
  emit('lighting-state', {
    mode,
    status,
    error: status === 'error' ? MORNING_SKY_ERROR_MESSAGE : null
  })
}

/**
 * 按名称查找天空穹顶并设置显隐；穹顶尚未创建或已被移除时静默跳过（幂等容错）。
 *
 * @param visible true 显示程序化穹顶（harbor）；false 隐藏（由晨光 EXR 背景接管）
 */
function setSkyDomeVisible(visible: boolean): void {
  const dome = scene.value?.getObjectByName(SKY_DOME_NAME)
  if (dome) dome.visible = visible
}

/** 光照切换后的统一刷新：下一帧强制重绘水面反射并刷新阴影，同时延长画质冷却，避免切换帧被自动降档 */
function refreshLightingOutput(): void {
  forceReflectionRender = true
  shadowRefreshPending = true
  renderer.shadowMap.needsUpdate = true
  resetQualitySampling(Math.max(qualityCooldown, 0.6))
}

/**
 * 应用港景晴空视觉：切回 harbor 预设灯光，清空 EXR 背景 / 环境并恢复默认强度，
 * 显示程序化天空穹顶。只改场景与响应式模式，不负责 emit；可重复调用。
 */
function applyHarborLighting(): void {
  effectiveLightingMode.value = 'harbor'
  const mainScene = scene.value
  if (mainScene) {
    mainScene.background = null
    mainScene.environment = null
    mainScene.backgroundIntensity = 1
    mainScene.environmentIntensity = 1
    mainScene.backgroundRotation.set(0, 0, 0)
    mainScene.environmentRotation.set(0, 0, 0)
  }
  setSkyDomeVisible(true)
  refreshLightingOutput()
}

/**
 * 应用晨光天空视觉：切到 morning 预设灯光，把已缓存的 LDR 背景设为 scene.background、PMREM 纹理设为环境，
 * 背景 / 环境强度取 morning 预设，并隐藏程序化天空穹顶。
 * 只改场景与响应式模式，不负责 emit；调用前必须已持有加载完成的晨光资源。
 *
 * @param sky 已加载完成的晨光天空资源
 * @returns 是否成功应用（仅当场景已不可用时为 false）
 */
function applyMorningLighting(sky: HarborMorningSky): boolean {
  const mainScene = scene.value
  if (!mainScene) return false
  const preset = HARBOR_LIGHTING_PRESETS.morning
  effectiveLightingMode.value = 'morning'
  mainScene.background = sky.background
  mainScene.environment = sky.environment
  mainScene.backgroundIntensity = preset.backgroundIntensity
  mainScene.environmentIntensity = preset.environmentIntensity
  mainScene.backgroundRotation.set(...preset.backgroundRotation)
  mainScene.environmentRotation.set(...preset.backgroundRotation)
  setSkyDomeVisible(false)
  refreshLightingOutput()
  return true
}

/**
 * 晨光资源加载完成回调：
 * - 卸载后才完成：直接释放返回资源，不触碰已卸载的 scene / emit
 * - 页面仍在：缓存资源；仅当此刻 prop 仍请求 morning 时应用晨光并回发 ready
 * - 加载期间已切回 harbor：只缓存资源，不强制切到 morning，也不改动当前 ready 状态
 *
 * @param sky 加载完成的晨光资源
 * @param loadedPromise 本次加载的 Promise（仅用于清理对应的在途标记）
 */
function handleMorningSkyLoaded(
  sky: HarborMorningSky,
  loadedPromise: Promise<HarborMorningSky>
): void {
  if (morningSkyPromise === loadedPromise) morningSkyPromise = null
  if (lightingDisposed) {
    sky.dispose()
    return
  }
  morningSky = sky
  if (props.lightingMode !== 'morning') return
  if (!applyMorningLighting(sky)) return
  emitLightingState('morning', 'ready')
}

/**
 * 晨光资源加载失败回调：
 * - 清空在途标记，下次请求 morning 会重新懒加载（并先回发 loading 清空错误）
 * - 失败发生在用户已切回 harbor 之后：只记录原始错误，不改场景、不发错误状态
 * - 仍请求 morning：回退港景晴空视觉（穹顶可见、清空背景 / 环境、harbor 灯光）并回发 error
 *
 * @param error 加载 / 转换失败的原因
 * @param failedPromise 本次加载的 Promise（仅用于清理对应的在途标记）
 */
function handleMorningSkyFailed(error: unknown, failedPromise: Promise<HarborMorningSky>): void {
  if (morningSkyPromise === failedPromise) morningSkyPromise = null
  if (lightingDisposed) return
  console.error('[harbor] 晨光天空加载失败', error)
  if (props.lightingMode !== 'morning') return
  applyHarborLighting()
  emitLightingState('harbor', 'error')
}

/**
 * 请求切换到晨光天空：
 * - 已缓存资源：同步应用并立即回发 ready（无需 loading）
 * - 尚未加载或上次失败：立刻回发 loading（视觉保持 harbor），首次调用 helper 懒加载 EXR 与 PMREM
 * - 已有在途加载：复用同一个 Promise，不重复解码 / 转换
 */
function requestMorningLighting(): void {
  // 已经处于晨光且就绪：重复请求无操作
  if (effectiveLightingMode.value === 'morning' && lightingStatus === 'ready') return

  // 已加载过：同步应用晨光并立即回发 ready
  if (morningSky) {
    if (applyMorningLighting(morningSky)) emitLightingState('morning', 'ready')
    return
  }

  // 进入 loading（error 被清空、实际画面在加载完成前仍为港景晴空）；已在 loading 时不重复回发
  if (lightingStatus !== 'loading') emitLightingState('morning', 'loading')

  // 已有在途加载（如加载中切回 harbor 后再次请求 morning）：只复用，完成回调会按当时的 prop 决定是否应用
  if (morningSkyPromise) return

  // 首次请求或失败重试：懒加载 EXR 与 PMREM 环境；结果 / 失败只回报一次
  const promise = loadHarborMorningSky(renderer)
  morningSkyPromise = promise
  promise.then(
    (sky) => handleMorningSkyLoaded(sky, promise),
    (error: unknown) => handleMorningSkyFailed(error, promise)
  )
}

/**
 * 请求切回 / 保持港景晴空：
 * - 失败回退后父组件把 prop 同步回 harbor：保持 error 提示，不重复回发 ready
 * - 加载中主动切回：视觉本已是 harbor，立刻把 loading 清为 ready；在途加载继续，完成后只缓存
 * - 已就绪的 harbor：重复请求无操作
 * - 从晨光切回：恢复穹顶 / 晴空 / harbor 灯光并回发 ready
 */
function requestHarborLighting(): void {
  // 失败回退后保持错误提示（直到用户再次点击 morning 重试或组件卸载）
  if (effectiveLightingMode.value === 'harbor' && lightingStatus === 'error') return

  if (effectiveLightingMode.value === 'harbor') {
    if (lightingStatus === 'ready') return
    applyHarborLighting()
    emitLightingState('harbor', 'ready')
    return
  }

  applyHarborLighting()
  emitLightingState('harbor', 'ready')
}

/**
 * 页面请求的光照模式变化 → 运行时状态机。
 * immediate 仅用于检测“初始即请求 morning”；默认 harbor 在初始 setup 中直接返回，
 * 不会发出一条覆盖页面初始状态的 emit，也不会加载 EXR 或改动原版画面。
 */
watch(
  () => props.lightingMode,
  (mode) => {
    if (lightingDisposed) return
    if (mode === 'morning') requestMorningLighting()
    else requestHarborLighting()
  },
  { immediate: true }
)

/**
 * 卸载时释放光照资源（幂等）：
 * 标记已卸载，使在途加载完成 / 失败后的闭包全部失效（成功迟到时由回调直接 dispose 返回资源）；
 * 先断开场景对 EXR 背景 / 环境贴图的引用，再释放已加载的 EXR 与环境 RenderTarget。
 * 必须在后处理与共享资源释放之前调用；指南针 HUD 与共享材质不引用这些纹理，不受影响。
 */
function disposeLighting(): void {
  if (lightingDisposed) return
  lightingDisposed = true
  morningSkyPromise = null
  const mainScene = scene.value
  if (mainScene) {
    mainScene.background = null
    mainScene.environment = null
  }
  morningSky?.dispose()
  morningSky = null
}

// ── 全局光照参数（主平行光阴影配置） ────────────────────────

/**
 * 按当前画质档位切换阴影图尺寸（5.1：3072² → 2048²，低档 1024²/1536²）。
 * 尺寸变化时释放旧阴影 RT 并由下一帧主画面按新尺寸重建；同时标记本帧立即刷新阴影。
 *
 * @param size 目标阴影图边长（像素）
 */
function applyShadowMapSize(size: number): void {
  const light = sunLight
  if (!light || light.shadow.mapSize.x === size) return
  light.shadow.mapSize.set(size, size)
  light.shadow.map?.dispose()
  light.shadow.map = null
  shadowRefreshPending = true
}

/** 在挂载后把方向光配置成港景太阳：阴影图尺寸随当前画质档位，覆盖港区正交范围，低频刷新由渲染循环控制 */
function configureSunLight(): void {
  const light = scene.value.getObjectByName('harbor-sun') as DirectionalLight | undefined
  if (!light) return
  sunLight = light
  light.castShadow = true
  const shadowSize = HARBOR_QUALITY_LEVELS[qualityLevel].shadowMapSize
  light.shadow.mapSize.set(shadowSize, shadowSize)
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
  shadowRefreshPending = true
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
  fxaa: boolean
  shadowMapSize: number
  key: string
} | null {
  const width = ctx.sizes.width.value || window.innerWidth
  const height = ctx.sizes.height.value || window.innerHeight
  if (!width || !height) return null
  const quality = HARBOR_QUALITY_LEVELS[qualityLevel]
  // 5.1：低档固定内部渲染比例（0.8–0.95），最高档在 1.0 基础上按系统 DPR 放大但封顶 1.25；
  // 高 DPI 屏不再放大到 1.5–2，并保留大窗口像素上限保护
  const targetPixelRatio =
    qualityLevel === HARBOR_QUALITY_LEVELS.length - 1
      ? quality.pr * Math.min(1.25, Math.max(1, window.devicePixelRatio || 1))
      : quality.pr
  const pixelRatio = Math.min(targetPixelRatio, Math.sqrt(MAX_PIXELS / (width * height)))
  return {
    width,
    height,
    pixelRatio,
    samples: quality.samples,
    fxaa: quality.fxaa,
    shadowMapSize: quality.shadowMapSize,
    key: `${width}|${height}|${pixelRatio}|${quality.samples}|${quality.fxaa}|${quality.shadowMapSize}`
  }
}

/**
 * 在帧首同步视口与画质对应的全部渲染资源。
 *
 * - 尺寸只认 TresJS 的 ctx.sizes（其 setSize / 相机 aspect 也使用同一来源），不再单独监听
 *   window.resize；尺寸、宽高比、像素比和后处理/水面反射 RT 一次算完，避免一帧内混用新旧值。
 * - TresJS 的设备 DPR watcher 若回写了 renderer 的像素比，下一帧这里也会检测并纠正。
 * - 任何 RT 重建都会清空其内容，而水面反射每 3 帧才更新一次；因此标记本帧强制重绘水面反射，
 *   否则水面会采样到刚清空的反射纹理而闪烁。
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
  post.setSize(pixelWidth, pixelHeight, viewport.pixelRatio, viewport.samples, viewport.fxaa)
  harbor.reflect.water.setSize(pixelWidth, pixelHeight)
  // 阴影图尺寸随档位切换（低档 1024²/1536²，其余 2048²）
  applyShadowMapSize(viewport.shadowMapSize)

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
    // 新档位在下一帧由 syncViewport 统一应用，并随之强制刷新水面反射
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
/** 预热：前两帧水面反射与阴影连续更新；之后水面反射每 3 帧、阴影每 12/20 帧低频刷新 */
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
  // 帧首统一应用尺寸/画质：此后本帧内不再重建主 RT、后处理 RT 或水面反射 RT
  syncViewport()
  // 视口/档位/DPR 变化后回传实际画质；仅状态变化时 emit
  publishQualityState()
  // 5.1：先做投影白名单与反射大轮廓过滤（只降级、可重复调用），必须在静态合批之前执行，
  // 让合批按 material.side | castShadow | layers.mask 分组时继承已收紧的属性
  applyHarborRenderBudget(mainScene)
  // 原版静态合批：对刚挂载完成的模块根组合并 painted 小件（每根组只处理一次）
  if (!noBatch) {
    batchReadyHarborRoots(mainScene, harbor.mats)
  }
  const warmup = frameIndex < 2
  // 5.1：水面反射每 3 帧更新一次（反射比例 0.44）；RT 刚重建/画质或光照切换时立即重绘，
  // 绝不让水面采样到清空后的反射纹理
  const refreshWaterReflection = warmup || forceReflectionRender
  // 反射 pass 的相机只启用 layer 0（不反射的小件/粒子/细枝叶不在其中）；为避免这一帧的阴影
  // 刷新在反射 pass 中被消费掉而漏掉 layer 1 的大剪影，先抑制反射渲染时的阴影更新，
  // 把本帧阴影刷新留给随后的主相机渲染（主相机启用 layer 0 + 1）
  renderer.shadowMap.needsUpdate = false
  if (refreshWaterReflection || frameIndex % HARBOR_WATER_REFLECTION_INTERVAL === 0) {
    harbor.reflect.water.render(renderer, mainScene, active)
  }
  forceReflectionRender = false
  // 5.1：阴影图按档位低频刷新（默认每 12 帧、低档每 20 帧）；预热、光照/档位/视口变化立即刷新
  const shadowInterval = HARBOR_QUALITY_LEVELS[qualityLevel].shadowInterval
  const refreshShadow = warmup || shadowRefreshPending || frameIndex % shadowInterval === 0
  renderer.shadowMap.needsUpdate = refreshShadow
  if (refreshShadow) shadowRefreshPending = false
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
        fxaa: boolean
        mode: HarborQualityApplyMode
      }
      __ready?: boolean
    }
    debugWindow.__quality = () => ({
      level: qualityLevel,
      pr: renderer.getPixelRatio(),
      samples: HARBOR_QUALITY_LEVELS[qualityLevel].samples,
      fxaa: HARBOR_QUALITY_LEVELS[qualityLevel].fxaa,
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
    shadowRefreshPending = true
    qualityStateDirty = true
  },
  { immediate: true }
)

/**
 * 面板画质模式变化：
 * - 手动档位：切到所选 0–4 档并停止自动升降（下一帧由 syncViewport 应用并强制刷新水面反射与阴影）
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
  // 光照资源最先释放：标记已卸载并断开/释放晨光 EXR 与环境贴图，必须先于后处理与共享资源释放
  disposeLighting()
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
  HarborBoats / HarborFx 等）；半球光与方向光直接加入场景，颜色/强度/方向由当前实际生效的
  光照预设驱动（harbor 预设与原版硬编码参数完全一致，默认画面不变）。
  反射、阴影节奏、Bloom、描边/调色、自适应画质均集中在本组件与其 core 模块中。
-->
<template>
  <slot />
  <!-- ═══ 全局光照：随实际光照模式（harbor / morning）切换的半球光与暖色主光 ═══ -->
  <TresHemisphereLight :args="hemisphereArgs" />
  <TresDirectionalLight
    name="harbor-sun"
    :position="sunPosition"
    :intensity="activeLightingPreset.sunIntensity"
    :color="activeLightingPreset.sunColor"
  />
</template>
