/**
 * boats 甲板与舷侧小型构件 — 原版 pu / Ox / qd / Er / Ko / $d / bc / jo /
 * Is / mu / Ar / Zd / Jd / Kd 的移植
 *
 * 包含：透明贴花合并批次、护舷轮胎与缆绳、圆柱碰垫、救生圈、甲板栏杆、
 * 系缆桩、盘缆、系泊浮筒、塑料筐与渔获、鱼桶、甲板舱口、舷外机、锚与桨。
 * 所有几何/材质均走 ctx.geo / ctx.mats（共享由 HarborRuntime 释放）。
 */
import type { BufferGeometry, Group, Object3D, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborRng } from '../utils/geometry'
import type { BoatHull } from './hull'

/** 投影用 UV 子矩形（图集区域或满幅 [0,1]） */
export interface UvRect {
  u0: number
  u1: number
  v0: number
  v1: number
}

/** 原版 pu 的流式四边形合并器（透明贴花/玻璃/屏幕共用） */
export interface HarborQuadBatch {
  /** 追加一个四边形：中心点、法线方向、上方向、宽、高与 UV 子矩形 */
  add(
    center: number[],
    normalDir: number[],
    upDir: number[],
    width: number,
    height: number,
    rect?: UvRect
  ): void
  /** 当前索引数（原版 count getter；为 0 表示未添加任何面片） */
  readonly count: number
  /** 吸收一片带 position/normal/uv/index 的几何（用于船名贴壳面） */
  addGeometry(geometry: BufferGeometry): void
  /** 生成最终合并几何（调用方需登记释放） */
  build(): BufferGeometry
}

/**
 * 创建四边形合并器（原版 pu）
 *
 * 每个 add 生成 4 个顶点、2 个三角形，面内法线为 normal × up。
 */
export function createQuadBatch(THREE_NS: HarborBuildContext['THREE']): HarborQuadBatch {
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const center = new THREE_NS.Vector3()
  const axisW = new THREE_NS.Vector3()
  const axisH = new THREE_NS.Vector3()
  const normal = new THREE_NS.Vector3()
  const point = new THREE_NS.Vector3()

  return {
    add(centerPoint, normalDir, upDir, width, height, rect = { u0: 0, u1: 1, v0: 0, v1: 1 }) {
      center.fromArray(centerPoint)
      axisW.fromArray(normalDir).normalize()
      axisH.fromArray(upDir).normalize()
      normal.crossVectors(axisW, axisH).normalize()
      const start = positions.length / 3
      for (const [sx, sy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1]
      ] as const) {
        point
          .copy(center)
          .addScaledVector(axisW, (sx * width) / 2)
          .addScaledVector(axisH, (sy * height) / 2)
        positions.push(point.x, point.y, point.z)
        normals.push(normal.x, normal.y, normal.z)
        uvs.push(sx < 0 ? rect.u0 : rect.u1, sy < 0 ? rect.v0 : rect.v1)
      }
      indices.push(start, start + 1, start + 2, start, start + 2, start + 3)
    },
    get count(): number {
      return indices.length
    },
    addGeometry(geometry: BufferGeometry) {
      const start = positions.length / 3
      const position = geometry.getAttribute('position')
      const normalAttr = geometry.getAttribute('normal')
      const uv = geometry.getAttribute('uv')
      const index = geometry.getIndex()
      for (let i = 0; i < position.count; i++) {
        positions.push(position.getX(i), position.getY(i), position.getZ(i))
        normals.push(normalAttr.getX(i), normalAttr.getY(i), normalAttr.getZ(i))
        uvs.push(uv.getX(i), uv.getY(i))
      }
      if (index) for (let i = 0; i < index.count; i++) indices.push(start + index.getX(i))
    },
    build(): BufferGeometry {
      const geometry = new THREE_NS.BufferGeometry()
      geometry.setAttribute('position', new THREE_NS.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('normal', new THREE_NS.Float32BufferAttribute(normals, 3))
      geometry.setAttribute('uv', new THREE_NS.Float32BufferAttribute(uvs, 2))
      geometry.setIndex(indices)
      return geometry
    }
  }
}

/**
 * 原版 Ox：舷侧护舷轮胎 + 两条吊绳
 *
 * @param ctx 构建上下文
 * @param parent 挂载父节点
 * @param hull 船体型线
 * @param u 纵向参数位置
 * @param side 舷侧（+1/-1）
 * @param radius 轮胎半径（默认 0.27）
 * @param tube 轮胎截面半径（默认 0.11）
 */
export function addFairlead(
  ctx: HarborBuildContext,
  parent: Object3D,
  hull: BoatHull,
  u: number,
  side: number,
  radius = 0.27,
  tube = 0.11
): void {
  const { geo, paint, PAL } = ctx
  const topY = hull.yd(u)
  const tireY = Math.max(0.14 + radius, topY - 0.34)
  const tireX = hull.x(u, tireY)
  const tireZ = side * (hull.half(u, tireY) + tube + 0.015)
  const rubber = paint(PAL.rubber, { gloss: 0.45 })
  geo.torus(parent, radius - tube * 0.2, tube, rubber, tireX, tireY, tireZ, 8, 20)
  geo.torus(
    parent,
    radius - tube * 0.2,
    tube * 0.45,
    paint('#4a5258', { gloss: 0.3 }),
    tireX,
    tireY,
    tireZ + side * tube * 0.68,
    6,
    20
  )
  const rope = paint(PAL.ropeTan)
  for (const offset of [-0.13, 0.13])
    geo.tube(
      parent,
      [
        [tireX + offset, tireY + radius * 0.75, tireZ],
        [tireX + offset * 1.3, topY + 0.05, side * (hull.half(u, topY) + 0.04)],
        [tireX + offset * 1.3, topY + 0.02, side * (hull.half(u, topY) - 0.1)]
      ],
      0.018,
      rope,
      8,
      5
    )
}

/**
 * 原版 qd：圆柱形护舷碰垫（两端球帽 + 吊绳）
 *
 * @param ctx 构建上下文
 * @param parent 挂载父节点
 * @param hull 船体型线
 * @param u 纵向参数位置
 * @param side 舷侧
 * @param radius 半径（默认 0.1）
 * @param height 筒高（默认 0.34）
 * @param color 主色（默认暖白）
 */
export function addFender(
  ctx: HarborBuildContext,
  parent: Object3D,
  hull: BoatHull,
  u: number,
  side: number,
  radius = 0.1,
  height = 0.34,
  color = '#f6f7f2'
): void {
  const { geo, paint, PAL } = ctx
  const topY = hull.yd(u)
  const centerY = Math.max(0.12 + height / 2, topY - 0.22)
  const x = hull.x(u, centerY)
  const z = side * (hull.half(u, centerY) + radius + 0.01)
  const endMat = paint(color, { gloss: 0.6 })
  geo.cyl(parent, radius, radius, height, endMat, x, centerY, z, 12)
  geo.sphere(parent, radius, endMat, x, centerY + height / 2, z, 12)
  geo.sphere(parent, radius, paint(PAL.orange, { gloss: 0.6 }), x, centerY - height / 2, z, 12)
  geo.bar(
    parent,
    [x, centerY + height / 2 + radius, z],
    [x, topY + 0.04, side * (hull.half(u, topY) - 0.02)],
    0.016,
    paint(PAL.ropeTan)
  )
}

/**
 * 原版 Er：救生圈（橙白相间 8 段环体 + 4 根奶油色扶手绳）
 *
 * @param ctx 构建上下文
 * @param parent 挂载父节点
 * @param x 局部 x
 * @param y 局部 y
 * @param z 局部 z
 * @param ry 绕 Y 旋转（默认 0）
 * @param radius 环体半径（默认 0.3）
 * @returns 救生圈局部 Group
 */
export function addLifebuoy(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  ry = 0,
  radius = 0.3
): Group {
  const { geo, paint, PAL } = ctx
  const group = geo.group(parent, x, y, z, ry)
  const orange = paint(PAL.orange, { gloss: 0.6, emissive: 0.08 })
  const white = paint(PAL.white, { gloss: 0.6, emissive: 0.08 })
  for (let i = 0; i < 8; i++) {
    const even = i % 2 === 0
    const arc = even ? Math.PI * 0.36 : Math.PI * 0.14
    const rz = (i >> 1) * (Math.PI / 2) + (even ? 0 : Math.PI * 0.36)
    const segment = geo.torus(
      group,
      radius,
      even ? radius * 0.27 : radius * 0.285,
      even ? orange : white,
      0,
      0,
      0,
      10,
      even ? 10 : 5,
      arc
    )
    segment.rotation.z = rz + Math.PI / 4
  }
  const cream = paint(PAL.cream)
  for (let i = 0; i < 4; i++) {
    const startAngle = i * (Math.PI / 2) + Math.PI / 4 + Math.PI * 0.43
    const rimPoint = (angle: number, r: number): [number, number, number] => [
      Math.cos(angle) * r,
      Math.sin(angle) * r,
      0.02
    ]
    geo.tube(
      group,
      [
        rimPoint(startAngle, radius * 1.24),
        rimPoint(startAngle + Math.PI / 4, radius * 1.42),
        rimPoint(startAngle + Math.PI / 2, radius * 1.24)
      ],
      0.014,
      cream,
      10,
      5
    )
  }
  return group
}

/** 取得栏杆上某点的局部坐标（供海鸥停栖点注册使用） */
export type BoatRailPoint = (u: number, heightOffset: number) => [number, number, number]

/**
 * 原版 Ko：甲板不锈钢栏杆（立柱 + 上/中两道横管）
 *
 * @param ctx 构建上下文
 * @param parent 挂载父节点
 * @param hull 船体型线
 * @param startU 起点纵向参数
 * @param endU 终点纵向参数
 * @param side 舷侧
 * @param height 栏高（默认 0.55）
 * @param posts 立柱数（默认 5）
 * @returns 栏杆点定位器 (u, 高度偏移) => 局部坐标
 */
export function addRail(
  ctx: HarborBuildContext,
  parent: Object3D,
  hull: BoatHull,
  startU: number,
  endU: number,
  side: number,
  height = 0.55,
  posts = 5
): BoatRailPoint {
  const { geo, paint, PAL } = ctx
  const steel = paint(PAL.steel, { gloss: 0.8 })
  const railPoint: BoatRailPoint = (u, offset) => {
    const y = hull.yd(u)
    return [hull.x(u, y), y + offset, side * Math.max(0, hull.half(u, y) - 0.06)]
  }
  for (let i = 0; i < posts; i++) {
    const u = startU + ((endU - startU) * i) / (posts - 1)
    geo.bar(parent, railPoint(u, 0), railPoint(u, height), 0.022, steel, 6)
  }
  for (const [offset, radius] of [
    [height, 0.03],
    [height * 0.52, 0.018]
  ] as const) {
    const points: Array<[number, number, number]> = []
    for (let i = 0; i <= 14; i++)
      points.push(railPoint(startU + ((endU - startU) * i) / 14, offset))
    geo.tube(parent, points, radius, steel, 28, 6)
  }
  return railPoint
}

/**
 * 原版 $d：甲板系缆桩（两只锥形座 + 横杠）
 *
 * @returns 系缆桩局部 Group
 */
export function addCleat(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  ry = 0
): Group {
  const { geo, paint, PAL } = ctx
  const group = geo.group(parent, x, y, z, ry)
  const iron = paint(PAL.iron, { gloss: 0.6 })
  geo.cyl(group, 0.04, 0.06, 0.14, iron, -0.08, 0.07, 0, 8)
  geo.cyl(group, 0.04, 0.06, 0.14, iron, 0.08, 0.07, 0, 8)
  geo.bar(group, [-0.19, 0.15, 0], [0.19, 0.15, 0], 0.038, iron)
  return group
}

/**
 * 原版 bc：盘缆（4 圈逐渐收小的绳圈 + 一段翘起的绳尾）
 *
 * @param radius 最大圈半径（默认 0.28）
 * @param color 绳色（默认 ctx.PAL.rope）
 */
export function addRopeCoil(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  radius = 0.28,
  color?: string
): void {
  const { geo, paint, PAL } = ctx
  const rope = paint(color || PAL.rope, { gloss: 0.15 })
  for (let i = 0; i < 4; i++) {
    const ring = geo.torus(
      parent,
      radius - i * 0.045,
      0.028,
      rope,
      x + (i % 2) * 0.012,
      y + 0.03 + i * 0.022,
      z - (i % 2) * 0.015,
      6,
      22
    )
    ring.rotation.x = Math.PI / 2
  }
  geo.tube(
    parent,
    [
      [x + radius * 0.9, y + 0.04, z],
      [x + radius * 1.35, y + 0.03, z + radius * 0.5],
      [x + radius * 1.1, y + 0.03, z + radius * 1.2]
    ],
    0.028,
    rope,
    10,
    6
  )
}

/**
 * 原版 jo：小型系泊浮筒（蓝/黄色经线球体 + 两道环箍 + 半环提耳）
 *
 * @returns 浮筒局部 Group
 */
export function addMooringBuoy(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  color?: string
): Group {
  const { geo, paint, PAL, THREE } = ctx
  const group = geo.group(parent, x, y, z)
  geo.cyl(
    group,
    radius,
    radius * 0.8,
    radius * 1.7,
    paint(color || PAL.blue, { gloss: 0.6, side: THREE.DoubleSide }),
    0,
    radius * 0.85,
    0,
    14,
    true
  )
  geo.cyl(group, radius * 0.8, radius * 0.8, 0.02, paint(color || PAL.blue), 0, 0.02, 0, 14)
  geo.cyl(
    group,
    radius * 0.88,
    radius * 0.88,
    0.02,
    paint('#7fd0cc', { gloss: 0.9 }),
    0,
    radius * 1.15,
    0,
    14
  )
  geo.torus(
    group,
    radius,
    0.02,
    paint(PAL.white, { gloss: 0.5 }),
    0,
    radius * 1.7,
    0,
    5,
    18
  ).rotation.x = Math.PI / 2
  geo.torus(
    group,
    radius * 0.96,
    0.011,
    paint(PAL.steel, { gloss: 0.7 }),
    0,
    radius * 1.7,
    0,
    5,
    14,
    Math.PI
  ).rotation.x = -0.9
  return group
}

/**
 * 原版 Is：带加强筋的渔业塑料筐（可选装鱼）
 *
 * @param ctx 构建上下文
 * @param parent 挂载父节点
 * @param x 局部 x
 * @param y 局部 y
 * @param z 局部 z
 * @param ry 绕 Y 旋转
 * @param color 筐体颜色（默认 PAL.blueCrate）
 * @param contents 'fish' 表示装鱼；'none' 为空筐
 * @param rng 可选随机源（让鱼体姿态随机；为空时固定倾角 0.2）
 * @returns 筐局部 Group
 */
export function addCrate(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  ry: number,
  color?: string,
  contents: 'fish' | 'none' = 'fish',
  rng: HarborRng | null = null
): Group {
  const { geo, paint, PAL } = ctx
  const group = geo.group(parent, x, y, z, ry)
  const plastic = paint(color || PAL.blueCrate, { gloss: 0.5 })
  const width = 0.62
  const depth = 0.44
  const height = 0.28

  // 筐底 + 四角立柱
  geo.box(group, width, 0.04, depth, plastic, 0, 0.02, 0)
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ] as const)
    geo.box(
      group,
      0.05,
      height,
      0.05,
      plastic,
      sx * (width / 2 - 0.025),
      height / 2,
      sz * (depth / 2 - 0.025)
    )
  // 上下两圈加强筋
  for (const level of [0.11, height - 0.02]) {
    geo.box(group, width, 0.045, 0.035, plastic, 0, level, depth / 2 - 0.018)
    geo.box(group, width, 0.045, 0.035, plastic, 0, level, -depth / 2 + 0.018)
    geo.box(group, 0.035, 0.045, depth, plastic, width / 2 - 0.018, level, 0)
    geo.box(group, 0.035, 0.045, depth, plastic, -width / 2 + 0.018, level, 0)
  }
  if (contents === 'fish') {
    geo.box(group, width - 0.1, 0.1, depth - 0.1, paint('#dff6f6', { gloss: 0.8 }), 0, 0.1, 0)
    for (let i = 0; i < 4; i++) {
      const fish = geo.sphere(
        group,
        0.1,
        paint(i % 2 ? '#8fb6c4' : '#c9dbe0', { gloss: 0.9 }),
        -0.14 + (i % 2) * 0.26,
        0.19,
        -0.1 + (i >> 1) * 0.19,
        10
      )
      fish.scale.set(1.5, 0.45, 0.6)
      fish.rotation.y = rng ? rng.range(-0.5, 0.5) : 0.2
    }
  }
  return group
}

/**
 * 原版 mu：装鱼/饵料桶（半埋卵形桶体 + 46 条随机朝向鳞纹环 + 7 个浮标球）
 *
 * @param ctx 构建上下文
 * @param parent 挂载父节点
 * @param x 局部 x
 * @param y 局部 y
 * @param z 局部 z
 * @param radius 桶宽半径
 * @param rng 种子随机源（鳞纹位置/姿态，原版调用顺序不可变）
 * @param color 桶体基色（默认青绿）
 * @returns 桶局部 Group
 */
export function addFishTub(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  radius: number,
  rng: HarborRng,
  color = '#3f8f8a'
): Group {
  const { geo, paint, PAL } = ctx
  const group = geo.group(parent, x, y, z)
  const body = paint(color, { gloss: 0.2 })
  const light = paint('#57a7a0', { gloss: 0.2 })
  geo.sphere(group, radius * 0.75, body, 0, 0, 0, 12).scale.set(1.15, 0.38, 1)
  for (let i = 0; i < 46; i++) {
    const angle = rng.range(0, Math.PI * 2)
    const distance = Math.sqrt(rng()) * radius * 0.85
    geo
      .torus(
        group,
        rng.range(0.1, 0.2),
        0.012,
        i % 3 ? body : light,
        Math.cos(angle) * distance,
        0.08 + (1 - distance / radius) * radius * 0.25 + rng.range(0, 0.05),
        Math.sin(angle) * distance,
        4,
        10
      )
      .rotation.set(Math.PI / 2 + rng.range(-0.6, 0.6), rng.range(-0.6, 0.6), 0)
  }
  for (let i = 0; i < 7; i++) {
    const angle = i * 0.95 + 0.3
    geo.sphere(
      group,
      0.075,
      paint(i % 3 ? PAL.orange : PAL.white, { gloss: 0.7 }),
      Math.cos(angle) * radius * 0.78,
      0.13,
      Math.sin(angle) * radius * 0.7,
      10
    )
  }
  return group
}

/**
 * 原版 Ar：甲板舱口盖（外框底座、内盖、圆环提手与两只铰链）
 *
 * @param width 舱口 X 向宽
 * @param depth 舱口 Z 向深
 * @param color 内盖颜色（默认 PAL.white）
 */
export function addDeckHatch(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  width: number,
  depth: number,
  color?: string
): void {
  const { geo, paint, PAL } = ctx
  geo.rbox(
    parent,
    width + 0.1,
    0.09,
    depth + 0.1,
    0.02,
    paint(PAL.whiteShade, { gloss: 0.4 }),
    x,
    y + 0.045,
    z
  )
  geo.rbox(
    parent,
    width,
    0.07,
    depth,
    0.02,
    paint(color || PAL.white, { gloss: 0.5 }),
    x,
    y + 0.11,
    z
  )
  geo.torus(
    parent,
    0.06,
    0.014,
    paint(PAL.iron, { gloss: 0.7 }),
    x + width * 0.3,
    y + 0.155,
    z,
    5,
    12
  ).rotation.x = Math.PI / 2
  for (const side of [-1, 1])
    geo.box(
      parent,
      0.14,
      0.025,
      0.06,
      paint(PAL.steel, { gloss: 0.8 }),
      x - width * 0.42,
      y + 0.155,
      z + side * depth * 0.3
    )
}

/**
 * 原版 Zd：舷外挂机（浅灰机罩、深蓝腰线、灰色机脚与三叶螺旋桨）
 *
 * @param scale 整体缩放（默认 1）
 * @returns 挂机局部 Group
 */
export function addOutboardMotor(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  scale = 1
): Group {
  const { geo, paint, PAL } = ctx
  const group = geo.group(parent, x, y, z)
  group.scale.setScalar(scale)
  const cover = paint('#e9eef0', { gloss: 0.75 })
  const dark = paint(PAL.iron, { gloss: 0.6 })
  geo.rbox(group, 0.5, 0.46, 0.38, 0.14, cover, -0.28, 0.32, 0)
  geo.box(group, 0.51, 0.06, 0.39, paint(PAL.navy, { gloss: 0.6 }), -0.28, 0.3, 0)
  geo.box(group, 0.18, 0.75, 0.14, dark, -0.27, -0.24, 0)
  geo.box(group, 0.34, 0.04, 0.26, dark, -0.3, -0.42, 0)
  geo.sphere(group, 0.09, dark, -0.34, -0.62, 0, 10).scale.set(1.8, 1, 1)
  for (let i = 0; i < 3; i++) {
    const blade = geo.box(group, 0.02, 0.2, 0.08, paint(PAL.brass, { gloss: 0.8 }), -0.52, -0.62, 0)
    blade.rotation.x = (i * Math.PI * 2) / 3
    blade.position.y += Math.cos(blade.rotation.x) * 0.1
    blade.position.z += Math.sin(blade.rotation.x) * 0.1
  }
  geo.box(group, 0.14, 0.2, 0.3, dark, -0.02, 0.05, 0)
  geo.bar(group, [-0.05, 0.36, 0.05], [0.45, 0.42, 0.12], 0.028, dark)
  return group
}

/**
 * 原版 Jd：甲板锚/抓钩座（横杆、竖向横档、两只弯钩与锈色钩尖 + 尾环）
 */
export function addAnchor(
  ctx: HarborBuildContext,
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  ry = 0
): void {
  const { geo, paint, PAL } = ctx
  const group = geo.group(parent, x, y, z, ry)
  const iron = paint(PAL.iron, { gloss: 0.5 })
  geo.bar(group, [-0.35, 0.09, 0], [0.3, 0.09, 0], 0.03, iron)
  geo.bar(group, [-0.3, 0.09, -0.2], [-0.3, 0.09, 0.2], 0.024, iron)
  for (const side of [-1, 1]) {
    geo.tube(
      group,
      [
        [0.3, 0.09, 0],
        [0.24, 0.09, side * 0.14],
        [0.08, 0.1, side * 0.22]
      ],
      0.03,
      iron,
      8,
      6
    )
    geo.box(group, 0.1, 0.02, 0.07, paint(PAL.rust), 0.08, 0.1, side * 0.22, side * 0.7)
  }
  geo.torus(group, 0.05, 0.015, iron, -0.4, 0.09, 0, 6, 12).rotation.x = Math.PI / 2
}

/**
 * 原版 Kd：长杆/桨（两点间细杆 + 朝向前端的扁宽头 + 尾球）
 */
export function addOar(
  ctx: HarborBuildContext,
  parent: Object3D,
  from: [number, number, number] | Vector3,
  to: [number, number, number] | Vector3
): void {
  const { geo, paint, PAL, THREE } = ctx
  const start = geo.v3(from)
  const end = geo.v3(to)
  geo.bar(parent, start, end, 0.028, paint(PAL.woodLight, { gloss: 0.3 }))
  const direction = new THREE.Vector3().subVectors(end, start).normalize()
  geo
    .rbox(parent, 0.5, 0.035, 0.15, 0.015, paint(PAL.wood, { gloss: 0.3 }), end.x, end.y, end.z)
    .quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), direction)
  geo.sphere(parent, 0.04, paint(PAL.woodDark), start.x, start.y, start.z, 8)
}
