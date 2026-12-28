/**
 * 港景地形 — 岸壁砌石、压顶石、码头转角护角与潮间带附着物（原版 Lg / bw / Mw）
 *
 * 构建顺序与原版一致：
 * 1. Lg：沿七段岸壁铺底层衬面与十层错缝砌石，再逐段铺压顶石并补立缝，最后砌转角大石；
 * 2. bw：用 InstancedMesh 在两套随机序列上布置贻贝壳、藤壶底盘与藤壶球体
 *    （贻贝 2827→1884、藤壶 1001→668，按确定性比例抽稀写入，随机序列不变），
 *    这些实例不投影、不参与反射（LAYER_NOREFLECT）；
 * 3. Mw：在岸壁上按三组随机序列生成三色海藻叶片（带 aSway 的风摆网格，涨落两簇）。
 */
import type { BufferGeometry, InstancedMesh, Matrix4, Material } from 'three'
import {
  addChipPatch,
  CAPSTONE_TONES,
  layMasonryCourses,
  QUAY_BACKING_COLOR,
  STONE_TONES
} from './masonryBuilder'
import type { HarborTerrainScope } from './types'
import { createWallFrame, type HarborWallFrame, type HarborWallSegment } from './wallFrame'

/** 行动作用域内的一簇海藻叶片累加缓冲 */
interface SeaweedBucket {
  color: string
  pos: number[]
  nrm: number[]
  sway: number[]
  idx: number[]
}

/**
 * 构建岸壁砌石并返回七段岸壁坐标系（原版 Lg）
 *
 * 坐标与随机种子（1207）均与原版一致；末尾调用 addQuayGrowth 布置附着物与海藻。
 *
 * @param scope 地形构建作用域
 * @returns 七段岸壁（外层轮廓标记 outer）供 Lw 等后续步骤使用
 */
export function addQuayWalls(scope: HarborTerrainScope): HarborWallSegment[] {
  const { ctx, masonry } = scope
  const { geo, L } = ctx
  const rng = geo.rng(1207)
  const bottom = L.BASE.bottom
  /** 砌石层顶线（压顶石下沿） */
  const courseTop = 1.68
  const slipway = L.SLIPWAY
  /** 七段岸壁：四段外轮廓 + 三段港池内壁 */
  const frames: HarborWallSegment[] = [
    { frame: createWallFrame(-30, 30, 1, 0, 60), outer: true },
    { frame: createWallFrame(-30, -30, 0, 1, 60), outer: true },
    { frame: createWallFrame(30, 30, 0, -1, 20), outer: true },
    { frame: createWallFrame(-12, -30, -1, 0, 18), outer: true },
    { frame: createWallFrame(-12, 10, 0, -1, 40), outer: false },
    { frame: createWallFrame(30, 10, -1, 0, 30 - slipway.x1), outer: false },
    { frame: createWallFrame(slipway.x0, 10, -1, 0, slipway.x0 + 12), outer: false }
  ]

  for (const { frame } of frames) {
    // 墙面底层衬面：从底座到压顶石下方一点，堵住砌石缝隙
    masonry.quad(
      frame.p(0, bottom, -0.09),
      frame.p(frame.len, bottom, -0.09),
      frame.p(frame.len, 1.99, -0.09),
      frame.p(0, 1.99, -0.09),
      QUAY_BACKING_COLOR
    )
    layMasonryCourses(masonry, frame, rng, bottom, courseTop, 10)

    // 压顶石：顶部 1.68–2.0 的大块盖石，底面找坡伸入墙内
    let along = 0
    while (along < frame.len - 0.01) {
      let length = rng.range(1.9, 2.7)
      if (frame.len - along - length < 1) length = frame.len - along
      const outline: [number, number][] = [
        [along + 0.02, courseTop + 0.02],
        [along + length - 0.02, courseTop + 0.02],
        [along + length - 0.02, 2],
        [along + 0.02, 2]
      ]
      const tone = rng.pick(CAPSTONE_TONES)
      const depth = rng.range(0.09, 0.13)
      addChipPatch(masonry, frame, outline, depth, -0.42, tone, 0.05)
      const start = along + 0.03
      const end = along + length - 0.03
      // 盖石顶面与外侧斜面（外沿 2.012 高、内收 0.05）
      masonry.quad(
        frame.p(start, 2.012, depth - 0.05),
        frame.p(end, 2.012, depth - 0.05),
        frame.p(end, 2.012, -0.42),
        frame.p(start, 2.012, -0.42),
        tone
      )
      masonry.quad(
        frame.p(start, 1.95, depth - 0),
        frame.p(end, 1.95, depth - 0),
        frame.p(end, 2.012, depth - 0.05),
        frame.p(start, 2.012, depth - 0.05),
        tone
      )
      along += length
    }
  }

  // 转角与阳角的大块护角石：沿高度分 10 层交错咬合（x=10 为最顶层压顶块）
  const cornerBlocks: [number, number, number, number][] = [
    [-30, 30, -1, 1],
    [30, 30, 1, 1],
    [30, 10, 1, -1],
    [-30, -30, -1, -1],
    [-12, -30, 1, -1],
    [slipway.x0, 10, 1, -1],
    [slipway.x1, 10, -1, -1]
  ]
  const courseHeight = (courseTop - bottom) / 10
  for (const [cornerX, cornerZ, dirX, dirZ] of cornerBlocks) {
    for (let level = 0; level <= 10; level++) {
      const from = bottom + level * courseHeight + 0.02
      const to = level === 10 ? 2.016 : bottom + (level + 1) * courseHeight - 0.02
      const longArm = level % 2 ? 0.55 : 0.85
      const shortArm = level % 2 ? 0.85 : 0.55
      const depth = level === 10 ? 0.135 : rng.range(0.07, 0.1)
      const minX = dirX > 0 ? cornerX - longArm : cornerX - depth
      const maxX = dirX > 0 ? cornerX + depth : cornerX + longArm
      const minZ = dirZ > 0 ? cornerZ - shortArm : cornerZ - depth
      const maxZ = dirZ > 0 ? cornerZ + depth : cornerZ + shortArm
      const bevel = 0.06
      masonry.prism(
        [
          [minX + bevel, maxZ],
          [maxX - bevel, maxZ],
          [maxX, maxZ - bevel],
          [maxX, minZ + bevel],
          [maxX - bevel, minZ],
          [minX + bevel, minZ],
          [minX, minZ + bevel],
          [minX, maxZ - bevel]
        ],
        from,
        to,
        level === 10 ? '#d2d8d3' : rng.pick(STONE_TONES),
        true
      )
    }
  }

  addQuayGrowth(scope, frames)
  return frames
}

/**
 * 在岸壁上布置贻贝、藤壶并生成海藻（原版 bw）
 *
 * 每段岸壁使用两套独立的随机游走：
 * - 第一套（种子 77）：沿墙随机簇生贻贝壳（锥体）与藤壶（圆片 + 球体）
 * - 第二套（Mw 内种子 4242）：高处外轮廓的长海藻与低处短海藻
 *
 * @param scope 地形构建作用域
 * @param frames 七段岸壁
 */
function addQuayGrowth(scope: HarborTerrainScope, frames: HarborWallSegment[]): void {
  const { ctx, root, owned } = scope
  const { THREE, geo, paint } = ctx
  const rng = geo.rng(77)
  /** 贻贝壳候选实例矩阵（每簇 5–16 个；全部生成后按 2/3 抽稀写入实例） */
  const shellMatrices: Matrix4[] = []
  /** 藤壶候选实例矩阵（每簇 5–13 个；全部生成后按 6/9 抽稀写入实例） */
  const barnacleMatrices: Matrix4[] = []
  const outward = new THREE.Vector3(0, 0, 1)
  const align = new THREE.Quaternion()
  const spin = new THREE.Quaternion()
  const normal = new THREE.Vector3()

  /**
   * 把一次附着物摆放写入实例矩阵列表
   *
   * 注意原版 bw 的调用顺序是 `frame.p(along, height, protrusion)`：
   * 第 4 个实参（原版 `_`）是墙面高度，第 5 个实参（原版 `R`）是离墙外凸量。
   *
   * @param list 目标实例矩阵列表
   * @param frame 岸壁坐标系
   * @param along 沿墙距离
   * @param height 世界高度（潮下带为负值）
   * @param protrusion 沿墙面外法线的凸出距离
   * @param scale 实例三轴缩放
   * @param angle 绕墙面法线的自转角
   */
  const place = (
    list: Matrix4[],
    frame: HarborWallFrame,
    along: number,
    height: number,
    protrusion: number,
    scale: [number, number, number],
    angle: number
  ): void => {
    normal.set(frame.nx, 0, frame.nz)
    align.setFromUnitVectors(outward, normal)
    spin.setFromAxisAngle(outward, angle)
    align.multiply(spin)
    const position = frame.p(along, height, protrusion)
    list.push(
      new THREE.Matrix4().compose(
        new THREE.Vector3(position[0], position[1], position[2]),
        align,
        new THREE.Vector3(scale[0], scale[1], scale[2])
      )
    )
  }

  for (const { frame } of frames) {
    // 贻贝壳：沿墙随机起点与步长，簇内横向分布在墙脚附近或更深的潮下带
    for (let start = rng.range(0, 1); start < frame.len - 0.3; start += rng.range(0.45, 1.25)) {
      const lateral = rng() < 0.62 ? rng.range(-1.15, 0.05) : rng.range(-6.6, -1.3)
      const count = rng.int(5, 16)
      for (let i = 0; i < count; i++) {
        const along = Math.max(
          0.05,
          Math.min(frame.len - 0.05, start + rng.range(-0.5, 0.5) * rng())
        )
        const size = rng.range(0.5, 1.2)
        place(
          shellMatrices,
          frame,
          along,
          lateral + rng.range(-0.3, 0.25),
          0.082,
          [size, size, size * rng.range(0.7, 1.3)],
          rng() * 6
        )
      }
    }
    // 藤壶：间隔更长的簇，浅处紧贴墙脚，深处靠下
    for (let start = rng.range(0, 2); start < frame.len - 0.5; start += rng.range(1.2, 2.8)) {
      const lateral = rng() < 0.55 ? rng.range(-1.9, -0.6) : rng.range(-6.7, -3.6)
      const count = rng.int(5, 13)
      for (let i = 0; i < count; i++) {
        const along = Math.max(0.15, Math.min(frame.len - 0.15, start + rng.range(-0.55, 0.55)))
        place(
          barnacleMatrices,
          frame,
          along,
          lateral + rng.range(-0.28, 0.28),
          0.09 + rng.range(0, 0.04),
          [rng.range(0.1, 0.2), rng.range(0.06, 0.1), rng.range(0.03, 0.055)],
          rng.range(-1.2, 1.2)
        )
      }
    }
  }

  // 贻贝壳几何：沿法线朝外的截锥（径向 4 段，原版 6 段）；藤壶底盘圆片（4 段，原版 6 段）
  // + 藤壶球体（二十面体细分 0，保持低模）
  const shellGeometry = owned.geometry(new THREE.CylinderGeometry(0.026, 0.07, 0.062, 4, 1))
  shellGeometry.rotateX(Math.PI / 2)
  const footGeometry = owned.geometry(new THREE.CircleGeometry(0.018, 4))
  footGeometry.translate(0, 0, 0.033)
  const barnacleGeometry = owned.geometry(new THREE.IcosahedronGeometry(1, 0))

  /** 用一组矩阵创建实例网格并挂到根组（不投影、接收阴影、不参与反射） */
  const addInstances = (
    geometry: BufferGeometry,
    material: Material,
    matrices: Matrix4[]
  ): InstancedMesh => {
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length)
    matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix))
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.layers.set(ctx.LAYER_NOREFLECT)
    mesh.computeBoundingSphere()
    root.add(mesh)
    return mesh
  }

  // §5.1 减微小几何：矩阵仍按原随机序列完整生成，仅在写入实例时做确定性抽稀
  /** 贻贝壳抽稀：保留 index % 3 !== 0（2827 → 1884，约减 33.4%） */
  const keepShell = (_: Matrix4, index: number): boolean => index % 3 !== 0
  /** 藤壶抽稀：每 9 个保留前 6 个（1001 → 668，约减 33.3%） */
  const keepBarnacle = (_: Matrix4, index: number): boolean => index % 9 < 6
  /** 抽稀后的贻贝矩阵（壳体与底盘圆片共用同一批实例） */
  const retainedShellMatrices = shellMatrices.filter(keepShell)
  /** 抽稀后的浅灰藤壶矩阵（保留原 index % 3 !== 0 配色组） */
  const lightBarnacleMatrices = barnacleMatrices.filter(
    (matrix, index) => keepBarnacle(matrix, index) && index % 3 !== 0
  )
  /** 抽稀后的米白藤壶矩阵（保留原 index % 3 === 0 配色组） */
  const creamBarnacleMatrices = barnacleMatrices.filter(
    (matrix, index) => keepBarnacle(matrix, index) && index % 3 === 0
  )

  addInstances(
    shellGeometry,
    paint('#d3d4c6', { emissive: 0.05, gloss: 0.3 }),
    retainedShellMatrices
  )
  addInstances(footGeometry, paint('#4b5d5c'), retainedShellMatrices)
  addInstances(
    barnacleGeometry,
    paint('#a9a692', { emissive: 0.05, gloss: 0.35 }),
    lightBarnacleMatrices
  )
  addInstances(
    barnacleGeometry,
    paint('#d3cdbb', { emissive: 0.05, gloss: 0.35 }),
    creamBarnacleMatrices
  )

  addQuaySeaweed(scope, frames)
}

/**
 * 在岸壁上生成三色海藻叶片网格（原版 Mw）
 *
 * 叶片沿墙面法线方向横摆、随高度伸出，写入 aSway 权重后由 mats.sway 驱动风摆。
 * 三类海藻颜色分别汇总为一个非索引网格。
 *
 * @param scope 地形构建作用域
 * @param frames 七段岸壁
 */
function addQuaySeaweed(scope: HarborTerrainScope, frames: HarborWallSegment[]): void {
  const { ctx, root, owned } = scope
  const { THREE, geo, mats } = ctx
  const rng = geo.rng(4242)
  const buckets: SeaweedBucket[] = [
    { color: '#4e8a52', pos: [], nrm: [], sway: [], idx: [] },
    { color: '#356b58', pos: [], nrm: [], sway: [], idx: [] },
    { color: '#8a8b45', pos: [], nrm: [], sway: [], idx: [] }
  ]

  /**
   * 追加一片海藻叶
   *
   * @param bucket 目标颜色桶
   * @param frame 岸壁坐标系
   * @param along 叶片根部沿墙位置
   * @param lateral 根部侧向偏移（负值向码头内部）
   * @param heightScale 叶片长度（沿高度方向）
   * @param halfWidth 叶宽系数
   * @param direction 生长方向（1 向上 / -1 向下）
   * @param tipExtra 叶尖外伸增量
   */
  const addFrond = (
    bucket: SeaweedBucket,
    frame: HarborWallFrame,
    along: number,
    lateral: number,
    heightScale: number,
    halfWidth: number,
    direction: number,
    tipExtra: number
  ): void => {
    const base = bucket.pos.length / 3
    const phase = rng() * 6.28
    // 7 排顶点（根部到叶尖），每排左右各一个
    for (let step = 0; step <= 6; step++) {
      const t = step / 6
      const swayAlong = along + Math.sin(t * 4.2 + phase) * 0.11 * t
      const y = lateral + direction * heightScale * t
      const out = 0.07 + tipExtra * Math.pow(t, 0.8) + Math.cos(t * 5 + phase) * 0.03 * t
      const halfSpan =
        halfWidth * (0.45 + Math.sin(Math.PI * Math.min(1, t * 0.85 + 0.1))) * (1 - t * 0.55) * 0.6
      for (const side of [-1, 1]) {
        const point = frame.p(
          swayAlong + side * halfSpan,
          y,
          out + side * 0.02 * Math.sin(t * 7 + phase)
        )
        bucket.pos.push(point[0], point[1], point[2])
        bucket.nrm.push(frame.nx, 0, frame.nz)
        bucket.sway.push(Math.pow(t, 1.3))
      }
    }
    // 相邻两排之间连两个三角形构成一条叶带
    for (let step = 0; step < 6; step++) {
      const index = base + step * 2
      bucket.idx.push(index, index + 1, index + 2, index + 1, index + 3, index + 2)
    }
  }

  for (const { frame, outer } of frames) {
    // 长海藻：外轮廓密集分布，内部岸壁按 65% 概率出现；根部在潮下带较深处
    for (let start = rng.range(0.2, 1.5); start < frame.len - 0.3; start += rng.range(0.8, 2.2)) {
      const tall = outer || rng() < 0.65
      const lateral = tall ? rng.range(-6.9, -4.6) : rng.range(-3.8, -1.6)
      const bucket = buckets[rng() < 0.45 ? 0 : rng() < 0.6 ? 1 : 2]
      const count = rng.int(3, 8)
      for (let i = 0; i < count; i++) {
        const along = Math.max(0.15, Math.min(frame.len - 0.15, start + rng.range(-0.35, 0.35)))
        addFrond(
          bucket,
          frame,
          along,
          lateral + rng.range(-0.15, 0.15),
          rng.range(0.55, tall ? 1.9 : 1.1),
          rng.range(0.05, 0.12),
          1,
          rng.range(0.18, 0.42)
        )
      }
    }
    // 短海藻：贴着墙脚与压顶石缝隙生长，向下垂
    for (let start = rng.range(0.1, 1); start < frame.len - 0.2; start += rng.range(0.35, 1.7)) {
      const count = rng.int(2, 6)
      const lateral = rng.range(-0.05, 0.22)
      for (let i = 0; i < count; i++) {
        const along = Math.max(0.1, Math.min(frame.len - 0.1, start + rng.range(-0.22, 0.22)))
        addFrond(
          buckets[rng() < 0.7 ? 0 : 2],
          frame,
          along,
          lateral + rng.range(-0.05, 0.08),
          rng.range(0.18, 0.55),
          rng.range(0.035, 0.06),
          -1,
          rng.range(0.05, 0.16)
        )
      }
    }
  }

  for (const bucket of buckets) {
    const geometry = owned.geometry(new THREE.BufferGeometry())
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(bucket.pos, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.nrm, 3))
    geometry.setAttribute('aSway', new THREE.Float32BufferAttribute(bucket.sway, 1))
    geometry.setIndex(bucket.idx)
    geometry.computeBoundingSphere()
    const mesh = new THREE.Mesh(
      geometry,
      mats.sway(bucket.color, { amp: 0.13, speed: 1.35, freq: 1.2, emissive: 0.14, gloss: 0.2 })
    )
    mesh.receiveShadow = true
    root.add(mesh)
  }
}
