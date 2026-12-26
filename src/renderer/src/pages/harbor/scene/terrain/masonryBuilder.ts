/**
 * 港景地形 — 砌体累加器与砌石通用算法
 *
 * 对应原版 terrain 模块内的 `cu`（顶点色三角面累加器）、`Ig/yw/_w` 调色常量，
 * 以及 `Cg`（倒角石块）、`kd`（按地面曲线裁剪多边形）、`Jo`（错缝砌石层）三个辅助函数。
 * 累加器只收集非索引三角面的 position/normal/color，最终由 buildTerrain 合成
 * 名为 masonry 的单个网格（顶点色 + terrain-masonry 材质）。
 */
import type * as THREE from 'three'
import type { ColorRepresentation } from 'three'
import type { HarborRng } from '../utils/geometry'
import type { HarborVec2, HarborVec3, HarborWallFrame } from './wallFrame'

/** 原版 Ig：砌石面的浅青灰石块色调表 */
export const STONE_TONES = [
  '#bcc4c0',
  '#c6ccc7',
  '#adb8b5',
  '#c2c4bb',
  '#b1c0be',
  '#ccd1cb',
  '#b6beb6'
] as const

/** 原版 yw：岸壁底层衬面颜色 */
export const QUAY_BACKING_COLOR = '#77878a'

/** 原版 _w：岸壁压顶石色调表 */
export const CAPSTONE_TONES = ['#d6dbd6', '#cdd4d0', '#dbded7'] as const

/** 砌石层选项（原版 Jo 的最后一个参数） */
export interface HarborMasonryCourseOptions {
  /** 地面/坡面曲线：低于此曲线的部分被裁掉 */
  floor?: ((x: number) => number) | null
  /** 缺角概率（0–1） */
  chips?: number
}

/**
 * 顶点色三角面累加器（原版 cu）
 *
 * 与 ctx.geo 的命令式网格工厂不同，它不创建材质/对象，只把世界坐标三角形写入
 * position/normal/color 三个数组；每个面按顶点顺序计算面法线，零面积三角形直接跳过。
 */
export class MasonryBuilder {
  /** 顶点位置 [x, y, z, ...] */
  readonly pos: number[] = []
  /** 面法线 [nx, ny, nz, ...] */
  readonly nrm: number[] = []
  /** 顶点颜色 [r, g, b, ...]（线性工作空间） */
  readonly col: number[] = []
  /** 颜色解析缓存（与原版 _c 对应） */
  private readonly colors = new Map<ColorRepresentation, THREE.Color>()
  /** three 命名空间 */
  private readonly three: typeof THREE

  constructor(three: typeof THREE) {
    this.three = three
  }

  /** 取得（并缓存）指定颜色输入对应的 THREE.Color */
  color(value: ColorRepresentation): THREE.Color {
    let cached = this.colors.get(value)
    if (!cached) {
      cached = new this.three.Color(value)
      this.colors.set(value, cached)
    }
    return cached
  }

  /** 添加一个顶点色三角形；退化三角形忽略 */
  tri(a: HarborVec3, b: HarborVec3, c: HarborVec3, color: ColorRepresentation): void {
    const abx = b[0] - a[0]
    const aby = b[1] - a[1]
    const abz = b[2] - a[2]
    const acx = c[0] - a[0]
    const acy = c[1] - a[1]
    const acz = c[2] - a[2]
    let nx = aby * acz - abz * acy
    let ny = abz * acx - abx * acz
    let nz = abx * acy - aby * acx
    const length = Math.hypot(nx, ny, nz)
    if (length < 1e-9) return
    nx /= length
    ny /= length
    nz /= length
    const resolved = this.color(color)
    for (const point of [a, b, c]) {
      this.pos.push(point[0], point[1], point[2])
      this.nrm.push(nx, ny, nz)
      this.col.push(resolved.r, resolved.g, resolved.b)
    }
  }

  /** 添加一个四边形（拆成 tri(a,b,c) + tri(a,c,d)） */
  quad(
    a: HarborVec3,
    b: HarborVec3,
    c: HarborVec3,
    d: HarborVec3,
    color: ColorRepresentation
  ): void {
    this.tri(a, b, c, color)
    this.tri(a, c, d, color)
  }

  /**
   * 把 XZ 平面上的多边形沿 y 从 from 挤出到 to（原版 prism）
   *
   * @param outline XZ 轮廓点（[x, z] 顺序连接并闭合）
   * @param from 底面高度
   * @param to 顶面高度
   * @param color 顶点颜色
   * @param capBottom 是否补底面（顶面始终补齐）
   */
  prism(
    outline: ReadonlyArray<readonly [number, number]>,
    from: number,
    to: number,
    color: ColorRepresentation,
    capBottom = false
  ): void {
    const count = outline.length
    for (let i = 0; i < count; i++) {
      const a = outline[i]
      const b = outline[(i + 1) % count]
      this.quad([a[0], from, a[1]], [b[0], from, b[1]], [b[0], to, b[1]], [a[0], to, a[1]], color)
    }
    for (let i = 1; i < count - 1; i++) {
      this.tri(
        [outline[0][0], to, outline[0][1]],
        [outline[i][0], to, outline[i][1]],
        [outline[i + 1][0], to, outline[i + 1][1]],
        color
      )
      if (capBottom) {
        this.tri(
          [outline[0][0], from, outline[0][1]],
          [outline[i + 1][0], from, outline[i + 1][1]],
          [outline[i][0], from, outline[i][1]],
          color
        )
      }
    }
  }

  /**
   * 轴对齐盒体（原版 box）：XZ 轮廓为 [x0,x1]×[z0,z1]，沿 y 从 from 到 to 挤出
   *
   * @param x0 最小 x
   * @param x1 最大 x
   * @param from 底面高度
   * @param to 顶面高度
   * @param z0 最小 z
   * @param z1 最大 z
   * @param color 顶点颜色
   * @param capBottom 是否补底面
   */
  box(
    x0: number,
    x1: number,
    from: number,
    to: number,
    z0: number,
    z1: number,
    color: ColorRepresentation,
    capBottom = false
  ): void {
    // 轮廓顺序与原版一致：先 z1 边、再 z0 边，保证四个侧面的绕序与法线朝外
    this.prism(
      [
        [x0, z1],
        [x1, z1],
        [x1, z0],
        [x0, z0]
      ],
      from,
      to,
      color,
      capBottom
    )
  }

  /** 合成 BufferGeometry（position/normal/color + 包围球） */
  geometry(): THREE.BufferGeometry {
    const geometry = new this.three.BufferGeometry()
    geometry.setAttribute('position', new this.three.Float32BufferAttribute(this.pos, 3))
    geometry.setAttribute('normal', new this.three.Float32BufferAttribute(this.nrm, 3))
    geometry.setAttribute('color', new this.three.Float32BufferAttribute(this.col, 3))
    geometry.computeBoundingSphere()
    return geometry
  }
}

/**
 * 倒角石块贴面（原版 Cg）
 *
 * 把轮廓向中心收缩 inset 得到顶面，外圈用两段斜面从 innerDepth 收到顶面 topDepth，
 * 模拟凿面石材的边缘倒角；全部面使用同一颜色写入 builder。
 *
 * @param builder 砌体累加器
 * @param frame 墙面坐标系
 * @param outline 石块轮廓（[沿墙, 高度]）
 * @param topDepth 顶面外凸深度
 * @param innerDepth 根部深度
 * @param color 石块颜色
 * @param inset 顶面收缩量（默认 0.045）
 */
export function addChipPatch(
  builder: MasonryBuilder,
  frame: HarborWallFrame,
  outline: ReadonlyArray<HarborVec2>,
  topDepth: number,
  innerDepth: number,
  color: ColorRepresentation,
  inset = 0.045
): void {
  const count = outline.length
  if (count < 3) return
  let centerAlong = 0
  let centerHeight = 0
  for (const [along, height] of outline) {
    centerAlong += along / count
    centerHeight += height / count
  }
  const shrunk: HarborVec2[] = outline.map(([along, height]) => [
    along + Math.sign(centerAlong - along) * Math.min(inset, Math.abs(centerAlong - along) * 0.5),
    height +
      Math.sign(centerHeight - height) * Math.min(inset, Math.abs(centerHeight - height) * 0.5)
  ])
  const bevelDepth = topDepth - inset * 0.8
  for (let i = 1; i < count - 1; i++) {
    builder.tri(
      frame.p(shrunk[0][0], shrunk[0][1], topDepth),
      frame.p(shrunk[i][0], shrunk[i][1], topDepth),
      frame.p(shrunk[i + 1][0], shrunk[i + 1][1], topDepth),
      color
    )
  }
  for (let i = 0; i < count; i++) {
    const next = (i + 1) % count
    builder.quad(
      frame.p(outline[i][0], outline[i][1], bevelDepth),
      frame.p(outline[next][0], outline[next][1], bevelDepth),
      frame.p(shrunk[next][0], shrunk[next][1], topDepth),
      frame.p(shrunk[i][0], shrunk[i][1], topDepth),
      color
    )
    builder.quad(
      frame.p(outline[i][0], outline[i][1], innerDepth),
      frame.p(outline[next][0], outline[next][1], innerDepth),
      frame.p(outline[next][0], outline[next][1], bevelDepth),
      frame.p(outline[i][0], outline[i][1], bevelDepth),
      color
    )
  }
}

/**
 * 按地面曲线裁剪多边形（原版 kd）
 *
 * 对闭合轮廓每条边保留位于 y >= floor(x) 一侧的部分，并在跨越曲线的边上插入交点。
 *
 * @param points 闭合轮廓点
 * @param floor 地面曲线 y = floor(x)
 * @returns 裁剪后的轮廓点（可能为空）
 */
export function clipToFloor(
  points: ReadonlyArray<HarborVec2>,
  floor: (x: number) => number
): HarborVec2[] {
  const clipped: HarborVec2[] = []
  for (let i = 0; i < points.length; i++) {
    const current = points[i]
    const next = points[(i + 1) % points.length]
    const currentGap = current[1] - floor(current[0])
    const nextGap = next[1] - floor(next[0])
    if (currentGap >= 0) clipped.push(current)
    if (currentGap >= 0 !== nextGap >= 0) {
      const t = currentGap / (currentGap - nextGap)
      clipped.push([
        current[0] + (next[0] - current[0]) * t,
        current[1] + (next[1] - current[1]) * t
      ])
    }
  }
  return clipped
}

/**
 * 沿墙段铺错缝砌石层（原版 Jo）
 *
 * 从 bottom 到 top 分为 rows 层，层内按随机长度分块；每块可随机切去一角形成缺角石。
 * 随机调用顺序与原版一致：层起始长度 → 缺角判定/角度参数/缺角尺寸 → 倒角参数/色调 → 下一块长度。
 *
 * @param builder 砌体累加器
 * @param frame 墙面坐标系
 * @param rng 本段砌石的随机序列
 * @param bottom 砌石底层高度
 * @param top 砌石顶层高度
 * @param rows 层数
 * @param options 地面裁剪与缺角概率
 */
export function layMasonryCourses(
  builder: MasonryBuilder,
  frame: HarborWallFrame,
  rng: HarborRng,
  bottom: number,
  top: number,
  rows: number,
  { floor = null, chips = 0.16 }: HarborMasonryCourseOptions = {}
): void {
  const rowHeight = (top - bottom) / rows
  const gap = 0.024
  for (let row = 0; row < rows; row++) {
    const y0 = bottom + row * rowHeight + gap
    const y1 = bottom + (row + 1) * rowHeight - gap
    let along = 0
    let blockLength = row % 2 ? rng.range(0.7, 1.2) : rng.range(1.4, 2.3)
    while (along < frame.len - 0.01) {
      if (frame.len - along - blockLength < 0.8) blockLength = frame.len - along
      const x0 = along + gap
      const x1 = along + blockLength - gap
      const polygon: HarborVec2[] = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1]
      ]
      if (rng() < chips) {
        const corner = rng.int(0, 3)
        const chipAlong = rng.range(0.15, Math.min(0.5, blockLength * 0.35))
        const chipHeight = rng.range(0.1, rowHeight * 0.45)
        const cuts: [HarborVec2, HarborVec2][] = [
          [
            [x0, y0 + chipHeight],
            [x0 + chipAlong, y0]
          ],
          [
            [x1 - chipAlong, y0],
            [x1, y0 + chipHeight]
          ],
          [
            [x1, y1 - chipHeight],
            [x1 - chipAlong, y1]
          ],
          [
            [x0 + chipAlong, y1],
            [x0, y1 - chipHeight]
          ]
        ]
        polygon.splice(corner, 1, ...cuts[corner])
      }
      let shaped = polygon
      if (floor) shaped = clipToFloor(shaped, floor)
      addChipPatch(
        builder,
        frame,
        shaped,
        rng.range(0, 0.075),
        -0.2,
        rng.pick(STONE_TONES),
        rng.range(0.03, 0.065)
      )
      along += blockLength
      blockLength = rng.range(1.3, 2.5)
    }
  }
}
