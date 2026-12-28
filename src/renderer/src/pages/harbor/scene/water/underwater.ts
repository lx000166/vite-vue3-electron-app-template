/**
 * 港景 water — 水下世界（原版 t2 的完整移植）
 *
 * 构建顺序与随机消耗顺序严格对应原版 `geo.rng(20260724)`：
 * 1. 程序化海床（84×80 细分、双色噪声分区与逐顶点亮度抖动）
 * 2. 两条岸边水下层理剖面（四段色带、合并为非索引顶点色网格）
 * 3. 实例化水下散石/圆石/岸壁附着贝砾、珊瑚与沉底碎物
 * 4. 沉锚、沉船机件、锚链、沉底瓶罐与湿缆圈（按颜色合并顶点色网格）
 * 5. 海草（aPhase/aSway 双频摆动）与六群实例化鱼（环游轨迹每帧更新）
 * 6. 46 颗上升气泡与消波块区 14 粒/组的浪花泡沫（每帧更新）
 *
 * 所有直接创建的几何与材质登记到 tracker，由 HarborWaterModel 卸载时释放；
 * 共享 gradientMap 与 patchToon 不会在此处 dispose。
 */
import type {
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Material,
  MeshToonMaterial,
  Object3D,
  Side
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { HarborBuildContext } from '../core/buildContext'
import type { WaterResourceTracker } from './ownership'
import {
  CAUSTIC_NET_GLSL,
  FISH_VERTEX_GLSL,
  UNDERWATER_LIGHT_GLSL,
  WEED_VERTEX_GLSL,
  WEED_VERTEX_PARS_GLSL
} from './shaders'
import type { HarborSeabedHeight } from './types'

/** 水下 toon 材质的构建选项（原版 t2 内 m(b) 的入参） */
interface UnderwaterToonOptions {
  /** 是否启用顶点色 */
  vc?: boolean
  /** 材质修补 key 后缀（实际 key 为 `under-${key}`） */
  key?: string
  /** 基色，默认 #ffffff */
  color?: string
  /** 面片朝向，默认 FrontSide */
  side?: Side
  /** 跳过水下焦散，只保留 +0.16 自发光项（层理用） */
  noCaustic?: boolean
  /** 顶点着色器注入的 attribute 声明 */
  vertexPars?: string
  /** begin_vertex 后的顶点修补（水草摆动、鱼尾） */
  vertex?: string
}

/** 鱼群定义（原版 t2 内 B：六个鱼群的环游中心/半径/角速度/数量和配色） */
interface FishSchool {
  c: readonly [number, number, number]
  r: readonly [number, number]
  w: number
  n: number
  s: number
  col: readonly string[]
}

/** 单条鱼的随机轨迹参数（原版 A 的元素） */
interface FishState {
  sc: FishSchool
  color: string
  a0: number
  dr: number
  dy: number
  dx: number
  dz: number
  size: number
  ph: number
}

/** 单个气泡的随机参数（原版 T 的元素） */
interface BubbleState {
  v: readonly [number, number]
  ph: number
  sp: number
  r: number
}

/** 一批浪花泡沫的随机出发参数（原版 _ 的元素） */
interface SurgeBurst {
  z: { x: number; z: number; r: number }
  period: number
  off: number
  a0: number
  zi: number
}

/** 单粒浪花泡沫的随机运动参数（原版 B 的元素） */
interface SurgeParticle {
  a: number
  sp: number
  up: number
  r: number
  jx: number
  jz: number
}

/**
 * 构建全部水下内容并注册三个每帧更新（对应原版 t2）
 *
 * 本函数只向 parent 添加对象与向 ctx.onUpdate 注册回调，不返回根组。
 * 随机数来源仅 `geo.rng(20260724)`；每组遍历/表达式求值顺序保持原版不变。
 *
 * @param ctx 港景构建上下文
 * @param parent water 根组
 * @param height 程序化海床高度场（原版 n2 的 r）
 * @param tracker 自有资源登记表
 */
export function buildUnderwater(
  ctx: HarborBuildContext,
  parent: Group,
  height: HarborSeabedHeight,
  tracker: WaterResourceTracker
): void {
  const { THREE: T, L, PAL, mats, geo } = ctx
  const random = geo.rng(20260724)
  const half = L.BASE.half
  const leftX = L.LEFT_QUAY.x1
  const frontZ = L.FRONT_QUAY.z0
  /** 原版 m 内 `f = (b) => new zt(b)`：每次新建 Color */
  const newColor = (value: string): Color => new T.Color(value)

  /**
   * 创建水下 toon 材质（原版 m）
   *
   * 使用共享 gradientMap，按 key 修补云影/高光及焦散；材质归本次构建所有。
   */
  const createToon = (options: UnderwaterToonOptions = {}): MeshToonMaterial => {
    const material = new T.MeshToonMaterial({
      color: newColor(options.color || '#ffffff'),
      gradientMap: mats.gradientMap,
      side: options.side ?? T.FrontSide,
      vertexColors: !!options.vc
    })
    material.userData.fxUniform = { value: new T.Vector2(0, 0) }
    mats.patchToon(material, {
      key: 'under-' + (options.key || 'plain'),
      vertexPars: options.vertexPars,
      vertex: options.vertex,
      fragmentPars: CAUSTIC_NET_GLSL,
      fragment: options.noCaustic
        ? 'outgoingLight += diffuseColor.rgb * 0.16;'
        : UNDERWATER_LIGHT_GLSL
    })
    return tracker.material(material)
  }

  /** 海床/水草/沉物共用的顶点色 toon 材质（原版 p） */
  const vertexColorMaterial = createToon({ vc: true, key: 'vc' })
  /** 实例化散石、珊瑚、鱼群共用的实例色 toon 材质（原版 y） */
  const instancedMaterial = createToon({ key: 'inst' })

  /** 登记直接创建的几何 */
  const own = <G extends BufferGeometry>(geometry: G): G => tracker.geometry(geometry)

  /**
   * 把网格挂到 water 根组并设置阴影标记（原版 x）
   *
   * @param object 待挂载对象
   * @param receiveShadow 是否接收阴影（原版默认 true；层理/鱼/气泡/泡沫传 false）
   */
  const mount = <O extends Object3D>(object: O, receiveShadow = true): O => {
    object.receiveShadow = receiveShadow
    object.castShadow = false
    parent.add(object)
    return object
  }

  /**
   * 把几何转为非索引并写入整面顶点色与缺失的零 uv（原版 d）
   *
   * 输入若为索引几何，toNonIndexed 的返回值为新几何并登记；非索引输入原地修改。
   *
   * @param source 已登记的源几何
   * @param color 整面顶点色
   * @returns 带 color / uv 的可合并几何
   */
  const paintGeometry = (source: BufferGeometry, color: string): BufferGeometry => {
    const geometry = source.index ? own(source.toNonIndexed()) : source
    const count = geometry.attributes.position.count
    const colors = new Float32Array(count * 3)
    const paint = newColor(color)
    for (let i = 0; i < count; i++) paint.toArray(colors, i * 3)
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    if (!geometry.attributes.uv) {
      geometry.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(count * 2), 2))
    }
    return geometry
  }

  /**
   * 合并几何（原版 Sn）；合并结果为新几何并登记
   *
   * @param parts 属性一致的一组几何
   * @returns 合并后的几何
   */
  const mergeOwned = (parts: BufferGeometry[]): BufferGeometry => {
    const merged = mergeGeometries(parts)
    if (!merged) throw new Error('Harbor water: mergeGeometries failed')
    return own(merged)
  }

  /** 实例化摆放复用的变换代理（原版 t2 顶部 `g = new ye()`） */
  const dummy = new T.Object3D()

  /**
   * 创建并遍历摆放 InstancedMesh（原版 S）
   *
   * 每实例先重置代理变换，再调用 place 设置位置/旋转/缩放；
   * 颜色从 colors 中消耗一次随机选取，setColorAt 遍历顺序与 place 一致。
   * 可选 retain 谓词用于确定性抽稀：count 仍按原始候选数完整执行 place 与取色
   * （保持后续随机序列不变），仅保留的实例写入矩阵/颜色。
   *
   * @param geometry 已登记的实例几何
   * @param material 实例材质
   * @param count 原始候选实例数（决定随机数消耗次数）
   * @param colors 实例颜色表
   * @param place 摆放回调（第二个参数为原始候选序号）
   * @param retain 可选保留谓词，返回 false 的候选只消耗随机数、不写入实例
   * @returns 已挂载实例网格（实际实例数为保留的候选数）
   */
  const addInstances = <C extends string>(
    geometry: BufferGeometry,
    material: Material,
    count: number,
    colors: readonly C[],
    place: (target: Object3D, index: number) => void,
    retain?: (index: number) => boolean
  ): InstancedMesh => {
    /** 实际写入的实例数（未提供 retain 时等于 count） */
    let retainedCount = 0
    for (let i = 0; i < count; i++) {
      if (!retain || retain(i)) retainedCount++
    }
    const mesh = tracker.instancedMesh(new T.InstancedMesh(geometry, material, retainedCount))
    const paint = new T.Color()
    /** 写入游标：只对保留实例递增，setMatrixAt / setColorAt 序号一致 */
    let cursor = 0
    for (let i = 0; i < count; i++) {
      dummy.position.set(0, 0, 0)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.set(1, 1, 1)
      place(dummy, i)
      dummy.updateMatrix()
      const color = random.pick(colors)
      if (retain && !retain(i)) continue
      mesh.setMatrixAt(cursor, dummy.matrix)
      mesh.setColorAt(cursor, paint.set(color))
      cursor++
    }
    mount(mesh)
    return mesh
  }

  // ══════════════════════════════════════════════════════════════════
  // 1. 程序化海床（原版 t2 首个块）
  // ══════════════════════════════════════════════════════════════════
  {
    const width = half - leftX
    const depth = frontZ + half
    const geometry = own(new T.PlaneGeometry(width, depth, 84, 80))
    geometry.rotateX(-Math.PI / 2)
    geometry.translate((leftX + half) / 2, 0, (frontZ - half) / 2)
    const positions = geometry.attributes.position
    const colors = new Float32Array(positions.count * 3)
    /** 海床三色：浅沙橄榄 → 蓝灰 → 深青苔 */
    const sand = newColor('#b7bb9c')
    const blueGrey = newColor('#7f948f')
    const deepGreen = newColor('#5d7a76')
    const paint = new T.Color()
    for (let i = 0; i < positions.count; i++) {
      const x = positions.getX(i)
      const z = positions.getZ(i)
      positions.setY(i, height(x, z))
      const ripple = Math.sin(x * 0.37 + Math.cos(z * 0.29) * 2) * Math.cos(z * 0.41 + x * 0.13)
      paint.copy(sand).lerp(ripple > 0 ? blueGrey : deepGreen, Math.min(1, Math.abs(ripple) * 1.5))
      paint.multiplyScalar(0.92 + random() * 0.16)
      paint.toArray(colors, i * 3)
    }
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    mount(new T.Mesh(geometry, vertexColorMaterial))
  }

  // ══════════════════════════════════════════════════════════════════
  // 2. 两条岸边水下层理剖面（原版 t2 第二个块）
  // ══════════════════════════════════════════════════════════════════
  {
    /** 合并前的各色带非索引顶点色几何 */
    const sections: BufferGeometry[] = []
    /**
     * 沿一条边生成双列三角形带的色带（原版 v）
     *
     * 每次采样在距起点 arcLength 处上下各放一个顶点（坐标加 offset），
     * 每段用两三角相连；z 参数为色带颜色。
     */
    const addStrip = (
      from: readonly [number, number],
      to: readonly [number, number],
      lowerY: (x: number, z: number, distance: number) => number,
      upperY: (x: number, z: number, distance: number) => number,
      color: string,
      offset: readonly [number, number]
    ): void => {
      const distance = Math.hypot(to[0] - from[0], to[1] - from[1])
      const segments = Math.ceil(distance / 0.35)
      const positions: number[] = []
      const indices: number[] = []
      for (let i = 0; i <= segments; i++) {
        const k = i / segments
        const x = from[0] + (to[0] - from[0]) * k
        const z = from[1] + (to[1] - from[1]) * k
        const arc = k * distance
        positions.push(
          x + offset[0],
          lowerY(x, z, arc),
          z + offset[1],
          x + offset[0],
          upperY(x, z, arc),
          z + offset[1]
        )
        if (i < segments) {
          const index = i * 2
          indices.push(index, index + 2, index + 1, index + 2, index + 3, index + 1)
        }
      }
      const geometry = own(new T.BufferGeometry())
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      geometry.setIndex(indices)
      geometry.computeVertexNormals()
      sections.push(paintGeometry(geometry, color))
    }
    /** 底座底面 */
    const baseBottom = (): number => L.BASE.bottom
    /** 深色页岩带顶界 */
    const upperRock = (_x: number, _z: number, distance: number): number =>
      -6.35 + Math.sin(distance * 0.33) * 0.14 + Math.sin(distance * 1.4) * 0.05
    /** 浅青灰层顶界 */
    const upperSilt = (_x: number, _z: number, distance: number): number =>
      -5.72 + Math.sin(distance * 0.47 + 2) * 0.16 + Math.sin(distance * 2.1) * 0.05
    /** 表层沙泥顶界（海床上表面下方 0.2m，带细波） */
    const upperSand = (x: number, z: number, distance: number): number =>
      height(x, z) - 0.2 + Math.sin(distance * 1.1) * 0.04
    /** 贴合程序化海床的顶界 */
    const upperSurface = (x: number, z: number): number => height(x, z)

    /** 两条层的走向：右侧前→后，后侧右→左（与原版数组顺序一致） */
    const edges: Array<
      [readonly [number, number], readonly [number, number], readonly [number, number]]
    > = [
      [
        [half, frontZ],
        [half, -half],
        [0, 0]
      ],
      [
        [half, -half],
        [leftX, -half],
        [0, 0]
      ]
    ]
    for (const [from, to, offset] of edges) {
      addStrip(from, to, baseBottom, upperRock, '#3f5a62', offset)
      addStrip(from, to, upperRock, upperSilt, '#61797a', offset)
      addStrip(from, to, upperSilt, upperSand, '#8f9b8a', offset)
      addStrip(from, to, upperSand, upperSurface, '#c3c4a2', offset)
    }
    const strataMaterial = createToon({ vc: true, key: 'strata', noCaustic: true })
    mount(new T.Mesh(mergeOwned(sections), strataMaterial), false)
  }

  // ══════════════════════════════════════════════════════════════════
  // 3. 实例化水下散石、贝砾与珊瑚（原版 S 调用序列）
  // ══════════════════════════════════════════════════════════════════
  /** 散石配色（原版 w） */
  const pebbleColors = [
    '#9aa8a2',
    '#7f8f8d',
    '#b4b8a4',
    '#66807c',
    '#c6c3a8',
    '#8c9690',
    '#a7a08c'
  ] as const
  /**
   * 在三个区域内按权重随机落点（原版 D）
   *
   * 先消耗一次 random() 选择区域，再按该区域范围消耗两次 range；
   * 返回 [x, z]。此函数必须只经 random 取值，以保持后续随机序列不变。
   */
  const sampleSeabedPoint = (): [number, number] => {
    let x: number
    let z: number
    const pick = random()
    if (pick < 0.28) {
      x = random.range(24, half - 0.3)
      z = random.range(-half + 0.3, frontZ - 0.3)
    } else if (pick < 0.52) {
      x = random.range(leftX + 0.3, half - 0.3)
      z = random.range(-half + 0.3, -24)
    } else {
      x = random.range(leftX + 0.3, half - 0.3)
      z = random.range(-half + 0.3, frontZ - 0.3)
    }
    return [x, z]
  }

  /**
   * 1900 颗小卵石候选（二十面体低模 + 随机压扁比例）
   *
   * 为保持后续水下随机序列不变，仍完整执行 1900 次摆放与取色，
   * 仅按 index % 3 !== 2 确定性写入 1267 颗（约减 1/3）。
   */
  addInstances(
    own(new T.IcosahedronGeometry(1, 0)),
    instancedMaterial,
    1900,
    pebbleColors,
    (target) => {
      const [x, z] = sampleSeabedPoint()
      const radius = random.range(0.07, 0.24)
      target.position.set(x, height(x, z) + radius * 0.25, z)
      target.rotation.set(random() * 6, random() * 6, random() * 6)
      target.scale.set(radius * random.range(0.8, 1.5), radius * random.range(0.5, 0.9), radius)
    },
    (index) => index % 3 !== 2
  )

  /** 80 块中等卵石：十二面体压扁 + 港池边界内缩 */
  addInstances(
    own(new T.DodecahedronGeometry(1, 0)),
    instancedMaterial,
    80,
    ['#6e827f', '#86938c', '#5c7674', '#9a9d8a'],
    (target) => {
      const [x, z] = sampleSeabedPoint()
      const radius = random.range(0.3, 0.75)
      target.position.set(
        Math.min(x, half - radius),
        height(x, z) + radius * 0.2,
        Math.max(z, -half + radius)
      )
      target.rotation.set(random() * 6, random() * 6, random() * 6)
      target.scale.set(radius * 1.2, radius * 0.65, radius)
    }
  )

  /** 420 片贝砾/藤壶：贴着两条岸壁与后缘随机高度生长（每 17 片有一片更大） */
  addInstances(
    own(new T.DodecahedronGeometry(1, 0)),
    instancedMaterial,
    420,
    ['#b9bda8', '#86999a', '#59737a', '#cfcbaa', '#738684'],
    (target, index) => {
      const onRightWall = index % 2 === 0
      const along = random()
      const x = onRightWall ? half : leftX + along * (half - leftX)
      const z = onRightWall ? -half + along * (frontZ + half) : -half
      const y = random.range(L.BASE.bottom + 0.15, height(x, z) - 0.15)
      const size = random.range(0.05, index % 17 === 0 ? 0.3 : 0.17)
      target.position.set(x, y, z)
      target.rotation.set(random(), random(), random())
      target.scale.set(
        onRightWall ? size * 0.3 : size * 1.3,
        size * 0.7,
        onRightWall ? size * 1.3 : size * 0.3
      )
    }
  )

  // ── 珊瑚/海绵群、海星群、螺壳串（原版 t2 第三个块） ──
  {
    // 90 个带放射褶的半球珊瑚/海绵：球体上半部按经度做 10 瓣起伏后压扁
    const mound = own(new T.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2))
    const moundPosition = mound.attributes.position
    for (let i = 0; i < moundPosition.count; i++) {
      const angle = Math.atan2(moundPosition.getZ(i), moundPosition.getX(i))
      const bulge = 1 + Math.cos(angle * 10) * 0.12
      moundPosition.setXYZ(
        i,
        moundPosition.getX(i) * bulge,
        moundPosition.getY(i) * 0.45,
        moundPosition.getZ(i) * bulge
      )
    }
    mound.computeVertexNormals()
    addInstances(
      mound,
      instancedMaterial,
      90,
      ['#f1ead6', '#e9c9b4', '#d8d2bd', '#f4d9cf'],
      (target) => {
        const [x, z] = sampleSeabedPoint()
        const size = random.range(0.1, 0.22)
        target.position.set(x, height(x, z) + 0.06, z)
        target.rotation.set(random.range(-0.4, 0.4), random() * 6, random.range(-0.4, 0.4))
        target.scale.setScalar(size)
      }
    )

    // 9 只五角海星：Shape 10 点交错内外半径 + 斜切挤出
    const starShape = new T.Shape()
    for (let i = 0; i <= 10; i++) {
      const angle = (i / 10) * Math.PI * 2
      const radius = i % 2 ? 0.36 : 1
      if (i) starShape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
      else starShape.moveTo(radius, 0)
    }
    const starGeometry = own(
      new T.ExtrudeGeometry(starShape, {
        depth: 0.16,
        bevelEnabled: true,
        bevelSize: 0.1,
        bevelThickness: 0.1,
        bevelSegments: 1
      })
    )
    starGeometry.rotateX(-Math.PI / 2)
    /** 九只海星在港池里的位置（原版 T） */
    const starSpots: Array<readonly [number, number]> = [
      [28.6, 3.5],
      [27.2, -8.6],
      [28.9, -17],
      [22, -28.6],
      [8.5, -28.8],
      [25.5, -3],
      [16, -26],
      [-3, -28.4],
      [21, 2]
    ]
    addInstances(
      starGeometry,
      instancedMaterial,
      starSpots.length,
      ['#e8895a', '#d9605a', '#efb15c', '#e98f8a'],
      (target, index) => {
        const [x, z] = starSpots[index]
        target.position.set(x, height(x, z) + 0.12, z)
        target.rotation.y = random() * 6
        target.scale.setScalar(random.range(0.32, 0.55))
      }
    )

    // 11 串带锥刺的螺壳：中心二十面体 + 26 根沿球面螺旋排列的四棱锥
    const shellParts: BufferGeometry[] = []
    shellParts.push(own(new T.IcosahedronGeometry(0.55, 0)))
    for (let i = 0; i < 26; i++) {
      const source = new T.ConeGeometry(0.07, 0.6, 4)
      const cone = own(source.toNonIndexed())
      const v = 1 - (i / 25) * 1.2
      const radial = Math.sqrt(Math.max(0, 1 - v * v))
      const spin = i * 2.4
      const direction = new T.Vector3(
        Math.cos(spin) * radial,
        v,
        Math.sin(spin) * radial
      ).normalize()
      cone.translate(0, 0.72, 0)
      cone.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), direction))
      shellParts.push(cone)
    }
    addInstances(
      mergeOwned(shellParts),
      instancedMaterial,
      11,
      ['#3b4a63', '#4a3f5e', '#2f4a55'],
      (target) => {
        const [x, z] = sampleSeabedPoint()
        target.position.set(x, height(x, z) + 0.15, z)
        target.scale.setScalar(random.range(0.2, 0.32))
      }
    )
  }

  // ══════════════════════════════════════════════════════════════════
  // 4. 沉锚、旧机件、锚链、沉底瓶罐与湿缆圈（原版 t2 第四个块）
  // ══════════════════════════════════════════════════════════════════
  {
    /** 待合并的顶点色非索引几何（原版 b） */
    const debrisParts: BufferGeometry[] = []
    /**
     * 着色并按 YXZ 欧拉角旋转、平移后加入合并列表（原版 v）
     */
    const addColorPart = (
      geometry: BufferGeometry,
      color: string,
      x: number,
      y: number,
      z: number,
      rx = 0,
      ry = 0,
      rz = 0
    ): void => {
      const part = paintGeometry(geometry, color)
      part.applyQuaternion(new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz, 'YXZ')))
      part.translate(x, y, z)
      debrisParts.push(part)
    }

    /**
     * 沉船环状机件：大小双环 + 18 根放射圆柱（原版 _）
     *
     * 先以局部原点构造，再整体放到海床 (x, height(x,z)+lift, z) 并旋转。
     */
    const addRingAssembly = (
      x: number,
      z: number,
      lift: number,
      rx: number,
      ry: number,
      radius = 0.85
    ): void => {
      const placement = new T.Matrix4().compose(
        new T.Vector3(x, height(x, z) + lift, z),
        new T.Quaternion().setFromEuler(new T.Euler(rx, ry, 0, 'YXZ')),
        new T.Vector3(1, 1, 1)
      )
      /** 着色、应用整体矩阵后并入列表 */
      const addPart = (geometry: BufferGeometry, color: string): void => {
        const part = paintGeometry(geometry, color)
        part.applyMatrix4(placement)
        debrisParts.push(part)
      }
      addPart(own(new T.TorusGeometry(radius, radius * 0.33, 10, 28)), '#2b3a44')
      addPart(own(new T.TorusGeometry(radius * 0.66, radius * 0.07, 6, 24)), '#54656c')
      for (let i = 0; i < 18; i++) {
        const angle = (i / 18) * Math.PI * 2
        // 原版 yn 为 BoxGeometry：18 根小方柱围绕外环呈放射状
        const stud = own(new T.BoxGeometry(radius * 0.15, radius * 0.11, radius * 0.52))
        stud.rotateZ(angle + Math.PI / 2)
        stud.translate(Math.cos(angle) * radius * 1.31, Math.sin(angle) * radius * 1.31, 0)
        addPart(stud, '#1f2b33')
      }
    }

    // 六处沉底环状机件（原版六次调用；半径省略时为 0.85）
    addRingAssembly(27.9, -0.8, 0.95, -0.12, Math.PI / 2 - 0.25)
    addRingAssembly(28.2, -13.5, 0.28, -Math.PI / 2 + 0.16, 0.4)
    addRingAssembly(27, -14.6, 0.55, -Math.PI / 2 - 0.3, 1.4, 0.7)
    addRingAssembly(18.5, -28.6, 0.9, 0.18, 0.15)
    addRingAssembly(1.5, -27.8, 0.3, -Math.PI / 2 + 0.22, 2, 0.75)
    addRingAssembly(12, -6, 0.3, -Math.PI / 2, 0)

    // 右下角沉底的旧机件（轴、横杆、皮带轮/护圈、双叶片）按原版组合后整体倾斜
    /** 旧机件各部件（原版 B / A） */
    const machineParts: BufferGeometry[] = []
    /** 着色并加入旧机件列表 */
    const addMachinePart = (geometry: BufferGeometry, color: string): void => {
      machineParts.push(paintGeometry(geometry, color))
    }
    const shaft = own(new T.CylinderGeometry(0.14, 0.14, 2.6, 10))
    shaft.translate(0, 1.3, 0)
    addMachinePart(shaft, PAL.rustDark)
    const crossBar = own(new T.CylinderGeometry(0.09, 0.09, 1.7, 8))
    crossBar.rotateZ(Math.PI / 2)
    crossBar.translate(0, 2.2, 0)
    addMachinePart(crossBar, PAL.rust)
    const hub = own(new T.TorusGeometry(0.28, 0.07, 8, 18))
    hub.translate(0, 2.85, 0)
    addMachinePart(hub, PAL.rust)
    const guard = own(new T.TorusGeometry(1.05, 0.14, 8, 24, Math.PI * 0.86))
    guard.rotateZ(Math.PI * 1.07)
    guard.translate(0, 1.05, 0)
    addMachinePart(guard, PAL.rustDark)
    for (const sideSign of [-1, 1]) {
      const blade = own(new T.ConeGeometry(0.3, 0.55, 4))
      blade.scale(1, 1, 0.4)
      blade.rotateZ(-sideSign * 0.5)
      blade.translate(sideSign * 0.98, 0.82, 0)
      addMachinePart(blade, PAL.rust)
    }
    const machine = mergeOwned(machineParts)
    machine.applyMatrix4(
      new T.Matrix4().compose(
        new T.Vector3(28.3, height(28.3, 4.2) + 0.35, 4.2),
        new T.Quaternion().setFromEuler(new T.Euler(-1.05, Math.PI / 2 + 0.2, 0, 'YXZ')),
        new T.Vector3(1, 1, 1)
      )
    )
    debrisParts.push(machine)

    /**
     * 沿海床曲线串起交错倾斜的链环（原版 M）
     *
     * 每 0.3m 长取一个采样，环面先压长、按序号交替绕 X 转 90°/微倾，
     * 再对齐曲线切线并放到曲线点上方，按序号三循环混用棕色。
     */
    const addChain = (points: ReadonlyArray<readonly [number, number]>, lift = 0.1): void => {
      const curve = new T.CatmullRomCurve3(
        points.map(([x, z]) => new T.Vector3(x, height(x, z) + lift, z))
      )
      const links = Math.floor(curve.getLength() / 0.3)
      const alongX = new T.Vector3(1, 0, 0)
      for (let i = 0; i <= links; i++) {
        const progress = i / links
        const point = curve.getPointAt(progress)
        const tangent = curve.getTangentAt(progress)
        const link = own(new T.TorusGeometry(0.15, 0.05, 5, 10))
        link.scale(1.45, 1, 1)
        link.rotateX(i % 2 ? Math.PI / 2 : 0.15)
        link.applyQuaternion(new T.Quaternion().setFromUnitVectors(alongX, tangent))
        link.translate(point.x, point.y + (i % 2 ? 0.02 : 0.06), point.z)
        debrisParts.push(paintGeometry(link, i % 3 ? '#8a5a40' : '#6d4636'))
      }
    }
    // 两段锚链（右侧港池底部 + 后侧远角）
    addChain([
      [27.7, 2.2],
      [28.9, -1.5],
      [27, -4.5],
      [28.6, -7.5],
      [28.2, -10.5],
      [25.5, -12],
      [23, -10.5],
      [21, -12.5]
    ])
    addChain([
      [15.5, -28.8],
      [12, -27.6],
      [9, -29],
      [5.5, -27.8],
      [3, -28.6]
    ])

    /**
     * 两处沉底瓶罐（原版 N）：圆柱瓶身 + 细颈/瓶盖，各自带朝向与斜躺角
     *
     * @param x 世界 x
     * @param z 世界 z
     * @param color 整只瓶罐顶点色
     * @param ry 绕 Y 的朝向
     */
    const addDiscard = (x: number, z: number, color: string, ry: number): void => {
      const body = own(new T.CylinderGeometry(0.16, 0.16, 0.62, 10))
      addColorPart(body, color, x, height(x, z) + 0.2, z, 0, ry, Math.PI / 2 - 0.1)
      const neck = own(new T.CylinderGeometry(0.06, 0.1, 0.28, 8))
      neck.rotateZ(Math.PI / 2)
      neck.translate(-0.43, 0.02, 0)
      addColorPart(neck, color, x, height(x, z) + 0.2, z, 0, ry, 0)
    }
    addDiscard(28.8, -6, '#3f9c7a', 1.2)
    addDiscard(12.5, -28.7, '#7fb7c9', 0.2)

    // 三圈叠放的湿缆绳（原版 $ 环面 clone × 3，逐圈略升、略偏、略倾）
    const coil = own(new T.TorusGeometry(0.55, 0.07, 6, 24))
    for (let i = 0; i < 3; i++) {
      addColorPart(
        own(coil.clone()),
        PAL.ropeWet,
        25.6 + i * 0.07,
        height(25.6, 6) + 0.12 + i * 0.1,
        -18 + i * 0.06,
        Math.PI / 2 + i * 0.06,
        0,
        0
      )
    }
    // 海床色基材质与全部沉物合并成一张顶点色网格（原版 p）
    mount(new T.Mesh(mergeOwned(debrisParts), vertexColorMaterial))
  }

  // ══════════════════════════════════════════════════════════════════
  // 5. 海草（原版 t2 第五个块）
  // ══════════════════════════════════════════════════════════════════
  {
    /** 草叶顶点位置（两列条带） */
    const positions: number[] = []
    /** 沿叶片高度由根色渐变到梢色的顶点色 */
    const colors: number[] = []
    /** 风摆权重：随高度按 1.4 次幂增大 */
    const swayWeights: number[] = []
    /** 每片叶的摆动相位（同一叶片上下两顶点共享） */
    const phases: number[] = []
    /** 条带三角形索引 */
    const indices: number[] = []
    const blend = new T.Color()

    /**
     * 添加一片弯曲的海草叶（原版 B）
     *
     * 沿高度取 9 层、每层左右两顶点（共 16 个三角形）：
     * 宽度向梢部收窄 85% 并叠加正弦起伏，中心线随 bend/phase 弯折，
     * 同时旋转叶片朝向；颜色由 base 线性过渡到 tip，权重按高度 1.4 次幂。
     *
     * @param x 根部世界 x
     * @param y 根部世界 y（海床下 0.08）
     * @param z 根部世界 z
     * @param length 叶长（已乘丛缩放）
     * @param width 根部最大宽度的基准比例（实际半宽再乘 0.5）
     * @param angle 叶片绕 Y 的朝向
     * @param bend 中心线弯曲量
     * @param base 根部颜色
     * @param tip 梢部颜色
     * @param phase 弯曲与摆动的相位
     */
    const addBlade = (
      x: number,
      y: number,
      z: number,
      length: number,
      width: number,
      angle: number,
      bend: number,
      base: Color,
      tip: Color,
      phase: number
    ): void => {
      const offset = positions.length / 3
      const cosAngle = Math.cos(angle)
      const sinAngle = Math.sin(angle)
      for (let row = 0; row <= 8; row++) {
        const ht = row / 8
        /** 半宽：越往梢部越窄并带一条正弦褶皱 */
        const halfWidth = width * (1 - ht * 0.85) * (1 + Math.sin(ht * 11 + phase) * 0.18) * 0.5
        /** 中心线的横向弯折量 */
        const bendZ = bend * ht * ht + Math.sin(ht * 5 + phase) * 0.09
        /** 弯折后的叶片中心线 */
        const centerX = x + sinAngle * bendZ
        const centerY = y + length * ht
        const centerZ = z + cosAngle * bendZ
        /** 随高度逐渐扭转的叶片横截面方向 */
        const twist = angle + ht * 1.3
        const sideX = Math.cos(twist)
        const sideZ = -Math.sin(twist)
        positions.push(
          centerX - sideX * halfWidth,
          centerY,
          centerZ - sideZ * halfWidth,
          centerX + sideX * halfWidth,
          centerY,
          centerZ + sideZ * halfWidth
        )
        blend.copy(base).lerp(tip, ht)
        colors.push(blend.r, blend.g, blend.b, blend.r, blend.g, blend.b)
        const sway = (Math.pow(ht, 1.4) * length) / 2.2
        swayWeights.push(sway, sway)
        phases.push(phase, phase)
        if (row < 8) {
          const vertex = offset + row * 2
          indices.push(vertex, vertex + 1, vertex + 2, vertex + 1, vertex + 3, vertex + 2)
        }
      }
    }

    /** 四套海草根部→梢部配色（原版 A） */
    const weedPalettes: ReadonlyArray<readonly [string, string]> = [
      ['#2f6a4e', '#7fbe6c'],
      ['#356f63', '#6fcaa0'],
      ['#5a6a38', '#b3bf6a'],
      ['#70503e', '#c08a62']
    ]
    /** 17 丛海草的中心 (x,z) 与株形缩放（原版字面量数组） */
    const weedBeds: ReadonlyArray<readonly [number, number, number]> = [
      [28.6, 8.6, 1],
      [28.2, 1.2, 1.25],
      [29, -4, 0.8],
      [27.6, -9.5, 1.35],
      [28.8, -15.8, 1],
      [23.5, -14, 0.9],
      [29, -27.5, 1.1],
      [23.8, -28.6, 1.25],
      [15, -29, 0.85],
      [10.5, -28.5, 1.15],
      [-1, -28.8, 1],
      [-8.5, -28.2, 1.3],
      [-9, -16, 0.9],
      [-7, 2, 0.8],
      [6, -12, 1],
      [20, -4, 0.85],
      [13, 3, 0.7]
    ]
    weedBeds.forEach(([cx, cz, scale], bedIndex) => {
      const palette = weedPalettes[bedIndex % 7 === 3 ? 3 : bedIndex % 3]
      /** 根部颜色 */
      const rootColor = newColor(palette[0])
      /** 梢部颜色 */
      const tipColor = newColor(palette[1])
      const blades = Math.round(13 * scale) + 4
      for (let i = 0; i < blades; i++) {
        // 原版取值顺序：朝向角 → 落点半径 → 落点夹到边界内 → 外形与颜色相位
        const angle = random() * 6.28
        const spread = random() * 0.75 * scale
        const x = Math.min(half - 0.45, cx + Math.cos(angle) * spread)
        const z = Math.max(-half + 0.45, cz + Math.sin(angle) * spread)
        addBlade(
          x,
          height(x, z) - 0.08,
          z,
          random.range(0.7, 2.4) * scale,
          random.range(0.13, 0.27),
          random() * 6.28,
          random.range(-0.45, 0.45),
          rootColor,
          tipColor,
          random() * 6.28
        )
      }
    })

    const geometry = own(new T.BufferGeometry())
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.setAttribute('aSway', new T.Float32BufferAttribute(swayWeights, 1))
    geometry.setAttribute('aPhase', new T.Float32BufferAttribute(phases, 1))
    geometry.setIndex(indices)
    geometry.computeVertexNormals()
    const material = createToon({
      vc: true,
      key: 'weed',
      side: T.DoubleSide,
      vertexPars: WEED_VERTEX_PARS_GLSL,
      vertex: WEED_VERTEX_GLSL
    })
    const weeds = mount(new T.Mesh(geometry, material))
    weeds.frustumCulled = false
  }

  // ══════════════════════════════════════════════════════════════════
  // 6. 六群水下鱼（原版 t2 第六个块）
  // ══════════════════════════════════════════════════════════════════
  {
    // 鱼身：细分球体拉成纺锤形，左端收尖、右端圆钝（原版对 position 的变形）
    const body = own(new T.SphereGeometry(0.5, 12, 8).toNonIndexed())
    const bodyPosition = body.attributes.position
    for (let i = 0; i < bodyPosition.count; i++) {
      const x = bodyPosition.getX(i)
      const taper = x < 0 ? 1 + x * 1.35 : 1 - x * x * 0.9
      bodyPosition.setXYZ(
        i,
        x,
        bodyPosition.getY(i) * 0.52 * Math.max(0.16, taper),
        bodyPosition.getZ(i) * 0.3 * Math.max(0.16, taper)
      )
    }
    body.computeVertexNormals()

    /**
     * 添加三角形鱼鳍/鱼尾并着色（原版 _ 与 d 的组合）
     *
     * 逐顶点只给位置，重算法线后补零 uv，与鱼身/鱼眼一起合并。
     */
    const addFin = (positions: number[], color: string): BufferGeometry => {
      const geometry = own(new T.BufferGeometry())
      geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
      geometry.computeVertexNormals()
      geometry.setAttribute(
        'uv',
        new T.Float32BufferAttribute(new Float32Array((positions.length / 3) * 2), 2)
      )
      return paintGeometry(geometry, color)
    }

    /** 鱼身白底、尾鳍、背鳍与两只深色鱼眼（原版 R） */
    const fishParts: BufferGeometry[] = [
      paintGeometry(body, '#ffffff'),
      addFin(
        [-0.4, 0, 0, -0.78, 0.22, 0, -0.64, 0, 0, -0.4, 0, 0, -0.64, 0, 0, -0.78, -0.22, 0],
        '#d8f4ff'
      ),
      addFin([0.12, 0.13, 0, -0.14, 0.27, 0, -0.2, 0.09, 0], '#d8f4ff')
    ]
    for (const side of [-1, 1]) {
      const eye = own(new T.SphereGeometry(0.045, 6, 5))
      eye.translate(0.32, 0.04, side * 0.11)
      fishParts.push(paintGeometry(eye, '#10222c'))
    }
    // 合并前去掉 uv，让鱼身/鱼鳍/鱼眼都只剩 position / normal / color
    const fishGeometry = mergeOwned(
      fishParts.map((part) => {
        part.deleteAttribute('uv')
        return part
      })
    )
    const fishMaterial = createToon({
      vc: true,
      key: 'fish',
      side: T.DoubleSide,
      vertex: FISH_VERTEX_GLSL
    })

    /** 六个鱼群：环游中心、椭圆半径、角速度（正负决定方向）、数量、体型与配色 */
    const schools: FishSchool[] = [
      {
        c: [27.4, -2.3, -5],
        r: [1.2, 7],
        w: 0.17,
        n: 13,
        s: 0.85,
        col: ['#a9d8ee', '#cfeaf2', '#8cc3dc']
      },
      {
        c: [26.6, -3.5, 2],
        r: [1.6, 3.6],
        w: -0.27,
        n: 6,
        s: 0.95,
        col: ['#f0a35e', '#f6c36a', '#e9805a']
      },
      {
        c: [15, -2.6, -25],
        r: [8, 1.4],
        w: 0.14,
        n: 12,
        s: 0.9,
        col: ['#b7e0ec', '#90c6d8', '#d8f0ee']
      },
      {
        c: [3, -3.4, -27.4],
        r: [5, 1.1],
        w: -0.22,
        n: 7,
        s: 0.75,
        col: ['#f2cf62', '#eeb85a']
      },
      {
        c: [8, -1.9, -7],
        r: [8.5, 5.5],
        w: 0.11,
        n: 14,
        s: 0.7,
        col: ['#2f6f86', '#3b8596', '#c3e6ea']
      },
      {
        c: [19, -2.2, 1.5],
        r: [4, 3],
        w: -0.2,
        n: 6,
        s: 0.8,
        col: ['#e2895c', '#3c7890']
      }
    ]

    /** 展平后的全部鱼：每条鱼的随机颜色、初始角、轨道缩放/偏移、大小与摆尾相位 */
    const states: FishState[] = []
    for (const school of schools) {
      for (let i = 0; i < school.n; i++) {
        states.push({
          sc: school,
          color: random.pick(school.col),
          a0: (i / school.n) * 1.9 + random() * 0.35,
          dr: random.range(0.75, 1.12),
          dy: random.range(-0.55, 0.55),
          dx: random.range(-0.35, 0.35),
          dz: random.range(-0.35, 0.35),
          size: school.s * random.range(0.75, 1.25),
          ph: random() * 6.28
        })
      }
    }

    const fish = tracker.instancedMesh(
      new T.InstancedMesh(fishGeometry, fishMaterial, states.length)
    )
    const paint = new T.Color()
    states.forEach((state, index) => fish.setColorAt(index, paint.set(state.color)))
    fish.instanceMatrix.setUsage(T.DynamicDrawUsage)
    fish.frustumCulled = false
    mount(fish, false)

    /**
     * 每帧更新鱼群矩阵（原版 X，注册为 onUpdate）
     *
     * 沿椭圆轨道前进并叠加轻微前后/上下游动、横向偏移；朝向沿切线，
     * 穿插轻微滚转；位置夹在港池边界内。
     *
     * @param time 累计时间（秒）
     */
    const updateFish = (time: number): void => {
      for (let i = 0; i < states.length; i++) {
        const state = states[i]
        const school = state.sc
        const dir = Math.sign(school.w)
        const angle = state.a0 + time * school.w + Math.sin(time * 0.5 + state.ph) * 0.12
        const x = school.c[0] + Math.cos(angle) * school.r[0] * state.dr + state.dx
        const z = school.c[2] + Math.sin(angle) * school.r[1] * state.dr + state.dz
        const y = school.c[1] + state.dy + Math.sin(time * 0.9 + state.ph) * 0.18
        dummy.position.set(Math.min(half - 0.5, x), y, Math.max(-half + 0.5, z))
        dummy.rotation.set(
          0,
          Math.atan2(-Math.cos(angle) * school.r[1] * dir, -Math.sin(angle) * school.r[0] * dir),
          Math.cos(time * 0.9 + state.ph) * 0.1
        )
        dummy.scale.setScalar(state.size)
        dummy.updateMatrix()
        fish.setMatrixAt(i, dummy.matrix)
      }
      fish.instanceMatrix.needsUpdate = true
    }
    // 先摆好 t=0 的首帧姿态，再注册每帧回调
    updateFish(0)
    ctx.onUpdate(updateFish)
  }

  // ══════════════════════════════════════════════════════════════════
  // 7. 46 颗上升气泡（原版 t2 第七个块）
  // ══════════════════════════════════════════════════════════════════
  {
    /** 半透明浅青气泡材质（原版 v，独立的 MeshBasicMaterial） */
    const bubbleMaterial = tracker.material(
      new T.MeshBasicMaterial({
        color: newColor('#e9fffb'),
        transparent: true,
        opacity: 0.6,
        depthWrite: false
      })
    )
    /** 6 个喷气口位置：气泡在各口附近 0.12m 范围内轻微摇摆上升 */
    const vents: ReadonlyArray<readonly [number, number]> = [
      [28.4, 3.2],
      [28.7, -9],
      [24, -28.6],
      [10, -28.4],
      [27.2, -14.5],
      [-2, -28.6]
    ]
    const bubbles = tracker.instancedMesh(
      new T.InstancedMesh(own(new T.SphereGeometry(1, 8, 6)), bubbleMaterial, 46)
    )
    /** 46 颗气泡轮流分配到 6 个喷气口，各自随机相位、速度与大小 */
    const states: BubbleState[] = Array.from({ length: 46 }, (_, index) => ({
      v: vents[index % vents.length],
      ph: random(),
      sp: random.range(0.13, 0.26),
      r: random.range(0.035, 0.09)
    }))
    bubbles.frustumCulled = false
    bubbles.renderOrder = 0
    mount(bubbles, false)

    /**
     * 每帧更新气泡矩阵（原版 P，注册为 onUpdate）
     *
     * 周期 u∈[0,1)：从海床上方 0.3m 附近上升到 y=-0.25；
     * 接近顶端的 4% 周期内缩到 1% 大小模拟破裂，同时水平位置正弦漂浮。
     *
     * @param time 累计时间（秒）
     */
    const updateBubbles = (time: number): void => {
      for (let i = 0; i < 46; i++) {
        const state = states[i]
        const life = (time * state.sp + state.ph) % 1
        const x = state.v[0] + Math.sin(time * 2 + i) * 0.12
        const z = state.v[1] + Math.cos(time * 1.7 + i * 2) * 0.12
        const startY = height(state.v[0], state.v[1]) + 0.3
        dummy.position.set(x, startY + (-0.25 - startY) * life, z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.setScalar(state.r * (0.5 + life * 0.7) * (life > 0.96 ? 0.01 : 1))
        dummy.updateMatrix()
        bubbles.setMatrixAt(i, dummy.matrix)
      }
      bubbles.instanceMatrix.needsUpdate = true
    }
    updateBubbles(0)
    ctx.onUpdate(updateBubbles)
  }

  // ══════════════════════════════════════════════════════════════════
  // 8. 消波块间翻涌的浪花泡沫微粒（原版 t2 第八个块）
  // ══════════════════════════════════════════════════════════════════
  {
    /** 每个消波块堆区 3 批错峰喷发（原版 _） */
    const bursts: SurgeBurst[] = []
    L.TETRAPOD_ZONES.forEach((zone, zoneIndex) => {
      for (let i = 0; i < 3; i++) {
        bursts.push({
          z: zone,
          period: random.range(2.6, 4.8),
          off: random() * 5,
          a0: random() * 6.28,
          zi: zoneIndex
        })
      }
    })
    /** 每批 14 粒水珠 */
    const particleCount = bursts.length * 14
    /** 高不透明度的海沫色泡沫材质（原版 T，独立的 MeshBasicMaterial） */
    const foamMaterial = tracker.material(
      new T.MeshBasicMaterial({
        color: newColor(PAL.foam),
        transparent: true,
        opacity: 0.92,
        depthWrite: false
      })
    )
    const surge = tracker.instancedMesh(
      new T.InstancedMesh(own(new T.IcosahedronGeometry(1, 0)), foamMaterial, particleCount)
    )
    /** 每粒飞溅水珠的随机方向、水平初速、上抛初速、粒径与散布偏移 */
    const particles: SurgeParticle[] = Array.from({ length: particleCount }, () => ({
      a: random() * 6.28,
      sp: random.range(0.25, 1.1),
      up: random.range(1.2, 3.1),
      r: random.range(0.035, 0.095),
      jx: random.range(-0.5, 0.5),
      jz: random.range(-0.5, 0.5)
    }))
    surge.frustumCulled = false
    surge.renderOrder = 4
    mount(surge, false)

    /**
     * 每帧更新浪花泡沫矩阵（原版 A，注册为 onUpdate）
     *
     * 每批以 timeout/period 的整数商选出发点，余数为生命周期 H；
     * 水珠水平按 sp 向外飞散，垂直按 up*H-5.4H² 抛物线运动，
     * H<0.75 且仍高于 -0.02 时可见并逐渐缩小，否则缩到 1e-4 隐藏。
     *
     * @param time 累计时间（秒）
     */
    const updateSurge = (time: number): void => {
      let cursor = 0
      for (const burst of bursts) {
        const cycle = Math.floor((time + burst.off) / burst.period)
        const age = time + burst.off - cycle * burst.period
        const angle = burst.a0 + cycle * 2.39
        let x = burst.z.x + Math.cos(angle) * burst.z.r * 0.92
        let z = burst.z.z + Math.sin(angle) * burst.z.r * 0.92
        x = Math.min(half - 0.3, Math.max(leftX + 0.3, x))
        z = Math.min(frontZ - 0.3, Math.max(-half + 0.3, z))
        for (let i = 0; i < 14; i++, cursor++) {
          const particle = particles[cursor]
          const rise = particle.up * age - 5.4 * age * age
          const visible = age < 0.75 && rise > -0.02
          dummy.position.set(
            x + particle.jx + Math.cos(particle.a) * particle.sp * age,
            0.08 + Math.max(0, rise),
            z + particle.jz + Math.sin(particle.a) * particle.sp * age
          )
          dummy.rotation.set(0, 0, 0)
          dummy.scale.setScalar(visible ? particle.r * (1 - age * 0.8) : 1e-4)
          dummy.updateMatrix()
          surge.setMatrixAt(cursor, dummy.matrix)
        }
      }
      surge.instanceMatrix.needsUpdate = true
    }
    updateSurge(0)
    ctx.onUpdate(updateSurge)
  }
}
