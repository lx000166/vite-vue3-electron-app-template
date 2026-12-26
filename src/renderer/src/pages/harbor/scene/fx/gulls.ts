/**
 * 港景 FX · 海鸥群（原版 f2，种子随机 9031）
 *
 * 13 只海鸥各有独立的状态机与随机节拍：
 * - soar：在港池上空椭圆盘旋（flapTimer 切换扇翅/滑翔，扇翅周期决定头部起伏）
 * - dive：定时挑选一只盘旋海鸥，朝水面俯冲（三阶贝塞尔）
 * - skim：贴近波面掠水滑行，途中在落点触发 1.1 倍小水花
 * - climb：拉起爬升回到盘旋航线；takeoff：从停栖点起飞（前 14% 阶段露腿）
 * - approach：飞向停栖点（ridge/roof/bollard），后段减速、抬头、伸腿、收翅
 * - perched：停在栏杆/屋顶/系船柱上，随机转头、理羽（周期性地半张翅）、久后起飞
 *
 * 全部鸟体部件是按顶点着色的合并几何（无贴图），由 8 个 InstancedMesh 共享同一份
 * MeshToonMaterial（patchToon key='gull'，带 fxUniform 高光/自发光系数）；
 * 每帧把每只海鸥各节点的 matrixWorld 写入对应 InstancedMesh。
 * 停栖点来自 ctx.perches；若其中没有 kind='bollard'，则按原版追加布局中的全部系船柱。
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  MeshToonMaterial,
  Object3D,
  Shape,
  SphereGeometry,
  Vector2,
  Vector3
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborFxRegistry } from './registry'

// ── 原版模块级常量（d2：u2 / _u / Xw） ────────────────────────────
/** 海鸥数量（原版 u2） */
const GULL_COUNT = 13
/** 停栖时脚底相对渲染原点的抬高（原版 _u） */
const GULL_FOOT_Y = 0.34
/** 个体基础缩放（原版 Xw，另乘 0.92–1.08 随机） */
const GULL_BASE_SCALE = 1.3
/** 内翼展长（原版 T） */
const INNER_WING_SPAN = 0.52
/** 外翼展长（原版 P） */
const OUTER_WING_SPAN = 0.66

/** 海鸥身体各部件对应的合并几何名称 */
type GullPartName = 'body' | 'head' | 'inL' | 'inR' | 'outL' | 'outR' | 'folded' | 'legs'

/** 按顶点位置着色：固定颜色或根据平均位置返回颜色 */
type GullColorSource = Color | ((position: Vector3) => Color)

/** 盘旋参数 */
interface GullOrbit {
  /** 椭圆中心 x */
  cx: number
  /** 椭圆中心 z */
  cz: number
  /** x 半径 */
  rx: number
  /** z 半径 */
  rz: number
  /** 基准高度 */
  h: number
  /** 盘旋方向 ±1 */
  dir: number
  /** 线速度（米/秒） */
  speed: number
  /** 当前相位角 */
  th: number
  /** 上下起伏相位 */
  bob: number
  /** 时间摆动相位 */
  tilt: number
}

/** 海鸥状态机状态 */
type GullState = 'soar' | 'dive' | 'skim' | 'climb' | 'takeoff' | 'approach' | 'perched'

/** 一次掠水滑行的起终点与方向 */
interface GullSkim {
  start: Vector3
  end: Vector3
  dir: Vector3
}

/** 海鸥停栖点（原版 O() 中带 used/home 的条目） */
interface GullSite {
  object: Object3D
  local: Vector3
  kind: string
  /** 当前占用该点的海鸥 */
  used: Gull | null
  /** 世界坐标（首次更新时按对象矩阵算出） */
  home: Vector3
}

/** 单只海鸥的节点与运行时状态 */
interface Gull {
  /** 根节点（不加入场景，仅用于计算矩阵；位置/朝向由状态机写入） */
  root: Object3D
  /** 躯干 + 喙 + 尾巴（合并） */
  body: Object3D
  /** 头 + 颈 + 喙 + 眼睛（合并） */
  head: Object3D
  /** 双腿 + 脚蹼（合并，停栖时显示） */
  legs: Object3D
  /** 收拢的双翼 + 尾羽（合并，停栖时显示） */
  folded: Object3D
  /** 左肩 */
  sL: Object3D
  /** 右肩 */
  sR: Object3D
  /** 左肘（挂在 sL 下） */
  eL: Object3D
  /** 右肘（挂在 sR 下） */
  eR: Object3D
  orbit: GullOrbit
  state: GullState
  /** 当前状态经过的时间 */
  t: number
  /** 当前状态持续时间 */
  dur: number
  /** 飞行路径四个贝塞尔控制点 */
  p: Vector3[]
  perch: GullSite | null
  pos: Vector3
  vel: Vector3
  yaw: number
  pitch: number
  roll: number
  flap: number
  flapTimer: number
  flapOn: number
  phase: number
  fold: number
  headYaw: number
  headTarget: number
  headPitch: number
  headTimer: number
  stay: number
  faceYaw: number
  preen: number
  splashT: number
  skim?: GullSkim
}

/** 海鸥群控制器 */
export interface HarborGullsController {
  /**
   * 每帧推进整群海鸥（对应原版 f2 返回对象的 update）。
   *
   * @param time 累计时间（秒）
   * @param delta 本帧步长（秒）
   */
  update(time: number, delta: number): void
  /** 全部海鸥实例（原版 gulls；供调试/后续扩展读取） */
  gulls: Gull[]
}

/**
 * 创建海鸥群并挂到 fx 根组（对应原版 f2(s, t, e)）。
 *
 * 构建时生成鸟体几何/材质/实例化网格与初始盘旋参数（消耗随机数）；
 * 停栖点列表与初始停栖分配在第一次 update 时惰性完成，因此 ctx.perches
 * 只要在首帧渲染前注册完毕即可（通常各组件 onMounted 已先于本组件执行）。
 *
 * @param ctx 港景构建上下文（布局、几何工具、材质库、海鸥停栖点、波高）
 * @param parent fx 根组
 * @param splash 小水花触发函数（来自 createRain 的 splash，供掠水时复用）
 * @param registry 自建资源登记器
 * @returns 海鸥群控制器
 */
export function createGulls(
  ctx: HarborBuildContext,
  parent: Group,
  splash: (x: number, y: number, z: number, scale?: number) => void,
  registry: HarborFxRegistry
): HarborGullsController {
  const { geo, mats, L } = ctx
  const rand = geo.rng(9031)

  /** 原版 l：三元坐标转 Vector3 */
  const vec = (x = 0, y = 0, z = 0): Vector3 => new Vector3(x, y, z)

  /** 原版 c：海鸥各部位配色 */
  const palette = {
    white: new Color('#fbfcf8'),
    belly: new Color('#eef4f4'),
    mantle: new Color('#aebfca'),
    mantleDark: new Color('#8ea2b0'),
    tip: new Color('#27313a'),
    yellow: new Color('#f7c52c'),
    red: new Color('#e2523a'),
    eye: new Color('#1c2a33'),
    leg: new Color('#f0a33a')
  }

  /** 原版 d：平移几何并原样返回 */
  const place = (geometry: BufferGeometry, x: number, y: number, z: number): BufferGeometry => {
    geometry.translate(x, y, z)
    return geometry
  }

  /** 原版 h：把几何转为非索引并写入逐顶点（按三角面平均位置）颜色 */
  const applyVertexColors = (geometry: BufferGeometry, source: GullColorSource): BufferGeometry => {
    const target = geometry.index ? geometry.toNonIndexed() : geometry
    target.deleteAttribute('uv')
    const position = target.getAttribute('position') as BufferAttribute
    const colors = new Float32Array(position.count * 3)
    const average = new Vector3()
    for (let i = 0; i < position.count; i += 3) {
      const cx = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3
      const cy = (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3
      const cz = (position.getZ(i) + position.getZ(i + 1) + position.getZ(i + 2)) / 3
      const color = typeof source === 'function' ? source(average.set(cx, cy, cz)) : source
      for (let k = 0; k < 3; k++) color.toArray(colors, (i + k) * 3)
    }
    target.setAttribute('color', new BufferAttribute(colors, 3))
    return target
  }

  /** 原版 u：合并多个已着色部件为一个几何（mergeGeometries） */
  const mergeParts = (parts: BufferGeometry[]): BufferGeometry =>
    registry.track(mergeGeometries(parts, false))

  // ── 躯干：旋转体（剖面半径/长度）+ 挤出喙 ─────────────────────────
  const bodyProfile = [
    [0.001, -0.46],
    [0.045, -0.4],
    [0.085, -0.3],
    [0.135, -0.16],
    [0.17, 0],
    [0.176, 0.1],
    [0.15, 0.21],
    [0.105, 0.29],
    [0.072, 0.35],
    [0.001, 0.38]
  ].map(([radius, length]) => new Vector2(radius, length))
  const bodyLathe = new LatheGeometry(bodyProfile, 20)
  bodyLathe.rotateX(Math.PI / 2)
  bodyLathe.scale(0.96, 0.92, 1)

  const beakShape = new Shape()
  beakShape.moveTo(-0.055, 0.34)
  beakShape.lineTo(0.055, 0.34)
  beakShape.lineTo(0.145, 0.66)
  beakShape.quadraticCurveTo(0, 0.73, -0.145, 0.66)
  beakShape.closePath()
  const beak = geo.extrude(beakShape, 0.022)
  beak.rotateX(-Math.PI / 2)
  beak.translate(0, 0, 0)
  const body = mergeParts([
    applyVertexColors(bodyLathe, (p) =>
      p.y > 0.085 && p.z < 0.13 && p.z > -0.27
        ? palette.mantle
        : p.y < -0.05
          ? palette.belly
          : palette.white
    ),
    applyVertexColors(beak, palette.white)
  ])

  // ── 头部：颈（圆柱）+ 头（球）+ 喙（锥）+ 喙尖/红点 + 双眼 ────────
  const neck = new CylinderGeometry(0.078, 0.105, 0.18, 12)
  neck.rotateX(0.85)
  const skull = new SphereGeometry(0.105, 18, 14)
  skull.scale(0.95, 0.95, 1.12)
  const beakCone = new ConeGeometry(0.042, 0.19, 10)
  beakCone.rotateX(Math.PI / 2)
  beakCone.scale(0.8, 0.85, 1)
  const beakTip = new SphereGeometry(0.01, 8, 6)
  const beakSpot = new SphereGeometry(0.012, 8, 6)
  /** 原版 v：每只眼睛新建一个球几何 */
  const newEye = (): SphereGeometry => new SphereGeometry(0.019, 10, 8)
  const head = mergeParts([
    applyVertexColors(place(neck, 0, 0.035, 0.035), palette.white),
    applyVertexColors(place(skull, 0, 0.1, 0.09), palette.white),
    applyVertexColors(place(beakCone, 0, 0.083, 0.27), palette.yellow),
    applyVertexColors(place(beakTip, 0, 0.078, 0.358), palette.yellow),
    applyVertexColors(place(beakSpot, 0, 0.069, 0.288), palette.red),
    applyVertexColors(place(newEye(), 0.087, 0.122, 0.135), palette.eye),
    applyVertexColors(place(newEye(), -0.087, 0.122, 0.135), palette.eye)
  ])

  // ── 翅膀蒙皮（原版 R）：上下两面分片网格，按位置着色 ───────────────
  /**
   * 生成一片带厚度与弧度的翅膀几何。
   *
   * @param span 翼展长度（沿 ±X）
   * @param trailingFn 后缘 z 随展向 u 的函数
   * @param leadingFn 前缘 z 随展向 u 的函数
   * @param thickness 上下蒙皮厚度系数
   * @param colorAt 颜色函数 (u, v, 是否上表面)
   * @param side 所在侧 ±1
   */
  const buildWing = (
    span: number,
    trailingFn: (u: number) => number,
    leadingFn: (u: number) => number,
    thickness: number,
    colorAt: (u: number, v: number, top: boolean) => Color,
    side: number
  ): BufferGeometry => {
    const positions: number[] = []
    const colors: number[] = []
    /** 原版 At：曲面参数点（展向 u、弦向 v、上/下表面）→ 局部坐标 */
    const pointAt = (u: number, v: number, top: boolean): [number, number, number] => {
      const trailing = trailingFn(u)
      const leading = leadingFn(u)
      const bulge = Math.sin(Math.PI * Math.min(1, v * 0.92 + 0.04))
      const y =
        bulge * 0.022 * (1 - u * 0.6) + (top ? 1 : -1) * thickness * bulge * (1 - u * 0.75) * 0.5
      return [side * u * span, y, trailing + (leading - trailing) * v]
    }
    /** 原版 pt：写入一个三角面（3 个顶点共用该面颜色） */
    const pushTriangle = (
      a: [number, number, number],
      b: [number, number, number],
      c: [number, number, number],
      color: Color
    ): void => {
      for (const point of [a, b, c]) {
        positions.push(point[0], point[1], point[2])
        color.toArray(colors, colors.length)
      }
    }
    // 10×5 网格、每格上下两面；两面的三角形绕序相反，保证法线朝外
    for (let i = 0; i < 10; i++) {
      for (let j = 0; j < 5; j++) {
        const u0 = i / 10
        const u1 = (i + 1) / 10
        const v0 = j / 5
        const v1 = (j + 1) / 5
        for (const top of [true, false]) {
          const color = colorAt((u0 + u1) / 2, (v0 + v1) / 2, top)
          const a = pointAt(u0, v0, top)
          const b = pointAt(u1, v0, top)
          const c = pointAt(u0, v1, top)
          const d = pointAt(u1, v1, top)
          const topWinding = top === side > 0
          // 原版 pt：Ct 为真 [A, C, B, B, C, D]，否则 [A, B, C, B, D, C]
          if (topWinding) {
            pushTriangle(a, c, b, color)
            pushTriangle(b, c, d, color)
          } else {
            pushTriangle(a, b, c, color)
            pushTriangle(b, d, c, color)
          }
        }
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    return registry.track(geometry)
  }

  /** 原版 B：内侧飞羽（白底、上表面后缘带灰蓝覆羽） */
  const buildInnerWing = (side: number): BufferGeometry =>
    buildWing(
      INNER_WING_SPAN,
      (u) => 0.13 + 0.03 * Math.sin(u * Math.PI),
      (u) => -0.17 - 0.03 * u,
      0.05,
      (_u, v, top) => (top ? (v < 0.2 || v > 0.8 ? palette.white : palette.mantle) : palette.white),
      side
    )

  /** 原版 A：外侧飞羽（翼尖深色、灰蓝翼面、白边） */
  const buildOuterWing = (side: number): BufferGeometry =>
    buildWing(
      OUTER_WING_SPAN,
      (u) => 0.13 - 0.23 * u * u - 0.04 * u,
      (u) => -0.2 + 0.02 * u - 0.1 * u * u * u,
      0.035,
      (u, v, top) =>
        u > 0.9 && v > 0.2 && v < 0.6
          ? palette.white
          : u > 0.62
            ? palette.tip
            : top
              ? v > 0.82
                ? palette.white
                : u > 0.45 && v < 0.3
                  ? palette.tip
                  : palette.mantle
              : palette.white,
      side
    )

  // ── 收拢的翅膀 + 尾羽（原版 C / U） ───────────────────────────────
  const foldedParts: BufferGeometry[] = []
  for (const side of [1, -1]) {
    // 后部收尖的扁球体（收翅主体）
    const wing = new SphereGeometry(1, 16, 12)
    const wingPosition = wing.getAttribute('position') as BufferAttribute
    for (let i = 0; i < wingPosition.count; i++) {
      const z = wingPosition.getZ(i)
      const taper = z < 0 ? 1 - 0.65 * -z : 1
      wingPosition.setXY(i, wingPosition.getX(i) * taper, wingPosition.getY(i) * taper)
    }
    wing.computeVertexNormals()
    wing.scale(0.052, 0.102, 0.34)
    wing.rotateX(0.07)
    wing.rotateY(side * 0.14)
    foldedParts.push(
      applyVertexColors(place(wing, side * 0.138, 0.042, -0.1), (p) =>
        p.z < -0.34 ? palette.mantleDark : p.y < -0.012 ? palette.white : palette.mantle
      )
    )
    // 后伸的尾羽锥
    const tail = new ConeGeometry(0.045, 0.34, 8)
    tail.rotateX(-Math.PI / 2)
    tail.scale(0.55, 0.9, 1)
    tail.rotateX(0.08 + side * 0.02)
    tail.rotateY(-side * 0.16)
    foldedParts.push(applyVertexColors(place(tail, side * 0.048, 0.075, -0.56), palette.tip))
  }
  const folded = mergeParts(foldedParts)

  // ── 双腿 + 脚蹼（原版 X / z） ──────────────────────────────────────
  const legParts: BufferGeometry[] = []
  for (const side of [1, -1]) {
    const leg = new CylinderGeometry(0.017, 0.017, 0.22, 8)
    legParts.push(applyVertexColors(place(leg, side * 0.07, -0.225, 0), palette.leg))
    // 蹼的扇形挤出
    const footShape = new Shape()
    footShape.moveTo(0, 0)
    footShape.lineTo(-0.055, -0.11)
    footShape.quadraticCurveTo(0, -0.09, 0.055, -0.11)
    footShape.closePath()
    const foot = geo.extrude(footShape, 0.018)
    foot.rotateX(Math.PI / 2)
    foot.scale(1, 1, -1)
    foot.computeVertexNormals()
    legParts.push(
      applyVertexColors(place(foot, side * 0.07, -GULL_FOOT_Y + 0.018, -0.015), palette.leg)
    )
  }
  const legs = mergeParts(legParts)

  // ── 鸟体 toon 材质（顶点色 + 共享渐变贴图 + 原版 gull 修补） ────────
  const gullMaterial = registry.track(
    new MeshToonMaterial({
      vertexColors: true,
      gradientMap: mats.gradientMap,
      side: DoubleSide
    })
  )
  gullMaterial.userData.fxUniform = { value: new Vector2(0.15, 0.1) }
  mats.patchToon(gullMaterial, { key: 'gull' })

  /** 原版 M：各部件合并几何 */
  const partGeometries: Record<GullPartName, BufferGeometry> = {
    body,
    head,
    inL: buildInnerWing(1),
    inR: buildInnerWing(-1),
    outL: buildOuterWing(1),
    outR: buildOuterWing(-1),
    folded,
    legs
  }

  // ── 8 个 InstancedMesh（原版 N），全部投射阴影、不裁剪、不合批 ──────
  const meshes = {} as Record<GullPartName, InstancedMesh>
  for (const [name, geometry] of Object.entries(partGeometries) as [
    GullPartName,
    BufferGeometry
  ][]) {
    const mesh = new InstancedMesh(geometry, gullMaterial, GULL_COUNT)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.castShadow = true
    mesh.frustumCulled = false
    mesh.userData.noMerge = true
    parent.add(mesh)
    meshes[name] = mesh
  }

  /** 原版 $：创建可选挂载到父节点的 Object3D */
  const makeNode = (parentNode: Object3D | null, x = 0, y = 0, z = 0): Object3D => {
    const node = new Object3D()
    node.position.set(x, y, z)
    if (parentNode) parentNode.add(node)
    return node
  }

  // ── 13 只海鸥（原版 tt）：所有随机消耗顺序与原始源码一致 ────────────
  const gulls: Gull[] = []
  for (let i = 0; i < GULL_COUNT; i++) {
    const root = makeNode(null)
    root.rotation.order = 'YXZ'
    root.scale.setScalar(GULL_BASE_SCALE * rand.range(0.92, 1.08))
    const gull: Gull = {
      root,
      body: makeNode(root),
      head: makeNode(root, 0, 0.06, 0.25),
      legs: makeNode(root),
      folded: makeNode(root),
      sL: makeNode(root, 0.12, 0.07, 0.04),
      sR: makeNode(root, -0.12, 0.07, 0.04),
      eL: null as unknown as Object3D,
      eR: null as unknown as Object3D,
      orbit: {
        cx: rand.range(-8, 14),
        cz: rand.range(-10, 12),
        rx: rand.range(7, 17),
        rz: rand.range(6, 13),
        h: rand.range(9.5, 16.5),
        dir: rand() < 0.5 ? 1 : -1,
        speed: rand.range(4.6, 6.6),
        th: rand.range(0, 6.28),
        bob: rand.range(0, 6.28),
        tilt: rand.range(0, 6.28)
      },
      state: 'soar',
      t: 0,
      dur: 1,
      p: [vec(), vec(), vec(), vec()],
      perch: null,
      pos: vec(),
      vel: vec(1, 0, 0),
      yaw: 0,
      pitch: 0,
      roll: 0,
      flap: 0,
      flapTimer: rand.range(0.5, 6),
      flapOn: 0,
      phase: rand.range(0, 6.28),
      fold: 0,
      headYaw: 0,
      headTarget: 0,
      headPitch: 0,
      headTimer: rand.range(0.5, 2),
      stay: 0,
      faceYaw: 0,
      preen: rand.range(4, 14),
      splashT: 0
    }
    gull.eL = makeNode(gull.sL, INNER_WING_SPAN, 0, 0)
    gull.eR = makeNode(gull.sR, -INNER_WING_SPAN, 0, 0)
    gulls.push(gull)
  }

  // ── 共享临时向量（对应原版 Y/E/k/G/Et 等） ────────────────────────
  /** 当前停栖点列表（原版 Y，首次更新时构建） */
  let perchSites: GullSite[] | null = null
  /** 原版 E：停栖点世界坐标临时向量（也用于起飞方向） */
  const perchPoint = new Vector3()
  /** 原版 k：接近/起飞的方向临时向量 */
  const approachDir = new Vector3()
  /** 原版 G：位置差分临时向量 */
  const stepDelta = new Vector3()
  /** 原版 Et：本帧目标位置临时向量 */
  const targetPos = new Vector3()
  /** 切线临时向量（原版 Z 的第三个参数 k 的专用实例） */
  const tangentTemp = new Vector3()
  /** 俯冲前向临时向量 */
  const diveForward = new Vector3()
  /** 起飞朝向临时向量 */
  const takeoffDir = new Vector3()

  // ── 时间基准与事件计时器（原版 Tt / yt） ───────────────────────────
  /** 距下一次选鸟俯冲的秒数 */
  let diveTimer = 7
  /** 距下一次选鸟落栖的秒数 */
  let landTimer = 9

  // ── 停栖点工具（原版 F / O / W / j / nt / lt） ─────────────────────
  /**
   * 原版 F：把停栖点局部坐标转换到世界坐标并写入 out。
   */
  const resolvePerch = (site: GullSite, out: Vector3): Vector3 => {
    site.object.updateWorldMatrix(true, false)
    return out.copy(site.local).applyMatrix4(site.object.matrixWorld)
  }

  /**
   * 原版 O：首次更新时收集停栖点 —— 取 ctx.perches；若没有任何 bollard 类，
   * 追加布局里的全部系船柱（以 fx 根组原点为对象）。
   */
  const initSites = (): void => {
    const sites: GullSite[] = ctx.perches.map((perch) => ({
      object: perch.object,
      local: perch.local,
      kind: perch.kind,
      used: null,
      home: new Vector3()
    }))
    if (!sites.some((site) => site.kind === 'bollard')) {
      for (const bollard of L.BOLLARDS) {
        sites.push({
          object: parent,
          local: vec(bollard.x, L.BOLLARD_TOP, bollard.z),
          kind: 'bollard',
          used: null,
          home: new Vector3()
        })
      }
    }
    for (const site of sites) site.home = resolvePerch(site, new Vector3()).clone()
    perchSites = sites
  }

  /** 原版 W：该世界坐标附近 1.3 米内没有海鸥已占用的停栖点 */
  const isHomeFree = (home: Vector3): boolean =>
    !gulls.some((gull) => gull.perch && gull.perch.home.distanceTo(home) < 1.3)

  /** 原版 j：可用且未被占用、且邻近没有其他海鸥停栖的停栖点 */
  const availableSites = (): GullSite[] =>
    perchSites!.filter((site) => !site.used && isHomeFree(site.home))

  /** 原版 nt：占用停栖点 */
  const occupySite = (gull: Gull, site: GullSite): void => {
    gull.perch = site
    site.used = gull
  }

  /** 原版 lt：释放停栖点 */
  const releaseSite = (gull: Gull): void => {
    if (gull.perch) gull.perch.used = null
    gull.perch = null
  }

  // ── 飞行数学工具（原版 ht / ot / Z / at / st / ft） ─────────────────
  /**
   * 原版 ht：椭圆盘旋航线的位置采样（含上下起伏与靠近陆侧时抬升）。
   */
  const orbitPoint = (orbit: GullOrbit, angle: number, time: number, out: Vector3): Vector3 => {
    const x = orbit.cx + Math.cos(angle) * orbit.rx
    const z = orbit.cz + Math.sin(angle) * orbit.rz
    let y =
      orbit.h + Math.sin(angle * 1.3 + orbit.bob) * 1.1 + Math.sin(time * 0.23 + orbit.tilt) * 0.8
    const lift = MathUtils.smoothstep(-x, 6, 12) * MathUtils.smoothstep(-z, 8, 14)
    y = Math.max(y, 9.5 + lift * 4.5)
    return out.set(x, y, z)
  }

  /** 原版 ot：盘旋角速度（方向 × 线速度 ÷ 平均半径） */
  const orbitAngularSpeed = (orbit: GullOrbit): number =>
    (orbit.dir * orbit.speed) / ((orbit.rx + orbit.rz) * 0.5)

  /** 原版 Z：盘旋航线的单位切向量（写入 out） */
  const orbitTangent = (orbit: GullOrbit, angle: number, out: Vector3): Vector3 =>
    out
      .set(-Math.sin(angle) * orbit.rx, 0, Math.cos(angle) * orbit.rz)
      .multiplyScalar(orbit.dir)
      .normalize()

  /** 原版 at：三阶贝塞尔曲线求值（写入 out） */
  const bezier = (points: Vector3[], t: number, out: Vector3): Vector3 => {
    const m = 1 - t
    return out
      .set(0, 0, 0)
      .addScaledVector(points[0], m * m * m)
      .addScaledVector(points[1], 3 * m * m * t)
      .addScaledVector(points[2], 3 * m * t * t)
      .addScaledVector(points[3], t * t * t)
  }

  /** 原版 st：沿最短角差方向插值角度 */
  const lerpAngle = (from: number, to: number, factor: number): number =>
    from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * factor

  /** 原版 ft：指数趋近系数 1 - e^(-rate·dt) */
  const easeFactor = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt)

  // ── 状态切换（原版 vt / xt / Nt / Q） ─────────────────────────────
  /** 原版 vt：选中的盘旋海鸥转入 approach 飞向停栖点 */
  const beginApproach = (gull: Gull, site: GullSite): void => {
    occupySite(gull, site)
    const target = resolvePerch(site, perchPoint).clone()
    target.y += GULL_FOOT_Y * gull.root.scale.y
    const dir = approachDir.subVectors(target, gull.pos).setY(0).normalize()
    gull.p[0].copy(gull.pos)
    gull.p[1].copy(gull.pos).addScaledVector(gull.vel, 2.2)
    gull.p[2].copy(target).addScaledVector(dir, -2.6)
    gull.p[2].y += 2.4
    gull.p[3].copy(target)
    gull.faceYaw = Math.atan2(dir.x, dir.z)
    gull.dur = Math.max(3.2, gull.pos.distanceTo(target) / 4.6)
    gull.t = 0
    gull.state = 'approach'
  }

  /** 原版 xt：停栖到时的海鸥向新盘旋中心起飞 */
  const beginTakeoff = (gull: Gull, time: number): void => {
    const orbit = gull.orbit
    const dir = takeoffDir.set(Math.sin(gull.yaw), 0, Math.cos(gull.yaw))
    orbit.cx = rand.range(-8, 14)
    orbit.cz = rand.range(-10, 12)
    orbit.th = Math.atan2(
      (gull.pos.z + dir.z * 6 - orbit.cz) / orbit.rz,
      (gull.pos.x + dir.x * 6 - orbit.cx) / orbit.rx
    )
    gull.dur = 3.6
    orbitPoint(orbit, orbit.th, time + gull.dur, gull.p[3])
    gull.p[0].copy(gull.pos)
    gull.p[1].copy(gull.pos).addScaledVector(dir, 2.6)
    gull.p[1].y += 2.4
    gull.p[2]
      .copy(gull.p[3])
      .addScaledVector(orbitTangent(orbit, orbit.th, tangentTemp), -orbit.speed)
    gull.t = 0
    gull.state = 'takeoff'
    releaseSite(gull)
  }

  /** 原版 Nt：被选中的盘旋海鸥规划一条俯冲→掠水航线 */
  const beginDive = (gull: Gull): void => {
    const start = vec(rand.range(-3, 16), 0.55, rand.range(-12, 2))
    const forward = diveForward.copy(gull.vel).setY(0).normalize()
    const heading = Math.atan2(forward.x, forward.z)
    const end = vec(start.x + Math.sin(heading) * 6.5, 0.55, start.z + Math.cos(heading) * 6.5)
    end.x = MathUtils.clamp(end.x, -5, 24)
    end.z = MathUtils.clamp(end.z, -13.5, 3.5)
    const skimDir = end.clone().sub(start).normalize()
    gull.skim = { start, end, dir: skimDir }
    gull.p[0].copy(gull.pos)
    gull.p[1].copy(gull.pos).addScaledVector(gull.vel, 4)
    gull.p[2].copy(start).addScaledVector(skimDir, -5)
    gull.p[2].y = 3
    gull.p[3].copy(start)
    gull.dur = Math.max(2.8, gull.pos.distanceTo(start) / 7)
    gull.t = 0
    gull.state = 'dive'
  }

  /**
   * 原版 Q：首次更新时按得分给部分海鸥分配初始停栖点
   * （第一轮每类限额并避开其他停栖点，第二轮补足到最多 4 只），
   * 随后把所有仍在盘旋的海鸥摆到初始航线上。
   */
  const seatGulls = (time: number): void => {
    initSites()
    const sites = perchSites!
    const ranked = sites
      .map((site) => ({
        site,
        score: site.home.z * 0.45 + site.home.x * 0.3 + site.home.y * 0.3 + rand() * 5
      }))
      .sort((a, b) => b.score - a.score)
      .map((entry) => entry.site)
    const quota: Record<string, number> = { bollard: 2, rail: 2, roof: 1 }
    let assigned = 0
    for (const site of ranked) {
      if (assigned >= 5) break
      if (!((quota[site.kind] ?? 0) > 0)) continue
      if (site.used) continue
      if (!isHomeFree(site.home)) continue
      if (gulls.some((gull) => gull.perch && gull.perch.home.distanceTo(site.home) < 3.5)) {
        continue
      }
      const gull = gulls[assigned++]
      quota[site.kind] = (quota[site.kind] ?? 0) - 1
      occupySite(gull, site)
      gull.state = 'perched'
      gull.stay = 17 + assigned * 6 + rand() * 8
      gull.fold = 1
      gull.yaw = gull.faceYaw = rand.range(-1.6, 2.2)
    }
    for (const site of ranked) {
      if (assigned >= 4) break
      if (site.used) continue
      if (!isHomeFree(site.home)) continue
      const gull = gulls[assigned++]
      occupySite(gull, site)
      gull.state = 'perched'
      gull.stay = 20 + assigned * 6
      gull.fold = 1
      gull.yaw = gull.faceYaw = rand.range(-1.6, 2.2)
    }
    for (const gull of gulls) {
      if (gull.state !== 'soar') continue
      orbitPoint(gull.orbit, gull.orbit.th, time, gull.pos)
      orbitTangent(gull.orbit, gull.orbit.th, gull.vel).multiplyScalar(gull.orbit.speed)
      gull.yaw = Math.atan2(gull.vel.x, gull.vel.z)
    }
  }

  /**
   * 原版 It：按本帧目标位置更新速度、偏航/俯仰/侧倾与扇翅量。
   */
  const updateFlightPose = (gull: Gull, target: Vector3, dt: number, flapTarget: number): void => {
    stepDelta.subVectors(target, gull.pos)
    if (dt > 0 && stepDelta.lengthSq() > 1e-8) {
      gull.vel.copy(stepDelta).divideScalar(dt)
      const horizontalSpeed = Math.hypot(gull.vel.x, gull.vel.z)
      const heading = Math.atan2(gull.vel.x, gull.vel.z)
      const headingError = Math.atan2(Math.sin(heading - gull.yaw), Math.cos(heading - gull.yaw))
      gull.yaw = lerpAngle(gull.yaw, heading, easeFactor(7, dt))
      const pitchTarget = -Math.atan2(gull.vel.y, Math.max(2, horizontalSpeed))
      gull.pitch += (MathUtils.clamp(pitchTarget, -0.6, 0.6) - gull.pitch) * easeFactor(5, dt)
      const rollTarget = MathUtils.clamp(-(headingError / Math.max(dt, 0.001)) * 0.35, -0.7, 0.7)
      gull.roll += (rollTarget - gull.roll) * easeFactor(2.2, dt)
    }
    gull.pos.copy(target)
    gull.flap += (flapTarget - gull.flap) * easeFactor(6, dt)
  }

  // ── 每帧更新（原版返回对象的 update） ──────────────────────────────
  const update = (time: number, delta: number): void => {
    // 首帧惰性初始化停栖点（原版 `Y || Q(it)`）
    if (!perchSites) seatGulls(time)
    // 两套事件计时器持续递减（原版逗号表达式在 if 条件中先减再判）
    diveTimer -= delta
    landTimer -= delta

    // 到点：随机挑一只盘旋海鸥俯冲
    if (diveTimer <= 0) {
      const soaring = gulls.filter((gull) => gull.state === 'soar')
      if (soaring.length) beginDive(rand.pick(soaring))
      diveTimer = rand.range(9, 17)
    }

    // 到点：若停栖/进场中的少于 5 只，挑最近的一只飞向空闲停栖点
    if (landTimer <= 0) {
      const settling = gulls.filter(
        (gull) => gull.state === 'perched' || gull.state === 'approach'
      ).length
      const freeSites = availableSites()
      const soaring = gulls.filter((gull) => gull.state === 'soar')
      if (settling < 5 && freeSites.length && soaring.length) {
        const site = rand.pick(freeSites)
        soaring.sort((a, b) => a.pos.distanceTo(site.home) - b.pos.distanceTo(site.home))
        beginApproach(soaring[rand.int(0, Math.min(2, soaring.length - 1))], site)
      }
      landTimer = settling < 3 ? rand.range(3, 6) : rand.range(8, 15)
    }

    // ── 单只状态机 ────────────────────────────────────────────────
    for (const gull of gulls) {
      /** 本帧是否露出双腿（0/1） */
      let showLegs = 0
      /** 收翅目标量（0 展翅 … 1 完全收拢） */
      let foldTarget = 0
      /** 扇翅相位推进速率 */
      let flapRate = 10
      const orbit = gull.orbit

      if (gull.state === 'soar') {
        orbit.th += orbitAngularSpeed(orbit) * delta
        orbitPoint(orbit, orbit.th, time, targetPos)
        gull.flapTimer -= delta
        if (gull.flapTimer <= 0) {
          gull.flapOn = gull.flapOn ? 0 : 1
          gull.flapTimer = gull.flapOn ? rand.range(0.8, 2) : rand.range(3, 8)
        }
        updateFlightPose(gull, targetPos, delta, gull.flapOn)
      } else if (gull.state === 'dive') {
        gull.t += delta
        const ct = Math.min(1, gull.t / gull.dur)
        bezier(gull.p, ct, targetPos)
        updateFlightPose(gull, targetPos, delta, ct > 0.85 ? 0.3 : 0)
        if (ct >= 1) {
          gull.state = 'skim'
          gull.t = 0
          gull.dur = gull.skim!.start.distanceTo(gull.skim!.end) / 7
          gull.splashT = 0
        }
      } else if (gull.state === 'skim') {
        gull.t += delta
        const ct = Math.min(1, gull.t / gull.dur)
        targetPos.lerpVectors(gull.skim!.start, gull.skim!.end, ct)
        targetPos.y -= Math.sin(ct * Math.PI) * 0.22
        updateFlightPose(gull, targetPos, delta, 0.35)
        gull.splashT -= delta
        if (ct > 0.2 && ct < 0.8 && gull.splashT <= 0) {
          splash(gull.pos.x, ctx.waveHeight(gull.pos.x, gull.pos.z, time), gull.pos.z, 1.1)
          gull.splashT = 0.16
        }
        if (ct >= 1) {
          orbit.cx = rand.range(-6, 14)
          orbit.cz = rand.range(-10, 8)
          orbit.th = Math.atan2(
            (gull.pos.z + gull.skim!.dir.z * 9 - orbit.cz) / orbit.rz,
            (gull.pos.x + gull.skim!.dir.x * 9 - orbit.cx) / orbit.rx
          )
          gull.dur = 4.5
          gull.t = 0
          gull.state = 'climb'
          orbitPoint(orbit, orbit.th, time + gull.dur, gull.p[3])
          gull.p[0].copy(gull.pos)
          gull.p[1].copy(gull.pos).addScaledVector(gull.skim!.dir, 7)
          gull.p[2]
            .copy(gull.p[3])
            .addScaledVector(orbitTangent(orbit, orbit.th, tangentTemp), -orbit.speed * 1.4)
        }
      } else if (gull.state === 'climb' || gull.state === 'takeoff') {
        gull.t += delta
        const ct = Math.min(1, gull.t / gull.dur)
        const eased = gull.state === 'takeoff' ? Math.pow(ct, 1.35) : ct
        bezier(gull.p, eased, targetPos)
        updateFlightPose(gull, targetPos, delta, ct < 0.85 ? 1 : 0.2)
        flapRate = 12
        if (gull.state === 'takeoff') {
          showLegs = ct < 0.14 ? 1 : 0
          foldTarget = 0
        }
        if (ct >= 1) {
          gull.state = 'soar'
          gull.flapOn = 0
          gull.flapTimer = rand.range(1, 4)
        }
      } else if (gull.state === 'approach') {
        gull.t += delta
        const ct = Math.min(1, gull.t / gull.dur)
        resolvePerch(gull.perch!, perchPoint).y += GULL_FOOT_Y * gull.root.scale.y
        gull.p[3].copy(perchPoint)
        bezier(gull.p, 1 - Math.pow(1 - ct, 1.5), targetPos)
        targetPos.lerp(perchPoint, MathUtils.smoothstep(ct, 0.85, 1))
        updateFlightPose(gull, targetPos, delta, ct > 0.72 ? 1 : ct < 0.35 ? 0.25 : 0)
        if (ct > 0.74) {
          const settle = MathUtils.smoothstep(ct, 0.74, 0.92)
          gull.pitch += (-0.75 * (1 - MathUtils.smoothstep(ct, 0.9, 1)) - gull.pitch) * settle
          gull.roll *= 1 - settle
          showLegs = 1
          flapRate = 14
        }
        if (ct >= 1) {
          gull.state = 'perched'
          gull.t = 0
          gull.stay = rand.range(9, 36)
          gull.faceYaw = gull.yaw
          gull.preen = rand.range(3, 10)
        }
      } else {
        // ── perched：停栖/转头/理羽/停留计时 ──────────────────────
        showLegs = 1
        foldTarget = 1
        resolvePerch(gull.perch!, gull.pos).y += GULL_FOOT_Y * gull.root.scale.y
        gull.vel.set(0, 0, 0)
        gull.stay -= delta
        gull.headTimer -= delta
        gull.preen -= delta
        gull.flap += (0 - gull.flap) * easeFactor(8, delta)
        gull.pitch += (-0.2 - gull.pitch) * easeFactor(5, delta)
        gull.roll += (0 - gull.roll) * easeFactor(5, delta)
        gull.yaw = lerpAngle(gull.yaw, gull.faceYaw, easeFactor(2.5, delta))
        if (gull.headTimer <= 0) {
          gull.headTarget = rand.range(-1.25, 1.25)
          gull.headPitch = rand() < 0.18 ? rand.range(0.3, 0.6) : rand.range(-0.12, 0.12)
          gull.headTimer = rand.range(0.7, 3.2)
          if (rand() < 0.14) gull.faceYaw += rand.range(-0.9, 0.9)
        }
        if (gull.preen <= -0.9) gull.preen = rand.range(8, 20)
        if (gull.preen < 0) {
          foldTarget = 0.35
          gull.flap = Math.max(gull.flap, 0.35)
          flapRate = 16
        }
        if (gull.stay <= 0) beginTakeoff(gull, time)
      }

      // ── 通用姿态：收翅混合、扇翅相位、头部朝向、翼关节与根变换 ──
      const perched = gull.state === 'perched'
      gull.fold += (foldTarget - gull.fold) * easeFactor(perched ? 6 : 10, delta)
      gull.phase += delta * flapRate * (0.35 + 0.65 * Math.min(1, gull.flap + 0.01))
      gull.headYaw += ((perched ? gull.headTarget : 0) - gull.headYaw) * easeFactor(9, delta)
      const fold = gull.fold
      const flap = gull.flap
      const shoulderRoll = MathUtils.lerp(
        0.2 + flap * (0.1 + 0.72 * Math.sin(gull.phase)) - 0.2 * flap,
        -0.15,
        fold
      )
      const elbowRoll = MathUtils.lerp(
        -0.22 + flap * (0.2 + 0.6 * Math.sin(gull.phase - 1.05)),
        0,
        fold
      )
      const shoulderYaw = 0.05 + fold * 1.2
      const elbowYaw = 0.1 + fold * 1.75
      gull.sL.rotation.set(0, shoulderYaw, shoulderRoll)
      gull.sR.rotation.set(0, -shoulderYaw, -shoulderRoll)
      gull.eL.rotation.set(0, elbowYaw, elbowRoll)
      gull.eR.rotation.set(0, -elbowYaw, -elbowRoll)
      const wingsOpen = fold < 0.8
      const wingScale = 1 - 0.38 * fold
      gull.sL.scale.setScalar(wingsOpen ? wingScale : 0)
      gull.sR.scale.setScalar(wingsOpen ? wingScale : 0)
      gull.folded.scale.setScalar(wingsOpen ? 0 : 1)
      gull.legs.scale.setScalar(showLegs ? 1 : 0)
      gull.head.rotation.set(
        perched ? 0.2 + gull.headPitch : -gull.pitch * 0.4,
        gull.headYaw,
        0,
        'YXZ'
      )
      gull.root.position.copy(gull.pos)
      if (!perched) gull.root.position.y += -Math.sin(gull.phase) * 0.05 * gull.flap
      gull.root.rotation.set(gull.pitch, gull.yaw, gull.roll)
    }

    // ── 把每只海鸥各部件矩阵写入对应 InstancedMesh ────────────────
    gulls.forEach((gull, index) => {
      gull.root.updateMatrixWorld(true)
      meshes.body.setMatrixAt(index, gull.body.matrixWorld)
      meshes.head.setMatrixAt(index, gull.head.matrixWorld)
      meshes.inL.setMatrixAt(index, gull.sL.matrixWorld)
      meshes.inR.setMatrixAt(index, gull.sR.matrixWorld)
      meshes.outL.setMatrixAt(index, gull.eL.matrixWorld)
      meshes.outR.setMatrixAt(index, gull.eR.matrixWorld)
      meshes.folded.setMatrixAt(index, gull.folded.matrixWorld)
      meshes.legs.setMatrixAt(index, gull.legs.matrixWorld)
    })
    for (const mesh of Object.values(meshes)) mesh.instanceMatrix.needsUpdate = true
  }

  return { update, gulls }
}
