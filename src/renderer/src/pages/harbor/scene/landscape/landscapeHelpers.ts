/**
 * 港景山坡专用辅助 — 原版 hu / Gd / uu / du / Vd 的 TypeScript 移植
 *
 * - createTerraceStoneGeometry：挡土墙块石几何（hu）
 * - createFoliageClusterGeometry：噪声扰动的二十面体叶团（Gd）
 * - createSwayTriangleBuilder：按颜色与风摆选项累计三角形，最终生成双面风摆网格（uu）
 * - isPointInPolygon / distanceToPolyline：植被散布用的二维几何判断（du / Vd）
 *
 * 所有缓存/累计状态都归单次调用所有，不设模块级可变缓存。
 */
import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Mesh,
  Vector3,
  type BufferAttribute,
  type Object3D
} from 'three'
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { HarborMaterials, HarborSwayOptions } from '../materials/toon'
import type { HarborLandscapePolyline } from './landscapeData'

/** 三维坐标元组（位置或法线） */
export type HarborVec3 = readonly [number, number, number]

/** 风摆三角形选项（与材质 sway 的选项一致，但 side 由构建器固定为双面） */
export type HarborSwayTriangleOptions = Omit<HarborSwayOptions, 'side'>

/** 风摆三角形累计器（对应原版 uu 的返回值） */
export interface HarborSwayTriangleBuilder {
  /**
   * 按原版语义登记一个带风摆权重的双面三角形
   *
   * 位置按 (p1,p2,p3) 与 (p1,p3,p2) 各写一遍；权重按 (w1,w2,w3) 与 (w1,w3,w2)。
   *
   * @param color 基色（与选项共同决定网格分组）
   * @param options 风摆参数（amp/speed/freq/gloss/emissive）
   * @param p1 顶点 1
   * @param p2 顶点 2
   * @param p3 顶点 3
   * @param normal 三个顶点共用的面法线
   * @param w1 顶点 1 的风摆权重
   * @param w2 顶点 2 的风摆权重
   * @param w3 顶点 3 的风摆权重
   */
  tri(
    color: string,
    options: HarborSwayTriangleOptions,
    p1: HarborVec3,
    p2: HarborVec3,
    p3: HarborVec3,
    normal: HarborVec3,
    w1: number,
    w2: number,
    w3: number
  ): void
  /**
   * 按插入顺序把累计的每组三角形生成网格并挂到父节点
   *
   * 每个网格带 position / normal / aSway 三个属性，只接收阴影、不投射阴影；
   * 材质由共享材质库创建并持有，不在此处释放。
   *
   * @param parent 挂载父节点（山坡根 Group）
   * @param materials 共享 toon 材质库
   * @param onGeometry 可选回调：交出新建几何的所有权，供构建器统一释放
   */
  build(
    parent: Object3D,
    materials: HarborMaterials,
    onGeometry?: (geometry: BufferGeometry) => void
  ): void
}

/**
 * 创建挡土墙块石几何（原版 hu，默认 0.84 × 0.74）
 *
 * 背面为 z=0 的 1×1 方形，凸起顶面为 z=1 的缩放方形，由五个四边形围成楔台；
 * 每个四边形拆成两个三角形，逐面写入非索引位置后计算顶点法线。
 *
 * @param width 顶面 x 方向宽度
 * @param depth 顶面 y 方向高度
 * @returns 非索引 BufferGeometry（position / normal）
 */
export function createTerraceStoneGeometry(width = 0.84, depth = 0.74): BufferGeometry {
  const back = [
    [-0.5, -0.5, 0],
    [0.5, -0.5, 0],
    [0.5, 0.5, 0],
    [-0.5, 0.5, 0]
  ]
  const front = [
    [-0.5 * width, -0.5 * depth, 1],
    [0.5 * width, -0.5 * depth, 1],
    [0.5 * width, 0.5 * depth, 1],
    [-0.5 * width, 0.5 * depth, 1]
  ]
  const faces = [
    [front[0], front[1], front[2], front[3]],
    [back[3], back[2], front[2], front[3]].reverse(),
    [back[0], back[1], front[1], front[0]],
    [back[1], back[2], front[2], front[1]],
    [back[3], back[0], front[0], front[3]]
  ]
  const positions: number[] = []
  for (const [a, b, c, d] of faces) positions.push(...a, ...b, ...c, ...a, ...c, ...d)

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 创建树冠叶团几何（原版 Gd）
 *
 * 原版 `new Vn(1,t)` 为二十面体细分几何（IcosahedronGeometry）：
 * 删除 uv/normal → mergeVertices 合并重合顶点 → 按单位球方向叠加多频正弦噪声并压扁下半球
 * → 重算法线。原版参数 detail 默认 2，扰动强度默认 0.17。
 *
 * @param seed 扰动相位种子
 * @param detail 二十面体细分级别（1 为低模、2 为较密叶团）
 * @param distortion 噪声扰动强度
 * @returns 带索引的新 BufferGeometry（position / normal），由调用方登记释放
 */
export function createFoliageClusterGeometry(
  seed: number,
  detail = 2,
  distortion = 0.17
): BufferGeometry {
  const source = new IcosahedronGeometry(1, detail)
  source.deleteAttribute('uv')
  source.deleteAttribute('normal')
  const geometry = mergeVertices(source)
  const positions = geometry.getAttribute('position') as BufferAttribute
  const point = new Vector3()
  for (let index = 0; index < positions.count; index++) {
    point.fromBufferAttribute(positions, index).normalize()
    const wave =
      Math.sin(point.x * 5.3 + seed) *
        Math.sin(point.y * 4.6 + seed * 2.1) *
        Math.sin(point.z * 5 + seed * 3.7) +
      0.55 *
        Math.sin((point.x + point.y) * 8.1 + seed * 1.3) *
        Math.sin((point.z - point.y) * 7.3 + seed)
    const grain = Math.abs(Math.sin(point.x * 91.7 + point.y * 47.3 + point.z * 63.1 + seed))
    point.multiplyScalar(1 + distortion * wave + distortion * 0.45 * (grain - 0.5))
    if (point.y < 0) point.y *= 0.72
    positions.setXYZ(index, point.x, point.y, point.z)
  }
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 创建风摆三角形累计器（原版 uu）
 *
 * 以“颜色 + JSON 选项”为键保持插入顺序累计；build 时为每组新建 position / normal / aSway
 * 属性与双面风摆材质。每次调用返回独立容器，不共享可变状态。
 *
 * @returns 风摆三角形累计器
 */
export function createSwayTriangleBuilder(): HarborSwayTriangleBuilder {
  interface Group {
    color: string
    options: HarborSwayTriangleOptions
    positions: number[]
    normals: number[]
    weights: number[]
  }
  const groups = new Map<string, Group>()

  /** 取得或创建某一颜色/选项对应的累计组 */
  function resolve(color: string, options: HarborSwayTriangleOptions): Group {
    const key = color + JSON.stringify(options)
    const existing = groups.get(key)
    if (existing) return existing
    const created: Group = { color, options, positions: [], normals: [], weights: [] }
    groups.set(key, created)
    return created
  }

  return {
    tri(color, options, p1, p2, p3, normal, w1, w2, w3) {
      const group = resolve(color, options)
      // 正反两种绕序各写一份位置，确保双面风摆叶片不因背面剔除而消失
      group.positions.push(...p1, ...p2, ...p3, ...p1, ...p3, ...p2)
      for (let index = 0; index < 6; index++) group.normals.push(...normal)
      group.weights.push(w1, w2, w3, w1, w3, w2)
    },
    build(parent, materials, onGeometry) {
      for (const group of groups.values()) {
        const geometry = new BufferGeometry()
        geometry.setAttribute('position', new Float32BufferAttribute(group.positions, 3))
        geometry.setAttribute('normal', new Float32BufferAttribute(group.normals, 3))
        geometry.setAttribute('aSway', new Float32BufferAttribute(group.weights, 1))
        onGeometry?.(geometry)
        const mesh = new Mesh(
          geometry,
          materials.sway(group.color, { side: DoubleSide, ...group.options })
        )
        mesh.receiveShadow = true
        parent.add(mesh)
      }
    }
  }
}

/**
 * 判断二维点是否位于闭合多边形内（原版 du，射线交叉奇偶法）
 *
 * @param polygon 多边形顶点列（首尾不重复，按顺序闭合）
 * @param x 点的 x 坐标
 * @param y 点的 y（此处为 z）坐标
 * @returns 位于内部时为 true
 */
export function isPointInPolygon(polygon: HarborLandscapePolyline, x: number, y: number): boolean {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i]
    const [xj, yj] = polygon[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

/**
 * 计算二维点到折线（闭合连接末点与首点）的最短距离（原版 Vd）
 *
 * @param polyline 折线顶点列
 * @param x 点的 x 坐标
 * @param y 点的 y（此处为 z）坐标
 * @returns 到各线段的最短欧氏距离
 */
export function distanceToPolyline(
  polyline: HarborLandscapePolyline,
  x: number,
  y: number
): number {
  let nearest = 1e9
  for (let i = 0, j = polyline.length - 1; i < polyline.length; j = i++) {
    const [ax, ay] = polyline[j]
    const [bx, by] = polyline[i]
    const dx = bx - ax
    const dy = by - ay
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)))
    nearest = Math.min(nearest, Math.hypot(x - ax - dx * t, y - ay - dy * t))
  }
  return nearest
}
