/**
 * test3d — 渲染层（Three.js 场景、相机、光照、机位与循环）
 *
 * 用纯 Three.js 而不是 TresJS：体素数万级，合并几何后只需十几个 draw call，
 * 避免在 Vue 组件树里堆数万个节点。
 */

import {
  ACESFilmicToneMapping,
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  EquirectangularReflectionMapping,
  FogExp2,
  Group,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  SRGBColorSpace,
  Scene,
  Spherical,
  Texture,
  Vector3,
  WebGLRenderer
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js'
import { VoxelWorld } from './voxel-world'
import type { VoxelGroup } from './palette'
import { createGrassTexture, createGroundTexture, GROUND_SIZE } from './ground'
// 与 tres 页面同款晨光天空（Poly Haven Morning Sky 1K，CC0）
import morningSkyUrl from '../../../assets/hdr/morning_sky_1k.exr?url'

// ── 主题（暮色 / 晨光） ───────────────────────
export type ThemeKey = 'dusk' | 'dawn'

/** 一套光照与天空配置 */
interface SceneTheme {
  skyTop: string
  skyMid: string
  skyBottom: string
  fog: number
  fogDensity: number
  sunColor: number
  sunIntensity: number
  sunPosition: [number, number, number]
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  ambient: number
  ambientIntensity: number
  exposure: number
}

const THEMES: Record<ThemeKey, SceneTheme> = {
  dusk: {
    skyTop: '#20263f',
    skyMid: '#7a4f68',
    skyBottom: '#f7a869',
    fog: 0xc7a08c,
    fogDensity: 0.0014,
    sunColor: 0xffdcb8,
    sunIntensity: 4.0,
    sunPosition: [70, 92, 62],
    hemiSky: 0xa8b2c8,
    hemiGround: 0x4a3a2c,
    hemiIntensity: 1.3,
    ambient: 0xffd6b4,
    ambientIntensity: 0.5,
    exposure: 1.24
  },
  dawn: {
    skyTop: '#7aa9cf',
    skyMid: '#c2d9e4',
    skyBottom: '#f7dcb0',
    fog: 0xb9ae9c,
    fogDensity: 0.001,
    sunColor: 0xffe2b6,
    sunIntensity: 3.4,
    sunPosition: [-60, 110, 70],
    hemiSky: 0x9dc4e8,
    hemiGround: 0x3b4132,
    hemiIntensity: 1.2,
    ambient: 0xffffff,
    ambientIntensity: 0.28,
    exposure: 1.02
  }
}

// ── 机位预设 ──────────────────────────────────
export type ViewKey = 'overview' | 'front' | 'east' | 'aerial'

interface CameraView {
  position: [number, number, number]
  target: [number, number, number]
}

const VIEWS: Record<ViewKey, CameraView> = {
  overview: { position: [102, 88, 129], target: [0, 10, -4] },
  front: { position: [4, 56, 172], target: [0, 14, 0] },
  east: { position: [158, 76, 40], target: [0, 10, -6] },
  aerial: { position: [20, 172, 126], target: [0, 4, -10] }
}

/** 默认机位距离：作为「视距偏移」百分比基准 */
const BASE_DISTANCE = new Vector3(...VIEWS.overview.position).distanceTo(
  new Vector3(...VIEWS.overview.target)
)

// ── 对外类型 ──────────────────────────────────
export interface SceneStats {
  fps: number
  voxelCount: number
  faceCount: number
  /** 相机俯仰角（相对水平面，deg） */
  elevation: number
  /** 相机距离（相对默认机位的百分比） */
  distance: number
}

export interface SceneOptions {
  theme?: ThemeKey
  onStats?: (stats: SceneStats) => void
  /** 自动巡游被用户操作打断时回调（供 HUD 同步开关状态） */
  onAutoRotateChange?: (enabled: boolean) => void
}

export interface VoxelSceneController {
  setAutoRotate: (enabled: boolean) => void
  flyTo: (view: ViewKey) => void
  setElevation: (deg: number) => void
  setDistancePercent: (percent: number) => void
  setTheme: (theme: ThemeKey) => void
  dispose: () => void
}

// ── 材质 ──────────────────────────────────────
/** 按分组创建体素材质（顶点色承载具体颜色与 AO） */
function createMaterials(): Record<VoxelGroup, MeshStandardMaterial> {
  return {
    matte: new MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0.02 }),
    tile: new MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.06 }),
    gold: new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.3,
      metalness: 0.42,
      envMapIntensity: 1.6
    }),
    emitRed: new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
      emissive: new Color(0xff4a1f),
      emissiveIntensity: 1.7
    }),
    emitWarm: new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.6,
      emissive: new Color(0xffb45e),
      emissiveIntensity: 2.0
    })
  }
}

/** 生成天空竖直渐变纹理（作为全屏背景） */
function createSkyTexture(theme: SceneTheme): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 4
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 512)
    gradient.addColorStop(0, theme.skyTop)
    gradient.addColorStop(0.55, theme.skyMid)
    gradient.addColorStop(1, theme.skyBottom)
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 4, 512)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 生成用于环境反射的等距柱状天空纹理（金瓦 / 青瓦的反射来源） */
function createEnvTexture(theme: SceneTheme): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, 256)
    gradient.addColorStop(0, theme.skyTop)
    gradient.addColorStop(0.48, theme.skyMid)
    gradient.addColorStop(0.52, theme.skyBottom)
    gradient.addColorStop(1, '#2b2a26')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 512, 256)
  }
  const texture = new CanvasTexture(canvas)
  texture.mapping = EquirectangularReflectionMapping
  texture.colorSpace = SRGBColorSpace
  return texture
}

/** 渐变天空转 PMREM 环境贴图（暮色使用，晨光在 EXR 就绪前兜底） */
function createGradientEnv(pmrem: PMREMGenerator, theme: SceneTheme): Texture {
  const source = createEnvTexture(theme)
  const env = pmrem.fromEquirectangular(source).texture
  source.dispose()
  return env
}

/** 缓动：easeInOutCubic */
function easeInOut(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2
}

/**
 * 创建体素场景
 *
 * @param container 画布挂载容器（尺寸由外部布局决定）
 * @param world 已构建完成的体素世界
 * @param options 主题与统计回调
 */
export function createVoxelScene(
  container: HTMLElement,
  world: VoxelWorld,
  options: SceneOptions = {}
): VoxelSceneController {
  const theme = THEMES[options.theme ?? 'dusk']

  // ── 渲染器 ────────────────────────────────
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75))
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = ACESFilmicToneMapping
  renderer.toneMappingExposure = theme.exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFSoftShadowMap
  renderer.setSize(container.clientWidth, container.clientHeight, false)
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  container.appendChild(renderer.domElement)

  // ── 场景与相机 ────────────────────────────
  const scene = new Scene()
  const camera = new PerspectiveCamera(
    40,
    container.clientWidth / container.clientHeight,
    0.5,
    2600
  )
  camera.position.set(...VIEWS.overview.position)

  // ── 天空 / 雾 / 光照 ──────────────────────
  scene.fog = new FogExp2(theme.fog, theme.fogDensity)

  const pmrem = new PMREMGenerator(renderer)
  let activeThemeKey: ThemeKey = options.theme ?? 'dusk'

  // 渐变天空与环境反射（暮色使用；晨光在 EXR 就绪前先兜底）
  let gradientSky = createSkyTexture(theme)
  let gradientEnv = createGradientEnv(pmrem, theme)
  /** 当前天空来源：gradient = 渐变兜底，exr = 晨光天空 */
  let skyMode: 'gradient' | 'exr' = 'gradient'
  scene.background = gradientSky
  scene.environment = gradientEnv
  scene.environmentIntensity = 0.65

  // 晨光 EXR 天空与环境（与 tres 页面同一份资源，加载一次后缓存）
  let exrSky: Texture | null = null
  let exrEnv: Texture | null = null
  let exrLoading = false

  /** 应用指定主题的天空与环境反射 */
  const applySky = (key: ThemeKey): void => {
    activeThemeKey = key
    const useExr = key === 'dawn' && exrSky !== null && exrEnv !== null
    const nextMode = useExr ? 'exr' : 'gradient'
    if (nextMode === skyMode) return

    if (nextMode === 'exr' && exrSky && exrEnv) {
      gradientSky.dispose()
      scene.background = exrSky
      scene.environment = exrEnv
      scene.environmentIntensity = 0.7
      scene.backgroundIntensity = 0.9
    } else {
      const nextTheme = THEMES[key]
      gradientEnv.dispose()
      gradientSky = createSkyTexture(nextTheme)
      gradientEnv = createGradientEnv(pmrem, nextTheme)
      scene.background = gradientSky
      scene.environment = gradientEnv
      scene.environmentIntensity = 0.65
      scene.backgroundIntensity = 1
    }
    skyMode = nextMode
  }

  /** 异步加载晨光天空；就绪时若正处晨光则立即切换 */
  const loadMorningSky = (): void => {
    if (exrLoading || exrSky) return
    exrLoading = true
    new EXRLoader().load(
      morningSkyUrl,
      (texture) => {
        // 等距柱状投影：背景按球面绘制、PMREM 才能正确采样
        texture.mapping = EquirectangularReflectionMapping
        exrSky = texture
        exrEnv = pmrem.fromEquirectangular(texture).texture
        exrLoading = false
        if (activeThemeKey === 'dawn') applySky('dawn')
      },
      undefined,
      () => {
        // 加载失败保持渐变天空，不影响场景
        exrLoading = false
      }
    )
  }
  loadMorningSky()

  const hemi = new HemisphereLight(theme.hemiSky, theme.hemiGround, theme.hemiIntensity)
  scene.add(hemi)

  const ambient = new AmbientLight(theme.ambient, theme.ambientIntensity)
  scene.add(ambient)

  const sun = new DirectionalLight(theme.sunColor, theme.sunIntensity)
  sun.position.set(...theme.sunPosition)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 380
  sun.shadow.camera.left = -105
  sun.shadow.camera.right = 105
  sun.shadow.camera.top = 105
  sun.shadow.camera.bottom = -105
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.5
  scene.add(sun)
  scene.add(sun.target)

  // ── 地面 ──────────────────────────────────
  const groundTexture = createGroundTexture()
  const groundMaterial = new MeshStandardMaterial({
    map: groundTexture,
    roughness: 0.94,
    metalness: 0.02
  })
  const ground = new Mesh(new PlaneGeometry(GROUND_SIZE, GROUND_SIZE), groundMaterial)
  ground.rotation.x = -Math.PI / 2
  ground.position.y = -0.02
  ground.receiveShadow = true
  scene.add(ground)

  // 外围草地：足够大的平面 + 雾，让地面在远景自然融进地平线，不留平面边缘
  const grassTexture = createGrassTexture()
  const grassMaterial = new MeshStandardMaterial({ map: grassTexture, roughness: 1, metalness: 0 })
  const grass = new Mesh(new PlaneGeometry(2600, 2600), grassMaterial)
  grass.rotation.x = -Math.PI / 2
  grass.position.y = -0.03
  grass.receiveShadow = true
  scene.add(grass)

  // ── 体素网格 ──────────────────────────────
  const materials = createMaterials()
  const voxelGroup = new Group()
  scene.add(voxelGroup)

  const { geometries, voxelCount, faceCount } = world.build()
  for (const [group, geometry] of Object.entries(geometries) as [VoxelGroup, BufferGeometry][]) {
    const mesh = new Mesh(geometry, materials[group])
    mesh.castShadow = group !== 'emitWarm' && group !== 'emitRed'
    mesh.receiveShadow = true
    mesh.matrixAutoUpdate = false
    voxelGroup.add(mesh)
  }

  // ── 控制器 ────────────────────────────────
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(...VIEWS.overview.target)
  controls.enableDamping = true
  controls.dampingFactor = 0.07
  controls.enablePan = false
  controls.minDistance = 80
  controls.maxDistance = 340
  controls.minPolarAngle = (18 * Math.PI) / 180
  controls.maxPolarAngle = (78 * Math.PI) / 180
  controls.autoRotate = true
  controls.autoRotateSpeed = 0.35
  controls.update()

  let autoRotate = true
  controls.addEventListener('start', () => {
    if (!autoRotate) return
    autoRotate = false
    controls.autoRotate = false
    options.onAutoRotateChange?.(false)
  })

  // ── 机位飞行 ──────────────────────────────
  let flight: {
    fromPos: Vector3
    toPos: Vector3
    fromTarget: Vector3
    toTarget: Vector3
    t: number
  } | null = null

  const flyTo = (view: ViewKey): void => {
    const preset = VIEWS[view]
    flight = {
      fromPos: camera.position.clone(),
      toPos: new Vector3(...preset.position),
      fromTarget: controls.target.clone(),
      toTarget: new Vector3(...preset.target),
      t: 0
    }
    controls.autoRotate = false
    autoRotate = false
    options.onAutoRotateChange?.(false)
  }

  // ── 高度 / 距离调节 ───────────────────────
  const setElevation = (deg: number): void => {
    flight = null
    const offset = camera.position.clone().sub(controls.target)
    const spherical = new Spherical()
    spherical.setFromVector3(offset)
    spherical.phi = ((90 - deg) * Math.PI) / 180
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical))
    controls.update()
  }

  const setDistancePercent = (percent: number): void => {
    flight = null
    const offset = camera.position.clone().sub(controls.target)
    offset.setLength((BASE_DISTANCE * percent) / 100)
    camera.position.copy(controls.target).add(offset)
    controls.update()
  }

  /** 读取相机当前俯仰角与相对距离（供 HUD 同步） */
  const readCameraState = (): { elevation: number; distance: number } => {
    const offset = camera.position.clone().sub(controls.target)
    // 相对水平面的仰角：相机越高角度越大（与 setElevation 语义一致）
    const elevation = (Math.atan2(offset.y, Math.hypot(offset.x, offset.z)) * 180) / Math.PI
    return { elevation, distance: Math.round((offset.length() / BASE_DISTANCE) * 100) }
  }

  // ── 主题切换 ──────────────────────────────
  const setTheme = (key: ThemeKey): void => {
    const next = THEMES[key]
    applySky(key)
    if (scene.fog instanceof FogExp2) {
      scene.fog.color.setHex(next.fog)
      scene.fog.density = next.fogDensity
    }
    hemi.color.setHex(next.hemiSky)
    hemi.groundColor.setHex(next.hemiGround)
    hemi.intensity = next.hemiIntensity
    ambient.color.setHex(next.ambient)
    ambient.intensity = next.ambientIntensity
    sun.color.setHex(next.sunColor)
    sun.intensity = next.sunIntensity
    sun.position.set(...next.sunPosition)
    renderer.toneMappingExposure = next.exposure
  }

  // ── 尺寸自适应 ────────────────────────────
  const resize = (): void => {
    const w = container.clientWidth
    const h = container.clientHeight
    if (w === 0 || h === 0) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(container)

  // ── 渲染循环 + 帧率统计 ───────────────────
  const clock = { last: performance.now() }
  let frameCount = 0
  let fpsTime = performance.now()

  const renderFrame = (): void => {
    const now = performance.now()
    const delta = Math.min((now - clock.last) / 1000, 0.1)
    clock.last = now

    // 机位飞行插值
    if (flight) {
      flight.t = Math.min(flight.t + delta / 1.1, 1)
      const k = easeInOut(flight.t)
      camera.position.lerpVectors(flight.fromPos, flight.toPos, k)
      controls.target.lerpVectors(flight.fromTarget, flight.toTarget, k)
      if (flight.t >= 1) flight = null
    }

    controls.update()
    renderer.render(scene, camera)

    frameCount++
    if (now - fpsTime >= 500) {
      const fps = Math.max(1, Math.round((frameCount * 1000) / (now - fpsTime)))
      options.onStats?.({ fps, voxelCount, faceCount, ...readCameraState() })
      frameCount = 0
      fpsTime = now
    }
  }
  renderer.setAnimationLoop(renderFrame)

  // 首帧立刻给一次统计，避免 HUD 空着
  options.onStats?.({ fps: 60, voxelCount, faceCount, ...readCameraState() })

  // ── 销毁 ──────────────────────────────────
  const dispose = (): void => {
    renderer.setAnimationLoop(null)
    observer.disconnect()
    controls.dispose()
    gradientSky.dispose()
    gradientEnv.dispose()
    exrSky?.dispose()
    exrEnv?.dispose()
    pmrem.dispose()
    groundTexture.dispose()
    ground.geometry.dispose()
    groundMaterial.dispose()
    grassTexture.dispose()
    grass.geometry.dispose()
    grassMaterial.dispose()
    for (const geometry of Object.values(geometries)) geometry.dispose()
    for (const material of Object.values(materials)) material.dispose()
    renderer.dispose()
    renderer.domElement.remove()
  }

  return {
    setAutoRotate: (enabled: boolean) => {
      autoRotate = enabled
      controls.autoRotate = enabled
      if (enabled) flight = null
      options.onAutoRotateChange?.(enabled)
    },
    flyTo,
    setElevation,
    setDistancePercent,
    setTheme,
    dispose
  }
}
