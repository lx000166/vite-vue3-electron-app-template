/**
 * 港景建筑通用零件库 — 原版 sx(s) 的移植
 *
 * 提供渔协仓库、候室与室内陈设共用的程序化零件：
 * - span / panels：按包围区间生成方盒与带洞口的墙板分段
 * - glassBatch：把多块玻璃面合并为一个不参与反射的网格
 * - sign / rust / fish / ice / styro / crate / stack / blob
 * - 原版全部 CanvasTexture 绘制回调（锈渍底纹）与字体常量
 *
 * 资源归属：
 * - paint / textured 材质由 ctx.mats 统一持有，本模块不释放
 * - box/rbox/cyl 等缓存几何由 ctx.geo 持有
 * - 本模块直接 new 的几何（招牌平面、锈渍平面、玻璃合并几何、鱼群几何、
 *   冰块多面体、blob 形片）登记到自己的归属集，随零件库 dispose 释放
 * - ctx.fx 生成的每实例 Shader/Sprite 材质与几何也登记到归属集
 */
import {
  BufferGeometry,
  ConeGeometry,
  Euler,
  IcosahedronGeometry,
  Matrix4,
  Mesh,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector2,
  Vector3,
  type ColorRepresentation,
  type Group,
  type Material,
  type Texture
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborRng } from '../utils/geometry'
import type { HarborTexturedOptions } from '../materials/toon'

/** 港景常用无衬线字体（原版 geo.FONT） */
export const HARBOR_FONT = '"Yu Gothic", "Meiryo", "Microsoft YaHei", "MS Gothic", sans-serif'

/** 港景招牌衬线字体（原版 geo.FONT_SERIF） */
export const HARBOR_FONT_SERIF = '"Yu Mincho", "MS Mincho", "SimSun", serif'

/** 墙板洞口/障碍矩形（前两项沿主分割轴，后两项沿另一轴） */
export type BuildingObstacle = readonly number[]

/** panels 的分段回调：第一轴区间 [start,end] 与第二轴区间 [low,high] */
export type BuildingPanelCallback = (start: number, end: number, low: number, high: number) => void

/** 玻璃合并批次（原版 glassBatch） */
export interface BuildingGlassBatch {
  /** 加入一块玻璃面：宽、高、位置与 X/Y 旋转（欧拉序 YXZ，Z=0） */
  add(
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    rotX?: number,
    rotY?: number
  ): void
  /** 合并全部玻璃面并挂到 parent；没有玻璃面时返回 null */
  build(parent: Object3D, material: Material): Mesh | null
}

/** 建筑模块运行期用到的一组零件工厂及资源归属 */
export interface BuildingParts {
  /** 按包围区间生成方盒（原版 span / r） */
  span(
    parent: Object3D,
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    z0: number,
    z1: number,
    material: Material
  ): Mesh
  /** 按洞口把墙面沿区间分段（原版 panels / o） */
  panels(
    start: number,
    end: number,
    low: number,
    high: number,
    obstacles: readonly BuildingObstacle[],
    emit: BuildingPanelCallback
  ): void
  /** 创建玻璃合并批次 */
  glassBatch(): BuildingGlassBatch
  /** 平面招牌：PlaneGeometry 贴图挂到 parent（原版 sign / l） */
  sign(
    parent: Object3D,
    texture: Texture,
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    options?: HarborTexturedOptions
  ): Mesh
  /** 锈渍透明贴片（原版 rust / u，不参与反射） */
  rust(
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    rotY?: number
  ): Mesh
  /** 小鱼（原版 fish / w） */
  fish(
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    rotY: number,
    scale?: number,
    red?: boolean
  ): Group
  /** 碎冰（原版 ice / D），默认尺寸 0.07 */
  ice(parent: Object3D, x: number, y: number, z: number, size?: number): Mesh
  /** 泡沫箱（原版 styro / R）：lid 带盖完整箱、fish/ice 开口箱、empty 空框 */
  styro(
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    kind?: 'lid' | 'fish' | 'ice' | 'empty'
  ): Group
  /** 蓝色镂空塑料筐（原版 crate / P） */
  crate(
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    rotY?: number,
    material?: Material | null,
    open?: boolean
  ): Group
  /** 沿 +y 叠放一串箱筐（原版 stack / B），返回叠放后的顶部高度 */
  stack(
    parent: Object3D,
    x: number,
    floorY: number,
    z: number,
    rotY: number,
    sequence: string
  ): number
  /** 平铺在表面上的椭圆污渍/水洼片（原版 blob / A），返回网格 */
  blob(
    parent: Object3D,
    material: Material,
    x: number,
    y: number,
    z: number,
    radiusX: number,
    radiusZ: number,
    seed: number
  ): Mesh
  /** 主随机序列（种子 4127，仓库与候船室共用同一实例） */
  rand: HarborRng
  /** 直接 new 的几何登记（卸载时释放） */
  ownGeometry<T extends BufferGeometry>(geometry: T): T
  /** 直接 new 的材质登记（卸载时释放） */
  ownMaterial<T extends Material>(material: T): T
  /** 创建一束斜射光并登记它的几何与材质 */
  lightShaft(
    parent: Object3D,
    from: readonly [number, number, number],
    to: readonly [number, number, number],
    radiusFrom: number,
    radiusTo: number,
    options?: { strength?: number; squash?: number }
  ): void
  /** 创建水面焦散投影并登记它的几何与材质 */
  caustics(
    parent: Object3D,
    width: number,
    height: number,
    x: number,
    y: number,
    z: number,
    options?: { strength?: number; scale?: number }
  ): void
  /** 创建柔和金色光晕并登记它的 Sprite 材质 */
  glow(
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    color: string,
    scale: number,
    opacity: number
  ): void
  /** 释放本零件库登记的全部几何与材质 */
  dispose(): void
}

/** 创建建筑零件库及其资源归属表 */
export function createBuildingParts(ctx: HarborBuildContext): BuildingParts {
  const { geo, paint, mats } = ctx
  const rand = geo.rng(4127)
  const ownedGeometries = new Set<BufferGeometry>()
  const ownedMaterials = new Set<Material>()

  /** 登记直接创建的几何 */
  function ownGeometry<T extends BufferGeometry>(geometry: T): T {
    ownedGeometries.add(geometry)
    return geometry
  }

  /** 登记直接创建的材质 */
  function ownMaterial<T extends Material>(material: T): T {
    ownedMaterials.add(material)
    return material
  }

  // ── 基本布局工具 ──────────────────────────────

  /** 由两轴端点生成方盒（原版 r；尺寸保留 4 位小数） */
  const span: BuildingParts['span'] = (parent, x0, x1, y0, y1, z0, z1, material) =>
    geo.box(
      parent,
      +(x1 - x0).toFixed(4),
      +(y1 - y0).toFixed(4),
      +(z1 - z0).toFixed(4),
      material,
      (x0 + x1) / 2,
      (y0 + y1) / 2,
      (z0 + z1) / 2
    )

  /** 沿第一轴按第二轴洞口边界切分，并在每个区间回调输出未被遮挡的区段 */
  const panels: BuildingParts['panels'] = (start, end, low, high, obstacles, emit) => {
    const cuts: number[] = [low, high]
    for (const obstacle of obstacles) cuts.push(obstacle[2], obstacle[3])
    const bounds = [...new Set(cuts.filter((value) => value >= low && value <= high))].sort(
      (a, b) => a - b
    )
    for (let index = 0; index < bounds.length - 1; index++) {
      const a = bounds[index]
      const b = bounds[index + 1]
      const middle = (a + b) / 2
      const covering = obstacles
        .filter((obstacle) => obstacle[2] < middle && obstacle[3] > middle)
        .sort((left, right) => left[0] - right[0])
      let cursor = start
      for (const obstacle of covering) {
        if (obstacle[0] - cursor > 0.001) emit(cursor, obstacle[0], a, b)
        cursor = Math.max(cursor, obstacle[1])
      }
      if (end - cursor > 0.001) emit(cursor, end, a, b)
    }
  }

  // ── 玻璃合并批次 ──────────────────────────────

  /** 创建玻璃合并批次（原版 a） */
  function glassBatch(): BuildingGlassBatch {
    const collected: BufferGeometry[] = []
    const matrix = new Matrix4()
    const quaternion = new Quaternion()
    const euler = new Euler()
    const position = new Vector3()
    const scale = new Vector3(1, 1, 1)
    return {
      add(width, height, x, y, z, rotX = 0, rotY = 0) {
        const plane = ownGeometry(new PlaneGeometry(width, height))
        position.set(x, y, z)
        quaternion.setFromEuler(euler.set(rotX, rotY, 0, 'YXZ'))
        matrix.compose(position, quaternion, scale)
        collected.push(plane.applyMatrix4(matrix))
      },
      build(parent, material) {
        if (!collected.length) return null
        const merged = ownGeometry(mergeGeometries(collected))
        const glass = geo.mesh(parent, merged, material)
        glass.layers.set(ctx.LAYER_NOREFLECT)
        glass.renderOrder = 8
        glass.userData.noMerge = true
        return glass
      }
    }
  }

  // ── 带贴图平面：招牌与锈渍 ──────────────────────

  /** 招牌平面（原版 l）：朝向 rotY，平面不投影 */
  const sign: BuildingParts['sign'] = (
    parent,
    texture,
    width,
    height,
    x,
    y,
    z,
    rotY = 0,
    options = {}
  ) => {
    const panel = geo.mesh(
      parent,
      ownGeometry(new PlaneGeometry(width, height)),
      mats.textured(texture, options),
      x,
      y,
      z
    )
    panel.rotation.y = rotY
    panel.castShadow = false
    return panel
  }

  /** 锈渍透明贴图（原版 c）：128×256 向下流淌的锈水与斑点 */
  const rustTexture = geo.canvasTexture(128, 256, (surface, width, height) => {
    const streakRand = geo.rng(77)
    for (let index = 0; index < 26; index++) {
      const x = 14 + streakRand() * (width - 28)
      const length = 40 + streakRand() * (height - 60)
      const thickness = 1.5 + streakRand() * 6
      const gradient = surface.createLinearGradient(0, 4, 0, length)
      gradient.addColorStop(0, 'rgba(150,80,48,0.85)')
      gradient.addColorStop(1, 'rgba(181,104,60,0)')
      surface.fillStyle = gradient
      surface.fillRect(x, 4 + streakRand() * 10, thickness, length)
    }
    surface.fillStyle = 'rgba(134,72,47,0.8)'
    for (let index = 0; index < 40; index++) {
      surface.beginPath()
      surface.arc(
        width / 2 + (streakRand() - 0.5) * width * 0.7,
        6 + streakRand() * 20,
        1 + streakRand() * 4,
        0,
        7
      )
      surface.fill()
    }
  })

  /** 锈渍材质（共享材质库持有） */
  const rustMaterial = mats.textured(rustTexture, { transparent: true, emissive: 0.05 })

  /** 锈渍贴片（原版 u）：不投影、不参与反射 */
  const rust: BuildingParts['rust'] = (parent, x, y, z, width, height, rotY = 0) => {
    const decal = geo.mesh(
      parent,
      ownGeometry(new PlaneGeometry(width, height)),
      rustMaterial,
      x,
      y,
      z
    )
    decal.rotation.y = rotY
    decal.castShadow = false
    decal.layers.set(ctx.LAYER_NOREFLECT)
    return decal
  }

  // ── 鱼、冰、箱筐 ──────────────────────────────

  /** 鱼身球体（直接 new，跨全部鱼共用） */
  const fishBodyGeometry = ownGeometry(new SphereGeometry(1, 10, 6))
  /** 鱼尾四棱锥（直接 new，跨全部鱼共用） */
  const fishTailGeometry = ownGeometry(new ConeGeometry(1, 1, 4))
  /** 碎冰二十面体（直接 new，跨全部冰块共用） */
  const iceGeometry = ownGeometry(new IcosahedronGeometry(1, 0))

  const fishBody = paint('#b9cdd8', { gloss: 0.9, emissive: 0.22 })
  const fishShade = paint('#5d86a0', { gloss: 0.7, emissive: 0.2 })
  const fishRed = paint('#e4766a', { gloss: 0.8, emissive: 0.22 })
  const fishEye = paint('#26333c', { emissive: 0.1 })
  const iceMaterial = paint('#eafcff', { gloss: 1, emissive: 0.38 })

  /** 小鱼（原版 w）：椭圆鱼身 + 背鳍 + 四棱锥尾 + 眼点 */
  const fish: BuildingParts['fish'] = (parent, x, y, z, rotY, scale = 1, red = false) => {
    const unit = geo.group(parent, x, y, z, rotY)
    geo
      .mesh(unit, fishBodyGeometry, red ? fishRed : fishBody)
      .scale.set(0.19 * scale, 0.05 * scale, 0.07 * scale)
    geo
      .mesh(
        unit,
        fishBodyGeometry,
        red ? fishRed : fishShade,
        -0.01 * scale,
        0.022 * scale,
        -0.012 * scale
      )
      .scale.set(0.16 * scale, 0.035 * scale, 0.045 * scale)
    const tail = geo.mesh(unit, fishTailGeometry, red ? fishRed : fishShade, -0.22 * scale, 0, 0)
    tail.rotation.z = -Math.PI / 2
    tail.scale.set(0.07 * scale, 0.09 * scale, 0.015 * scale)
    geo.sphere(unit, 0.013, fishEye, 0.13 * scale, 0.045 * scale, 0.025 * scale, 6)
    return unit
  }

  /** 碎冰（原版 D）：随机压扁旋转的多面体，不投影 */
  const ice: BuildingParts['ice'] = (parent, x, y, z, size = 0.07) => {
    const chunk = geo.mesh(parent, iceGeometry, iceMaterial, x, y, z)
    chunk.scale.set(
      size * rand.range(0.7, 1.4),
      size * rand.range(0.5, 0.9),
      size * rand.range(0.7, 1.3)
    )
    chunk.rotation.set(rand() * 3, rand() * 3, rand() * 3)
    chunk.castShadow = false
    return chunk
  }

  const foamWhite = paint('#f4f7f2', { gloss: 0.5, emissive: 0.18 })
  const foamShade = paint('#dbe7e5', { gloss: 0.5, emissive: 0.18 })
  const foamBlue = paint('#5f9fc4', { emissive: 0.18 })

  /** 泡沫箱（原版 R）：六面板围合，按 kind 加泡沫盖或装鱼/冰 */
  const styro: BuildingParts['styro'] = (parent, x, y, z, rotY = 0, kind = 'lid') => {
    const box = geo.group(parent, x, y, z, rotY)
    const width = 0.98
    const height = 0.38
    const depth = 0.64
    const wall = 0.06
    span(box, -width / 2, width / 2, 0, wall, -depth / 2, depth / 2, foamWhite)
    span(box, -width / 2, width / 2, wall, height, -depth / 2, -depth / 2 + wall, foamWhite)
    span(box, -width / 2, width / 2, wall, height, depth / 2 - wall, depth / 2, foamWhite)
    span(
      box,
      -width / 2,
      -width / 2 + wall,
      wall,
      height,
      -depth / 2 + wall,
      depth / 2 - wall,
      foamWhite
    )
    span(
      box,
      width / 2 - wall,
      width / 2,
      wall,
      height,
      -depth / 2 + wall,
      depth / 2 - wall,
      foamWhite
    )
    if (kind === 'lid') {
      geo.rbox(box, width + 0.04, 0.07, depth + 0.04, 0.02, foamShade, 0, height + 0.035, 0)
      span(
        box,
        -0.07,
        0.07,
        height + 0.07,
        height + 0.076,
        -depth / 2 - 0.02,
        depth / 2 + 0.02,
        foamBlue
      )
    } else if (kind !== 'empty') {
      span(
        box,
        -width / 2 + wall,
        width / 2 - wall,
        wall,
        height - 0.14,
        -depth / 2 + wall,
        depth / 2 - wall,
        paint('#cfeef2', { emissive: 0.25 })
      )
      for (let index = 0; index < (kind === 'ice' ? 34 : 14); index++) {
        ice(
          box,
          rand.range(-0.39, 0.39),
          height - 0.12 + rand() * 0.05,
          rand.range(-0.22, 0.22),
          0.065
        )
      }
      if (kind === 'fish') {
        const allRed = rand() < 0.28
        for (let index = 0; index < 4; index++) {
          fish(
            box,
            rand.range(-0.07, 0.07),
            height - 0.03,
            -0.18 + index * 0.12,
            (index % 2 ? Math.PI : 0) + rand.range(-0.15, 0.15),
            1.45,
            allRed
          )
        }
      }
    }
    return box
  }

  /** 塑料筐三种蓝色（原版 T） */
  const crateColors = [
    paint(ctx.PAL.blueCrate, { gloss: 0.5, emissive: 0.16 }),
    paint('#2f74ad', { gloss: 0.5, emissive: 0.16 }),
    paint('#5aa9d6', { gloss: 0.5, emissive: 0.16 })
  ]

  /** 蓝色镂空筐（原版 P）：底板、四角柱、三层围条与栅条；open 时装冰与鱼 */
  const crate: BuildingParts['crate'] = (
    parent,
    x,
    y,
    z,
    rotY = 0,
    material = null,
    open = false
  ) => {
    const basket = geo.group(parent, x, y, z, rotY)
    const body = material || rand.pick(crateColors)
    const width = 0.94
    const height = 0.42
    const depth = 0.64
    span(basket, -width / 2, width / 2, 0, 0.05, -depth / 2, depth / 2, body)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        geo.box(
          basket,
          0.07,
          height,
          0.07,
          body,
          sx * (width / 2 - 0.035),
          height / 2,
          sz * (depth / 2 - 0.035)
        )
      }
    }
    for (const [low, high] of [
      [0.13, 0.19],
      [0.24, 0.3],
      [height - 0.06, height + 0.02]
    ]) {
      for (const side of [-1, 1]) {
        geo.box(
          basket,
          width,
          high - low,
          0.04,
          body,
          0,
          (low + high) / 2,
          side * (depth / 2 - 0.02)
        )
      }
      for (const side of [-1, 1]) {
        geo.box(
          basket,
          0.04,
          high - low,
          depth - 0.08,
          body,
          side * (width / 2 - 0.02),
          (low + high) / 2,
          0
        )
      }
    }
    for (let index = -2; index <= 2; index++) {
      for (const side of [-1, 1]) {
        geo.box(
          basket,
          0.035,
          height - 0.08,
          0.03,
          body,
          index * 0.15,
          height / 2,
          side * (depth / 2 - 0.025)
        )
      }
    }
    if (open) {
      span(basket, -0.4, 0.4, 0.05, 0.27, -0.25, 0.25, paint('#d5eff0', { emissive: 0.25 }))
      for (let index = 0; index < 18; index++) {
        ice(basket, rand.range(-0.36, 0.36), 0.29, rand.range(-0.22, 0.22), 0.06)
      }
      for (let index = 0; index < 3; index++) {
        fish(
          basket,
          rand.range(-0.08, 0.08),
          0.34,
          -0.15 + index * 0.15,
          rand.range(-0.4, 0.4) + (index % 2) * Math.PI,
          1.4
        )
      }
    }
    return basket
  }

  /**
   * 叠放箱筐（原版 B）
   *
   * 序列字符：S=普通泡沫箱、F=装鱼、I=装冰、C=普通塑料筐、K=开口装鱼筐。
   * 每次叠放消耗 3 个主随机数（水平偏移、纵深偏移、层转角）。
   */
  const stack: BuildingParts['stack'] = (parent, x, floorY, z, rotY, sequence) => {
    let level = floorY
    for (const kind of sequence) {
      const offsetX = rand.range(-0.04, 0.04)
      const offsetZ = rand.range(-0.03, 0.03)
      const turn = rotY + rand.range(-0.07, 0.07)
      if (kind === 'C' || kind === 'K') {
        crate(parent, x + offsetX, level, z + offsetZ, turn, null, kind === 'K')
        level += 0.44
      } else {
        styro(
          parent,
          x + offsetX,
          level,
          z + offsetZ,
          turn,
          kind === 'F' ? 'fish' : kind === 'I' ? 'ice' : 'lid'
        )
        level += kind === 'S' ? 0.455 : 0.39
      }
    }
    return level
  }

  /** 椭圆污渍/水洼片（原版 A）：14 点闭合样条形成随机半径轮廓 */
  const blob: BuildingParts['blob'] = (parent, material, x, y, z, radiusX, radiusZ, seed) => {
    const shapeRand = geo.rng(seed)
    const outline = new Shape()
    const points: Vector2[] = []
    const count = 14
    for (let index = 0; index < count; index++) {
      const angle = (index / count) * Math.PI * 2
      const wobble = shapeRand.range(0.65, 1.15)
      points.push(
        new Vector2(Math.cos(angle) * radiusX * wobble, Math.sin(angle) * radiusZ * wobble)
      )
    }
    outline.moveTo(points[0].x, points[0].y)
    outline.splineThru([...points.slice(1), points[0]])
    const geometry = ownGeometry(new ShapeGeometry(outline, 8))
    geometry.rotateX(-Math.PI / 2)
    const patch = geo.mesh(parent, geometry, material, x, y, z)
    patch.castShadow = false
    return patch
  }

  // ── FX 工厂包装：登记每实例资源，卸载时可释放 ─────

  const lightShaft: BuildingParts['lightShaft'] = (
    parent,
    from,
    to,
    radiusFrom,
    radiusTo,
    options = {}
  ) => {
    const shaft = ctx.fx.lightShaft(parent, from, to, radiusFrom, radiusTo, options)
    ownGeometry(shaft.geometry)
    ownMaterial(shaft.material as Material)
  }

  const caustics: BuildingParts['caustics'] = (parent, width, height, x, y, z, options = {}) => {
    const patch = ctx.fx.caustics(parent, width, height, x, y, z, options)
    ownGeometry(patch.geometry)
    ownMaterial(patch.material as Material)
  }

  const glow: BuildingParts['glow'] = (parent, x, y, z, color, scale, opacity) => {
    const sprite = ctx.fx.glow(parent, x, y, z, color as ColorRepresentation, scale, opacity)
    // 光晕渐变贴图是 fx 模块级共享资源，这里只释放每实例的 SpriteMaterial
    ownMaterial(sprite.material as Material)
  }

  /** 释放零件库登记的全部几何与材质 */
  function dispose(): void {
    for (const geometry of ownedGeometries) geometry.dispose()
    for (const material of ownedMaterials) material.dispose()
    ownedGeometries.clear()
    ownedMaterials.clear()
  }

  return {
    span,
    panels,
    glassBatch,
    sign,
    rust,
    fish,
    ice,
    styro,
    crate,
    stack,
    blob,
    rand,
    ownGeometry,
    ownMaterial,
    lightShaft,
    caustics,
    glow,
    dispose
  }
}
