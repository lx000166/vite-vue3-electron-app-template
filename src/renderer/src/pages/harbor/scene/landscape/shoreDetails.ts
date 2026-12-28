/**
 * 港景岸线细节 — 原版 landscape 后半段 jg 的 TypeScript 移植
 *
 * 在主序列 Jg 之后执行，使用独立的 `ctx.geo.rng(207)`。覆盖范围：
 * - 内侧防波堤：潮痕顶点色基座、错缝块石墙、压顶/矮栏、黄色漆片、缆桩/系泊环、
 *   轮胎护舷与湿绳、锈水管、铁梯横档、藤壶/牡蛎、风摆海藻，以及角落的浮球/鱼箱/冰箱等陈设。
 * - 原版灯塔：位于堤角陈设之后、外海远堤之前，由 `./lighthouse` 完整构建塔基、条纹塔身、
 *   铭牌/舷窗/平台/栏杆/灯室/双光晕/光束与开灯更新。
 * - 外侧远堤：分段堤身/压顶/挡浪坎、水下抛石、基座、小航标、消波块（四面体）堆区与堤外散落。
 *
 * 所有 `ctx.addPerch / ctx.addDrip` 均接入运行时上下文；本文件自建的潮痕材质、
 * 合并几何、消波块与风摆网格通过 ownership 登记，交由 disposeHarborLandscape 释放。
 */
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Matrix4,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Group,
  type Material
} from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { createSwayTriangleBuilder, createTerraceStoneGeometry } from './landscapeHelpers'
import { buildHarborLighthouse } from './lighthouse'
import {
  composeTransform,
  createTetrahedronVertices,
  createTetrapodGeometry,
  createTidalVertexColorMaterial,
  createVertexColorMergeBuilder,
  type HarborVertexColor
} from './shoreHelpers'

/** 岸线构建的自建资源登记接口（由 landscape 根组的资源追踪器提供） */
export interface HarborShoreOwnership {
  /** 登记由本段直接创建、需随根组释放的几何 */
  ownGeometry<T extends BufferGeometry>(geometry: T): T
  /** 登记由本段直接创建、需随根组释放的材质 */
  ownMaterial<T extends Material>(material: T): T
}

/**
 * 构建岸线后半段（原版 jg 全量，含原版灯塔）并挂到 landscape 根组
 *
 * 必须在 Jg 完成后调用；追加顺序遵循原版：先内侧防波堤与堤角陈设，再原版灯塔，随后远堤/消波块，
 * 最后依次 `f.build`（潮痕顶点色合并网格）与 `m.build`（风摆海藻网格）。
 *
 * @param ctx 运行时构建上下文（几何工具、材质库、布局、配色、FX 与注册表）
 * @param root landscape 根 Group
 * @param ownership 自建几何/材质登记回调
 */
export function buildShoreDetails(
  ctx: HarborBuildContext,
  root: Group,
  ownership: HarborShoreOwnership
): void {
  const kit = ctx.geo
  const materials = ctx.mats
  const palette = ctx.PAL
  const layout = ctx.L
  /** 岸线独立随机源（原版 jg 的 c = e.rng(207)） */
  const rng = kit.rng(207)

  /** 原版 h：带高光/自发光强度的共享 toon 材质 */
  const tint = (
    color: string,
    gloss = 0.15,
    emissive = 0
  ): ReturnType<HarborBuildContext['paint']> => materials.paint(color, { gloss, emissive })

  /** 潮痕/浪蚀/海雾顶点色 toon 材质（原版 u = Xg(i)，专用材质随根组释放） */
  const tidalMaterial = ownership.ownMaterial(createTidalVertexColorMaterial(ctx))
  /** 顶点色合并器（原版 f = Yg()） */
  const tidalBlocks = createVertexColorMergeBuilder((geometry) => ownership.ownGeometry(geometry))
  /** 风摆三角形累计器（原版 m = uu()，用于海藻） */
  const swayTriangles = createSwayTriangleBuilder()

  const breakwater = layout.BREAKWATER
  /** 远堤/内侧堤脚参考深度：海床再下探 0.35（原版 y） */
  const seabedBase = layout.SEABED_Y - 0.35
  /** 单位盒（原版 x = new BoxGeometry(1,1,1)），各潮痕色块通过矩阵缩放 */
  const unitBox = ownership.ownGeometry(new BoxGeometry(1, 1, 1))
  /** 岸线块石几何（原版 d = hu(0.965, 0.93)） */
  const shoreStoneGeometry = ownership.ownGeometry(createTerraceStoneGeometry(0.965, 0.93))

  /** 内侧防波堤顶面高度（原版 S = p.y） */
  const deckY = breakwater.y
  /** 堤墙下缘高度（原版 w = S - 0.24） */
  const wallBottomY = deckY - 0.24

  /**
   * 向潮痕合并器加入一个单位盒缩放块（原版 g）
   *
   * @param x 中心 x
   * @param y 中心 y
   * @param z 中心 z
   * @param scaleX x 向尺寸
   * @param scaleY y 向尺寸
   * @param scaleZ z 向尺寸
   * @param color 顶点色（可为已雾化 Color）
   * @param ry 绕 y 轴旋转（默认 0）
   */
  function addTidalBlock(
    x: number,
    y: number,
    z: number,
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    color: HarborVertexColor,
    ry = 0
  ): void {
    tidalBlocks.add(unitBox, color, composeTransform(x, y, z, scaleX, scaleY, scaleZ, 0, ry, 0))
  }

  // ════════════════════════════════════════════════════════════════
  // 一、内侧防波堤（原版 1259–1583 行）
  // ════════════════════════════════════════════════════════════════

  // 深色堤芯（比外皮略窄内缩，构成块石背后的连续墙体）
  addTidalBlock(
    (breakwater.x0 + breakwater.x1) / 2 - 0.06,
    (seabedBase + wallBottomY) / 2,
    (breakwater.z0 + breakwater.z1) / 2,
    breakwater.x1 - breakwater.x0 - 0.12,
    wallBottomY - seabedBase,
    breakwater.z1 - breakwater.z0 - 0.24,
    '#6f7d7c'
  )

  // ── 三面错缝块石外皮（原版 v / D / b） ────────────
  /** 块石外皮配色 */
  const stoneColors = ['#c3c9c4', '#b7bfbb', '#ccd0c9', '#aeb8b6']
  /** 每皮条石带的理论高度 */
  const stoneRowHeight = 0.82
  /**
   * 三片待砌石面：+z 正面、-z 背面、+x 端面。
   * at(沿面距离, 高度) 返回块石中心世界坐标。
   */
  const stoneFaces: {
    length: number
    at: (along: number, y: number) => [number, number, number]
    ry: number
  }[] = [
    {
      length: breakwater.x1 - breakwater.x0,
      at: (along, y) => [breakwater.x0 + along, y, breakwater.z1 - 0.13],
      ry: 0
    },
    {
      length: breakwater.x1 - breakwater.x0,
      at: (along, y) => [breakwater.x0 + along, y, breakwater.z0 + 0.13],
      ry: Math.PI
    },
    {
      length: breakwater.z1 - breakwater.z0,
      at: (along, y) => [breakwater.x1 - 0.13, y, breakwater.z0 + along],
      ry: Math.PI / 2
    }
  ]
  for (const face of stoneFaces) {
    let row = 0
    for (let rowTop = wallBottomY; rowTop > seabedBase; rowTop -= stoneRowHeight, row++) {
      const actualRowHeight = Math.min(stoneRowHeight, rowTop - seabedBase)
      let along = 0
      let firstBlock = true
      while (along < face.length - 0.05) {
        let blockLength = rng.range(1.25, 2.1) * (firstBlock && row % 2 ? 0.55 : 1)
        firstBlock = false
        if (face.length - along - blockLength < 0.55) blockLength = face.length - along
        const [bx, by, bz] = face.at(along + blockLength / 2, rowTop - actualRowHeight / 2)
        // 随机顺序：块长 → 颜色 → 厚度（与原版 c.pick(D) 先于 fu 的 c.range(.12,.16) 一致）
        const color = rng.pick(stoneColors)
        const thickness = rng.range(0.12, 0.16)
        tidalBlocks.add(
          shoreStoneGeometry,
          color,
          composeTransform(
            bx,
            by,
            bz,
            blockLength - 0.045,
            actualRowHeight - 0.045,
            thickness,
            0,
            face.ry,
            0
          )
        )
        along += blockLength
      }
    }
  }

  // ── 压顶石、矮护栏与挂墙小件 ────────────────────
  for (let x = breakwater.x0; x < breakwater.x1 - 0.1;) {
    const length = Math.min(2.45, breakwater.x1 - x)
    addTidalBlock(
      x + length / 2 + 0.03,
      deckY - 0.12,
      (breakwater.z0 + breakwater.z1) / 2,
      length - 0.05,
      0.24,
      breakwater.z1 - breakwater.z0 + 0.14,
      rng.pick(['#d3d7d2', '#cbd1cd', '#dadcd5'])
    )
    x += length
  }
  addTidalBlock(breakwater.x0 + 0.3, deckY + 0.075, -18.9, 0.6, 0.15, 1.8, '#d3d7d2')
  /** 外侧矮栏终点 x（原版 _ = 6.2） */
  const guardEnd = 6.2
  for (let x = breakwater.x0 + 0.05; x < guardEnd - 0.1;) {
    const length = Math.min(1.85, guardEnd - x)
    addTidalBlock(
      x + length / 2,
      deckY + 0.29,
      breakwater.z0 + 0.29,
      length - 0.035,
      0.58,
      0.46,
      rng.pick(['#c8ceca', '#d0d4ce'])
    )
    addTidalBlock(
      x + length / 2,
      deckY + 0.63,
      breakwater.z0 + 0.29,
      length - 0.015,
      0.11,
      0.56,
      '#e0e2dc'
    )
    addTidalBlock(
      x + length / 2,
      deckY + 0.04,
      breakwater.z0 + 0.56,
      length - 0.035,
      0.08,
      0.1,
      '#aab4b3'
    )
    x += length
  }

  // ── 海鸥停栖点：矮栏顶 3 处 + 近堤角 1 处（原版 1350–1352 行） ──
  for (const x of [-8.5, -3.2, 2.4]) {
    ctx.addPerch(root, x, deckY + 0.69, breakwater.z0 + 0.29, 'rail')
  }
  ctx.addPerch(root, 4.6, deckY + 0.02, -18, 'rail')

  // 堤顶前沿散落的黄色漆片（先抽是否出现；出现时才抽长度与色深）
  for (let x = breakwater.x0 + 0.9; x < 5.6; x += 0.92) {
    if (rng() < 0.82) {
      const length = rng.range(0.55, 0.82)
      const color = rng() < 0.3 ? '#dcc978' : '#efcf55'
      kit.box(root, length, 0.008, 0.11, tint(color, 0.3), x, deckY + 0.004, breakwater.z1 - 0.2)
    }
  }

  // 后沿固定深色压条/垫块
  for (const x of [-9.4, -4.5, 0.4, 4.9]) {
    kit.box(root, 0.34, 0.012, 0.16, tint('#56676a', 0.5), x, deckY + 0.006, breakwater.z0 + 0.72)
    kit.box(root, 0.3, 0.1, 0.03, tint('#3c4d52', 0.3), x, deckY + 0.11, breakwater.z0 + 0.53)
  }

  // ── 正面系泊环、锈底板与锈管/铁栏用材质 ─────────
  const rustMaterial = tint(palette.rust, 0.5)
  const rustDarkMaterial = tint(palette.rustDark, 0.4)
  const ironMaterial = tint(palette.iron, 0.6)

  for (const x of [-9.6, -6.1, -0.4, 3.4, 6.6]) {
    kit.box(root, 0.24, 0.24, 0.06, rustDarkMaterial, x, 0.94, breakwater.z1 + 0.03)
    kit.torus(root, 0.19, 0.035, rustMaterial, x, 0.77, breakwater.z1 + 0.075, 6, 16).rotation.x =
      -0.16
    kit.box(root, 0.07, 0.42, 0.012, tint('#a58a72', 0.2), x, 0.43, breakwater.z1 + 0.033)
  }

  // 轮胎护舷与绕在其上的湿绳管（两处，每处左右各一根）
  for (const x of [-7.9, 1.6]) {
    kit.torus(root, 0.43, 0.16, tint(palette.rubber, 0.55), x, 0.5, breakwater.z1 + 0.19, 10, 22)
    for (const side of [-1, 1]) {
      kit.tube(
        root,
        [
          [x + side * 0.2, 0.92, breakwater.z1 + 0.23],
          [x + side * 0.34, 1.35, breakwater.z1 + 0.13],
          [x + side * 0.4, deckY + 0.04, breakwater.z1 + 0.02],
          [x + side * 0.4, deckY + 0.05, breakwater.z1 - 0.35]
        ],
        0.028,
        tint(palette.ropeWet, 0.3),
        12,
        5
      )
    }
  }

  // 两根从水下翻上堤面的锈蚀竖管
  for (const side of [-1, 1]) {
    const x = -2.4 + side * 0.27
    kit.tube(
      root,
      [
        [x, -1.3, breakwater.z1 + 0.14],
        [x, deckY, breakwater.z1 + 0.14],
        [x, deckY + 0.34, breakwater.z1 + 0.02],
        [x, deckY + 0.02, breakwater.z1 - 0.26]
      ],
      0.036,
      rustMaterial,
      24,
      6
    )
  }

  // 锈管之间的检修梯横档（水下段偏暗锈色，接近水线后转亮锈色）
  for (let y = -1.15; y < deckY - 0.1; y += 0.3) {
    kit.bar(
      root,
      [-2.67, y, breakwater.z1 + 0.14],
      [-2.13, y, breakwater.z1 + 0.14],
      0.024,
      y < 0.4 ? rustDarkMaterial : rustMaterial
    )
  }

  // ── 藤壶/牡蛎壳：230 个候选五边小锥台（原版七边），按 index % 3 === 2 抽稀保留 154 个 ──
  const barnacleGeometry = ownership.ownGeometry(new CylinderGeometry(0.4, 1, 1, 5))
  for (let index = 0; index < 230; index++) {
    const onFront = index < 170
    const x = rng.range(breakwater.x0 + 0.2, breakwater.x1 - 0.1)
    const y = rng.range(-1.4, 0.34) + Math.sin(x * 2.1) * 0.05
    const size = rng.range(0.03, 0.07)
    const color = rng.pick([palette.barnacle, palette.barnacle, palette.oyster])
    // 先抽完 x / y / size / color 再跳过，保持后面海藻与远堤的随机序列不变
    if (index % 3 === 2) continue
    const shell = kit.mesh(
      root,
      barnacleGeometry,
      tint(color, 0.4),
      x,
      y,
      onFront ? breakwater.z1 + 0.04 : breakwater.z0 - 0.04
    )
    shell.scale.set(size, size * 0.9, size)
    shell.rotation.x = onFront ? Math.PI / 2 : -Math.PI / 2
  }

  // ── 风摆海藻：每个采样点生成 4 段渐细的折带（原版 A） ──
  /**
   * 在堤壁外沿生成一株由 4 段双三角形构成的风摆海藻
   *
   * @param baseX 根部中心 x
   * @param topY 根部上端 y（顶端更靠上，叶子向下垂）
   * @param baseZ 根部 z
   * @param drop 叶带总垂落长度
   * @param widthFactor 叶带弯曲/宽度因子（调用处固定为 1）
   */
  function addKelp(
    baseX: number,
    topY: number,
    baseZ: number,
    drop: number,
    widthFactor: number
  ): void {
    const color = rng.pick(['#3f7a55', '#4e8a4c', '#356a58', '#61934a'])
    const swayOptions = { amp: 0.14, speed: 1.6 }
    let centerX = baseX
    let halfWidth = 0.055
    const segments = 4
    const phase = rng.range(0, 6)
    for (let segment = 0; segment < segments; segment++) {
      const t0 = segment / segments
      const t1 = (segment + 1) / segments
      const nextCenter = baseX + Math.sin(phase + t1 * 4) * 0.1
      const nextHalfWidth = 0.055 * (1 - t1 * 0.8)
      const y0 = topY - drop * t0
      const y1 = topY - drop * t1
      const z0 = baseZ + widthFactor * 0.06 * t0
      const z1 = baseZ + widthFactor * 0.06 * t1
      const normal: [number, number, number] = [0, 0.3, widthFactor]
      swayTriangles.tri(
        color,
        swayOptions,
        [centerX - halfWidth, y0, z0],
        [nextCenter - nextHalfWidth, y1, z1],
        [nextCenter + nextHalfWidth, y1, z1],
        normal,
        t0,
        t1,
        t1
      )
      swayTriangles.tri(
        color,
        swayOptions,
        [centerX - halfWidth, y0, z0],
        [nextCenter + nextHalfWidth, y1, z1],
        [centerX + halfWidth, y0, z0],
        normal,
        t0,
        t1,
        t0
      )
      centerX = nextCenter
      halfWidth = nextHalfWidth
    }
  }

  for (let index = 0; index < 70; index++) {
    const x = rng.range(breakwater.x0 + 0.3, breakwater.x1 - 0.3)
    const upperTop = rng.range(-0.2, 0.12)
    const upperLength = rng.range(0.4, 1.3)
    addKelp(x, upperTop, breakwater.z1 + 0.05, upperLength, 1)
    // 每三株额外在相邻位置补一株更深、更长的水下海藻（条件成立才抽取其参数）
    if (index % 3 === 0) {
      const lowerTop = rng.range(-2.4, -0.8)
      const lowerLength = rng.range(0.5, 1.2)
      addKelp(x + 0.2, lowerTop, breakwater.z1 + 0.05, lowerLength, 1)
    }
  }

  // ── 堤角小件陈设（原版 1480–1583 行） ────────────
  // 防波堤顶部的缆绳、浮球、鱼箱与冰箱等，位于灯塔主体之前。
  {
    const shelfY = deckY
    const shelfZ = breakwater.z0 + 0.95
    kit.tube(
      root,
      [
        [-5.4, shelfY + 0.05, shelfZ + 0.55],
        [-5.2, shelfY + 0.75, shelfZ - 0.35],
        [-4.9, shelfY + 1.55, breakwater.z0 - 0.05],
        [-4.6, shelfY + 2, breakwater.z0 - 0.55]
      ],
      0.02,
      tint('#2f4b63', 0.7),
      18,
      5
    )
    kit.torus(
      root,
      0.08,
      0.025,
      tint(palette.steel, 0.8),
      -5.33,
      shelfY + 0.34,
      shelfZ + 0.22,
      6,
      12
    ).rotation.y = Math.PI / 2
    kit.cyl(root, 0.19, 0.16, 0.34, tint(palette.blueCrate, 0.6), -4.4, shelfY + 0.17, shelfZ, 14)
    kit.torus(
      root,
      0.19,
      0.012,
      tint(palette.steel, 0.8),
      -4.4,
      shelfY + 0.34,
      shelfZ,
      4,
      16,
      Math.PI
    )
    kit.cyl(root, 0.175, 0.175, 0.02, tint('#8fd0cc', 0.9, 0.1), -4.4, shelfY + 0.31, shelfZ, 14)
    kit.rbox(
      root,
      0.66,
      0.34,
      0.42,
      0.06,
      tint(palette.white, 0.5),
      -6.35,
      shelfY + 0.18,
      shelfZ - 0.02,
      0.2
    )
    kit.rbox(
      root,
      0.7,
      0.1,
      0.46,
      0.04,
      tint(palette.hullTeal, 0.6),
      -6.35,
      shelfY + 0.4,
      shelfZ - 0.02,
      0.2
    )
    kit.box(root, 0.4, 0.05, 0.34, tint(palette.red, 0.3), -3.6, shelfY + 0.36, shelfZ + 0.15, -0.3)

    // 红箱两侧的交叉铁撑（原版 P = iron h(r.iron,.6)）
    for (const side of [-1, 1]) {
      kit.bar(
        root,
        [-3.77, shelfY, shelfZ + 0.15 + side * 0.14],
        [-3.43, shelfY + 0.34, shelfZ + 0.15 - side * 0.14],
        0.018,
        ironMaterial,
        5
      )
      kit.bar(
        root,
        [-3.43, shelfY, shelfZ + 0.15 + side * 0.14],
        [-3.77, shelfY + 0.34, shelfZ + 0.15 - side * 0.14],
        0.018,
        ironMaterial,
        5
      )
    }
  }

  // ════════════════════════════════════════════════════════════════
  // 二、原版灯塔（原版 1584–1824 行）：堤角陈设之后、远堤之前
  // ════════════════════════════════════════════════════════════════
  // 复用当前岸线段已创建的 ironMaterial（原版 P = h(r.iron,.6)）；
  // 模型、铭牌 CanvasTexture、光晕/光束与开灯 onUpdate 全部封装在 lighthouse.ts。
  buildHarborLighthouse(ctx, root, ownership, ironMaterial)

  // ════════════════════════════════════════════════════════════════
  // 三、外侧远堤、航标与消波块（原版 1825–2016 行）
  // ════════════════════════════════════════════════════════════════
  const farBreakwater = layout.FAR_BREAKWATER
  /** 外海雾化参考色（原版 Wt = new Color("#cde8e6")） */
  const seaHaze = new Color('#cde8e6')
  /**
   * 向海雾色插值（原版 it(rt, q=.38)）
   *
   * @param color 原始色
   * @param amount 雾化比例（默认 0.38）
   * @returns 新的 Color
   */
  const hazed = (color: string, amount = 0.38): Color => new Color(color).lerp(seaHaze, amount)
  /** 远堤底基准高度（原版 dt = y，即海床 -0.35） */
  const farBaseY = seabedBase

  // 远堤分段堤身、压顶与后侧挡浪坎（每段 3m，最后一段截短；整段带随机 z 抖动）
  for (let x = farBreakwater.x0; x < farBreakwater.x1 - 0.1;) {
    const length = Math.min(3, farBreakwater.x1 - x)
    const wallTopY = farBreakwater.y - 0.15
    const zJitter = rng.range(-0.03, 0.03)
    addTidalBlock(
      x + length / 2,
      (farBaseY + wallTopY) / 2,
      farBreakwater.z + zJitter,
      length - 0.07,
      wallTopY - farBaseY,
      farBreakwater.width,
      hazed(rng.pick(['#bcc6c3', '#c6cdc8']), 0.3)
    )
    addTidalBlock(
      x + length / 2,
      farBreakwater.y - 0.075,
      farBreakwater.z + zJitter,
      length - 0.03,
      0.15,
      farBreakwater.width + 0.16,
      hazed('#dfe2dc', 0.3)
    )
    addTidalBlock(
      x + length / 2,
      farBreakwater.y + 0.12,
      farBreakwater.z - farBreakwater.width / 2 + 0.16 + zJitter,
      length - 0.06,
      0.24,
      0.26,
      hazed('#cfd5d0', 0.35)
    )
    x += length
  }

  // 远堤两侧水下的 150 块乱石（前 115 块在离岸外侧，后 35 块在近岸内侧）
  for (let index = 0; index < 150; index++) {
    const outerSide = index < 115
    const x = rng.range(farBreakwater.x0 + 0.3, farBreakwater.x1 - 0.5)
    const depthMix = rng.range(0, 1)
    const z = outerSide
      ? farBreakwater.z - farBreakwater.width / 2 - 0.2 - depthMix * 0.9
      : farBreakwater.z + farBreakwater.width / 2 + 0.1 + depthMix * 0.5
    const y = -0.35 - depthMix * 1.6 - rng.range(0, 0.4)
    const scale = rng.range(0.55, 1)
    // 乱石三轴随机欧拉角在缩放之后依次抽取，与原版 fu 实参顺序一致
    const rotX = rng.range(0, 1.5)
    const rotY = rng.range(0, 3)
    const rotZ = rng.range(0, 1.5)
    tidalBlocks.add(
      unitBox,
      hazed('#8f9c9a', 0.2),
      composeTransform(x, y, z, scale, scale * 0.8, scale, rotX, rotY, rotZ)
    )
  }

  // 远堤水下连续基床
  addTidalBlock(
    (farBreakwater.x0 + farBreakwater.x1) / 2,
    (farBaseY - 1.1) / 2,
    farBreakwater.z - 1.05,
    farBreakwater.x1 - farBreakwater.x0 - 0.4,
    -1.1 - farBaseY,
    1,
    '#647877'
  )

  // 远堤西端小航标（白/绿圆台叠层，顶部浅青灯芯）
  {
    const x = farBreakwater.x0 + 0.8
    const baseY = farBreakwater.y
    const whitePaint = materials.paint('#' + hazed('#f7f6ee', 0.15).getHexString(), {
      gloss: 0.4,
      emissive: 0.08
    })
    const greenPaint = materials.paint('#' + hazed('#3f9c80', 0.2).getHexString(), {
      gloss: 0.5,
      emissive: 0.08
    })
    kit.cyl(root, 0.42, 0.48, 0.24, whitePaint, x, baseY + 0.12, farBreakwater.z, 12)
    kit.cyl(root, 0.19, 0.27, 0.9, whitePaint, x, baseY + 0.69, farBreakwater.z, 14)
    kit.cyl(root, 0.205, 0.225, 0.26, greenPaint, x, baseY + 0.76, farBreakwater.z, 14)
    kit.cyl(root, 0.32, 0.32, 0.07, greenPaint, x, baseY + 1.17, farBreakwater.z, 14)
    kit.cyl(
      root,
      0.15,
      0.15,
      0.24,
      materials.paint('#bfe9d6', { emissive: 0.35, gloss: 0.8 }),
      x,
      baseY + 1.32,
      farBreakwater.z,
      10
    )
    kit.cyl(root, 0.02, 0.21, 0.18, greenPaint, x, baseY + 1.53, farBreakwater.z, 12)
  }

  // 远堤栏杆上的两处停栖点（原版 1924–1925 行）
  ctx.addPerch(root, 6, farBreakwater.y + 0.02, farBreakwater.z + 0.2, 'rail')
  ctx.addPerch(root, 17.5, farBreakwater.y + 0.02, farBreakwater.z + 0.15, 'rail')

  // ── 四脚消波块：几何、配色、四面体方向与摆放器（原版 V/mt/L/I/et/gt/bt/Ut/Mt） ──
  /** 四脚消波块合并几何（原版 V = zw()） */
  const tetrapodGeometry = ownership.ownGeometry(createTetrapodGeometry())
  /** 消波块四种混凝土色 */
  const tetrapodColors = ['#dde0da', '#d3d8d3', '#e4e5de', '#c9d0cc']
  /** 正四面体四方向（原版 L = Qg()），首方向朝上用于 setFromUnitVectors */
  const tetraDirections = createTetrahedronVertices()
  const upAxis = new Vector3(0, 1, 0)
  const orientation = new Quaternion()
  const twist = new Quaternion()
  const euler = new Euler()
  const placementMatrix = new Matrix4()
  const placementPosition = new Vector3()
  const placementScale = new Vector3()

  /**
   * 摆放一块消波块（原版 Mt）
   *
   * 随机姿态分两支但每块都恰好消耗 4 次随机：65% 概率“先绕 y 自转、再做 ±0.35 小倾角”，
   * 否则三轴各抽 [0,6.3) 完全随机朝向；随后合成为矩阵加入潮痕合并器。
   *
   * @param x 中心 x
   * @param y 中心 y
   * @param z 中心 z
   * @param scale 统一缩放
   * @param color 顶点色
   */
  function placeTetrapod(
    x: number,
    y: number,
    z: number,
    scale: number,
    color: HarborVertexColor
  ): void {
    if (rng() < 0.65) {
      orientation.setFromUnitVectors(tetraDirections[0], upAxis)
      twist.setFromAxisAngle(upAxis, rng.range(0, Math.PI * 2))
      orientation.premultiply(twist)
      twist.setFromEuler(euler.set(rng.range(-0.35, 0.35), 0, rng.range(-0.35, 0.35)))
      orientation.premultiply(twist)
    } else {
      orientation.setFromEuler(euler.set(rng.range(0, 6.3), rng.range(0, 6.3), rng.range(0, 6.3)))
    }
    placementMatrix.compose(
      placementPosition.set(x, y, z),
      orientation,
      placementScale.set(scale, scale, scale)
    )
    tidalBlocks.add(tetrapodGeometry, color, placementMatrix)
  }

  /**
   * 消波块允许水域边界（原版 Dt）
   *
   * 排除东侧码头外沿禁区，以及 x∈(16,26.2) 且 z>6.6 的斜坡/近岸缺口。
   *
   * @param x 候选点 x
   * @param z 候选点 z
   */
  function isTetrapodWater(x: number, z: number): boolean {
    return x <= 28.65 && z >= -25.6 && z <= 8.55 && !(x < 26.2 && z > 6.6 && x > 16)
  }

  // ── 四个消波块堆区：分环带拒绝采样（原版 TETRAPOD_ZONES.forEach） ──
  layout.TETRAPOD_ZONES.forEach((zone, zoneIndex) => {
    /** 后两区位于外海堤外侧，额外排除近岸浅水 */
    const offshore = zoneIndex >= 2
    /** 每个环带 [基准中心高度, 目标数量]，由内到外逐带缩小采样半径 */
    const tiers: readonly (readonly [number, number])[] = offshore
      ? [
          [-3.9, 3],
          [-2.8, 3],
          [-1.6, 3],
          [-0.45, 3],
          [0.65, 2]
        ]
      : zoneIndex === 0
        ? [
            [-4.05, 6],
            [-2.95, 6],
            [-1.8, 6],
            [-0.65, 5],
            [0.45, 4],
            [1.25, 1]
          ]
        : [
            [-4.05, 11],
            [-2.95, 10],
            [-1.8, 9],
            [-0.6, 9],
            [0.45, 7],
            [1.3, 3]
          ]
    tiers.forEach(([tierY, targetCount], tierIndex) => {
      const ringRadius = zone.r * (1.08 - (tierIndex / tiers.length) * 0.55)
      /** 本环带已接受的水面投影点 [x, z] */
      const spots: [number, number][] = []
      for (let attempt = 0; attempt < 600 && spots.length < targetCount; attempt++) {
        const angle = rng.range(0, Math.PI * 2)
        const radius = Math.sqrt(rng()) * ringRadius
        const px = zone.x + Math.cos(angle) * radius
        const pz = zone.z + Math.sin(angle) * radius
        if (!isTetrapodWater(px, pz)) continue
        if (offshore && pz > -22.25) continue
        // 后 300 次尝试放宽最小间距至 1m，前 301 次为 1.55m
        const minGap = attempt > 300 ? 1 : 1.55
        if (spots.some(([otherX, otherZ]) => Math.hypot(otherX - px, otherZ - pz) < minGap)) {
          continue
        }
        spots.push([px, pz])
      }
      for (const [px, pz] of spots) {
        const scale = rng.range(0.9, 1.04)
        // 随机顺序：缩放 → 高度抖动 → 颜色 → placeTetrapod 内 4 次姿态抽取
        const y = tierY + rng.range(-0.18, 0.18)
        const color = rng.pick(tetrapodColors)
        placeTetrapod(px, y, pz, scale, color)
        // 仅最外环带、且前两个近景堆区登记随机停栖点；条件不成立不消耗随机数
        if (tierIndex === tiers.length - 1 && zoneIndex < 2 && rng() < 0.6) {
          ctx.addPerch(root, px, tierY + 1.3 * scale, pz, 'rail')
        }
      }
    })
  })

  // 远堤外海侧零散消波块：x 步长为下一次随机；即使最后一次循环也会消耗步长随机数
  for (let x = farBreakwater.x0 + 3; x < farBreakwater.x1 - 1.5; x += rng.range(1.1, 3.2)) {
    const y = rng.range(-0.25, 0.05)
    const z = farBreakwater.z - rng.range(1.05, 1.45)
    const scale = rng.range(0.44, 0.55)
    placeTetrapod(x, y, z, scale, hazed('#d5dad5', 0.3))
  }

  // 原版末尾：(f.build(t,u), m.build(t,i))：先潮痕顶点色合并网格，再风摆海藻网格
  tidalBlocks.build(root, tidalMaterial)
  swayTriangles.build(root, materials, (geometry) => ownership.ownGeometry(geometry))
}
