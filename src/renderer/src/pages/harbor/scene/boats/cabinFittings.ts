/**
 * boats 驾驶舱与甲板室 — 原版 Ls / jd / Mc / Qd / tp / gu / kx / Hx / xu / Gx /
 * vu / yu / Qo / Vx / Wx / Xx / Hw / Gw / ep 的移植
 *
 * 包含：驾驶室四面墙（窗/推拉门、窗棂、窗台、门框、滑轨、把手与玻璃）与顶棚、
 * 仪表屏/雷达/声呐罩、舵轮、雨衣船员剪影、海图桌与潮汐表、舱顶灯具/号角、
 * 护身符与照片贴花、GPS/测深仪、操舵台仪表与壁挂画框、指南针等。
 * 贴花、玻璃、屏幕的片段都会写入 HarborQuadBatch，最终按原版顺序挂到船体。
 */
import type { Group, Object3D } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborQuadBatch } from './deckFittings'
import { BOAT_ATLAS, type BoatAtlasKey } from './textures'

/** 原版船体板厚/贴花抬升常量 Ce */
const CE = 0.07

/** 驾驶室的透明/贴花合并批次 */
export interface CabinBatches {
  glass: HarborQuadBatch
  decal: HarborQuadBatch
  screen: HarborQuadBatch
}

/** 驾驶室的一面墙上的窗或门范围（沿该墙的 s 参数） */
export interface CabinWallOpening {
  a: number
  b: number
  type: 'win' | 'door'
  /** 窗棂分段数（默认 1） */
  mull?: number
  /** 推拉门方向（正负决定门扇位置，默认 1） */
  slide?: number
}

/** 四面驾驶室外墙的定义（原版 Qd 的 e） */
export interface CabinSpec {
  /** 长度方向起点（艉侧） */
  x0: number
  /** 长度方向终点（艏侧） */
  x1: number
  /** 半宽 */
  hw: number
  /** 舱底相对甲板的高度 */
  f: number
  /** 舱壁高 */
  H: number
  /** 腰线颜色 */
  stripe: string
  /** 可选窗框主色（默认 PAL.steel） */
  frame?: string
  walls: {
    front: CabinWallOpening[]
    aft: CabinWallOpening[]
    port: CabinWallOpening[]
    star: CabinWallOpening[]
  }
}

/**
 * 原版 Ls：航行灯/桅灯（铁座、发光柱、压环与光晕）
 *
 * @param color 灯色
 */
export function addNavLight(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  color: string
): void {
  const { geo, paint, PAL, fx } = ctx
  geo.cyl(parent, 0.07, 0.08, 0.05, paint(PAL.iron, { gloss: 0.5 }), x, y, z, 10)
  geo.cyl(
    parent,
    0.052,
    0.052,
    0.09,
    paint(color, { gloss: 0.9, emissive: 0.9 }),
    x,
    y + 0.07,
    z,
    10
  )
  geo.cyl(parent, 0.065, 0.065, 0.025, paint(PAL.iron, { gloss: 0.5 }), x, y + 0.125, z, 10)
  fx.glow(parent, x, y + 0.07, z, color, 0.45, 0.35)
}

/**
 * 原版 jd：可转动探照灯（铁座 + 横向灯筒 + 拉长暖白发光灯面）
 */
export function addSpotlight(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  ry = 0
): void {
  const { geo, paint, PAL } = ctx
  const group = geo.group(parent, x, y, z, ry)
  const steel = paint(PAL.steel, { gloss: 0.9 })
  geo.cyl(group, 0.035, 0.045, 0.2, steel, 0, 0.1, 0, 8)
  const head = geo.cyl(group, 0.15, 0.09, 0.22, steel, 0.02, 0.3, 0, 16)
  head.rotation.z = -Math.PI / 2
  geo
    .sphere(group, 0.12, paint('#fff3c8', { gloss: 1, emissive: 0.45 }), 0.12, 0.3, 0, 14)
    .scale.set(0.35, 1, 1)
}

/**
 * 原版 Mc：气喇叭/号角（底座管、外张弯管与红色喇叭口小球）
 *
 * @param dy 管口向上偏移（默认 0）
 * @param dx 管口向前偏移（默认 0）
 * @param dz 管口横向偏移（默认 0）
 */
export function addHorn(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  dy = 0,
  dx = 0,
  dz = 0
): void {
  const { geo, paint, PAL } = ctx
  geo.cyl(parent, 0.035, 0.045, 0.16, paint(PAL.whiteShade, { gloss: 0.6 }), x, y + 0.08, z, 8)
  geo.tube(
    parent,
    [
      [x, y + 0.14, z],
      [x + dx * 0.3, y + dy * 0.55, z + dz * 0.3],
      [x + dx, y + dy, z + dz]
    ],
    0.012,
    paint(PAL.ironLight, { gloss: 0.5 }),
    10,
    4
  )
  geo.sphere(parent, 0.025, paint(PAL.red), x + dx, y + dy, z + dz, 6)
}

/**
 * 原版 Qd：驾驶室四面墙（壁板、腰线、玻璃窗/推拉门、窗棂与门框把手）+ 舱内地板
 *
 * 墙面沿世界船长方向排列：front/aft 是横向端墙，port/star 是纵向侧墙。
 * 每段墙先由开口排序后填补壁板，再按窗/门生成框、玻璃或滑门。
 *
 * @param ctx 构建上下文
 * @param parent 船体根组
 * @param cabin 驾驶室尺寸与开口定义
 * @param batches 透明玻璃/贴花/屏幕合并批次
 */
export function addCabinWalls(
  ctx: HarborBuildContext,
  parent: Object3D,
  cabin: CabinSpec,
  batches: CabinBatches
): void {
  const { geo, paint, PAL } = ctx
  const { x0, x1, hw, f: floorY, H: wallHeight, stripe } = cabin
  const white = paint(PAL.white, { gloss: 0.4, emissive: 0.05 })
  const frameMat = paint(cabin.frame || PAL.steel, { gloss: 0.7, emissive: 0.08 })
  const stripeMat = paint(stripe, { gloss: 0.45 })
  const sillHeight = 0.84
  const windowTop = 1.9
  const roofBaseY = floorY + wallHeight

  type WallAxis = 'x' | 'z'
  interface WallFace {
    key: keyof CabinSpec['walls']
    /** 墙的延伸方向：x 表示沿船长（左右侧墙），z 表示沿船宽（艏艉端墙） */
    axis: WallAxis
    fixed: number
    out: number
    s0: number
    s1: number
  }
  const walls: WallFace[] = [
    { key: 'front', axis: 'z', fixed: x1 - CE / 2, out: 1, s0: -hw, s1: hw },
    { key: 'aft', axis: 'z', fixed: x0 + CE / 2, out: -1, s0: -hw, s1: hw },
    { key: 'port', axis: 'x', fixed: -hw + CE / 2, out: -1, s0: x0 + CE, s1: x1 - CE },
    { key: 'star', axis: 'x', fixed: hw - CE / 2, out: 1, s0: x0 + CE, s1: x1 - CE }
  ]

  for (const wall of walls) {
    /**
     * 在墙面放一块壁板/框料：s 范围 [P,B]、高度范围 [A,C]。
     * 对沿 z 延伸的端墙，B-P 是宽度；对沿 x 延伸的侧墙，B-P 是长度。
     */
    const band = (
      P: number,
      B: number,
      A: number,
      C: number,
      material: ReturnType<HarborBuildContext['paint']>,
      thickness = CE,
      zOffset = 0
    ): void => {
      if (B - P < 0.002 || C - A < 0.002) return
      const midS = (P + B) / 2
      const midY = (A + C) / 2
      if (wall.axis === 'x')
        geo.box(
          parent,
          B - P,
          C - A,
          thickness,
          material,
          midS,
          midY,
          wall.fixed + zOffset * wall.out
        )
      else
        geo.box(
          parent,
          thickness,
          C - A,
          B - P,
          material,
          wall.fixed + zOffset * wall.out,
          midY,
          midS
        )
    }
    /** 往对应透明批次写入一面玻璃（s 范围 [P,B]、高度范围 [A,C]） */
    const glassPanel = (P: number, B: number, A: number, C: number): void => {
      const midS = (P + B) / 2
      const midY = (A + C) / 2
      if (wall.axis === 'x')
        batches.glass.add([midS, midY, wall.fixed], [wall.out, 0, 0], [0, 1, 0], B - P, C - A)
      else batches.glass.add([wall.fixed, midY, midS], [0, 0, -wall.out], [0, 1, 0], B - P, C - A)
    }

    // ── 开口按位置排序，逐段填补窗下墙、腰线、窗上墙 ──────
    const openings = [...(cabin.walls[wall.key] || [])].sort((lhs, rhs) => lhs.a - rhs.a)
    let cursor = wall.s0
    for (const opening of openings) {
      band(cursor, opening.a, floorY, roofBaseY, white)
      band(cursor, opening.a, floorY + 0.5, floorY + 0.62, stripeMat, 0.012, CE / 2 + 0.003)
      cursor = opening.b
      band(opening.a, opening.b, floorY + windowTop, roofBaseY, white)
      if (opening.type === 'win') {
        // ── 固定窗：窗下墙、腰线、玻璃、上下框与竖向窗棂 ──
        band(opening.a, opening.b, floorY, floorY + sillHeight, white)
        band(opening.a, opening.b, floorY + 0.5, floorY + 0.62, stripeMat, 0.012, CE / 2 + 0.003)
        glassPanel(opening.a, opening.b, floorY + sillHeight, floorY + windowTop)
        band(
          opening.a,
          opening.b,
          floorY + sillHeight - 0.01,
          floorY + sillHeight + 0.035,
          frameMat,
          CE + 0.045
        )
        band(
          opening.a,
          opening.b,
          floorY + windowTop - 0.03,
          floorY + windowTop + 0.012,
          frameMat,
          CE + 0.025
        )
        const mullions = opening.mull || 1
        for (let i = 0; i <= mullions; i++) {
          const at = opening.a + ((opening.b - opening.a) * i) / mullions
          band(at - 0.018, at + 0.018, floorY + sillHeight, floorY + windowTop, frameMat, CE + 0.02)
        }
      } else {
        // ── 推拉门：门框、上下饰板、滑轨、把手与玻璃 ──────
        band(opening.a - 0.015, opening.a + 0.03, floorY, floorY + windowTop, frameMat, CE + 0.03)
        band(opening.b - 0.03, opening.b + 0.015, floorY, floorY + windowTop, frameMat, CE + 0.03)
        band(opening.a, opening.b, floorY, floorY + 0.06, frameMat, CE + 0.03)
        band(
          opening.a,
          opening.b,
          floorY + windowTop - 0.035,
          floorY + windowTop + 0.01,
          frameMat,
          CE + 0.03
        )
        const leafWidth = opening.b - opening.a
        const slide = opening.slide || 1
        const leafStart = slide > 0 ? opening.b - 0.14 : opening.a - leafWidth + 0.14
        const leafEnd = leafStart + leafWidth
        const leafOffset = CE / 2 + 0.05
        const doorPanel = paint('#e9f0ee', { gloss: 0.45 })
        band(leafStart, leafEnd, floorY + 0.04, floorY + 0.95, doorPanel, 0.035, leafOffset)
        band(leafStart, leafEnd, floorY + 1.68, floorY + windowTop, doorPanel, 0.035, leafOffset)
        band(
          leafStart,
          leafStart + 0.09,
          floorY + 0.95,
          floorY + 1.68,
          doorPanel,
          0.035,
          leafOffset
        )
        band(leafEnd - 0.09, leafEnd, floorY + 0.95, floorY + 1.68, doorPanel, 0.035, leafOffset)
        band(leafStart, leafEnd, floorY + 0.38, floorY + 0.5, stripeMat, 0.012, leafOffset + 0.022)
        band(
          leafStart + (slide > 0 ? 0.04 : leafWidth - 0.09),
          leafStart + (slide > 0 ? 0.09 : leafWidth - 0.04),
          floorY + 1,
          floorY + 1.22,
          paint(PAL.brass, { gloss: 0.9 }),
          0.03,
          leafOffset + 0.035
        )
        band(
          Math.min(opening.a, leafStart),
          Math.max(opening.b, leafEnd),
          floorY + windowTop + 0.012,
          floorY + windowTop + 0.05,
          frameMat,
          0.03,
          leafOffset
        )
        const glassStart = leafStart + 0.09
        const glassEnd = leafEnd - 0.09
        const glassCenter = (glassStart + glassEnd) / 2
        if (wall.axis === 'x')
          batches.glass.add(
            [glassCenter, floorY + 1.315, wall.fixed + leafOffset * wall.out],
            [wall.out, 0, 0],
            [0, 1, 0],
            glassEnd - glassStart,
            0.73
          )
        else
          batches.glass.add(
            [wall.fixed + leafOffset * wall.out, floorY + 1.315, glassCenter],
            [0, 0, -wall.out],
            [0, 1, 0],
            glassEnd - glassStart,
            0.73
          )
      }
    }
    band(cursor, wall.s1, floorY, roofBaseY, white)
    band(cursor, wall.s1, floorY + 0.5, floorY + 0.62, stripeMat, 0.012, CE / 2 + 0.003)
  }

  // ── 舱内木地板与甲板缝 ────────────────────────────────
  const width = x1 - x0
  const centerX = (x0 + x1) / 2
  geo.box(
    parent,
    width - 0.02,
    0.05,
    hw * 2 - 0.02,
    paint(PAL.wood, { emissive: 0.18, gloss: 0.25 }),
    centerX,
    floorY + 0.01,
    0
  )
  for (let z = -hw + 0.2; z < hw - 0.1; z += 0.22)
    geo.box(
      parent,
      width - 0.16,
      0.004,
      0.015,
      paint(PAL.woodDark, { emissive: 0.15 }),
      centerX,
      floorY + 0.037,
      z
    )
}

/**
 * 原版 tp：驾驶室顶棚（白色檐口、腰线饰条、凹入吊顶、两侧钢扶手与筒灯）
 */
export function addCabinRoof(ctx: HarborBuildContext, parent: Object3D, cabin: CabinSpec): void {
  const { geo, paint, PAL } = ctx
  const { x0, x1, hw, f: floorY, H: wallHeight, stripe } = cabin
  const top = floorY + wallHeight
  const length = x1 - x0
  const centerX = (x0 + x1) / 2
  geo.rbox(
    parent,
    length + 0.3,
    0.13,
    hw * 2 + 0.22,
    0.05,
    paint(PAL.white, { gloss: 0.5 }),
    centerX + 0.07,
    top + 0.065,
    0
  )
  geo.box(
    parent,
    length + 0.31,
    0.045,
    hw * 2 + 0.23,
    paint(stripe, { gloss: 0.5 }),
    centerX + 0.07,
    top + 0.04,
    0
  )
  geo.rbox(
    parent,
    length - 0.35,
    0.09,
    hw * 2 - 0.3,
    0.035,
    paint(PAL.whiteShade, { gloss: 0.45 }),
    centerX,
    top + 0.165,
    0
  )
  const steel = paint(PAL.steel, { gloss: 0.8 })
  for (const side of [-1, 1]) {
    const z = side * (hw - 0.03)
    geo.bar(parent, [x0 + 0.12, top + 0.27, z], [x1 - 0.1, top + 0.27, z], 0.022, steel)
    for (const x of [x0 + 0.12, centerX, x1 - 0.1])
      geo.bar(parent, [x, top + 0.12, z], [x, top + 0.27, z], 0.018, steel)
  }
  geo.box(
    parent,
    length - 0.14,
    0.012,
    hw * 2 - 0.14,
    paint(PAL.cream, { emissive: 0.25 }),
    centerX,
    top - 0.008,
    0
  )
  geo.cyl(
    parent,
    0.11,
    0.11,
    0.035,
    paint('#fff0c0', { emissive: 0.95 }),
    centerX - 0.2,
    top - 0.03,
    0,
    14
  )
}

/**
 * 原版 gu：舱顶仪表显示器（外壳、指示灯、支杆、屏幕与彩色小光晕）
 *
 * @param position 显示器世界局部坐标 [x,y,z]
 * @param yaw 朝向角（弧度）
 * @param kind 'radar'（圆形雷达扫描屏）或 'sonar'（声呐瀑布屏）
 * @param width 屏幕宽（默认 0.44）
 * @param height 屏幕高（默认 0.36）
 * @param tilt 仰角（默认 0.32）
 */
export function addInstrumentDisplay(
  ctx: HarborBuildContext,
  parent: Object3D,
  batches: CabinBatches,
  position: [number, number, number],
  yaw: number,
  kind: 'radar' | 'sonar' | string,
  width = 0.44,
  height = 0.36,
  tilt = 0.32
): void {
  const { THREE, geo, paint, PAL, fx } = ctx
  // 以 yaw 绕 Y 轴得到屏幕朝向/侧向/抬升法线
  const facing = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw))
  const worldUp = new THREE.Vector3(0, 1, 0)
  const right = new THREE.Vector3().crossVectors(worldUp, facing).normalize()
  const normal = facing
    .clone()
    .multiplyScalar(Math.cos(tilt))
    .addScaledVector(worldUp, Math.sin(tilt))
  const up = new THREE.Vector3().crossVectors(normal, right).normalize()
  const frame = geo.group(parent, position[0], position[1], position[2])
  frame.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal))
  geo.rbox(
    frame,
    width + 0.07,
    height + 0.07,
    0.11,
    0.02,
    paint('#3a4650', { gloss: 0.6, emissive: 0.15 }),
    0,
    0,
    -0.062
  )
  geo.box(
    frame,
    0.03,
    0.018,
    0.01,
    paint('#7dffb0', { emissive: 1 }),
    width / 2 - 0.03,
    -height / 2 - 0.018,
    -0.004
  )
  geo.cyl(
    parent,
    0.035,
    0.06,
    0.12,
    paint(PAL.iron, { emissive: 0.1 }),
    position[0] - facing.x * 0.08,
    position[1] - height / 2 - 0.08,
    position[2] - facing.z * 0.08,
    8
  )
  const screenCenter = new THREE.Vector3(...position).addScaledVector(normal, -0.004)
  const uvRect = kind === 'radar' ? { u0: 0, u1: 1, v0: 0, v1: 1 } : { u0: 1, u1: 2, v0: 0, v1: 1 }
  batches.screen.add(screenCenter.toArray(), right.toArray(), up.toArray(), width, height, uvRect)
  const glowPos = new THREE.Vector3(...position).addScaledVector(normal, 0.06)
  fx.glow(
    parent,
    glowPos.x,
    glowPos.y,
    glowPos.z,
    kind === 'radar' ? '#6fffc0' : '#6fc8ff',
    0.75,
    0.22
  )
}

/**
 * 原版 kx：木铜舵轮（轴杆、外圈、内环、八根辐条与铜球、轮毂）
 *
 * 返回可旋转的轮体 Group（userData.dynamic=true），原版每帧绕 X 轴摇动。
 */
export function addShipWheel(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number
): Group {
  const { geo, paint, PAL } = ctx
  const mount = geo.group(parent, x, y, z)
  mount.rotation.z = -0.3
  geo.bar(mount, [0, 0, 0], [0.2, -0.06, 0], 0.04, paint(PAL.iron, { emissive: 0.15 }))
  const wheel = geo.group(mount, 0, 0, 0)
  wheel.userData.dynamic = true
  const wood = paint(PAL.woodDark, { gloss: 0.6, emissive: 0.25 })
  const brass = paint(PAL.brass, { gloss: 1, emissive: 0.3 })
  geo.torus(wheel, 0.27, 0.033, wood, 0, 0, 0, 8, 28).rotation.y = Math.PI / 2
  geo.torus(wheel, 0.09, 0.016, brass, 0, 0, 0, 6, 18).rotation.y = Math.PI / 2
  geo.sphere(wheel, 0.05, brass, -0.02, 0, 0, 10)
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2
    const c = Math.cos(angle)
    const s = Math.sin(angle)
    geo.bar(wheel, [0, 0, 0], [0, c * 0.34, s * 0.34], 0.016, wood, 6)
    geo.sphere(wheel, 0.028, wood, 0, c * 0.355, s * 0.355, 8)
  }
  return wheel
}

/**
 * 原版 Hx：穿黄色雨衣的船员剪影（头、帽、帽檐、雨衣躯干/袖、反光条与纽扣）
 */
export function addCrewFigure(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  ry = 0
): void {
  const { geo, paint, PAL } = ctx
  const figure = geo.group(parent, x, y, z, ry)
  const coat = paint(PAL.raincoat, { gloss: 0.8, emissive: 0.22 })
  const reflect = paint('#d99f1c', { gloss: 0.6, emissive: 0.2 })
  geo.sphere(figure, 0.035, paint(PAL.brass, { gloss: 1, emissive: 0.2 }), 0, 0.03, -0.02, 8)
  geo.sphere(figure, 0.14, coat, 0, -0.1, 0.02, 14).scale.set(1, 1.1, 0.55)
  geo.sphere(figure, 0.08, reflect, 0, -0.12, 0.065, 10).scale.set(1, 1.15, 0.4)
  const torso = geo.cyl(figure, 0.14, 0.27, 0.72, coat, 0, -0.58, 0.02, 14)
  torso.scale.z = 0.36
  for (const side of [-1, 1]) {
    const sleeve = geo.cyl(figure, 0.055, 0.07, 0.56, coat, side * 0.22, -0.5, 0.04, 10)
    sleeve.rotation.z = side * 0.2
    geo.cyl(figure, 0.072, 0.072, 0.04, reflect, side * 0.275, -0.77, 0.04, 10).rotation.z =
      side * 0.2
  }
  geo.box(figure, 0.022, 0.62, 0.012, reflect, 0, -0.6, 0.11)
  for (let i = 0; i < 4; i++)
    geo.sphere(
      figure,
      0.018,
      paint(PAL.white, { emissive: 0.3 }),
      0.035,
      -0.38 - i * 0.14,
      0.115,
      6
    )
  for (const side of [-1, 1]) geo.box(figure, 0.1, 0.014, 0.01, reflect, side * 0.11, -0.7, 0.105)
}

/**
 * 原版 xu：木框展示板（木背板 + 钢夹 + 贴在其朝向面的图集贴花）
 *
 * @param x 局部 x（父节点坐标）
 * @param y 局部 y
 * @param z 局部 z
 * @param ry 朝向（弧度）
 * @param rectKey 图集区域键（chart / tide）
 * @param width 板宽
 * @param height 板高
 */
export function addChartBoard(
  ctx: HarborBuildContext,
  parent: Object3D,
  batches: CabinBatches,
  x: number,
  y: number,
  z: number,
  ry: number,
  rectKey: BoatAtlasKey,
  width: number,
  height: number
): void {
  const { geo, paint, PAL } = ctx
  const board = geo.group(parent, x, y, z, ry)
  geo.box(
    board,
    width + 0.06,
    height + 0.07,
    0.022,
    paint(PAL.woodDark, { emissive: 0.2 }),
    0,
    0,
    0
  )
  geo.box(
    board,
    width * 0.4,
    0.06,
    0.035,
    paint(PAL.steel, { gloss: 1, emissive: 0.2 }),
    0,
    height / 2 + 0.012,
    0.022
  )
  const facing = { x: Math.sin(ry), z: Math.cos(ry) }
  const right = { x: Math.cos(ry), z: -Math.sin(ry) }
  batches.decal.add(
    [x + facing.x * 0.016, y, z + facing.z * 0.016],
    [right.x, 0, right.z],
    [0, 1, 0],
    width,
    height,
    BOAT_ATLAS[rectKey]
  )
}

/**
 * 原版 Gx：舱顶桅灯/天线座（发光柱、上下铜/钢环与侧面半环扶手）
 */
export function addMastLamp(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  color: string
): void {
  const { geo, paint, PAL } = ctx
  const steel = paint(PAL.steel, { gloss: 1, emissive: 0.18 })
  geo.cyl(
    parent,
    0.07,
    0.072,
    0.28,
    paint(color, { gloss: 0.8, emissive: 0.2 }),
    x,
    y + 0.14,
    z,
    14
  )
  geo.cyl(parent, 0.072, 0.072, 0.03, steel, x, y + 0.02, z, 14)
  geo.cyl(parent, 0.05, 0.068, 0.05, steel, x, y + 0.305, z, 14)
  geo.cyl(parent, 0.048, 0.048, 0.06, paint(PAL.iron, { emissive: 0.15 }), x, y + 0.36, z, 12)
  geo.torus(
    parent,
    0.065,
    0.012,
    paint(PAL.iron, { emissive: 0.15 }),
    x + 0.075,
    y + 0.16,
    z,
    6,
    12,
    Math.PI
  ).rotation.z = -Math.PI / 2
}

/**
 * 原版 vu：舱顶双喇叭/旋转警示灯座（白柱、藏青环、深色盖与可绕 Y 的铜/白环）
 *
 * @param angle 活动环的朝向角（弧度）
 */
export function addRoofBeacon(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  angle = 0
): void {
  const { geo, paint, PAL } = ctx
  const white = paint(PAL.white, { gloss: 1, emissive: 0.2 })
  const navy = paint(PAL.navy, { gloss: 0.8, emissive: 0.15 })
  geo.cyl(parent, 0.055, 0.052, 0.11, white, x, y + 0.055, z, 12)
  geo.torus(parent, 0.055, 0.008, navy, x, y + 0.11, z, 5, 16).rotation.x = Math.PI / 2
  geo.cyl(parent, 0.045, 0.045, 0.004, paint('#6b4632', { emissive: 0.2 }), x, y + 0.112, z, 12)
  geo.torus(
    parent,
    0.032,
    0.01,
    white,
    x + Math.cos(angle) * 0.065,
    y + 0.058,
    z + Math.sin(angle) * 0.065,
    5,
    10
  ).rotation.y = -angle
}

/**
 * 原版 yu：挂在舱壁外的护身符（细绳、金珠与双面 omamori 贴花）
 */
export function addOmamori(
  ctx: HarborBuildContext,
  parent: Object3D,
  batches: CabinBatches,
  x: number,
  y: number,
  z: number,
  ry: number
): void {
  const { geo, paint, PAL, THREE } = ctx
  geo.bar(parent, [x, y, z], [x, y - 0.14, z], 0.006, paint(PAL.cream, { emissive: 0.3 }), 4)
  geo.sphere(parent, 0.018, paint(PAL.gold, { emissive: 0.5 }), x, y - 0.14, z, 6)
  const facing = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry))
  const lateral = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry))
  const centerY = y - 0.25
  batches.decal.add(
    [x + lateral.x * 0.004, centerY, z + lateral.z * 0.004],
    facing.toArray(),
    [0, 1, 0],
    0.12,
    0.2,
    BOAT_ATLAS.omamori
  )
  batches.decal.add(
    [x - lateral.x * 0.004, centerY, z - lateral.z * 0.004],
    facing.clone().negate().toArray(),
    [0, 1, 0],
    0.12,
    0.2,
    BOAT_ATLAS.omamori
  )
}

/**
 * 原版 Qo：贴在舱壁上的渔获照片（带倾斜法向、面向定制朝向）
 *
 * @param batches 透明贴花批次
 * @param index 照片序号 0–2
 * @param x 局部 x
 * @param y 局部 y
 * @param z 局部 z
 * @param ry 朝向角（弧度）
 * @param tilt 俯仰附加角（默认 0）
 * @param scale 相对尺寸（默认 1）
 */
export function addPhotoDecal(
  ctx: HarborBuildContext,
  batches: CabinBatches,
  index: 0 | 1 | 2,
  x: number,
  y: number,
  z: number,
  ry: number,
  tilt = 0,
  scale = 1
): void {
  const { THREE } = ctx
  const facing = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry)).multiplyScalar(Math.cos(tilt))
  facing.y = Math.sin(tilt)
  const lateral = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry))
  const up = new THREE.Vector3().crossVectors(lateral, facing).normalize()
  batches.decal.add(
    [x, y, z],
    facing.toArray(),
    up.toArray(),
    0.19 * scale,
    0.232 * scale,
    BOAT_ATLAS[`photo${index}` as 'photo0' | 'photo1' | 'photo2']
  )
}

/**
 * 原版 Vx：舱顶设备箱（圆盘底座、立柱、两只彩色圆角设备箱）
 */
export function addRoofEquipmentBox(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  color: string
): void {
  const { geo, paint, PAL } = ctx
  geo.cyl(parent, 0.16, 0.19, 0.04, paint(PAL.iron, { emissive: 0.15 }), x, y + 0.06, z, 14)
  geo.cyl(
    parent,
    0.04,
    0.04,
    0.45,
    paint(PAL.steel, { gloss: 0.8, emissive: 0.15 }),
    x,
    y + 0.28,
    z,
    8
  )
  geo.rbox(
    parent,
    0.4,
    0.11,
    0.42,
    0.045,
    paint(color, { gloss: 0.4, emissive: 0.2 }),
    x,
    y + 0.55,
    z
  )
  geo.rbox(
    parent,
    0.09,
    0.4,
    0.42,
    0.035,
    paint(color, { gloss: 0.4, emissive: 0.2 }),
    x - 0.22,
    y + 0.82,
    z
  )
}

/**
 * 原版 Wx：红色汽笛/警钟（红柱红球顶、黑按钮与弯管手柄）
 */
export function addHornWhistle(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number
): void {
  const { geo, paint, PAL } = ctx
  geo.cyl(
    parent,
    0.07,
    0.07,
    0.32,
    paint(PAL.red, { gloss: 0.9, emissive: 0.2 }),
    x,
    y + 0.16,
    z,
    12
  )
  geo.sphere(parent, 0.07, paint(PAL.red, { gloss: 0.9, emissive: 0.2 }), x, y + 0.32, z, 12)
  geo.cyl(parent, 0.022, 0.022, 0.08, paint(PAL.black, { emissive: 0.1 }), x, y + 0.41, z, 8)
  geo.tube(
    parent,
    [
      [x, y + 0.42, z],
      [x + 0.1, y + 0.38, z],
      [x + 0.09, y + 0.2, z + 0.04]
    ],
    0.012,
    paint(PAL.black),
    8,
    4
  )
}

/**
 * 原版 Xx：GPS/测深仪（深灰屏幕盒、琥珀指示灯、两旋钮、螺旋线与话筒）
 */
export function addChartPlotter(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number
): void {
  const { geo, paint, PAL } = ctx
  geo.rbox(
    parent,
    0.26,
    0.15,
    0.36,
    0.02,
    paint('#46535c', { gloss: 0.5, emissive: 0.18 }),
    x,
    y,
    z
  )
  geo.box(
    parent,
    0.01,
    0.06,
    0.13,
    paint('#ffd98a', { emissive: 0.9 }),
    x - 0.133,
    y + 0.02,
    z - 0.06
  )
  for (let i = 0; i < 2; i++)
    geo.cyl(
      parent,
      0.025,
      0.025,
      0.025,
      paint(PAL.steel, { emissive: 0.2 }),
      x - 0.14,
      y - 0.01,
      z + 0.07 + i * 0.08,
      8
    ).rotation.z = Math.PI / 2
  const cord: Array<[number, number, number]> = []
  for (let i = 0; i <= 60; i++) {
    const t = i / 60
    const phase = t * Math.PI * 2 * 11
    cord.push([
      x - 0.16 + Math.cos(phase) * 0.022,
      y - 0.05 - Math.sin(t * Math.PI) * 0.34 - t * 0.04,
      z + 0.05 + t * 0.2 + Math.sin(phase) * 0.022
    ])
  }
  geo.tube(parent, cord, 0.006, paint(PAL.black, { emissive: 0.1 }), 180, 4)
  geo.rbox(
    parent,
    0.05,
    0.11,
    0.07,
    0.018,
    paint(PAL.black, { gloss: 0.7, emissive: 0.15 }),
    x - 0.165,
    y - 0.14,
    z + 0.27
  )
}

/**
 * 原版 Hw：操舵台/仪表台（青灰台体、木台面、仪表贴花、九盏按钮灯、双推杆与侧边槽球）
 *
 * @param cabin 驾驶室定义（取 x1、f、H）
 * @param zStart 台体在局部 Z 向的起点
 * @param zEnd 台体在局部 Z 向的终点
 */
export function addHelmConsole(
  ctx: HarborBuildContext,
  parent: Object3D,
  cabin: CabinSpec,
  batches: CabinBatches,
  zStart: number,
  zEnd: number
): void {
  const { geo, paint, PAL } = ctx
  const x1 = cabin.x1
  const floorY = cabin.f
  const centerZ = (zStart + zEnd) / 2
  const depth = zEnd - zStart
  geo.rbox(
    parent,
    0.4,
    0.82,
    depth,
    0.03,
    paint('#8fb4b6', { gloss: 0.35, emissive: 0.18 }),
    x1 - 0.29,
    floorY + 0.43,
    centerZ
  )
  geo.rbox(
    parent,
    0.5,
    0.07,
    depth + 0.03,
    0.02,
    paint(PAL.woodDark, { gloss: 0.5, emissive: 0.22 }),
    x1 - 0.32,
    floorY + 0.875,
    centerZ
  )
  batches.decal.add(
    [x1 - 0.496, floorY + 0.64, centerZ - depth * 0.18],
    [0, 0, 1],
    [0, 1, 0],
    0.62,
    0.235,
    BOAT_ATLAS.gauges
  )
  const buttonColors = [PAL.red, PAL.yellow, PAL.green, PAL.white, PAL.orange]
  for (let i = 0; i < 9; i++)
    geo.box(
      parent,
      0.035,
      0.05,
      0.04,
      paint(buttonColors[i % 5], { emissive: 0.45, gloss: 0.6 }),
      x1 - 0.5,
      floorY + 0.38,
      centerZ - 0.36 + i * 0.09
    )
  for (let i = 0; i < 2; i++) {
    const leverZ = centerZ + depth * 0.3 + i * 0.09
    geo.bar(
      parent,
      [x1 - 0.45, floorY + 0.9, leverZ],
      [x1 - 0.53 + i * 0.07, floorY + 1.12, leverZ],
      0.014,
      paint(PAL.steel, { emissive: 0.2 })
    )
    geo.sphere(
      parent,
      0.035,
      paint(i ? PAL.black : PAL.red, { gloss: 0.9, emissive: 0.2 }),
      x1 - 0.53 + i * 0.07,
      floorY + 1.13,
      leverZ,
      8
    )
  }
  for (const side of [-0.25, 0.25]) {
    geo.box(
      parent,
      0.008,
      0.3,
      depth * 0.4,
      paint('#7aa1a5', { emissive: 0.18 }),
      x1 - 0.494,
      floorY + 0.2,
      centerZ + side * depth
    )
    geo.sphere(
      parent,
      0.018,
      paint(PAL.brass, { emissive: 0.3 }),
      x1 - 0.505,
      floorY + 0.22,
      centerZ + side * depth * 0.45,
      6
    )
  }
}

/**
 * 原版 Gw：磁罗经（铜底座、压扁玻璃罩与红色基准线）
 */
export function addCompass(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number
): void {
  const { geo, paint, PAL } = ctx
  geo.cyl(
    parent,
    0.085,
    0.1,
    0.07,
    paint(PAL.brass, { gloss: 1, emissive: 0.25 }),
    x,
    y + 0.035,
    z,
    16
  )
  geo.sphere(
    parent,
    0.072,
    paint('#e8fbf6', { gloss: 1, emissive: 0.35 }),
    x,
    y + 0.07,
    z,
    14
  ).scale.y = 0.6
  geo.box(parent, 0.09, 0.008, 0.015, paint(PAL.red, { emissive: 0.4 }), x, y + 0.115, z, 0.6)
}

/**
 * 原版 ep：驾驶舱/驾驶台全套设备（按 angler / fisher 分支摆放）
 *
 * 顺序严格对应原版：仪表台 → 舵轮/雷达/声呐/GPS/海图桌/潮汐表/船员 → 灯具与喇叭 →
 * 护身符/照片/设备箱/汽笛 → 共同的双层铜盘与探杆 → 舱内水面焦散投影。
 *
 * @returns 舵轮 Group（供每帧摇动）
 */
export function addWheelhouseEquipment(
  ctx: HarborBuildContext,
  parent: Object3D,
  cabin: CabinSpec,
  batches: CabinBatches,
  id: 'angler' | 'fisher'
): { wheel: Group } {
  const { geo, paint, PAL, fx } = ctx
  const { x0, x1, hw, f: floorY, H: wallHeight } = cabin
  const innerHalf = hw - CE
  const wood = paint(PAL.wood, { emissive: 0.2, gloss: 0.3 })
  // 仪表台横跨舱内宽度（两端各留 0.02）
  addHelmConsole(ctx, parent, cabin, batches, -innerHalf + 0.02, innerHalf - 0.02)
  const consoleX = floorY + 0.91
  let wheel: Group

  if (id === 'angler') {
    wheel = addShipWheel(ctx, parent, x1 - 0.74, floorY + 0.98, 0.34)
    addInstrumentDisplay(
      ctx,
      parent,
      batches,
      [x1 - 0.3, floorY + 1.2, -0.38],
      0.08,
      'radar',
      0.46,
      0.4
    )
    addInstrumentDisplay(
      ctx,
      parent,
      batches,
      [x1 - 0.34, floorY + 1.18, 0.74],
      0.75,
      'sonar',
      0.38,
      0.34
    )
    addChartPlotter(ctx, parent, x1 - 0.42, floorY + wallHeight - 0.2, -0.1)
    addChartBoard(
      ctx,
      parent,
      batches,
      x0 + 1.05,
      floorY + 1.36,
      -innerHalf + 0.015,
      0,
      'chart',
      0.56,
      0.56
    )
    addChartBoard(
      ctx,
      parent,
      batches,
      x0 + 1.63,
      floorY + 1.34,
      -innerHalf + 0.015,
      0,
      'tide',
      0.38,
      0.48
    )
    addCrewFigure(ctx, parent, x0 + 0.45, floorY + 1.72, -innerHalf + 0.09, 0)
    geo.box(parent, 1.1, 0.045, 0.22, wood, x0 + 1.5, floorY + 0.8, -innerHalf + 0.11)
    for (const x of [x0 + 1.05, x0 + 1.95])
      geo.bar(
        parent,
        [x, floorY + 0.8, -innerHalf + 0.18],
        [x, floorY + 0.62, -innerHalf],
        0.018,
        paint(PAL.iron)
      )
    addMastLamp(ctx, parent, x0 + 1.25, floorY + 0.825, -innerHalf + 0.11, PAL.hullTeal)
    addRoofBeacon(ctx, parent, x0 + 1.55, floorY + 0.825, -innerHalf + 0.13, 0.7)
    addRoofBeacon(ctx, parent, x0 + 1.75, floorY + 0.825, -innerHalf + 0.09, 2.1)
    addOmamori(ctx, parent, batches, x1 - 0.13, floorY + 1.88, 0.62, -Math.PI / 2)
    addOmamori(ctx, parent, batches, x1 - 0.55, floorY + 1.86, innerHalf - 0.02, Math.PI)
    addPhotoDecal(ctx, batches, 0, x1 - 0.085, floorY + 1.03, -0.86, -Math.PI / 2, 0.07)
    addPhotoDecal(ctx, batches, 1, x0 + 2.14, floorY + 1.42, -innerHalf + 0.012, 0, -0.08)
    addPhotoDecal(ctx, batches, 2, x0 + 2.36, floorY + 1.3, -innerHalf + 0.014, 0, 0.1)
    addRoofEquipmentBox(ctx, parent, x1 - 1.25, floorY, 0.32, PAL.hullBlue)
    addHornWhistle(ctx, parent, x0 + 0.2, floorY + 0.05, -innerHalf + 0.14)
    geo.rbox(parent, 0.9, 0.42, 0.42, 0.02, wood, x0 + 1, floorY + 0.24, -innerHalf + 0.22)
    geo.rbox(
      parent,
      0.9,
      0.09,
      0.42,
      0.04,
      paint('#e98f8a', { emissive: 0.2 }),
      x0 + 1,
      floorY + 0.495,
      -innerHalf + 0.22
    )
  } else {
    wheel = addShipWheel(ctx, parent, x1 - 0.74, floorY + 0.98, 0.3)
    geo.box(parent, 1.15, 0.045, 0.24, wood, x1 - 1.02, floorY + 0.93, -innerHalf + 0.12)
    addInstrumentDisplay(
      ctx,
      parent,
      batches,
      [x1 - 0.72, floorY + 1.21, -innerHalf + 0.19],
      Math.PI / 2 - 0.12,
      'radar',
      0.42,
      0.38,
      0.18
    )
    addInstrumentDisplay(
      ctx,
      parent,
      batches,
      [x1 - 1.33, floorY + 1.19, -innerHalf + 0.19],
      Math.PI / 2 + 0.05,
      'sonar',
      0.4,
      0.34,
      0.18
    )
    addChartPlotter(ctx, parent, x1 - 0.4, floorY + wallHeight - 0.2, 0.1)
    addChartBoard(
      ctx,
      parent,
      batches,
      x0 + CE + 0.015,
      floorY + 1.34,
      -0.52,
      Math.PI / 2,
      'chart',
      0.52,
      0.52
    )
    addChartBoard(
      ctx,
      parent,
      batches,
      x0 + CE + 0.015,
      floorY + 1.33,
      0.06,
      Math.PI / 2,
      'tide',
      0.36,
      0.46
    )
    addCrewFigure(ctx, parent, x0 + CE + 0.09, floorY + 1.74, 0.6, Math.PI / 2)
    addMastLamp(ctx, parent, x1 - 0.3, consoleX, -0.52, PAL.red)
    addRoofBeacon(ctx, parent, x1 - 0.34, consoleX, -0.3, 1.2)
    addRoofBeacon(ctx, parent, x1 - 0.22, consoleX, -0.12, -0.6)
    addCompass(ctx, parent, x1 - 0.3, consoleX, 0.56)
    addOmamori(ctx, parent, batches, x1 - 0.14, floorY + 1.88, 0.5, -Math.PI / 2)
    addOmamori(ctx, parent, batches, x1 - 0.55, floorY + 1.86, innerHalf - 0.02, Math.PI)
    addPhotoDecal(ctx, batches, 2, x0 + 0.5, floorY + 1.3, -innerHalf + 0.012, 0, -0.07)
    addPhotoDecal(ctx, batches, 0, x0 + 0.72, floorY + 1.42, -innerHalf + 0.014, 0, 0.08)
    addPhotoDecal(ctx, batches, 1, x1 - 0.085, floorY + 1.02, 0.78, -Math.PI / 2, -0.09)
    addRoofEquipmentBox(ctx, parent, x1 - 1.3, floorY, 0.28, PAL.hullRed)
    geo.rbox(parent, 0.55, 0.42, 0.4, 0.02, wood, x0 + 0.42, floorY + 0.24, -innerHalf + 0.22)
    addHornWhistle(ctx, parent, x0 + 0.2, floorY + 0.05, innerHalf - 0.14)
    for (let i = 0; i < 2; i++)
      geo.rbox(
        parent,
        0.34,
        0.1,
        0.3,
        0.045,
        paint(PAL.orange, { emissive: 0.25 }),
        x0 + 0.42,
        floorY + 0.5 + i * 0.1,
        -innerHalf + 0.22,
        i * 0.2
      )
  }

  // ── 共用：双层黄铜圆盘、探杆与舱内水面焦散 ─────────────
  geo.cyl(
    parent,
    0.1,
    0.1,
    0.035,
    paint(PAL.brass, { gloss: 1, emissive: 0.3 }),
    x0 + 1.65,
    floorY + 1.84,
    -innerHalf + 0.015,
    18
  ).rotation.x = Math.PI / 2
  geo.cyl(
    parent,
    0.078,
    0.078,
    0.04,
    paint(PAL.cream, { emissive: 0.45 }),
    x0 + 1.65,
    floorY + 1.84,
    -innerHalf + 0.018,
    18
  ).rotation.x = Math.PI / 2
  geo.bar(
    parent,
    [x0 + 1.65, floorY + 1.84, -innerHalf + 0.043],
    [x0 + 1.7, floorY + 1.88, -innerHalf + 0.043],
    0.006,
    paint(PAL.black)
  )
  fx.caustics(parent, x1 - x0 - 0.2, hw * 2 - 0.2, (x0 + x1) / 2, floorY + wallHeight - 0.03, 0, {
    strength: 0.6,
    scale: 1.8
  })
  return { wheel }
}
