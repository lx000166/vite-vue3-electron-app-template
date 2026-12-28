/**
 * 港景 TS builder 上下文 — 原版构建上下文 c 的无渲染器子集
 *
 * 各场景组件的 TS 构建函数通过它取共享材质、几何工具、布局/配色、FX 图元、
 * 反射 RT 与动态状态。Vue 组件仍负责宏观组合与挂载/卸载；渲染器/相机/渲染管线
 * 只属于 HarborRuntime，不放进 builder 上下文。
 */
import type * as THREE from 'three'
import type { PerspectiveCamera } from 'three'
import type { HarborLayout } from '../data/layout'
import type { HarborPalette } from '../data/palette'
import type { HarborReflectionSet } from './reflection'
import type {
  HarborBoatRuntime,
  HarborDrip,
  HarborPerch,
  HarborUpdate,
  HarborWeatherState,
  HarborWorldState
} from './worldState'
import type { HarborMaterials } from '../materials/toon'
import type { HarborUniforms } from '../materials/uniforms'
import type { harborFxPrimitives } from '../fx/primitives'
import type { HarborGeometryKit } from '../utils/geometry'
import type { HarborTextureBundle } from '../assets/textureLoader'

/** 港景 TS builder 上下文（结构对应原版 c 的数据/工具字段） */
export interface HarborBuildContext {
  /** 原生 three 命名空间（供移植代码直接使用 THREE.*） */
  THREE: typeof THREE
  /** 全局共享 uniforms（uTime/uSun/uRain/uSunDir/uWind） */
  U: HarborUniforms
  /** 布局数据（原版 Ad） */
  L: HarborLayout
  /** 配色表（原版 pc） */
  PAL: HarborPalette
  /** 共享材质库（paint/textured/sway/unlit/glass/patchToon/gradientMap） */
  mats: HarborMaterials
  /** materials.paint 的快捷别名 */
  paint: HarborMaterials['paint']
  /** 几何工具与缓存（由运行时持有，卸载释放） */
  geo: HarborGeometryKit
  /** 页面统一 loader 预加载完成的 PNG 贴图（只读借用；页面 loader 负责释放） */
  textures: HarborTextureBundle
  /** FX 基础图元（glow/lightShaft/caustics/LAYER_NOREFLECT） */
  fx: typeof harborFxPrimitives
  /** 水面平面反射（5.1 起湿地面改用天空色近似，不再有地面反射路） */
  reflect: HarborReflectionSet
  /** 天气/事件状态（原版 c.weather） */
  weather: HarborWeatherState
  /** 不参与反射的图层编号（1） */
  LAYER_NOREFLECT: number
  /** 注册的船只运行时条目 */
  boats: HarborBoatRuntime[]
  /** 海鸥停栖点（fx 模块读取） */
  perches: HarborPerch[]
  /** 滴水点（fx 模块读取） */
  drips: HarborDrip[]
  /** CPU 侧波高函数（船只随波） */
  waveHeight: (x: number, z: number, time: number) => number
  /** 波高/坡度 GLSL */
  WAVE_GLSL: string
  /** 噪声/云影 GLSL（原版 Rs；含 hash12/hash22/vnoise/fbm3） */
  NOISE_GLSL: string
  /** 注册每帧更新回调 */
  onUpdate(fn: HarborUpdate): void
  /** 注册海鸥停栖点 */
  addPerch(object: THREE.Object3D, x: number, y: number, z: number, kind?: string): void
  /** 注册滴水点 */
  addDrip(object: THREE.Object3D, x: number, y: number, z: number, interval?: number): void
  /** 当前挂载周期的动态世界状态（用于读取 rain/sun/rainbow/lighthouse） */
  world: HarborWorldState
  /** 当前活动相机（由 HarborRuntime 同步；fx 读取相机位置等） */
  readonly camera: PerspectiveCamera | undefined
}
