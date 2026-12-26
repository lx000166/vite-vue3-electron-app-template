/**
 * 港景地形 — 第一阶段基础体块
 *
 * 本阶段只按原版布局表的坐标关系搭出可辨识的微缩港池底座：
 * L 形码头、海床/水体区域、防波堤、上下船平台/台阶与灯塔。
 * 原版的石砌细节、潮痕藤壶、码头设施与自定义材质将在后续替换本文件的占位体块。
 */
import { BoxGeometry, ConeGeometry, CylinderGeometry, Group, Mesh } from 'three'
import type { Material } from 'three'
import type { HarborContext } from '../types'

/** 轴对齐体块范围（世界坐标，单位 m） */
interface BlockSpan {
  x0: number
  x1: number
  y0: number
  y1: number
  z0: number
  z1: number
}

/**
 * 向父分组添加一个轴对齐的 Box Mesh
 *
 * @param parent 父分组
 * @param name Mesh 名称（便于调试与识别）
 * @param span 世界坐标包围范围
 * @param material 共享材质
 * @returns 新建的 Mesh
 */
function addBlock(parent: Group, name: string, span: BlockSpan, material: Material): Mesh {
  const { x0, x1, y0, y1, z0, z1 } = span
  const mesh = new Mesh(new BoxGeometry(x1 - x0, y1 - y0, z1 - z0), material)
  mesh.name = name
  mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)
  parent.add(mesh)
  return mesh
}

/**
 * 向灯塔分组添加一段圆台塔身
 *
 * @param parent 父分组
 * @param name Mesh 名称
 * @param radiusTop 顶部半径
 * @param radiusBottom 底部半径
 * @param height 高度
 * @param yBottom 底部相对高度
 * @param material 共享材质
 * @returns 新建的 Mesh
 */
function addTier(
  parent: Group,
  name: string,
  radiusTop: number,
  radiusBottom: number,
  height: number,
  yBottom: number,
  material: Material
): Mesh {
  const mesh = new Mesh(new CylinderGeometry(radiusTop, radiusBottom, height, 20), material)
  mesh.name = name
  mesh.position.y = yBottom + height / 2
  parent.add(mesh)
  return mesh
}

/**
 * 在 LIGHTHOUSE 点位搭建简化灯塔（红白塔身 + 灯室 + 顶盖）
 *
 * 总高度取原版 LIGHTHOUSE.height（6.2m），细节待后续替换为原版灯塔模型。
 *
 * @param root terrain 根分组
 * @param ctx 港景上下文
 */
function buildLighthouse(root: Group, ctx: HarborContext): void {
  const { LIGHTHOUSE: spec } = ctx.layout
  const { paint } = ctx.materials
  const palette = ctx.palette

  const tower = new Group()
  tower.name = 'lighthouse'
  tower.position.set(spec.x, spec.y, spec.z)
  root.add(tower)

  // 基座 → 白段 → 红段 → 白段，顶部用灯室与红色尖顶收束
  addTier(tower, 'lighthouse-plinth', 0.95, 1.05, 0.3, 0, paint(palette.concreteDark))
  addTier(tower, 'lighthouse-white-lower', 0.72, 0.92, 1.95, 0.3, paint(palette.white))
  addTier(tower, 'lighthouse-red-band', 0.62, 0.72, 1.05, 2.25, paint(palette.red))
  addTier(tower, 'lighthouse-white-upper', 0.52, 0.62, 1.45, 3.3, paint(palette.white))
  addTier(tower, 'lighthouse-gallery', 0.78, 0.78, 0.15, 4.75, paint(palette.navy))
  addTier(tower, 'lighthouse-lantern', 0.48, 0.48, 0.6, 4.9, paint(palette.gold))

  const roof = new Mesh(new ConeGeometry(0.68, 0.7, 20), paint(palette.red))
  roof.name = 'lighthouse-roof'
  roof.position.y = 5.5 + 0.35
  tower.add(roof)
}

/**
 * 构建地形基础体块
 *
 * 体块划分：码头面 QUAY_Y=2、水面 WATER_Y=0、海床 SEABED_Y=-4.8、
 * 底座底面 BASE.bottom=-7；码头表层与主体分色，形成可见的边缘线。
 *
 * @param ctx 港景上下文
 */
export function buildTerrain(ctx: HarborContext): void {
  const { layout: L } = ctx
  const { paint } = ctx.materials
  const palette = ctx.palette
  const root = ctx.root('terrain')

  const bottom = L.BASE.bottom
  /** 码头表层厚度：与主体分色，形成清晰的边缘线 */
  const topT = 0.12

  // ── L 形码头：前方整幅 + 左侧后方 ─────────────
  const front = L.FRONT_QUAY
  addBlock(
    root,
    'front-quay-body',
    {
      x0: front.x0,
      x1: front.x1,
      y0: bottom,
      y1: L.QUAY_Y - topT,
      z0: front.z0,
      z1: front.z1
    },
    paint(palette.block)
  )
  addBlock(
    root,
    'front-quay-top',
    {
      x0: front.x0,
      x1: front.x1,
      y0: L.QUAY_Y - topT,
      y1: L.QUAY_Y,
      z0: front.z0,
      z1: front.z1
    },
    paint(palette.concrete)
  )

  const left = L.LEFT_QUAY
  addBlock(
    root,
    'left-quay-body',
    {
      x0: left.x0,
      x1: left.x1,
      y0: bottom,
      y1: L.QUAY_Y - topT,
      z0: left.z0,
      z1: left.z1
    },
    paint(palette.block)
  )
  addBlock(
    root,
    'left-quay-top',
    {
      x0: left.x0,
      x1: left.x1,
      y0: L.QUAY_Y - topT,
      y1: L.QUAY_Y,
      z0: left.z0,
      z1: left.z1
    },
    paint(palette.concrete)
  )

  // ── 港池海床：水体下方的深色基座 ──────────────
  addBlock(
    root,
    'basin-floor',
    {
      x0: left.x1,
      x1: L.BASE.half,
      y0: bottom,
      y1: L.SEABED_Y,
      z0: -L.BASE.half,
      z1: front.z0
    },
    paint(palette.tideDark)
  )

  // ── 防波堤：内侧长条 + 外侧远端窄堤 ────────────
  const bw = L.BREAKWATER
  addBlock(
    root,
    'breakwater-body',
    { x0: bw.x0, x1: bw.x1, y0: L.SEABED_Y, y1: bw.y - topT, z0: bw.z0, z1: bw.z1 },
    paint(palette.block)
  )
  addBlock(
    root,
    'breakwater-top',
    { x0: bw.x0, x1: bw.x1, y0: bw.y - topT, y1: bw.y, z0: bw.z0, z1: bw.z1 },
    paint(palette.concreteLight)
  )

  const far = L.FAR_BREAKWATER
  addBlock(
    root,
    'far-breakwater',
    {
      x0: far.x0,
      x1: far.x1,
      y0: L.SEABED_Y,
      y1: far.y,
      z0: far.z - far.width / 2,
      z1: far.z + far.width / 2
    },
    paint(palette.concreteDark)
  )

  // ── 上下船平台与台阶 ───────────────────────────
  const landing = L.LANDING
  addBlock(
    root,
    'landing-body',
    {
      x0: landing.x0,
      x1: landing.x1,
      y0: L.SEABED_Y,
      y1: landing.y - topT,
      z0: landing.z0,
      z1: landing.z1
    },
    paint(palette.blockDark)
  )
  addBlock(
    root,
    'landing-top',
    {
      x0: landing.x0,
      x1: landing.x1,
      y0: landing.y - topT,
      y1: landing.y,
      z0: landing.z0,
      z1: landing.z1
    },
    paint(palette.concrete)
  )

  const steps = L.STEPS
  const stepCount = 4
  const stepDepth = (steps.z1 - steps.z0) / stepCount
  for (let i = 0; i < stepCount; i++) {
    const top = steps.yLow + ((i + 1) / stepCount) * (steps.yHigh - steps.yLow)
    addBlock(
      root,
      `steps-${i + 1}`,
      {
        x0: steps.x0,
        x1: steps.x1,
        y0: L.SEABED_Y,
        y1: top,
        z0: steps.z0 + i * stepDepth,
        z1: steps.z0 + (i + 1) * stepDepth
      },
      paint(palette.concreteLight)
    )
  }

  // ── 灯塔 ──────────────────────────────────────
  buildLighthouse(root, ctx)
}
