/**
 * 港景几何工具 — 从原版 geo 模块移植的命令式几何工厂
 *
 * 用于密集/程序化几何（山坡、石砌、树木、道具等）的 TS 构建：
 * - rng：原版种子随机数（可复现布局）
 * - box / rbox / cyl / sphere / torus / bar / tube：带几何缓存的添加网格工具
 * - group / mesh / extrude / sagPoints / addSway：组合与自定义几何
 *
 * 每个 HarborGeometryKit 实例拥有自己的几何缓存与动态几何：
 * 由组件创建、在卸载时调用 dispose()；共享的 toon 材质仍由 HarborRuntime 释放。
 */
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  DynamicDrawUsage,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  Mesh,
  Shape,
  SphereGeometry,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  SRGBColorSpace,
  type ExtrudeGeometryOptions,
  type Material,
  type Object3D,
  type Texture
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'

/** 原版种子随机数（调用返回 0–1；附带 range/int/pick） */
export interface HarborRng {
  (): number
  /** 闭区间 [min, max) 的浮点随机 */
  range(min: number, max: number): number
  /** [min, max] 的整数随机 */
  int(min: number, max: number): number
  /** 从数组中随机取一项 */
  pick<T>(items: readonly T[]): T
}

/** 三维坐标元组（用于 bar 等接口） */
export type HarborVectorInput = readonly [number, number, number] | Vector3

/** 可每帧更新的下垂绳索（原版 geo.dynamicRope 的返回值） */
export interface HarborDynamicRope {
  mesh: Mesh
  /** 更新两端点与垂度（按原版在每帧动画中调用） */
  set(from: HarborVectorInput, to: HarborVectorInput, sag: number): void
}

/** 港景几何工具集合 */
export interface HarborGeometryKit {
  /** 创建独立的种子随机数生成器 */
  rng(seed?: number): HarborRng
  /** 把已有几何体的网格加入父节点（transparent 材质不投影） */
  mesh(
    parent: Object3D,
    geometry: BufferGeometry,
    material: Material,
    x?: number,
    y?: number,
    z?: number
  ): Mesh
  /** 创建带位置/朝向的分组 */
  group(parent: Object3D | null, x?: number, y?: number, z?: number, ry?: number): Group
  /** 添加长方体（几何按尺寸缓存共享） */
  box(
    parent: Object3D,
    width: number,
    height: number,
    depth: number,
    material: Material,
    x?: number,
    y?: number,
    z?: number,
    ry?: number
  ): Mesh
  /** 添加圆角盒（几何按尺寸/圆角缓存共享） */
  rbox(
    parent: Object3D,
    width: number,
    height: number,
    depth: number,
    radius: number,
    material: Material,
    x?: number,
    y?: number,
    z?: number,
    ry?: number
  ): Mesh
  /** 添加圆柱/圆台（几何按尺寸缓存共享） */
  cyl(
    parent: Object3D,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    material: Material,
    x?: number,
    y?: number,
    z?: number,
    radialSegments?: number,
    openEnded?: boolean
  ): Mesh
  /** 添加球体（几何按半径/分段缓存共享） */
  sphere(
    parent: Object3D,
    radius: number,
    material: Material,
    x?: number,
    y?: number,
    z?: number,
    segments?: number
  ): Mesh
  /** 添加圆环（几何按尺寸/分段/弧长缓存共享） */
  torus(
    parent: Object3D,
    radius: number,
    tube: number,
    material: Material,
    x?: number,
    y?: number,
    z?: number,
    radialSegments?: number,
    tubularSegments?: number,
    arc?: number
  ): Mesh
  /** 在两点之间添加一根（单位圆柱按半径缩放） */
  bar(
    parent: Object3D,
    from: HarborVectorInput,
    to: HarborVectorInput,
    radius: number,
    material: Material,
    radialSegments?: number
  ): Mesh
  /**
   * 沿点列添加圆管（每次新建几何，由 kit 释放）
   *
   * 沿曲线分段数保持传入值；径向分段数在内部减半，细管/绳缆保底 3 段，
   * 半径 ≥ 0.05 的粗管（栏杆、树干等）保底 4 段以免出现明显棱角，管面三角形约减半。
   */
  tube(
    parent: Object3D,
    points: HarborVectorInput[],
    radius: number,
    material: Material,
    tubularSegments?: number,
    radialSegments?: number,
    closed?: boolean
  ): Mesh
  /** 生成两点间的下垂采样点（绳缆/软管） */
  sagPoints(from: HarborVectorInput, to: HarborVectorInput, sag?: number, count?: number): Vector3[]
  /** 把二维 Shape 挤出为几何（每次新建几何，由 kit 释放；随后交给 mesh 挂材质） */
  extrude(
    shape: Shape,
    depth: number,
    options?: Omit<ExtrudeGeometryOptions, 'depth'>
  ): ExtrudeGeometry
  /** 为几何写入 aSway 顶点风摆权重属性 */
  addSway(
    geometry: BufferGeometry,
    weightAt: (position: Vector3, index: number) => number
  ): BufferGeometry
  /** 把坐标输入统一为 Vector3（原版 geo.v3） */
  v3(value: HarborVectorInput): Vector3
  /** 在 Canvas 2D 上绘制并返回 sRGB CanvasTexture（与原版 canvasTexture 相同） */
  canvasTexture(
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void
  ): CanvasTexture
  /** 创建可动态更新两端点的下垂绳索（原版 geo.dynamicRope） */
  dynamicRope(
    parent: Object3D,
    radius: number,
    material: Material,
    tubularSegments?: number,
    radialSegments?: number
  ): HarborDynamicRope
  /** 释放本工具创建/缓存的所有几何体 */
  dispose(): void
}

/** 创建原版种子随机数（mulberry32；对应原版 aw） */
export function createRng(seed = 1): HarborRng {
  let state = seed >>> 0 || 1
  const random = (() => {
    state = (state + 1831565813) | 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }) as HarborRng
  random.range = (min, max) => min + (max - min) * random()
  random.int = (min, max) => Math.floor(random.range(min, max + 1))
  random.pick = (items) => items[Math.floor(random() * items.length)]
  return random
}

/** 把坐标输入统一为 Vector3 */
function toVector3(value: HarborVectorInput): Vector3 {
  return value instanceof Vector3 ? value : new Vector3(value[0], value[1], value[2])
}

/**
 * 创建一套港景几何工具
 *
 * 几何缓存与动态创建（tube/extrude）的几何都由返回对象的 dispose 统一释放。
 */
export function createHarborGeometryKit(): HarborGeometryKit {
  /** 尺寸相同的图元共享的几何缓存 */
  const cache = new Map<string, BufferGeometry>()
  /** 动态创建的几何（不缓存，由 kit 释放） */
  const owned = new Set<BufferGeometry>()
  /** canvasTexture 创建的纹理也由 kit 释放 */
  const textures = new Set<Texture>()
  const up = new Vector3(0, 1, 0)

  /** 从缓存取几何，未命中则创建 */
  function cached(key: string, create: () => BufferGeometry): BufferGeometry {
    const existing = cache.get(key)
    if (existing) return existing
    const geometry = create()
    cache.set(key, geometry)
    return geometry
  }

  /** 把网格加入父节点并设置阴影标记 */
  function mesh(
    parent: Object3D,
    geometry: BufferGeometry,
    material: Material,
    x = 0,
    y = 0,
    z = 0
  ): Mesh {
    const object = new Mesh(geometry, material)
    object.position.set(x, y, z)
    const transparent = material.transparent
    object.castShadow = !transparent
    object.receiveShadow = !transparent
    parent.add(object)
    return object
  }

  /** 创建带位置/朝向的分组 */
  function group(parent: Object3D | null, x = 0, y = 0, z = 0, ry = 0): Group {
    const result = new Group()
    result.position.set(x, y, z)
    result.rotation.y = ry
    parent?.add(result)
    return result
  }

  /** 添加长方体 */
  function box(
    parent: Object3D,
    width: number,
    height: number,
    depth: number,
    material: Material,
    x = 0,
    y = 0,
    z = 0,
    ry = 0
  ): Mesh {
    const geometry = cached(
      `box|${width}|${height}|${depth}`,
      () => new BoxGeometry(width, height, depth)
    )
    const object = mesh(parent, geometry, material, x, y, z)
    object.rotation.y = ry
    return object
  }

  /** 添加圆角盒 */
  function rbox(
    parent: Object3D,
    width: number,
    height: number,
    depth: number,
    radius: number,
    material: Material,
    x = 0,
    y = 0,
    z = 0,
    ry = 0
  ): Mesh {
    const r = Math.min(radius, width / 2 - 0.001, height / 2 - 0.001, depth / 2 - 0.001)
    const geometry = cached(
      `rb|${width}|${height}|${depth}|${r}`,
      () => new RoundedBoxGeometry(width, height, depth, 2, r)
    )
    const object = mesh(parent, geometry, material, x, y, z)
    object.rotation.y = ry
    return object
  }

  /** 添加圆柱/圆台 */
  function cyl(
    parent: Object3D,
    radiusTop: number,
    radiusBottom: number,
    height: number,
    material: Material,
    x = 0,
    y = 0,
    z = 0,
    radialSegments = 16,
    openEnded = false
  ): Mesh {
    const geometry = cached(
      `cyl|${radiusTop}|${radiusBottom}|${height}|${radialSegments}|${openEnded}`,
      () => new CylinderGeometry(radiusTop, radiusBottom, height, radialSegments, 1, openEnded)
    )
    return mesh(parent, geometry, material, x, y, z)
  }

  /** 添加球体 */
  function sphere(
    parent: Object3D,
    radius: number,
    material: Material,
    x = 0,
    y = 0,
    z = 0,
    segments = 16
  ): Mesh {
    const geometry = cached(
      `sphere|${radius}|${segments}`,
      () => new SphereGeometry(radius, segments, Math.max(6, Math.floor(segments * 0.7)))
    )
    return mesh(parent, geometry, material, x, y, z)
  }

  /** 添加圆环 */
  function torus(
    parent: Object3D,
    radius: number,
    tube: number,
    material: Material,
    x = 0,
    y = 0,
    z = 0,
    radialSegments = 8,
    tubularSegments = 24,
    arc = Math.PI * 2
  ): Mesh {
    const geometry = cached(
      `torus|${radius}|${tube}|${radialSegments}|${tubularSegments}|${arc}`,
      () => new TorusGeometry(radius, tube, radialSegments, tubularSegments, arc)
    )
    return mesh(parent, geometry, material, x, y, z)
  }

  /** 在两点之间添加一根圆柱 */
  function bar(
    parent: Object3D,
    from: HarborVectorInput,
    to: HarborVectorInput,
    radius: number,
    material: Material,
    radialSegments = 8
  ): Mesh {
    const start = toVector3(from)
    const end = toVector3(to)
    const direction = new Vector3().subVectors(end, start)
    const length = direction.length()
    const geometry = cached(
      `bar|${radialSegments}`,
      () => new CylinderGeometry(1, 1, 1, radialSegments)
    )
    const object = mesh(parent, geometry, material)
    object.scale.set(radius, length, radius)
    object.position.copy(start).addScaledVector(direction, 0.5)
    object.quaternion.setFromUnitVectors(up, direction.normalize())
    return object
  }

  /**
   * 沿点列添加圆管
   *
   * 减面策略：tubularSegments（沿曲线分段）保持不变，径向分段取 `radialSegments` 的一半
   * （四舍五入）：细管/绳缆保底 3 段，避免退化为无体积的三角面；半径 ≥ 0.05 的粗管
   * 保底 4 段，避免栏杆/树干等近景轮廓出现明显棱角。整体管面三角形约减半。
   */
  function tube(
    parent: Object3D,
    points: HarborVectorInput[],
    radius: number,
    material: Material,
    tubularSegments = 0,
    radialSegments = 6,
    closed = false
  ): Mesh {
    const curve = new CatmullRomCurve3(points.map(toVector3), closed)
    const segments = tubularSegments || Math.max(8, points.length * 6)
    const minRadial = radius >= 0.05 ? 4 : 3
    const radial = Math.max(minRadial, Math.round(radialSegments * 0.5))
    const geometry = new TubeGeometry(curve, segments, radius, radial, closed)
    owned.add(geometry)
    return mesh(parent, geometry, material)
  }

  /** 两点之间的下垂点列 */
  function sagPoints(
    from: HarborVectorInput,
    to: HarborVectorInput,
    sag = 0.5,
    count = 10
  ): Vector3[] {
    const start = toVector3(from)
    const end = toVector3(to)
    const points: Vector3[] = []
    for (let i = 0; i <= count; i++) {
      const t = i / count
      const point = new Vector3().lerpVectors(start, end, t)
      point.y -= sag * 4 * t * (1 - t)
      points.push(point)
    }
    return points
  }

  /** 挤出二维 Shape（与原版 geo.extrude 对应，只返回几何） */
  function extrude(
    shape: Shape,
    depth: number,
    options: Omit<ExtrudeGeometryOptions, 'depth'> = {}
  ): ExtrudeGeometry {
    const geometry = new ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: false,
      curveSegments: 12,
      ...options
    })
    owned.add(geometry)
    return geometry
  }

  /** 为几何写入 aSway 权重 */
  function addSway(
    geometry: BufferGeometry,
    weightAt: (position: Vector3, index: number) => number
  ): BufferGeometry {
    const position = geometry.getAttribute('position')
    const weights = new Float32Array(position.count)
    const point = new Vector3()
    for (let i = 0; i < position.count; i++) {
      weights[i] = weightAt(point.fromBufferAttribute(position, i), i)
    }
    geometry.setAttribute('aSway', new Float32BufferAttribute(weights, 1))
    return geometry
  }

  /** 把坐标输入统一为 Vector3（原版 geo.v3） */
  function v3(value: HarborVectorInput): Vector3 {
    return toVector3(value)
  }

  /** 绘制 CanvasTexture（与原版相同的 sRGB、anisotropy 8） */
  function canvasTexture(
    width: number,
    height: number,
    draw: (ctx: CanvasRenderingContext2D, width: number, height: number) => void
  ): CanvasTexture {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('HarborGeometryKit: Canvas 2D context is unavailable')
    draw(ctx, width, height)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    textures.add(texture)
    return texture
  }

  /**
   * 创建可动态更新的下垂绳索（对应原版 sw）。
   * 每根绳索由 tubularSegments × radialSegments 个顶点组成，垂度按抛物线近似。
   */
  function dynamicRope(
    parent: Object3D,
    radius: number,
    material: Material,
    tubularSegments = 20,
    radialSegments = 5
  ): HarborDynamicRope {
    const rings = tubularSegments + 1
    const positions = new Float32Array(rings * radialSegments * 3)
    const normals = new Float32Array(rings * radialSegments * 3)
    const indices: number[] = []
    for (let i = 0; i < tubularSegments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * radialSegments + j
        const b = i * radialSegments + ((j + 1) % radialSegments)
        const c = a + radialSegments
        const d = b + radialSegments
        indices.push(a, b, c, b, d, c)
      }
    }
    const geometry = new BufferGeometry()
    geometry.setAttribute(
      'position',
      new Float32BufferAttribute(positions, 3).setUsage(DynamicDrawUsage)
    )
    geometry.setAttribute(
      'normal',
      new Float32BufferAttribute(normals, 3).setUsage(DynamicDrawUsage)
    )
    geometry.setIndex(indices)
    const ropeMesh = new Mesh(geometry, material)
    ropeMesh.userData.dynamic = true
    ropeMesh.userData.noMerge = true
    ropeMesh.frustumCulled = false
    ropeMesh.castShadow = true
    parent.add(ropeMesh)

    const cur = new Vector3()
    const next = new Vector3()
    const prev = new Vector3()
    const tangent = new Vector3()
    const side = new Vector3()
    const bitangent = new Vector3()
    const up = new Vector3(0, 1, 0)

    /** 抛物线上按参数 t 的点 */
    const pointAt = (a: Vector3, b: Vector3, sag: number, t: number, out: Vector3): Vector3 => {
      out.lerpVectors(a, b, t)
      out.y -= sag * 4 * t * (1 - t)
      return out
    }

    /** 更新绳索两端与垂度 */
    function set(from: HarborVectorInput, to: HarborVectorInput, sag: number): void {
      const start = toVector3(from)
      const end = toVector3(to)
      for (let i = 0; i < rings; i++) {
        const t = i / tubularSegments
        pointAt(start, end, sag, t, cur)
        pointAt(start, end, sag, Math.min(1, t + 0.01), next)
        pointAt(start, end, sag, Math.max(0, t - 0.01), prev)
        tangent.subVectors(next, prev).normalize()
        side.crossVectors(tangent, up)
        if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
        side.normalize()
        bitangent.crossVectors(side, tangent)
        for (let j = 0; j < radialSegments; j++) {
          const angle = (j / radialSegments) * Math.PI * 2
          const cos = Math.cos(angle)
          const sin = Math.sin(angle)
          const k = (i * radialSegments + j) * 3
          normals[k] = side.x * cos + bitangent.x * sin
          normals[k + 1] = side.y * cos + bitangent.y * sin
          normals[k + 2] = side.z * cos + bitangent.z * sin
          positions[k] = cur.x + normals[k] * radius
          positions[k + 1] = cur.y + normals[k + 1] * radius
          positions[k + 2] = cur.z + normals[k + 2] * radius
        }
      }
      geometry.attributes.position.needsUpdate = true
      geometry.attributes.normal.needsUpdate = true
    }

    owned.add(geometry)
    return { mesh: ropeMesh, set }
  }

  /** 释放几何缓存、动态几何与 Canvas 纹理 */
  function dispose(): void {
    for (const geometry of cache.values()) geometry.dispose()
    for (const geometry of owned) geometry.dispose()
    cache.clear()
    owned.clear()
    for (const texture of textures) texture.dispose()
    textures.clear()
  }

  return {
    rng: createRng,
    mesh,
    group,
    box,
    rbox,
    cyl,
    sphere,
    torus,
    bar,
    tube,
    sagPoints,
    extrude,
    addSway,
    v3,
    canvasTexture,
    dynamicRope,
    dispose
  }
}
