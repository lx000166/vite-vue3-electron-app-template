<script setup lang="ts">
/**
 * HarborRuntime — 港景全局运行时（TresCanvas 内层容器组件）
 *
 * 职责：
 * - 默认插槽承载世界组件（HarborBase / HarborLandscape / HarborBuildings / HarborProps / HarborBoats / HarborFx）
 * - 提供原版全局光照：半球光 + 暖色平行光（3072² 阴影、每 3 帧更新、预热两帧）
 * - 通过 useTresContext / useLoop 接管全部渲染：
 *   天气与 onUpdate → 平面反射（水/地隔帧交替）→ 阴影节奏 → 主 RT →
 *   Bloom 横/纵 → 描边调色合成 → 自适应画质（原版 5 档 DPR/MSAA）
 * - 拥有共享资源（材质库 / 几何缓存 / 反射 RT / 动态世界状态）的创建与释放
 * - R / L 键触发彩虹 / 灯塔事件（与 t= 捕获模式、?q= 固定档位一致）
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
import { HARBOR_UNIFORMS } from './materials/uniforms'
import { batchReadyHarborRoots, disposeHarborBatching } from './core/batching'
import { createHarborPostPipeline, type HarborPostPipeline } from './core/postfx'
import { disposeHarborBuildContext, getHarborBuildContext, setHarborCamera } from './resources'

const ctx = useTresContext()
const loop = useLoop()
/** TresCanvas 托管的渲染器实例（所有 pass 共用） */
const renderer = ctx.renderer.instance as unknown as WebGLRenderer
/** 本挂载周期的共享资源与 TS builder 上下文 */
const harbor = getHarborBuildContext()
const camera = ctx.camera.activeCamera as unknown as { value: PerspectiveCamera | undefined }
const scene = ctx.scene

// ── 原版画质档位（DPR, MSAA samples）与自适应阈值 ─────────────
interface QualityLevel {
  pr: number
  samples: number
}
const QUALITY_LEVELS: QualityLevel[] = [
  { pr: 0.8, samples: 2 },
  { pr: 0.9, samples: 2 },
  { pr: 1, samples: 2 },
  { pr: 1.25, samples: 4 },
  { pr: Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)), samples: 4 }
]
/** 主渲染像素上限（对应原版 5.2M） */
const MAX_PIXELS = 5_200_000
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
/** ?q=0..4 固定画质档位；未提供则自动调整 */
const fixedQuality = searchParams.has('q')
  ? Math.max(0, Math.min(4, Number(searchParams.get('q')) || 0))
  : -1
/** 当前画质档位（自动模式从 2 开始，与原版一致） */
let qualityLevel = fixedQuality >= 0 ? fixedQuality : 2
/** 自动升级的上限（原版 g=4；降档后把上限压到当前档） */
let qualityCeiling = 4
let qualityWindowTime = 0
let qualityWindowFrames = 0
let qualityCooldown = 1.5
/** 当前帧的原始 delta（秒，未截断；供自适应画质窗口使用） */
let frameDelta = 0

// ── 渲染器与后处理 ────────────────────────────────────────────
renderer.shadowMap.enabled = true
renderer.shadowMap.type = PCFShadowMap
renderer.shadowMap.autoUpdate = false
renderer.outputColorSpace = SRGBColorSpace
renderer.info.autoReset = false
renderer.setClearColor(new Color(harbor.PAL.skyMid), 1)
const post: HarborPostPipeline = createHarborPostPipeline(renderer)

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
/** 按当前档位同步渲染器、主相机、后处理与两路反射 RT 的尺寸 */
function applyQuality(): void {
  const width = window.innerWidth
  const height = window.innerHeight
  const quality = QUALITY_LEVELS[qualityLevel]
  const pixelRatio = Math.min(quality.pr, Math.sqrt(MAX_PIXELS / (width * height)))
  renderer.setPixelRatio(pixelRatio)
  renderer.setSize(width, height)
  const active = camera.value
  if (active) {
    active.aspect = width / height
    active.updateProjectionMatrix()
  }
  const pixelWidth = Math.floor(width * pixelRatio)
  const pixelHeight = Math.floor(height * pixelRatio)
  post.setSize(pixelWidth, pixelHeight, pixelRatio, quality.samples)
  harbor.reflect.water.setSize(pixelWidth, pixelHeight)
  harbor.reflect.ground.setSize(pixelWidth, pixelHeight)
}

/** 原版自适应画质：1.5s 平均帧时间在 1/28 与 1/52 阈值之间升降档 */
function adjustQuality(rawDelta: number): void {
  if (fixedQuality >= 0 || document.hidden) return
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
  let next = qualityLevel
  if (average > 1 / 28 && qualityLevel > 0) {
    next = qualityLevel - 1
    qualityCeiling = next
  } else if (average < 1 / 52 && qualityLevel < qualityCeiling) {
    next = qualityLevel + 1
  }
  if (next !== qualityLevel) {
    qualityLevel = next
    qualityCooldown = 0.6
    applyQuality()
  }
}

// ── 共享着色器时间 / 天气 / 各模块更新 ────────────────────────
/** 每帧的原始 delta，来自 Tres 循环 */
const stopClock = loop.onBeforeRender(({ delta }) => {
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
/** 原版预热：前两帧两路反射都更新、阴影连续更新；之后反射隔帧、阴影每 3 帧 */
const restoreRender = loop.render((notifySuccess) => {
  const active = camera.value
  const mainScene = scene.value
  if (!active) {
    notifySuccess()
    return
  }
  renderer.info.reset()
  // 原版静态合批：对刚挂载完成的模块根组合并 painted 小件（每根组只处理一次）
  if (!noBatch) {
    batchReadyHarborRoots(mainScene, harbor.mats)
  }
  const warmup = frameIndex < 2
  if (warmup || frameIndex % 2 === 0) harbor.reflect.water.render(renderer, mainScene, active)
  if (warmup || frameIndex % 2 === 1) harbor.reflect.ground.render(renderer, mainScene, active)
  renderer.shadowMap.needsUpdate = warmup || frameIndex % 3 === 0
  post.render(mainScene, active)
  adjustQuality(frameDelta)
  frameIndex++

  // 与原版一致：第 4 帧后暴露统计，供开发期对照
  if (frameIndex === 4) {
    const debugWindow = window as Window & {
      __stats?: { calls: number; triangles: number }
      __quality?: () => { level: number; pr: number }
      __ready?: boolean
    }
    debugWindow.__quality = () => ({ level: qualityLevel, pr: renderer.getPixelRatio() })
    debugWindow.__stats = {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles
    }
    debugWindow.__ready = true
  }
  notifySuccess()
})

// ── 事件与窗口处理 ────────────────────────────────────────────
/** R 触发彩虹、L 触发灯塔（原版键盘事件） */
function handleKeydown(event: KeyboardEvent): void {
  if (event.key === 'r' || event.key === 'R') harbor.world.triggerRainbow()
  if (event.key === 'l' || event.key === 'L') harbor.world.triggerLighthouse()
}
/** 窗口尺寸变化：按当前档位同步渲染尺寸与 RT */
function handleResize(): void {
  applyQuality()
}

// 相机切替（Tres 可切换活动相机）时确保 layer 1 可用
watch(() => ctx.camera.activeCamera.value, syncActiveCamera, { immediate: true })

onMounted(() => {
  configureSunLight()
  applyQuality()
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleKeydown)
})

// ── 卸载清理 ──────────────────────────────────────────────────
onUnmounted(() => {
  // 先解除渲染接管与循环钩子，再释放后处理与全部共享资源
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleKeydown)
  stopClock.off()
  restoreRender()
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
