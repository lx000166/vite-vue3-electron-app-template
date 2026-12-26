/**
 * boats 上层建筑与四艘船总装 — 原版 qx 内 D / b / v / _ / R / T 的移植
 *
 * - shootCabinShafts：驾驶室窗内向外斜射的体积光束（原版 D → fx.lightShaft）
 * - addGuardRail：艉部/侧边不锈钢护栏与彩色挡板
 * - buildAnglerSuperstructure：汐風丸（长驾驶舱、雷达、声呐、海图桌、舵轮、吊臂等）
 * - buildFisherSuperstructure：第三はるか（驾驶舱、气球形号角、串灯与大渔旗、鱼筐、舢板等）
 * - buildSmallSuperstructure：つばめ丸（小型舱、挡风玻璃、操作台、舷外机、救生圈等）
 * - buildSkiffSuperstructure：こはる（木质敞篷小艇：底板、座板、桨、舷外机等）
 */
import { Shape, Vector3, type Object3D } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborBoatSpec } from '../data/layout'
import type { HarborRng } from '../utils/geometry'
import type { HarborBoatResourceTracker } from './resources'
import type { BoatRuntimeState, FlagMaker } from './types'
import { BOAT_ATLAS } from './textures'
import {
  addAnchor,
  addCrate,
  addDeckHatch,
  addFishTub,
  addLifebuoy,
  addMooringBuoy,
  addOar,
  addOutboardMotor,
  addRail,
  addRopeCoil
} from './deckFittings'
import {
  addCabinRoof,
  addCabinWalls,
  addHorn,
  addNavLight,
  addSpotlight,
  addWheelhouseEquipment,
  type CabinBatches,
  type CabinSpec
} from './cabinFittings'

/**
 * 原版 D：从驾驶室窗/门位置沿太阳方向反推光束
 *
 * 出射点 y = floorY + 0.06，沿局部化的太阳方向延伸 2.5，再交给 fx.lightShaft。
 *
 * @param specs 每条光束的 [局部 x, 局部 z, 强度]
 */
function shootCabinShafts(
  ctx: HarborBuildContext,
  parent: Object3D,
  def: HarborBoatSpec,
  floorY: number,
  specs: ReadonlyArray<readonly [number, number, number]>
): void {
  const sunDir = ctx.U.uSunDir.value.clone().applyAxisAngle(new Vector3(0, 1, 0), -def.ry)
  for (const [x, z, strength] of specs) {
    const exit = new Vector3(x, floorY + 0.06, z)
    const far = exit.clone().addScaledVector(sunDir, 2.5)
    ctx.fx.lightShaft(parent, far, exit, strength * 0.55, strength, { strength: 0.27, streaks: 1 })
  }
}

/**
 * 原版 b：不锈钢护栏/栏杆 + 可选彩条挡板
 *
 * @param startX 横向起点
 * @param endX 横向终点
 * @param halfWidth 半宽（两侧立杆位置）
 * @param lowY 立柱下端高度
 * @param highY 上扶手高度
 * @param color 挡板交替色；为空则只做不锈钢栏杆
 */
function addGuardRail(
  ctx: HarborBuildContext,
  parent: Object3D,
  startX: number,
  endX: number,
  halfWidth: number,
  lowY: number,
  highY: number,
  color: string | null
): void {
  const { geo, paint, PAL } = ctx
  const steel = paint(PAL.steel, { gloss: 0.8 })
  for (const side of [-1, 1]) {
    const z = side * halfWidth
    geo.bar(parent, [startX, lowY, z], [startX, highY, z], 0.035, steel)
    geo.bar(parent, [startX, highY, z], [endX, highY, z], 0.032, steel)
    geo.bar(parent, [startX, highY - 0.45, z], [startX + 0.45, highY, z], 0.022, steel)
    geo.sphere(parent, 0.05, steel, startX, highY, z, 8)
  }
  for (const x of [startX, (startX + endX) / 2])
    geo.bar(parent, [x, highY, -halfWidth], [x, highY, halfWidth], 0.028, steel)
  if (color) {
    const centerX = (startX + endX) / 2
    const planks = 5
    const halfLength = endX - centerX
    for (let i = 0; i < planks; i++) {
      const z = -halfWidth + (2 * halfWidth * (i + 0.5)) / planks
      geo.rbox(
        parent,
        halfLength,
        0.045,
        (2 * halfWidth) / planks + 0.005,
        0.018,
        paint(i % 2 ? PAL.white : color, { gloss: 0.5 }),
        centerX + halfLength / 2,
        highY + 0.045,
        z
      )
      const under = geo.box(
        parent,
        0.02,
        0.1,
        (2 * halfWidth) / planks - 0.015,
        paint(i % 2 ? PAL.white : color, { gloss: 0.4 }),
        centerX,
        highY - 0.015,
        z
      )
      under.castShadow = false
    }
  }
}

/**
 * 构建 angler（汐風丸）上层建筑、甲板设备、停栖点/滴水点与雷达旋转体
 */
export function buildAnglerSuperstructure(
  ctx: HarborBuildContext,
  state: BoatRuntimeState,
  batches: CabinBatches,
  flags: FlagMaker,
  rng: HarborRng
): void {
  const { geo, paint, PAL } = ctx
  const { group: M, H: N, def, S: style } = state
  const Y = -2.4
  const E = 0.72
  const k = 1.14
  const G = 0.56
  const F = 2.2
  const O = G + F
  const W = O + 0.21
  const cabin: CabinSpec = {
    x0: Y,
    x1: E,
    hw: k,
    f: G,
    H: F,
    stripe: style.stripe,
    walls: {
      front: [{ a: -1.05, b: 1.05, type: 'win', mull: 3 }],
      aft: [
        { a: -1, b: -0.08, type: 'win' },
        { a: 0.12, b: 0.92, type: 'door', slide: -1 }
      ],
      star: [
        { a: Y + 0.22, b: Y + 1.4, type: 'win', mull: 2 },
        { a: Y + 1.56, b: E - 0.12, type: 'win', mull: 2 }
      ],
      port: [{ a: E - 0.82, b: E - 0.12, type: 'win' }]
    }
  }
  addCabinWalls(ctx, M, cabin, batches)
  addCabinRoof(ctx, M, cabin)
  state.wheel = addWheelhouseEquipment(ctx, M, cabin, batches, 'angler').wheel
  shootCabinShafts(ctx, M, def, cabin.f, [
    [Y + 1, -0.35, 0.4],
    [Y + 2.15, -0.5, 0.3]
  ])
  addLifebuoy(ctx, M, Y + 1.95, G + 0.43, k + 0.09, 0, 0.29)
  addLifebuoy(ctx, M, Y + 0.8, G + 0.43, -k - 0.09, Math.PI, 0.29)

  const white = paint(PAL.white, { gloss: 0.7 })
  const steel = paint(PAL.steel, { gloss: 0.8 })
  const ht = Y + 0.85
  // ── 桅杆、横桁、斜撑与两侧支索 ────────────────────────
  geo.cyl(M, 0.045, 0.07, 1.7, white, ht, W + 0.85, 0, 10)
  geo.bar(M, [ht, W + 1.2, -0.55], [ht, W + 1.2, 0.55], 0.028, white)
  for (const side of [-1, 1]) {
    geo.bar(M, [ht - 0.6, W, side * 0.6], [ht, W + 1.2, 0], 0.02, steel)
    geo.bar(M, [ht, W + 1.7, 0], [E - 0.1, W, side * 0.85], 0.006, paint(PAL.ironLight), 4)
  }
  addNavLight(ctx, M, ht, W + 1.23, 0.52, '#5fe08a')
  addNavLight(ctx, M, ht, W + 1.23, -0.52, '#ff6a5a')
  addNavLight(ctx, M, ht, W + 1.7, 0, '#ffe9a8')
  flags(M, def, ht, W + 1.66, 0, 0.62, 0.36, PAL.red)
  flags(M, def, ht, W + 1.18, 0.34, 0.42, 0.25, PAL.yellow)
  ctx.addPerch(M, ht, W + 1.23, 0.28, 'rail')

  // ── 雷达天线罩与旋转横杆 ──────────────────────────────
  const ot = E - 0.62
  geo.cyl(M, 0.14, 0.2, 0.28, white, ot, W + 0.13, -0.18, 14)
  const rotor = geo.group(M, ot, W + 0.31, -0.18)
  rotor.userData.dynamic = true
  geo.cyl(rotor, 0.1, 0.12, 0.08, white, 0, 0.02, 0, 14)
  geo.rbox(rotor, 1, 0.11, 0.15, 0.04, paint(PAL.white, { gloss: 0.8 }), 0, 0.11, 0)
  geo.box(rotor, 1, 0.025, 0.152, paint(style.stripe, { gloss: 0.6 }), 0, 0.11, 0)
  state.rotor = rotor
  geo.sphere(M, 0.12, paint(PAL.white, { gloss: 0.9 }), E - 0.25, W + 0.14, -0.78, 12).scale.y = 0.6
  geo.cyl(M, 0.02, 0.02, 0.16, steel, E - 0.25, W + 0.05, -0.78, 6)
  addHorn(ctx, M, Y + 0.18, W - 0.04, 0.88, 2.4, -0.35, 0.12)
  addHorn(ctx, M, Y + 0.18, W - 0.04, -0.88, 1.9, -0.3, -0.1)
  addSpotlight(ctx, M, E - 0.02, W - 0.07, 0.72)
  const disc = geo.cyl(
    M,
    0.09,
    0.03,
    0.26,
    paint(PAL.brass, { gloss: 1 }),
    E + 0.08,
    W - 0.02,
    -0.35,
    12
  )
  disc.rotation.z = -Math.PI / 2
  ctx.addPerch(M, Y + 0.25, W + 0.07, -0.5, 'roof')
  ctx.addPerch(M, E - 0.1, W + 0.07, 0.3, 'roof')
  ctx.addDrip(M, E + 0.22, O + 0.01, 0.9, 2)
  ctx.addDrip(M, Y - 0.06, O + 0.01, -0.9, 3)
  ctx.addDrip(M, Y + 1, O + 0.01, k + 0.12, 2.6)

  // ── 艉部护栏与救生圈 ─────────────────────────────────
  const vt = Y - 1.6
  addGuardRail(ctx, M, vt, Y, k - 0.02, N.deckY(0.1), O + 0.02, '#3f9c96')
  addLifebuoy(ctx, M, vt - 0.05, G + 1.1, -0.55, -Math.PI / 2, 0.27)
  ctx.addPerch(M, vt, O + 0.05, 0.55, 'rail')

  // ── 两侧栏杆与斜插钓鱼竿/撑杆 ─────────────────────────
  for (const side of [-1, 1]) {
    const railPoint = addRail(ctx, M, N, 0.63, 0.965, side, 0.55, 5)
    if (side === 1) ctx.addPerch(M, ...railPoint(0.82, 0.58), 'rail')
    addRail(ctx, M, N, 0.015, 0.17, side, 0.45, 3)
    for (const [offset, poleLength] of [
      [0.04, 0.55],
      [0.13, 0.25]
    ] as const) {
      const q = N.yd(offset) + 0.45
      const baseX = N.x(offset, q)
      const baseZ = side * (N.half(offset, q) - 0.08)
      geo.cyl(M, 0.045, 0.045, 0.24, steel, baseX, q, baseZ, 8)
      const tip = [baseX - poleLength, q + 1.75, baseZ + side * 0.45] as [number, number, number]
      geo.bar(M, [baseX, q, baseZ], tip, 0.014, paint(PAL.navy, { gloss: 0.9 }), 5)
      geo.bar(
        M,
        [baseX, q, baseZ],
        [baseX - poleLength * 0.2, q + 0.35, baseZ + side * 0.09],
        0.028,
        paint(PAL.woodDark),
        6
      )
      geo.sphere(
        M,
        0.055,
        paint(PAL.brass, { gloss: 1 }),
        baseX - poleLength * 0.17,
        q + 0.3,
        baseZ + side * 0.13,
        8
      )
    }
  }

  // ── 甲板舱口、锚、盘缆、浮筒与护舷 ────────────────────
  const xt = N.deckY(0.72)
  addDeckHatch(ctx, M, N.x(0.69, xt), xt - 0.02, 0, 0.85, 0.95)
  addAnchor(ctx, M, N.x(0.87, N.deckY(0.87)) - 0.05, N.deckY(0.87) + 0.02, 0)
  addRopeCoil(ctx, M, N.x(0.77, xt), N.deckY(0.77), 0.62, 0.22, PAL.ropeTan)
  addMooringBuoy(ctx, M, E + 0.45, N.deckY(0.62), -0.85, 0.19, PAL.blue)
  geo.box(M, 0.45, 0.07, 0.16, steel, N.x(0.985, N.yd(0.985)), N.yd(0.985) + 0.04, 0)
  geo.cyl(
    M,
    0.08,
    0.08,
    0.2,
    paint(PAL.iron, { gloss: 0.6 }),
    N.x(1, N.yd(1)) + 0.05,
    N.yd(1) + 0.07,
    0,
    10
  ).rotation.x = Math.PI / 2

  // ── 艉甲板渔获、保温箱、缆盘与排气管 ──────────────────
  const Nt = N.deckY(0.12)
  addCrate(ctx, M, -3.5, Nt, -0.6, 0.2, PAL.blueCrate, 'fish', rng)
  addCrate(ctx, M, -3.55, Nt + 0.29, -0.62, -0.1, PAL.blueCrate, 'none')
  geo.rbox(
    M,
    0.75,
    0.42,
    0.48,
    0.07,
    paint(PAL.white, { gloss: 0.7 }),
    -3.3,
    Nt + 0.22,
    0.62,
    -0.15
  )
  geo.rbox(
    M,
    0.79,
    0.09,
    0.52,
    0.03,
    paint(PAL.hullBlue, { gloss: 0.7 }),
    -3.3,
    Nt + 0.47,
    0.62,
    -0.15
  )
  addRopeCoil(ctx, M, -4.1, Nt, 0.15, 0.26)
  geo.cyl(M, 0.08, 0.08, 1.1, steel, Y - 0.16, G + 0.55, -0.82, 10)
  geo.cyl(M, 0.1, 0.1, 0.12, paint(PAL.iron, { gloss: 0.4 }), Y - 0.16, G + 1.16, -0.82, 10)
}

/**
 * 构建 fisher（第三はるか）上层建筑、串灯、大渔旗、渔具与小艇
 */
export function buildFisherSuperstructure(
  ctx: HarborBuildContext,
  state: BoatRuntimeState,
  batches: CabinBatches,
  flags: FlagMaker,
  rng: HarborRng,
  tracker: HarborBoatResourceTracker
): void {
  const { THREE, geo, paint, PAL, fx } = ctx
  const { group: M, H: N, def, S: style } = state
  const Y = -2.5
  const E = 0.28
  const k = 1.04
  const G = 0.52
  const F = 2.18
  const O = G + F
  const W = O + 0.21
  const cabin: CabinSpec = {
    x0: Y,
    x1: E,
    hw: k,
    f: G,
    H: F,
    stripe: style.stripe,
    walls: {
      front: [{ a: -0.95, b: 0.95, type: 'win', mull: 3 }],
      aft: [{ a: 0.2, b: 0.92, type: 'win' }],
      star: [
        { a: Y + 0.72, b: Y + 1.5, type: 'door', slide: -1 },
        { a: Y + 1.66, b: E - 0.11, type: 'win', mull: 1 }
      ],
      port: [{ a: Y + 1.15, b: E - 0.11, type: 'win', mull: 2 }]
    }
  }
  addCabinWalls(ctx, M, cabin, batches)
  addCabinRoof(ctx, M, cabin)
  state.wheel = addWheelhouseEquipment(ctx, M, cabin, batches, 'fisher').wheel
  shootCabinShafts(ctx, M, def, cabin.f, [
    [Y + 1.5, -0.35, 0.38],
    [Y + 0.8, 0.1, 0.28]
  ])
  addLifebuoy(ctx, M, Y + 2.15, G + 0.42, k + 0.09, 0, 0.28)
  addLifebuoy(ctx, M, Y + 0.62, G + 0.42, -k - 0.09, Math.PI, 0.28)

  const white = paint(PAL.white, { gloss: 0.7 })
  const steel = paint(PAL.steel, { gloss: 0.8 })
  const ht = Y + 0.55
  const ot = W + 2

  // ── 桅架：两根前倾主杆、横撑与前横梁 ──────────────────
  for (const side of [-1, 1])
    geo.bar(M, [ht, W, side * 0.62], [ht, ot - 0.35, side * 0.05], 0.042, white)
  geo.cyl(M, 0.038, 0.05, 0.8, white, ht, ot - 0.05, 0, 10)
  for (const dz of [0.75, 1.3])
    geo.bar(
      M,
      [ht, W + dz, -0.62 * (1 - dz / 1.8)],
      [ht, W + dz, 0.62 * (1 - dz / 1.8)],
      0.025,
      white
    )
  geo.bar(M, [ht, ot - 0.25, -0.5], [ht, ot - 0.25, 0.5], 0.024, white)
  addNavLight(ctx, M, ht, ot + 0.35, 0, '#ffe9a8')
  addNavLight(ctx, M, E - 0.1, W - 0.04, k - 0.1, '#5fe08a')
  addNavLight(ctx, M, E - 0.1, W - 0.04, -k + 0.1, '#ff6a5a')
  flags(M, def, ht - 0.03, ot + 0.3, 0, 1.2, 0.74, null, BOAT_ATLAS.flag)
  flags(M, def, ht, ot - 0.27, 0.46, 0.4, 0.22, PAL.green)
  ctx.addPerch(M, ht, ot - 0.22, -0.34, 'rail')

  // ── 驾驶室顶气球形号角/探照灯罩与附件 ──────────────────
  const Z = E - 0.75
  geo.cyl(M, 0.07, 0.1, 0.24, white, Z, W + 0.1, 0.05, 10)
  geo.sphere(M, 0.38, paint(PAL.white, { gloss: 0.9 }), Z, W + 0.3, 0.05, 20).scale.y = 0.42
  geo.torus(M, 0.375, 0.022, paint(PAL.navy, { gloss: 0.6 }), Z, W + 0.29, 0.05, 6, 28).rotation.x =
    Math.PI / 2
  addHorn(ctx, M, Y + 0.15, W - 0.04, -0.82, 2.3, -0.3, -0.15)
  addHorn(ctx, M, E - 0.2, W - 0.04, -0.82, 1.5, -0.2, 0)
  addSpotlight(ctx, M, E - 0.02, W - 0.07, -0.45)
  geo.sphere(M, 0.11, paint(PAL.white, { gloss: 0.9 }), E - 0.25, W + 0.1, 0.72, 12).scale.y = 0.6
  ctx.addPerch(M, E - 0.06, W + 0.07, 0.3, 'roof')
  ctx.addPerch(M, Y + 0.2, W + 0.07, 0.6, 'roof')
  ctx.addPerch(M, E - 0.5, W + 0.07, -0.7, 'roof')
  ctx.addDrip(M, E + 0.22, O + 0.01, -0.7, 2.4)
  ctx.addDrip(M, Y + 0.5, O + 0.01, k + 0.12, 2.1)
  ctx.addDrip(M, Y - 0.06, O + 0.01, 0.8, 3.2)

  // ── 从桅顶垂到船首的绳索与一串彩灯/小三角旗 ────────────
  const mastTop = new Vector3(N.x(0.985, N.yd(0.985)), N.yd(0.985) + 0.75, 0)
  geo.bar(M, [mastTop.x, N.yd(0.985), 0], mastTop, 0.028, steel)
  const ropePoints = geo.sagPoints([ht, ot + 0.12, 0], mastTop, 0.3, 14)
  geo.tube(M, ropePoints, 0.008, paint(PAL.ironLight), 30, 4)
  const pennantColors = [PAL.red, PAL.yellow, PAL.hullBlue, PAL.white, PAL.green]
  for (let i = 2; i < 13; i++) {
    const q = ropePoints[i]
    if (i % 2) {
      geo.cyl(M, 0.022, 0.028, 0.07, paint(PAL.iron), q.x, q.y - 0.05, q.z, 8)
      geo.sphere(
        M,
        0.085,
        paint('#ffe9ae', { gloss: 1, emissive: 0.62 }),
        q.x,
        q.y - 0.15,
        q.z,
        12
      ).scale.y = 1.2
      if (i % 4 === 1) fx.glow(M, q.x, q.y - 0.15, q.z, '#ffd98a', 0.55, 0.28)
    } else {
      const pennant = new Shape()
      pennant.moveTo(-0.11, 0)
      pennant.lineTo(0.11, 0)
      pennant.lineTo(0, -0.26)
      pennant.closePath()
      const geometry = tracker.trackGeometry(new THREE.ShapeGeometry(pennant))
      geo.mesh(
        M,
        geometry,
        paint(pennantColors[(i >> 1) % 5], {
          side: THREE.DoubleSide,
          emissive: 0.15
        }),
        q.x,
        q.y,
        q.z
      )
    }
  }

  // ── 艉部护栏、彩色挡板与搁板上的四只浮标 ──────────────
  const Nt = Y - 1.5
  addGuardRail(ctx, M, Nt, Y, k - 0.04, N.deckY(0.1), O - 0.12, '#d9685c')
  ctx.addPerch(M, Nt, O - 0.09, -0.5, 'rail')
  for (let i = 0; i < 4; i++)
    geo.box(
      M,
      0.025,
      0.3 + (i % 2) * 0.1,
      0.17,
      paint([PAL.white, PAL.yellow, '#7fc4d6', PAL.pink][i], { gloss: 0.2 }),
      Nt,
      O - 0.12 - 0.17 - (i % 2) * 0.05,
      -0.62 + i * 0.3
    )
  for (const side of [-1, 1]) {
    const railPoint = addRail(ctx, M, N, 0.64, 0.95, side, 0.52, 5)
    if (side === -1) ctx.addPerch(M, ...railPoint(0.76, 0.55), 'rail')
    addRail(ctx, M, N, 0.015, 0.16, side, 0.42, 3)
  }

  // ── 甲板舱口、鱼桶、渔获筐、油桶与救生圈 ──────────────
  const st = N.deckY(0.68)
  addDeckHatch(ctx, M, N.x(0.66, st), st - 0.02, -0.5, 0.75, 0.6, '#e3ecea')
  addDeckHatch(ctx, M, N.x(0.66, st), st - 0.02, 0.35, 0.75, 0.8, '#e3ecea')
  addFishTub(ctx, M, N.x(0.79, N.deckY(0.79)), N.deckY(0.79), 0, 0.5, rng)
  addCrate(ctx, M, E + 0.55, N.deckY(0.6), -0.85, 1.5, PAL.blueCrate, 'fish', rng)
  addMooringBuoy(ctx, M, E + 0.35, N.deckY(0.6), 0.9, 0.18, PAL.yellow)
  for (const side of [-1, 1])
    geo.box(
      M,
      0.14,
      0.42,
      0.07,
      paint(PAL.iron, { gloss: 0.5 }),
      E + 1.05,
      N.deckY(0.65) + 0.2,
      side * 0.3 + 0.55
    )
  const drum = geo.cyl(
    M,
    0.15,
    0.15,
    0.52,
    paint(PAL.rust, { gloss: 0.5 }),
    E + 1.05,
    N.deckY(0.65) + 0.34,
    0.55,
    14
  )
  drum.rotation.x = Math.PI / 2
  geo.torus(M, 0.16, 0.035, paint(PAL.ropeTan), E + 1.05, N.deckY(0.65) + 0.34, 0.55, 6, 18)

  const Tt = N.deckY(0.12)
  addDeckHatch(ctx, M, -3.15, Tt - 0.02, -0.05, 0.62, 0.8, PAL.whiteShade)
  addCrate(ctx, M, -3.95, Tt, -0.62, 0.1, PAL.white, 'fish', rng)
  addCrate(ctx, M, -3.95, Tt + 0.29, -0.62, -0.06, PAL.blueCrate, 'none')
  addFishTub(ctx, M, -3.85, Tt, 0.55, 0.45, rng, '#b9764f')
  addMooringBuoy(ctx, M, -2.85, Tt, 0.9, 0.17, PAL.red)
  geo.rbox(M, 0.28, 0.8, 0.28, 0.05, white, Y - 0.18, G + 0.4, -0.7)
  geo.cyl(M, 0.07, 0.07, 0.4, paint(PAL.iron, { gloss: 0.5 }), Y - 0.18, G + 0.98, -0.7, 10)
}

/**
 * 构建 small（つばめ丸）小型驾驶舱：挡风玻璃、舵轮、甲板设备、栏杆与舷外机
 */
export function buildSmallSuperstructure(
  ctx: HarborBuildContext,
  state: BoatRuntimeState,
  batches: CabinBatches,
  flags: FlagMaker,
  rng: HarborRng
): void {
  const { geo, paint, PAL } = ctx
  const { group: H, H: hull, def, S: style } = state
  const N = hull.deckY(0.45)
  const white = paint(PAL.white, { gloss: 0.6 })
  const steel = paint(PAL.steel, { gloss: 0.8 })
  const G = -1.15

  // ── 小型舱体、腰线、木顶与倾斜挡风玻璃 ────────────────
  geo.rbox(H, 0.55, 0.82, 0.85, 0.07, white, G, N + 0.41, 0)
  geo.box(H, 0.56, 0.09, 0.86, paint(style.stripe, { gloss: 0.5 }), G, N + 0.2, 0)
  geo.rbox(H, 0.42, 0.06, 0.9, 0.02, paint(PAL.woodDark, { gloss: 0.4 }), G - 0.05, N + 0.85, 0)
  batches.glass.add([G + 0.22, N + 1.15, 0], [0, 0, -1], [-0.22, 1, 0], 0.84, 0.52)
  for (const side of [-1, 1])
    geo.bar(
      H,
      [G + 0.22 + 0.06, N + 0.9, side * 0.42],
      [G + 0.22 - 0.06, N + 1.42, side * 0.42],
      0.024,
      steel
    )
  geo.bar(H, [G + 0.16, N + 1.42, -0.42], [G + 0.16, N + 1.42, 0.42], 0.024, steel)

  // ── 舵轮、轴杆、木圈三辐与绿色仪表 ────────────────────
  const wheel = geo.group(H, G - 0.33, N + 0.66, 0.15)
  wheel.userData.dynamic = true
  geo.torus(wheel, 0.17, 0.022, paint(PAL.woodDark, { gloss: 0.6 }), 0, 0, 0, 6, 20).rotation.y =
    Math.PI / 2
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2
    geo.bar(wheel, [0, 0, 0], [0, Math.cos(angle) * 0.17, Math.sin(angle) * 0.17], 0.012, steel, 5)
  }
  state.wheel = wheel
  geo.box(H, 0.02, 0.17, 0.22, paint('#63e0b0', { emissive: 0.8 }), G - 0.285, N + 0.66, -0.22)

  // ── 甲板舱口、鱼桶与舷外机 ───────────────────────────
  addDeckHatch(ctx, H, 0.1, N - 0.02, 0, 0.75, 1, '#e3ecea')
  addDeckHatch(ctx, H, 1.02, hull.deckY(0.65) - 0.03, 0, 0.62, 0.8, '#e3ecea')
  addFishTub(ctx, H, 1.95, hull.deckY(0.78) - 0.02, 0, 0.45, rng, '#3f8f8a')
  addOutboardMotor(ctx, H, hull.x(0, hull.yd(0)) - 0.02, hull.yd(0) - 0.08, 0, 0.95)

  // ── 渔获筐、浮筒、盘缆、锚、撑杆/鱼竿与救生圈 ─────────
  addCrate(ctx, H, -2.15, hull.deckY(0.18), 0.5, 1.45, PAL.blueCrate, 'fish', rng)
  addCrate(ctx, H, -2.2, hull.deckY(0.18), -0.45, 1.65, PAL.yellow, 'none')
  addMooringBuoy(ctx, H, -0.4, N, -0.72, 0.17, PAL.blue)
  addRopeCoil(ctx, H, -2.75, hull.deckY(0.1), 0.02, 0.24, PAL.ropeTan)
  addAnchor(ctx, H, 2.6, hull.deckY(0.88) + 0.02, 0)
  geo.bar(
    H,
    [-1.9, hull.yd(0.2) + 0.06, 0.92],
    [2, hull.yd(0.8) + 0.08, 0.72],
    0.025,
    paint('#c9b469', { gloss: 0.4 })
  )
  geo.torus(
    H,
    0.08,
    0.016,
    paint(PAL.iron, { gloss: 0.6 }),
    2.06,
    hull.yd(0.8) + 0.08,
    0.66,
    5,
    12,
    Math.PI * 1.4
  )

  // ── 小桅杆、橙色风向旗与拉索 ─────────────────────────
  const O = -1.55
  const W = N + 2.35
  geo.cyl(H, 0.035, 0.055, W - N, white, O, (W + N) / 2, -0.35, 10)
  geo.bar(H, [O, W - 0.45, -0.65], [O, W - 0.45, -0.05], 0.022, white)
  addNavLight(ctx, H, O, W, -0.35, '#ffe9a8')
  flags(H, def, O, W - 0.04, -0.35, 0.56, 0.32, PAL.orange)
  geo.bar(
    H,
    [O, W - 0.1, -0.35],
    [hull.x(0.98, hull.yd(0.98)), hull.yd(0.98), 0],
    0.006,
    paint(PAL.ironLight),
    4
  )
  ctx.addPerch(H, O, W - 0.43, -0.58, 'rail')
  addLifebuoy(ctx, H, G + 0.02, N + 0.48, 0.5, 0, 0.23)
  for (const side of [-1, 1]) {
    const railPoint = addRail(ctx, H, hull, 0.7, 0.95, side, 0.36, 3)
    if (side === 1) ctx.addPerch(H, ...railPoint(0.84, 0.39), 'rail')
  }
  const j = 0.03
  ctx.addPerch(
    H,
    hull.x(j, hull.yd(j)) + 0.05,
    hull.yd(j) + 0.04,
    hull.half(j, hull.yd(j)) - 0.3,
    'rail'
  )
}

/**
 * 构建 skiff（こはる）敞篷小艇：木底板、三道座板与龙骨、桨、桨架、舷外机、
 * 浮筒、缆盘、保温箱与停栖点
 */
export function buildSkiffSuperstructure(ctx: HarborBuildContext, state: BoatRuntimeState): void {
  const { geo, paint, PAL } = ctx
  const { group: H, H: hull } = state
  const N = hull.deckY(0.45)
  const wood = paint(PAL.wood, { gloss: 0.4 })
  const darkWood = paint(PAL.woodDark, { gloss: 0.3 })
  // ── 木底板条 ──────────────────────────────────────────
  for (let i = -3; i <= 3; i++)
    geo.box(
      H,
      3.5,
      0.025,
      0.1,
      i % 2 ? wood : paint('#c99d70', { gloss: 0.3 }),
      -0.35,
      N + 0.015,
      i * 0.14
    )

  // ── 三道座板与其下支撑腿 ──────────────────────────────
  for (const u of [0.18, 0.48, 0.73]) {
    const seatY = hull.yd(u) - 0.09
    const halfSeat = hull.half(u, seatY) - 0.05
    const seatX = hull.x(u, seatY)
    geo.rbox(H, 0.34, 0.06, halfSeat * 2, 0.018, wood, seatX, seatY, 0)
    for (const side of [-1, 1])
      geo.box(
        H,
        0.08,
        seatY - hull.deckY(u),
        0.08,
        darkWood,
        seatX,
        (seatY + hull.deckY(u)) / 2,
        side * halfSeat * 0.55
      )
  }

  // ── 两侧肋骨/舷边压条 ────────────────────────────────
  for (const u of [0.1, 0.3, 0.6, 0.85])
    for (const side of [-1, 1]) {
      const deckY = hull.deckY(u)
      geo.bar(
        H,
        [hull.x(u, deckY), deckY, side * (hull.half(u, deckY) - 0.08)],
        [hull.x(u, hull.yd(u)), hull.yd(u) - 0.02, side * (hull.half(u, hull.yd(u)) - 0.11)],
        0.022,
        darkWood,
        5
      )
    }

  // ── 两支木桨 ──────────────────────────────────────────
  addOar(ctx, H, [-1.7, hull.yd(0.2) - 0.02, 0.35], [1.35, hull.yd(0.72) - 0.01, 0.48])
  addOar(ctx, H, [-1.5, hull.yd(0.23) - 0.02, -0.42], [1.5, hull.yd(0.75) - 0.01, -0.3])
  for (const side of [-1, 1]) {
    const y = hull.yd(0.5)
    geo.torus(
      H,
      0.055,
      0.015,
      paint(PAL.brass, { gloss: 1 }),
      hull.x(0.5, y),
      y + 0.07,
      side * (hull.half(0.5, y) - 0.05),
      5,
      12,
      Math.PI * 1.4
    ).rotation.y = Math.PI / 2
  }

  // ── 舷外机、浮筒、盘缆、保温箱与停栖点 ────────────────
  addOutboardMotor(ctx, H, hull.x(0, hull.yd(0)) - 0.02, hull.yd(0) - 0.05, 0, 0.72)
  addMooringBuoy(ctx, H, -1, N, -0.35, 0.15, PAL.pink)
  addRopeCoil(ctx, H, 1.55, hull.deckY(0.77), 0, 0.2, PAL.ropeTan)
  geo.rbox(H, 0.42, 0.2, 0.3, 0.05, paint('#5fa463', { gloss: 0.5 }), 0.55, N + 0.12, -0.45, 0.3)
  geo.rbox(
    H,
    0.44,
    0.045,
    0.32,
    0.018,
    paint(PAL.cream, { gloss: 0.5 }),
    0.55,
    N + 0.245,
    -0.45,
    0.3
  )
  const u = 0.04
  ctx.addPerch(
    H,
    hull.x(u, hull.yd(u)) + 0.05,
    hull.yd(u) + 0.04,
    -(hull.half(u, hull.yd(u)) - 0.2),
    'rail'
  )
}
