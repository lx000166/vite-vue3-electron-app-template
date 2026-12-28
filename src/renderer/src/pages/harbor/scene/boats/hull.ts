/**
 * boats 船体 — 原版 Lx / Di / Dx / Xd / Nx 的移植
 *
 * - createBoatHull：由船长/船宽/干舷/首尾起翘/吃水生成的参数化型线（盆骨、甲板线、舭线、半宽、纵向首倾）
 * - buildBoatGrid：规则参数网格 → BufferGeometry（双面按 flip 翻转绕序）
 * - addBoatHull：防污漆、水线蚀痕、船底色带、舷侧、甲板、舷墙内壁、护舷木、甲板扶手与尾封板
 * - buildHullPanelGeometry：贴合船壳的贴花带（船名/注册号）参数面
 * - addHullWeathering：两层随机贴壳锈斑/贝痕
 *
 * 所有参数曲面几何均直接 new BufferGeometry，由 HarborBoatResourceTracker 登记并在卸载时释放。
 */
import type { BufferGeometry, Material, Mesh, Object3D } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborRng } from '../utils/geometry'
import type { TextureRect } from './textures'
import type { HarborBoatResourceTracker } from './resources'

/** 原版 Tr：把数值夹到 [0,1] */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** 原版 Ix：先夹到 [0,1] 再做 smoothstep */
export function smoothStep01(value: number): number {
  const t = clamp01(value)
  return t * t * (3 - 2 * t)
}

/** 原版 Lx 的入参 */
export interface BoatHullInput {
  len: number
  beam: number
  free?: number
  bowRise?: number
  sternRise?: number
  draft?: number
  stern?: number
  bulwark?: number
}

/**
 * 参数化船体型线（原版 Lx 返回值）
 *
 * 所有参数 u 均为沿船长的归一化位置（0 = 船尾，1 = 船首）；竖向参数以水面 y=0 为基准。
 */
export interface BoatHull {
  readonly L: number
  readonly B: number
  readonly free: number
  readonly draft: number
  readonly bulwark: number
  /** 半宽轮廓（随 u 变化的船宽一半） */
  b(u: number): number
  /** 舷顶线（干舷甲板/舷墙上缘）高度 */
  yd(u: number): number
  /** 龙骨/船底线高度 */
  yk(u: number): number
  /** 舭部折线高度 */
  chine(u: number): number
  /** 船壳在 u 处、高度 y 处的半宽 */
  half(u: number, y: number): number
  /** 船壳纵向位置；船首水线以上前倾 */
  x(u: number, y: number): number
  /** 下墙后的甲板高度 */
  deckY(u: number): number
  /** 由世界 x 求归一化 u（左侧 x = -len/2 → 0） */
  uOfX(x: number): number
}

/** 原版 Lx：创建参数化船体型线 */
export function createBoatHull({
  len,
  beam,
  free = 0.8,
  bowRise = 0.6,
  sternRise = 0.08,
  draft = 0.62,
  stern = 0.84,
  bulwark = 0.28
}: BoatHullInput): BoatHull {
  /** 半宽曲线：艉段保持艉宽过渡，艏段以 2.3 次幂收尖 */
  const halfBeam = (g: number): number =>
    g < 0.44
      ? (beam / 2) * (stern + (1 - stern) * smoothStep01(g / 0.44))
      : (beam / 2) * Math.max(0, 1 - Math.pow((g - 0.44) / 0.56, 2.3))
  /** 舷顶线：中部干舷 + 首尾起翘 */
  const topLine = (g: number): number =>
    free +
    bowRise * Math.pow(clamp01((g - 0.5) / 0.5), 2) +
    sternRise * Math.pow(clamp01((0.25 - g) / 0.25), 2)
  /** 船底/龙骨线 */
  const keelLine = (g: number): number => {
    if (g > 0.7) {
      const s = (g - 0.7) / 0.3
      return -draft + (draft + free * 0.3) * s * s * s
    }
    return -draft + 0.14 * Math.pow(clamp01((0.22 - g) / 0.22), 2)
  }
  /** 舭部折线，限制最低 -0.17 */
  const chineLine = (g: number): number =>
    Math.max(-0.17, keelLine(g) + 0.12 * (topLine(g) - keelLine(g)))
  /** 在 (u,y) 处插值出半宽：龙骨以下 0，舭线以内圆滑外张，舭线以上略收 */
  const halfWidth = (g: number, y: number): number => {
    const keel = keelLine(g)
    const chine = chineLine(g)
    const top = topLine(g)
    return y <= keel
      ? 0
      : y < chine
        ? halfBeam(g) * 0.86 * Math.pow((y - keel) / (chine - keel), 0.6)
        : halfBeam(g) * (0.86 + 0.14 * Math.pow(clamp01((y - chine) / (top - chine)), 0.65))
  }
  /** 首部前倾量 */
  const rake = len * 0.075

  return {
    L: len,
    B: beam,
    free,
    draft,
    bulwark,
    b: halfBeam,
    yd: topLine,
    yk: keelLine,
    chine: chineLine,
    half: halfWidth,
    x: (g: number, y: number): number => {
      let x = -len / 2 + g * len
      if (g > 0.68) {
        x -=
          rake *
          smoothStep01((g - 0.68) / 0.32) *
          clamp01((topLine(g) - y) / (topLine(g) - keelLine(g)))
      }
      return x
    },
    deckY: (g: number): number => topLine(g) - bulwark,
    uOfX: (x: number): number => clamp01((x + len / 2) / len)
  }
}

/** 参数曲面上的点 */
export type HullPointAt = (u: number, v: number) => [number, number, number]
/** 参数曲面的 UV 映射 */
export type HullUvAt = (u: number, v: number) => [number, number]

/**
 * 原版 Di：由 (cols+1)×(rows+1) 个顶点生成参数曲面 BufferGeometry。
 *
 * 索引绕序与原版一致：flip=true 时交换三角第二、三顶点；无法线属性时自动计算顶点法线。
 */
export function buildBoatGrid(
  THREE_NS: HarborBuildContext['THREE'],
  cols: number,
  rows: number,
  pointAt: HullPointAt,
  flip = false,
  uvAt: HullUvAt | null = null
): BufferGeometry {
  const positions = new Float32Array((cols + 1) * (rows + 1) * 3)
  const uvs = new Float32Array((cols + 1) * (rows + 1) * 2)
  const indices: number[] = []
  let vertex = 0
  for (let row = 0; row <= rows; row++) {
    for (let col = 0; col <= cols; col++, vertex++) {
      positions.set(pointAt(col / cols, row / rows), vertex * 3)
      uvs.set(uvAt ? uvAt(col / cols, row / rows) : [col / cols, row / rows], vertex * 2)
    }
  }
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const a = row * (cols + 1) + col
      const b = a + 1
      const c = a + cols + 1
      const d = c + 1
      if (flip) indices.push(a, c, b, b, c, d)
      else indices.push(a, b, c, b, d, c)
    }
  }
  const geometry = new THREE_NS.BufferGeometry()
  geometry.setAttribute('position', new THREE_NS.BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new THREE_NS.BufferAttribute(uvs, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

/**
 * 构建并挂载一片参数曲面网格（自动登记直接创建的几何）。
 *
 * @param ctx 构建上下文
 * @param tracker 自有几何登记表
 * @param parent 挂载父对象
 * @param cols 横向分段数
 * @param rows 纵向分段数
 * @param pointAt 参数曲面点函数
 * @param material 材质（通常来自共享材质库）
 * @param flip 是否翻转三角绕序
 * @param uvAt 可选 UV 映射
 */
export function addGridMesh(
  ctx: HarborBuildContext,
  tracker: HarborBoatResourceTracker,
  parent: Object3D,
  cols: number,
  rows: number,
  pointAt: HullPointAt,
  material: Material,
  flip = false,
  uvAt: HullUvAt | null = null
): Mesh {
  const geometry = tracker.trackGeometry(buildBoatGrid(ctx.THREE, cols, rows, pointAt, flip, uvAt))
  return ctx.geo.mesh(parent, geometry, material)
}

/** 船体涂装用到的色带（上界函数、下界函数、颜色、gloss、纵向分段数） */
type HullBand = [
  low: (u: number) => number,
  high: (u: number) => number,
  color: string,
  gloss: number,
  rows: number
]

/** 船壳涂装颜色集合（原版 Dx 的 n 参数） */
export interface BoatHullColors {
  bottom: string
  grime?: string
  boot: string
  side: string
  stripe: string
  deck: string
  inner: string
  cap: string
  rub: string
}

/**
 * 原版 Dx：绘制完整船壳与甲板舷墙。
 *
 * 由外到内依次为：船底防污漆 → 水线蚀痕 → 船底漆带 → 舷侧 → 腰线 → 舷侧上缘，
 * 再铺甲板、两侧舷墙内壁与压顶、艉封板内壁与顶面，最后加两道护舷木、横撑木与首柱。
 * 船底防污漆色带完全位于水线以下，仅保留 3 段高度细分（原 5 段）以减面；
 * 其沿船长分段与上缘采样不变，与水线色带衔接无缝，水线附近可见轮廓不受影响。
 */
export function addBoatHull(
  ctx: HarborBuildContext,
  tracker: HarborBoatResourceTracker,
  parent: Object3D,
  hull: BoatHull,
  colors: BoatHullColors
): void {
  const { paint, geo } = ctx
  const strips = 44
  const bands: HullBand[] = [
    // 船底防污漆整条位于 y=-0.03 以下：水面半透明且船体会随浪起伏/俯仰，
    // 整块省略会在船体抬升时露出破口，故保留表面、仅把高度分段 5 → 3 减面。
    [(u) => hull.yk(u), () => -0.03, colors.bottom, 0.35, 3],
    [() => -0.03, () => 0.055, colors.grime || '#6e7f63', 0.2, 1],
    [() => 0.055, () => 0.17, colors.boot, 0.4, 1],
    [() => 0.17, (u) => hull.yd(u) - 0.27, colors.side, 0.45, 3],
    [(u) => hull.yd(u) - 0.27, (u) => hull.yd(u) - 0.15, colors.stripe, 0.45, 1],
    [(u) => hull.yd(u) - 0.15, (u) => hull.yd(u), colors.side, 0.45, 1]
  ]

  // ── 船壳色带：每段两侧 + 艉封板 ────────────────────────
  for (const [lower, upper, color, gloss, rows] of bands) {
    const material = paint(color, { gloss })
    const heightAt = (u: number, t: number): number => {
      const keel = hull.yk(u)
      const top = hull.yd(u)
      const bottom = Math.min(top, Math.max(keel, lower(u)))
      const ceiling = Math.min(top, Math.max(keel, upper(u)))
      return bottom + (ceiling - bottom) * (rows >= 5 ? Math.pow(t, 1.35) : t)
    }
    for (const side of [1, -1]) {
      addGridMesh(
        ctx,
        tracker,
        parent,
        strips,
        rows,
        (u, v) => {
          const y = heightAt(u, v)
          return [hull.x(u, y), y, side * hull.half(u, y)]
        },
        material,
        side < 0
      )
    }
    addGridMesh(
      ctx,
      tracker,
      parent,
      6,
      rows,
      (u, v) => {
        const y = heightAt(0, v)
        const w = hull.half(0, y)
        return [hull.x(0, y), y, -w + 2 * w * u]
      },
      material
    )
  }

  // ── 甲板 ──────────────────────────────────────────────
  const deckHalf = (u: number): number => Math.max(0, hull.half(u, hull.deckY(u)) - 0.06)
  addGridMesh(
    ctx,
    tracker,
    parent,
    strips,
    6,
    (u, v) => {
      const xU = u * 0.985
      const w = deckHalf(xU)
      return [hull.x(xU, hull.deckY(xU)), hull.deckY(xU), -w + 2 * w * v]
    },
    paint(colors.deck, { gloss: 0.3 }),
    true
  )

  // ── 舷墙内壁、压顶、艉封板 ─────────────────────────────
  const innerMat = paint(colors.inner, { gloss: 0.25 })
  const capMat = paint(colors.cap, { gloss: 0.3 })
  const railHalf = (u: number): number => Math.max(0, hull.half(u, hull.yd(u)) - 0.09)
  for (const side of [1, -1]) {
    addGridMesh(
      ctx,
      tracker,
      parent,
      strips,
      1,
      (u, v) => {
        const xU = u * 0.985
        const y = hull.deckY(xU) + v * (hull.yd(xU) - hull.deckY(xU))
        const w = deckHalf(xU) + (railHalf(xU) - deckHalf(xU)) * v
        return [hull.x(xU, y), y, side * w]
      },
      innerMat,
      side > 0
    )
    addGridMesh(
      ctx,
      tracker,
      parent,
      strips,
      1,
      (u, v) => {
        const xU = u
        const y = hull.yd(xU)
        return [
          hull.x(xU, y),
          y,
          side * (railHalf(xU) + (hull.half(xU, y) - railHalf(xU) + 0.02) * v)
        ]
      },
      capMat,
      side > 0
    )
  }
  addGridMesh(
    ctx,
    tracker,
    parent,
    4,
    1,
    (u, v) => {
      const y = hull.deckY(0) + v * (hull.yd(0) - hull.deckY(0))
      const w = deckHalf(0) + 0.02
      return [hull.x(0, y) + 0.09, y, -w + 2 * w * u]
    },
    innerMat,
    true
  )
  addGridMesh(
    ctx,
    tracker,
    parent,
    4,
    1,
    (u, v) => {
      const w = hull.half(0, hull.yd(0))
      return [hull.x(0, hull.yd(0)) + 0.1 * v, hull.yd(0), -w + 2 * w * u]
    },
    capMat
  )

  // ── 护舷木/栏杆：沿舷顶两道圆管 ───────────────────────
  const railPoints = (
    drop: number,
    extra: number,
    side: number,
    count = 24
  ): Array<[number, number, number]> => {
    const points: Array<[number, number, number]> = []
    for (let i = 0; i <= count; i++) {
      const u = i / count
      const y = hull.yd(u) - drop
      points.push([hull.x(u, y), y, side * (hull.half(u, y) + extra)])
    }
    return points
  }
  for (const side of [1, -1]) {
    geo.tube(parent, railPoints(0, 0, side), 0.045, paint(colors.cap, { gloss: 0.4 }), 40, 6)
    geo.tube(parent, railPoints(0.29, 0.015, side), 0.042, paint(colors.rub, { gloss: 0.3 }), 40, 6)
  }
  const topY = hull.yd(0)
  const topHalf = hull.half(0, topY)
  geo.bar(
    parent,
    [hull.x(0, topY), topY, -topHalf],
    [hull.x(0, topY), topY, topHalf],
    0.045,
    paint(colors.cap, { gloss: 0.4 })
  )
  geo.bar(
    parent,
    [hull.x(0, topY - 0.29) - 0.01, topY - 0.29, -hull.half(0, topY - 0.29)],
    [hull.x(0, topY - 0.29) - 0.01, topY - 0.29, hull.half(0, topY - 0.29)],
    0.042,
    paint(colors.rub)
  )

  // ── 首柱：从船底沿艏尖到舷顶的圆管与顶球 ───────────────
  const stem: Array<[number, number, number]> = []
  for (let i = 0; i <= 10; i++) {
    const y = hull.yk(1) + (hull.yd(1) - hull.yk(1)) * (i / 10)
    stem.push([hull.x(1, y) + 0.015, y, 0])
  }
  geo.tube(parent, stem, 0.045, paint(colors.cap, { gloss: 0.4 }), 16, 6)
  geo.sphere(
    parent,
    0.07,
    paint(colors.cap, { gloss: 0.5 }),
    hull.x(1, hull.yd(1)),
    hull.yd(1),
    0,
    10
  )
}

/**
 * 原版 Xd：生成贴壳的船名/注册号面板几何（10×2 参数网格）。
 *
 * @param ctx 构建上下文
 * @param hull 船体型线
 * @param xStart 参数 u 起点
 * @param xEnd 参数 u 终点
 * @param yBottom 下缘高度
 * @param yTop 上缘高度
 * @param side 舷侧（+1 右舷 / -1 左舷）
 * @param rect 图集区域（文字贴花）
 * @param offset 离壳厚度（默认 0.016）
 */
export function buildHullPanelGeometry(
  ctx: HarborBuildContext,
  hull: BoatHull,
  xStart: number,
  xEnd: number,
  yBottom: number,
  yTop: number,
  side: number,
  rect: TextureRect | null = null,
  offset = 0.016
): BufferGeometry {
  return buildBoatGrid(
    ctx.THREE,
    10,
    2,
    (u, v) => {
      const paramU = side > 0 ? xStart + (xEnd - xStart) * u : xEnd - (xEnd - xStart) * u
      const y = yBottom + (yTop - yBottom) * v
      return [hull.x(paramU, y), y, side * (hull.half(paramU, y) + offset)]
    },
    false,
    rect ? (u, v) => [rect.u0 + (rect.u1 - rect.u0) * u, rect.v0 + (rect.v1 - rect.v0) * v] : null
  )
}

/** 原版 Nx：船壳水线附近的随机锈斑/贝痕（条贴 + 椭圆斑两层） */
export function addHullWeathering(
  ctx: HarborBuildContext,
  tracker: HarborBoatResourceTracker,
  parent: Object3D,
  hull: BoatHull,
  rng: HarborRng,
  colors: readonly string[],
  count = 14
): void {
  for (let index = 0; index < count; index++) {
    const side = index % 2 ? 1 : -1
    const u = rng.range(0.05, 0.85)
    const topY = hull.yd(u) - rng.range(0.3, 0.34)
    const height = rng.range(0.14, Math.max(0.2, topY - 0.12))
    const width = rng.range(0.035, 0.09) / hull.L
    const shear = rng.range(-0.02, 0.02) / hull.L
    // 上窄下宽的长条锈迹
    const streak = addGridMesh(
      ctx,
      tracker,
      parent,
      2,
      4,
      (col, row) => {
        const taper = 0.25 + 0.75 * row
        const center = u + (col - 0.5) * width * taper + shear * (1 - row)
        const y = topY - height * (1 - row)
        return [hull.x(center, y), y, side * (hull.half(center, y) + 0.008)]
      },
      ctx.paint(rng.pick(colors), { gloss: 0.3 }),
      side < 0
    )
    streak.castShadow = false
    // 椭圆/藤壶状斑点
    const spot = addGridMesh(
      ctx,
      tracker,
      parent,
      6,
      1,
      (col, row) => {
        const angle = col * Math.PI * 2
        const radius = row * (0.05 + 0.025 * Math.sin(angle * 3 + index))
        const paramU = u + (Math.cos(angle) * radius) / hull.L
        const y = topY + Math.sin(angle) * radius * 0.6
        return [hull.x(paramU, y), y, side * (hull.half(paramU, y) + 0.01)]
      },
      ctx.paint('#9a5a35', { gloss: 0.3 }),
      side < 0
    )
    spot.castShadow = false
  }
}
