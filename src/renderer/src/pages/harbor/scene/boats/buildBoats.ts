/**
 * boats 总装 — 原版 qx(s) 的完整移植
 *
 * 四艘船（angler 汐風丸 / small つばめ丸 / fisher 第三はるか / skiff こはる）：
 * - 船体参数曲面与涂装、贴壳船名/注册号、锈斑
 * - 驾驶室、窗户/滑门玻璃、仪表屏幕、甲板装备、救生圈、渔获筐、鱼桶、舱外机等
 * - 码头系缆桩盘绳、固定缆绳、动态随波动缆绳与碰垫
 * - 布局 h.range 的滴水点、海鸥停栖点、太阳光束与舱内焦散
 * - 每帧随波起伏/横摇/纵摇/偏航、舵轮摇动、雷达旋转、动态缆绳垂度更新
 *
 * 返回的根组 `name='boats'`，不加入 scene；由 HarborBoats 通过 primitive 挂载。
 * 共享材质/几何归 HarborRuntime；本文件直接创建（或经 helper 直接创建）的几何与屏幕材质
 * 登记在 WeakMap 中，由 disposeHarborBoats(root) 统一释放。
 * 船用图集贴图由页面统一 loader 预加载，经 ctx.textures.boatsAtlas 只读借用，不在此创建或释放。
 */
import type { Group, Material, Mesh, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborBoatSpec, HarborPointXZ } from '../data/layout'
import type { HarborDynamicRope } from '../utils/geometry'
import { createHarborBoatResourceTracker, type HarborBoatResourceTracker } from './resources'
import { BOAT_ATLAS } from './textures'
import { addBoatHull, addHullWeathering, buildHullPanelGeometry, createBoatHull } from './hull'
import { createBoatScreenMaterial } from './materials'
import {
  addCleat,
  addFairlead,
  addFender,
  createQuadBatch,
  type HarborQuadBatch
} from './deckFittings'
import { createBoatFlagMaker } from './flags'
import {
  buildAnglerSuperstructure,
  buildFisherSuperstructure,
  buildSkiffSuperstructure,
  buildSmallSuperstructure
} from './superstructure'
import type { BoatCleats, BoatRuntimeState, BoatStyleConfig } from './types'

/** 根组 → 自有资源表（WeakMap 不阻止根组被回收） */
const boatResources = new WeakMap<Group, HarborBoatResourceTracker>()

/**
 * 释放一次船只构建中直接创建的几何/材质。
 * 不释放 ctx.mats / ctx.geo 的共享资源（由 HarborRuntime 统一释放）。可重复调用。
 *
 * @param root buildHarborBoats 返回的根组
 */
export function disposeHarborBoats(root: Group): void {
  const tracker = boatResources.get(root)
  if (!tracker) return
  tracker.dispose()
  boatResources.delete(root)
}

/** 动态缆绳记录（原版 P 的元素） */
interface MooringRopeState {
  rope: HarborDynamicRope
  boat: BoatRuntimeState
  /** 岸边系缆桩上的固定端点（世界坐标） */
  edge: Vector3
  /** 船上系缆桩局部坐标 */
  local: Vector3
  /** 静止时船上端点与岸边固定点的距离（世界坐标） */
  rest: number
  /** 波动相位 */
  ph: number
  /** 每帧计算出的船上端点世界坐标（复用） */
  end: Vector3
}

/**
 * 构建全部四艘船与系泊缆绳
 *
 * @param ctx 港景构建上下文（共享材质/几何由运行时释放）
 * @returns 名为 boats 的根 Group（不加入 scene）
 */
export function buildHarborBoats(ctx: HarborBuildContext): Group {
  const root = ctx.geo.group(null)
  root.name = 'boats'
  root.userData.batchRoot = true
  const tracker = createHarborBoatResourceTracker()
  boatResources.set(root, tracker)
  try {
    populateBoats(ctx, root, tracker)
  } catch (error) {
    disposeHarborBoats(root)
    throw error
  }
  return root
}

/**
 * 填充一只船根组：图集/材质/船型表 → 四船循环 → 码头顶绳与动态缆绳 → 注册每帧更新
 */
function populateBoats(
  ctx: HarborBuildContext,
  root: Group,
  tracker: HarborBoatResourceTracker
): void {
  const { THREE: t, geo: e, paint: n, mats: i, L: o, PAL: a, U: l } = ctx
  const c = root
  const h = e.rng(77)
  // 图集直接沿用页面 loader 预加载的 1024² PNG（原 CanvasTexture 的绘制回调未消耗共享 RNG，
  // 删除绘制不影响随机序列）；纹理所有权归页面 loader，材质仅引用其 map，不 dispose 纹理。
  const u = ctx.textures.boatsAtlas

  // ── 船体/贴花材质：预加载图集纹理、旗面风摆修补、屏幕 ShaderMaterial 与玻璃 ──
  // 贴花批：alphaTest 0.5、emissive 0.16、gloss 0.25；船旗：emissive 0.2 + boatFlagTex 修补
  const f = i.textured(u, { alphaTest: 0.5, emissive: 0.16, gloss: 0.25 })
  const m = i.textured(u, { emissive: 0.2 })
  i.patchToon(m, {
    key: 'boatFlagTex',
    vertexPars: 'attribute float aSway;',
    vertex: `{
      float ph = uTime * 4.2 - position.x * 4.5;
      transformed.z += (sin(ph) * 0.11 + sin(ph * 1.9 + 1.0) * 0.04) * aSway;
      transformed.y += sin(ph * 0.8) * 0.045 * aSway - 0.12 * aSway * aSway;
    }`
  })
  const p = tracker.trackMaterial(createBoatScreenMaterial(ctx))
  const y = i.glass({ tint: '#c4f1ea', opacity: 0.07, streak: 0.5 })
  const wind = l.uWind.value
  const windAngle = Math.atan2(-wind.y, wind.x)
  const flags = createBoatFlagMaker(ctx, tracker, m, windAngle)

  // ── 四艘船的涂装 / 波浪参数表（原版 S） ────────────────
  const styles: Record<HarborBoatSpec['id'], BoatStyleConfig> = {
    angler: {
      free: 0.82,
      bowRise: 0.66,
      draft: 0.64,
      bulwark: 0.28,
      side: a.white,
      stripe: a.hullBlue,
      boot: a.hullBlue,
      bottom: '#8e3f36',
      deck: '#a9c9c4',
      name: 'name_angler',
      num: 'num_angler',
      wallSide: -1,
      clear: 0.07,
      range: 0.13,
      rope: a.rope,
      phase: 0.4,
      freq: 0.52
    },
    small: {
      free: 0.66,
      bowRise: 0.5,
      draft: 0.52,
      bulwark: 0.3,
      side: a.white,
      stripe: a.hullTeal,
      boot: a.hullTeal,
      bottom: '#24435c',
      deck: '#9fb9bc',
      name: 'name_small',
      num: 'num_small',
      wallSide: -1,
      clear: 0.06,
      range: 0.12,
      rope: a.ropeTan,
      phase: 2.1,
      freq: 0.63
    },
    fisher: {
      free: 0.8,
      bowRise: 0.64,
      draft: 0.62,
      bulwark: 0.3,
      side: a.white,
      stripe: a.hullRed,
      boot: '#2f6f8f',
      bottom: '#1f4a63',
      deck: '#c9b89a',
      name: 'name_fisher',
      num: 'num_fisher',
      wallSide: 1,
      clear: 0.1,
      range: 0.14,
      rope: a.rope,
      phase: 4,
      freq: 0.46
    },
    skiff: {
      free: 0.56,
      bowRise: 0.3,
      draft: 0.4,
      bulwark: 0.3,
      side: '#eef3ec',
      stripe: a.hullBlue,
      boot: a.white,
      bottom: '#a9473d',
      deck: a.woodLight,
      name: 'name_skiff',
      num: null,
      wallSide: -1,
      clear: -0.14,
      range: 0.1,
      rope: a.ropeTan,
      phase: 1.3,
      freq: 0.74
    }
  }

  // ── 逐船构建：船体 → 舷侧护舷/缆绳 → 驾驶舱/甲板设备 → 贴花/屏幕 → 滴水点 ──
  const boats: BoatRuntimeState[] = []
  for (const def of o.BOATS) {
    const style = styles[def.id]
    const group = e.group(c, def.x, 0, def.z, def.ry)
    group.userData.dynamic = true
    group.name = 'boat_' + def.id
    const hull = createBoatHull({
      len: def.len,
      beam: def.beam,
      free: style.free,
      bowRise: style.bowRise,
      draft: style.draft,
      bulwark: style.bulwark
    })
    addBoatHull(ctx, tracker, group, hull, {
      bottom: style.bottom,
      boot: style.boot,
      side: style.side,
      stripe: style.stripe,
      deck: style.deck,
      inner: '#dfe9e7',
      cap: def.type === 'skiff' ? a.wood : '#8fa9ad',
      rub: a.rubber
    })
    addHullWeathering(
      ctx,
      tracker,
      group,
      hull,
      h,
      ['#c9a583', '#b97c56', '#aab7ae', '#b9c2bb'],
      def.type === 'skiff' ? 8 : 16
    )

    const batches = {
      glass: createQuadBatch(t),
      decal: createQuadBatch(t),
      screen: createQuadBatch(t)
    }
    const panelSpan = def.len * 0.043
    // ── 船名/注册号贴壳面板（两舷各一套） ────────────────
    for (const side of [1, -1]) {
      const yBase = hull.yd(0.68) - 0.31
      batches.decal.addGeometry(
        tracker.trackGeometry(
          buildHullPanelGeometry(
            ctx,
            hull,
            0.56,
            0.79,
            yBase - panelSpan,
            yBase,
            side,
            BOAT_ATLAS[style.name]
          )
        )
      )
      const numY = Math.min(0.22, hull.yd(0.15) - 0.54)
      if (style.num)
        batches.decal.addGeometry(
          tracker.trackGeometry(
            buildHullPanelGeometry(
              ctx,
              hull,
              0.07,
              0.22,
              numY,
              numY + 0.22,
              side,
              BOAT_ATLAS[style.num]
            )
          )
        )
    }

    // ── 舷侧护舷：小艇全部用圆柱碰垫；其他船按靠泊侧轮胎+碰垫组合 ──
    for (const side of [1, -1]) {
      if (def.type === 'skiff') {
        for (const uPos of [0.24, 0.58])
          addFender(
            ctx,
            group,
            hull,
            uPos,
            side,
            0.09,
            0.26,
            side === style.wallSide ? a.white : a.orange
          )
      } else {
        const positions = side === style.wallSide ? [0.2, 0.46, 0.68] : [0.33, 0.5]
        positions.forEach((uPos, index) => {
          if (side !== style.wallSide && index === 1)
            addFender(ctx, group, hull, uPos, side, 0.12, 0.36)
          else addFairlead(ctx, group, hull, uPos, side, 0.27, 0.11)
        })
      }
    }

    // ── 首尾甲板系缆桩（两只）并记录缆绳挂点 ────────────────
    const cleats: Partial<BoatCleats> = {}
    for (const [key, uPos] of [
      ['bow', 0.86],
      ['stern', 0.05]
    ] as const) {
      const y = hull.yd(uPos)
      const zNear = style.wallSide * (hull.half(uPos, y) - 0.12)
      const x = hull.x(uPos, y)
      addCleat(ctx, group, x, y - 0.02, zNear)
      addCleat(ctx, group, x, y - 0.02, -zNear)
      cleats[key] = new t.Vector3(x, y + 0.13, zNear)
    }

    const state: BoatRuntimeState = {
      def,
      S: style,
      H: hull,
      group,
      cleats: cleats as BoatCleats,
      wheel: null,
      rotor: null,
      fwd: new t.Vector2(),
      stb: new t.Vector2(),
      wall: new t.Vector2()
    }

    // ── 按船型构建上层建筑；所有字面顺序与原版分派一致 ─────
    switch (def.id) {
      case 'angler':
        buildAnglerSuperstructure(ctx, state, batches, flags, h)
        break
      case 'fisher':
        buildFisherSuperstructure(ctx, state, batches, flags, h, tracker)
        break
      case 'small':
        buildSmallSuperstructure(ctx, state, batches, flags, h)
        break
      case 'skiff':
        buildSkiffSuperstructure(ctx, state)
        break
    }

    // ── 合并批：贴花(不投影/不合批)、屏幕(不投影/不合批)、玻璃(不参与反射/顺序 8) ──
    const addBatchMesh = (
      batch: HarborQuadBatch,
      material: Material,
      noReflect = false
    ): Mesh | null => {
      if (!batch.count) return null
      const geometry = tracker.trackGeometry(batch.build())
      const mesh = e.mesh(group, geometry, material)
      mesh.castShadow = false
      mesh.userData.noMerge = true
      if (noReflect) mesh.layers.set(ctx.LAYER_NOREFLECT)
      return mesh
    }
    addBatchMesh(batches.decal, f)
    addBatchMesh(batches.screen, p)
    const glassMesh = addBatchMesh(batches.glass, y, true)
    if (glassMesh) glassMesh.renderOrder = 8

    // ── 舷墙排水孔/护舷滴水点（原版五处） ────────────────
    for (const [uPos, side] of [
      [0.12, 1],
      [0.4, -1],
      [0.55, 1],
      [0.78, -1],
      [0.02, 1]
    ] as const) {
      const dripY = hull.yd(uPos) - 0.3
      ctx.addDrip(
        group,
        hull.x(uPos, dripY),
        dripY,
        side * (hull.half(uPos, dripY) + 0.06),
        h.range(2.2, 4.5)
      )
    }
    ctx.boats.push({ group, def })
    boats.push(state)
  }

  // ── 码头系缆：每个系缆桩的盘绳 ──────────────────────────
  const ropeC = 0.047
  const quayY = o.QUAY_Y
  /** 岸上系缆桩上盘放的一圈弹簧状缆绳（原版 C） */
  function addBollardCoil(point: HarborPointXZ, color: string): void {
    const points: Array<[number, number, number]> = []
    const radius = o.BOLLARD_R + ropeC
    for (let k = 0; k <= 56; k++) {
      const f = k / 56
      const angle = f * 2.7 * Math.PI * 2
      points.push([
        point.x + Math.cos(angle) * radius,
        quayY + 0.34 + f * 0.24,
        point.z + Math.sin(angle) * radius
      ])
    }
    e.tube(c, points, ropeC, n(color, { gloss: 0.12 }), 90, 6)
  }
  /** 检视某只系缆桩是否位于左侧码头（x < -12） */
  const isLeftQuay = (point: HarborPointXZ): boolean => point.x < -12
  const bollardColors: Record<number, string> = {}
  for (const boat of boats)
    boat.def.bollards.forEach((bollardIndex) => {
      bollardColors[bollardIndex] = boat.S.rope
    })
  o.BOLLARDS.forEach((point, index) =>
    addBollardCoil(point, bollardColors[index] || (index % 2 ? a.rope : a.ropeTan))
  )

  // ── 岸上固定缆绳（五根系在缆桩上的缆，带一段下垂到水面的乘浪/受力余量） ──
  for (const [index, offset] of [
    [0, -0.7],
    [3, 0.1],
    [5, -0.55],
    [7, 0.85],
    [8, 0.3]
  ] as const) {
    const point = o.BOLLARDS[index]
    const color = bollardColors[index] || (index % 2 ? a.rope : a.ropeTan)
    const left = isLeftQuay(point)
    const route = (dx: number, y: number, dz: number): [number, number, number] =>
      left ? [-12 + dx, y, point.z + dz] : [point.x + dz, y, 10 - dx]
    const start: [number, number, number] = left
      ? [point.x + 0.26, quayY + 0.42, point.z + offset * 0.15]
      : [point.x + offset * 0.15, quayY + 0.42, point.z - 0.26]
    e.tube(
      c,
      [
        start,
        route(-0.25, quayY + 0.29, offset * 0.8),
        route(0.07, quayY + 0.2, offset),
        route(0.09, 1.4, offset * 1.05),
        route(0.11, 0.5, offset * 1.1)
      ],
      ropeC,
      n(color, { gloss: 0.15 }),
      30,
      6
    )
    e.tube(
      c,
      [
        route(0.11, 0.5, offset * 1.1),
        route(0.14, -0.15, offset * 1.12),
        route(0.3, -0.75, offset * 1.3),
        route(0.42, -1.15, offset * 1.6)
      ],
      ropeC * 1.05,
      n('#7d4a34', { gloss: 0.6 }),
      18,
      6
    )
  }

  // ── 每艘船的缆绳：岸上固定端 → 船上首尾系缆桩，以及 skiff 的两根登岸缆 ──
  const ropes: MooringRopeState[] = []
  for (const boat of boats) {
    const { def, S: style, group } = boat
    group.updateMatrixWorld(true)
    const ropeMat = n(style.rope, { gloss: 0.15 })
    /** 创建并登记一根从船上系缆桩到 Y 的动态缆绳 */
    const addRope = (edge: Vector3, cleatKey: 'bow' | 'stern'): void => {
      const local = boat.cleats[cleatKey]
      const rope = e.dynamicRope(c, ropeC, ropeMat, 22, 6)
      const rest = local.clone().applyMatrix4(group.matrixWorld).distanceTo(edge)
      ropes.push({
        rope,
        boat,
        edge,
        local,
        rest,
        ph: ropes.length * 1.7,
        end: new t.Vector3()
      })
    }
    for (const bollardIndex of def.bollards) {
      const point = o.BOLLARDS[bollardIndex]
      const cleatKey: 'bow' | 'stern' =
        group.worldToLocal(new t.Vector3(point.x, 0, point.z)).x > 0 ? 'bow' : 'stern'
      const cleatWorld = boat.cleats[cleatKey].clone().applyMatrix4(group.matrixWorld)
      let anchorPoint: Vector3
      if (isLeftQuay(point)) {
        const tParam = t.MathUtils.clamp((-12 - point.x) / (cleatWorld.x - point.x), 0, 1)
        anchorPoint = new t.Vector3(
          -11.97,
          quayY + 0.29,
          point.z + (cleatWorld.z - point.z) * tParam
        )
      } else {
        const tParam = t.MathUtils.clamp((point.z - 10) / (point.z - cleatWorld.z), 0, 1)
        anchorPoint = new t.Vector3(point.x + (cleatWorld.x - point.x) * tParam, quayY + 0.29, 9.97)
      }
      // 缆绳从桩顶绕出，沿导缆方向到水面锚点；中段微垂
      const dir = new t.Vector3(anchorPoint.x - point.x, 0, anchorPoint.z - point.z).normalize()
      const socket = new t.Vector3(point.x + dir.x * 0.27, quayY + 0.45, point.z + dir.z * 0.27)
      const sagPoint = socket.clone().lerp(anchorPoint, 0.55)
      sagPoint.y = quayY + 0.33
      e.tube(c, [socket, sagPoint, anchorPoint], ropeC, ropeMat, 14, 6)
      e.sphere(c, ropeC, ropeMat, anchorPoint.x, anchorPoint.y, anchorPoint.z, 8)
      addRope(anchorPoint, cleatKey)
    }
    if (def.type === 'skiff')
      for (const landingX of [2.3, 6.9]) {
        const top = new t.Vector3(landingX, o.LANDING.y + 0.17, o.LANDING.z0 + 0.42)
        const bottom = new t.Vector3(landingX, o.LANDING.y + 0.07, o.LANDING.z0 - 0.02)
        e.tube(
          c,
          [top, [landingX, o.LANDING.y + 0.05, o.LANDING.z0 + 0.2], bottom],
          ropeC * 0.8,
          ropeMat,
          10,
          6
        )
        const localHit = group.worldToLocal(new t.Vector3(landingX, 0, bottom.z))
        addRope(bottom, localHit.x > 0 ? 'bow' : 'stern')
      }
  }

  // ── 每船局部方向基（前向 -Z 在船体旋转后换算到 XZ；旋转序为 YZX） ──
  for (const boat of boats) {
    const { def, S: style } = boat
    const cos = Math.cos(def.ry)
    const sin = Math.sin(def.ry)
    boat.fwd = new t.Vector2(cos, -sin)
    boat.stb = new t.Vector2(sin, cos)
    boat.group.rotation.order = 'YZX'
    boat.wall = boat.stb.clone().multiplyScalar(style.wallSide)
  }

  // ── 每帧更新（原版 s.onUpdate）：四船随波摇动 + 舵轮/雷达 + 全部动态缆绳 ──
  ctx.onUpdate((time) => {
    for (const boat of boats) {
      const { def, S: style, group, fwd, stb, wall } = boat
      const driftPhase = Math.abs(Math.sin(time * style.freq + style.phase))
      const drift = style.clear - style.range * Math.pow(driftPhase, 0.85)
      const surge = 0.06 * Math.sin(time * 0.23 + style.phase * 2)
      const px = def.x + wall.x * drift + fwd.x * surge
      const pz = def.z + wall.y * drift + fwd.y * surge
      const bowArm = def.len * 0.38
      const beamArm = def.beam * 0.42
      const bowWave = ctx.waveHeight(px + fwd.x * bowArm, pz + fwd.y * bowArm, time)
      const sternWave = ctx.waveHeight(px - fwd.x * bowArm, pz - fwd.y * bowArm, time)
      const starboardWave = ctx.waveHeight(px + stb.x * beamArm, pz + stb.y * beamArm, time)
      const portWave = ctx.waveHeight(px - stb.x * beamArm, pz - stb.y * beamArm, time)
      group.position.set(
        px,
        (bowWave + sternWave + starboardWave + portWave) * 0.3 +
          0.035 * Math.sin(time * 1.3 + style.phase),
        pz
      )
      group.rotation.x =
        -Math.atan2(starboardWave - portWave, beamArm * 2) * 0.7 +
        0.034 * Math.sin(time * 1.05 + style.phase)
      group.rotation.y = def.ry + 0.003 * Math.sin(time * 0.31 + style.phase)
      group.rotation.z =
        Math.atan2(bowWave - sternWave, bowArm * 2) * 1.2 +
        0.012 * Math.sin(time * 0.8 + style.phase * 3)
      group.updateMatrixWorld(true)
      if (boat.wheel)
        boat.wheel.rotation.x =
          0.22 * Math.sin(time * 0.37 + style.phase) + 0.05 * Math.sin(time * 1.6 + style.phase)
      if (boat.rotor) boat.rotor.rotation.y = time * 2.3
    }
    for (const entry of ropes) {
      entry.end.copy(entry.local).applyMatrix4(entry.boat.group.matrixWorld)
      const distance = entry.end.distanceTo(entry.edge)
      const sag = t.MathUtils.clamp(
        0.13 + (entry.rest - distance) * 2.6 + 0.045 * Math.sin(time * 0.85 + entry.ph),
        0.012,
        0.42
      )
      entry.rope.set(entry.edge, entry.end, sag)
    }
  })
}
