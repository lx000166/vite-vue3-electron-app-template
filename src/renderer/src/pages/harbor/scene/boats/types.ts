/**
 * boats 模块共享类型 — 船型配置、运行时状态与旗帜面片工厂签名
 */
import type { Group, Mesh, Object3D, Vector2, Vector3 } from 'three'
import type { HarborBoatSpec } from '../data/layout'
import type { BoatAtlasKey, TextureRect } from './textures'
import type { BoatHull } from './hull'

/** 原版 qx(s) 内 S 表的单艘船涂装与波浪参数 */
export interface BoatStyleConfig {
  /** 型线：干舷 */
  free: number
  /** 型线：首起翘 */
  bowRise: number
  /** 型线：吃水 */
  draft: number
  /** 型线：舷墙高 */
  bulwark: number
  /** 舷侧主色 */
  side: string
  /** 腰线 / 条纹色 */
  stripe: string
  /** 水线漆带色 */
  boot: string
  /** 船底防污漆色 */
  bottom: string
  /** 甲板色 */
  deck: string
  /** 船名图集区域 */
  name: BoatAtlasKey
  /** 注册号图集区域（小艇无） */
  num: BoatAtlasKey | null
  /** 靠泊偏好一侧（+1 右舷 / -1 左舷） */
  wallSide: number
  /** 随浪横向漂移基准（负值向码头贴近） */
  clear: number
  /** 漂移幅度 */
  range: number
  /** 本船缆绳颜色 */
  rope: string
  /** 波浪相位 */
  phase: number
  /** 波浪频率 */
  freq: number
}

/** 船首/船尾系缆桩在船体局部坐标中的位置 */
export interface BoatCleats {
  bow: Vector3
  stern: Vector3
}

/** 一艘船构建后的动态状态（原版 E，以及后加的 fwd/stb/wall 基向量） */
export interface BoatRuntimeState {
  /** 布局中的船只定义 */
  def: HarborBoatSpec
  /** 该船型的涂装/波动配置 */
  S: BoatStyleConfig
  /** 型线 */
  H: BoatHull
  /** 船体根组（随波摇动） */
  group: Group
  /** 首尾系缆点（局部坐标，含甲板系缆桩顶端高度） */
  cleats: BoatCleats
  /** 舵轮转动部件（如有） */
  wheel: Group | null
  /** 雷达旋转部件（仅 angler） */
  rotor: Group | null
  /** 船首朝向前进方向的单位向量（XZ 平面，二维 x/z 表示） */
  fwd: Vector2
  /** 右舷单位向量（XZ 平面） */
  stb: Vector2
  /** 面向码头一侧的横向单位向量 */
  wall: Vector2
}

/**
 * 原版闭包 g：在 parent 局部 (x,y,z) 处生成一面布旗/三角旗。
 *
 * @param parent 挂载父节点（船体根组）
 * @param def 船只定义（取 ry 抵消船体旋转）
 * @param x 旗杆连接处的局部 x
 * @param y 旗杆连接处的局部 y
 * @param z 旗杆连接处的局部 z
 * @param width 旗面宽度
 * @param height 旗面高度
 * @param color 无贴图布旗的基色；带图集旗时为 null
 * @param rect 可选图集区域（大渔旗）；提供时使用 flagMaterial，否则用 sway 材质
 */
export interface FlagMaker {
  (
    parent: Object3D,
    def: HarborBoatSpec,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    color: string | null,
    rect?: TextureRect | null
  ): Mesh
}
