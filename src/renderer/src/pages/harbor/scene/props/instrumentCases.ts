/**
 * 港景乐器箱与透明沙滩伞 — 原版 props 的 Ex 段
 *
 * - 两只金属乐器箱（圆角箱体/箱盖、压缝胶条、锁扣、提手、包角与铆钉、三张贴纸）
 * - 橙色与粉色水壶、帆布小袋与瓶盖等小配件
 * - 薄荷绿保温瓶与橙色水杯
 * - 两张散落在地上的《潮騒の放課後》乐谱（Canvas 五线谱/音符/红色批注）
 * - 透明圆顶沙滩伞：64 段花瓣形伞布（玻璃雨痕着色器）、双圈滚边、8 根伞骨与伞柄、
 *   230 颗实例化水珠（InstancedMesh + unlit 半透明材质）、5 只呼吸闪烁的萤火光晕、
 *   3 个沿伞沿滴落的水滴点
 */
import type { Group, Material, MeshToonMaterial, Sprite, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { FONT, FONT_SERIF, type HarborPropFx, type HarborPropRegistry } from './propKit'

/**
 * 构建乐器箱与沙滩伞（原版 Ex）
 *
 * @param ctx 港景构建上下文
 * @param root props 根 Group
 * @param propFx 贴花/做旧辅助
 * @param registry 资源归属登记器
 */
export function buildInstrumentCases(
  ctx: HarborBuildContext,
  root: Group,
  propFx: HarborPropFx,
  registry: HarborPropRegistry
): void {
  const { THREE: three, geo, paint, mats, fx, L, PAL } = ctx
  const quayY = L.QUAY_Y
  const rng = geo.rng(2024)

  // ── 材质 ─────────────────────────────────────────
  const pale = paint('#e7eef0', { gloss: 1, emissive: 0.08 })
  const slate = paint('#54656f', { gloss: 1 })
  const nearBlack = paint('#2b3338', { gloss: 0.5 })
  const brass = paint(PAL.brass, { gloss: 1, emissive: 0.15 })
  /** 透明底贴纸：128×128 CanvasTexture → textured(transparent, emissive .15, gloss .3) */
  const sticker = (
    draw: (painter: CanvasRenderingContext2D, width: number, height: number) => void
  ): MeshToonMaterial =>
    mats.textured(geo.canvasTexture(128, 128, draw), {
      transparent: true,
      emissive: 0.15,
      gloss: 0.3
    })
  // 徽章：米白圆底 + 金色放射星芒
  const emblem = sticker((painter) => {
    painter.fillStyle = '#fdf7e6'
    painter.beginPath()
    painter.arc(64, 64, 62, 0, 7)
    painter.fill()
    painter.fillStyle = '#f2b32e'
    painter.beginPath()
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5
      const radius = i % 2 ? 22 : 50
      painter.lineTo(64 + Math.cos(angle) * radius, 68 + Math.sin(angle) * radius)
    }
    painter.fill()
  })
  // 吹奏乐部蓝底名牌（原版不设 textBaseline）
  const schoolLabel = sticker((painter) => {
    painter.fillStyle = '#2f7f9e'
    painter.fillRect(4, 30, 120, 68)
    painter.fillStyle = '#fdf7e6'
    painter.font = `bold 27px ${FONT}`
    painter.textAlign = 'center'
    painter.fillText('\u6C50\u898B\u9AD8\u6821', 64, 60)
    painter.fillText('\u5439\u594F\u697D\u90E8', 64, 90)
  })
  // 粉色小动物脸贴纸
  const animalFace = sticker((painter) => {
    painter.fillStyle = '#e98f8a'
    painter.beginPath()
    painter.arc(64, 64, 60, 0, 7)
    painter.fill()
    painter.fillStyle = '#fff6ea'
    painter.beginPath()
    painter.arc(64, 72, 34, 0, 7)
    painter.fill()
    painter.beginPath()
    painter.moveTo(32, 56)
    painter.lineTo(38, 24)
    painter.lineTo(62, 42)
    painter.fill()
    painter.beginPath()
    painter.moveTo(96, 56)
    painter.lineTo(90, 24)
    painter.lineTo(66, 42)
    painter.fill()
    painter.fillStyle = '#40333a'
    for (const eyeX of [50, 78]) {
      painter.beginPath()
      painter.arc(eyeX, 70, 5, 0, 7)
      painter.fill()
    }
    painter.fillRect(60, 82, 8, 4)
  })

  /** 贴纸描述：[贴图材质, 平面局部 x, 平面局部 z, 边长, 绕法线旋转] */
  type CaseSticker = [Material, number, number, number, number]

  /**
   * 构建一只乐器箱（原版 Ex 的 w）
   *
   * @param x 世界 x
   * @param z 世界 z
   * @param ry 偏航
   * @param width 箱宽（B）
   * @param height 箱高（A）
   * @param depth 箱深（C）
   * @param color 箱壳颜色
   * @param decals 箱盖顶面的贴纸列表
   * @returns 乐器箱组（缩放 1.14）
   */
  function addInstrumentCase(
    x: number,
    z: number,
    ry: number,
    width: number,
    height: number,
    depth: number,
    color: string,
    decals: CaseSticker[]
  ): Group {
    const box = geo.group(root, x, quayY, z, ry)
    box.scale.setScalar(1.14)
    const shell = paint(color, { gloss: 0.9 })
    const base = 0.05
    // 下半箱体与上盖（两只圆角盒 + 黑色压缝条）
    geo.rbox(box, width, height * 0.58, depth, 0.09, shell, 0, base + height * 0.29, 0)
    geo.rbox(box, width, height * 0.4, depth, 0.09, shell, 0, base + height * 0.8, 0)
    geo.box(box, width - 0.04, 0.05, depth - 0.04, nearBlack, 0, base + height * 0.59, 0)
    // 压缝上下两道浅色包边（前后 + 左右）
    for (const band of [height * 0.555, height * 0.625]) {
      for (const side of [-1, 1]) {
        geo.bar(
          box,
          [-width / 2 + 0.06, base + band, side * (depth / 2)],
          [width / 2 - 0.06, base + band, side * (depth / 2)],
          0.022,
          pale
        )
        geo.bar(
          box,
          [side * (width / 2), base + band, -depth / 2 + 0.06],
          [side * (width / 2), base + band, depth / 2 - 0.06],
          0.022,
          pale
        )
      }
    }
    // 顶盖三条纵向加强筋
    for (const offset of [-1, 0, 1]) {
      geo.rbox(
        box,
        width * 0.8,
        0.035,
        0.075,
        0.015,
        pale,
        0,
        base + height + 0.005,
        offset * depth * 0.29
      )
    }
    // 八个圆角包角与铆钉
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        for (const cornerY of [0.07, height - 0.07]) {
          geo.rbox(
            box,
            0.17,
            0.15,
            0.17,
            0.05,
            slate,
            sx * (width / 2 - 0.065),
            base + cornerY,
            sz * (depth / 2 - 0.065)
          )
          geo.sphere(
            box,
            0.018,
            pale,
            sx * (width / 2 + 0.021),
            base + cornerY,
            sz * (depth / 2 - 0.065),
            6
          )
        }
      }
    }
    // 四只黑色脚垫
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        geo.cyl(
          box,
          0.05,
          0.06,
          0.06,
          nearBlack,
          sx * (width / 2 - 0.22),
          0.03,
          sz * (depth / 2 - 0.14),
          8
        )
      }
    }
    // 正面两只搭扣（底座、锁片、横向圆柱锁杆）
    for (const offset of [-0.3, 0.3]) {
      geo.rbox(
        box,
        0.17,
        0.21,
        0.05,
        0.015,
        pale,
        offset * width,
        base + height * 0.58,
        depth / 2 + 0.028
      )
      geo.box(
        box,
        0.1,
        0.055,
        0.03,
        nearBlack,
        offset * width,
        base + height * 0.54,
        depth / 2 + 0.057
      )
      const latchPin = geo.cyl(
        box,
        0.025,
        0.025,
        0.2,
        slate,
        offset * width,
        base + height * 0.69,
        depth / 2 + 0.035,
        8
      )
      latchPin.rotation.z = Math.PI / 2
    }
    // 正面提手：黑色弧形软管 + 两只灰色固定座
    const handleY = base + height * 0.46
    geo.tube(
      box,
      [
        [-0.22, handleY, depth / 2 + 0.02],
        [-0.17, handleY, depth / 2 + 0.15],
        [0, handleY, depth / 2 + 0.17],
        [0.17, handleY, depth / 2 + 0.15],
        [0.22, handleY, depth / 2 + 0.02]
      ],
      0.042,
      nearBlack,
      24,
      8
    )
    for (const offset of [-0.22, 0.22]) {
      geo.rbox(box, 0.1, 0.11, 0.06, 0.02, slate, offset, handleY, depth / 2 + 0.02)
    }
    // 顶面贴纸：平铺于箱盖上方，关闭投影
    decals.forEach(([texture, localX, localZ, size, rotation]) => {
      const decal = propFx.decal(box, size, size, texture, localX, base + height + 0.028, localZ)
      decal.rotation.set(-Math.PI / 2, 0, rotation)
      decal.castShadow = false
    })
    return box
  }

  // ── 两只乐器箱 ────────────────────────────────────
  const cases = L.PROPS.instrumentCases
  const caseA = addInstrumentCase(cases.x - 0.2, cases.z - 0.65, 0.3, 2.55, 0.52, 0.76, '#94a5b2', [
    [emblem, 0.72, 0.11, 0.3, 0.3],
    [schoolLabel, -0.55, -0.1, 0.44, -0.12]
  ])
  const caseB = addInstrumentCase(
    cases.x + 0.22,
    cases.z + 0.72,
    0.22,
    1.75,
    0.66,
    0.96,
    '#7f919f',
    [
      [animalFace, 0.42, -0.14, 0.34, 0.2],
      [emblem, -0.45, 0.2, 0.2, -0.5]
    ]
  )
  // ── 小配件：橙色挂绳水杯（caseB）与粉色水壶/瓶盖（caseA） ──
  geo.tube(
    caseB,
    [
      [0.14, 0.38, 0.65],
      [0.3, 0.3, 0.7],
      [0.36, 0.18, 0.68]
    ],
    0.014,
    paint(PAL.orange),
    10,
    5
  )
  const cupLid = geo.rbox(
    caseB,
    0.2,
    0.13,
    0.025,
    0.01,
    paint('#fdf4dc', { emissive: 0.2 }),
    0.42,
    0.11,
    0.69
  )
  cupLid.rotation.z = -0.5
  geo.tube(
    caseA,
    [
      [-0.14, 0.3, 0.56],
      [-0.26, 0.2, 0.62],
      [-0.27, 0.11, 0.6]
    ],
    0.012,
    paint(PAL.pink),
    10,
    5
  )
  geo.sphere(caseA, 0.085, paint('#fff0f0', { gloss: 0.5, emissive: 0.25 }), -0.27, 0.09, 0.6, 12)
  for (const offset of [-0.04, 0.04]) {
    geo.sphere(caseA, 0.03, paint('#e98f8a', { emissive: 0.2 }), -0.27 + offset, 0.17, 0.6, 8)
  }

  // ── 薄荷绿保温瓶与橙色随行杯 ──────────────────────
  {
    const thermos = geo.group(root, cases.x + 2.15, quayY, cases.z + 0.4)
    geo.cyl(
      thermos,
      0.11,
      0.11,
      0.38,
      paint('#7fd6c4', { gloss: 1, emissive: 0.3 }),
      0,
      0.19,
      0,
      16
    )
    geo.cyl(thermos, 0.113, 0.113, 0.14, paint('#f6f4ea', { gloss: 0.6 }), 0, 0.22, 0, 16)
    geo.cyl(
      thermos,
      0.045,
      0.108,
      0.13,
      paint('#cdeee8', { gloss: 1, emissive: 0.25 }),
      0,
      0.445,
      0,
      16
    )
    geo.cyl(thermos, 0.048, 0.048, 0.05, paint(PAL.blue, { gloss: 0.8 }), 0, 0.535, 0, 12)
    geo.cyl(thermos, 0.115, 0.115, 0.04, paint(PAL.blue), 0, 0.26, 0, 16)
    geo.cyl(thermos, 0.1, 0.1, 0.3, paint(PAL.orange, { gloss: 0.9 }), 0.34, 0.15, 0.18, 14)
    geo.cyl(thermos, 0.092, 0.092, 0.02, pale, 0.34, 0.305, 0.18, 14)
    geo.bar(thermos, [0.34, 0.3, 0.18], [0.4, 0.55, 0.14], 0.012, paint('#f6f4ea'), 5)
  }

  // ── 两张乐谱与压纸小石头 ──────────────────────────
  {
    const scoreMap = geo.canvasTexture(256, 340, (painter, width, height) => {
      painter.fillStyle = '#fbf8ec'
      painter.fillRect(0, 0, width, height)
      painter.fillStyle = '#2b3a44'
      painter.font = `bold 24px ${FONT_SERIF}`
      painter.textAlign = 'center'
      painter.fillText('\u6F6E\u9A12\u306E\u653E\u8AB2\u5F8C', width / 2, 34)
      painter.strokeStyle = '#4a5a64'
      painter.lineWidth = 1.5
      // 六行五线谱，每行九枚音符
      for (let staff = 0; staff < 6; staff++) {
        const top = 62 + staff * 44
        for (let line = 0; line < 5; line++) {
          painter.beginPath()
          painter.moveTo(16, top + line * 6)
          painter.lineTo(width - 16, top + line * 6)
          painter.stroke()
        }
        for (let note = 0; note < 9; note++) {
          const nx = 36 + note * 23
          const ny = top + 3 + ((note * 5 + staff * 3) % 7) * 3
          painter.beginPath()
          painter.ellipse(nx, ny, 4.6, 3.4, -0.4, 0, 7)
          painter.fill()
          painter.beginPath()
          painter.moveTo(nx + 4, ny)
          painter.lineTo(nx + 4, ny - 20)
          painter.stroke()
        }
      }
      // 红笔圈出的乐句
      painter.strokeStyle = '#e0524a'
      painter.lineWidth = 3
      painter.beginPath()
      painter.ellipse(190, 150, 34, 18, 0.1, 0, 7)
      painter.stroke()
    })
    const scoreMaterial = mats.textured(scoreMap, { side: three.DoubleSide, emissive: 0.14 })
    const scoreA = propFx.decal(
      root,
      0.62,
      0.84,
      scoreMaterial,
      cases.x + 2,
      quayY + 0.022,
      cases.z - 0.85
    )
    scoreA.rotation.set(-Math.PI / 2, 0, -0.4)
    const scoreB = propFx.decal(
      root,
      0.62,
      0.84,
      scoreMaterial,
      cases.x + 2.18,
      quayY + 0.03,
      cases.z - 0.72
    )
    scoreB.rotation.set(-Math.PI / 2, 0, -0.95)
    scoreA.castShadow = scoreB.castShadow = false
    geo
      .sphere(
        root,
        0.13,
        paint(PAL.rock, { gloss: 0.6 }),
        cases.x + 2.15,
        quayY + 0.09,
        cases.z - 0.75,
        10
      )
      .scale.set(1.3, 0.6, 1)
  }

  // ═══ 透明沙滩伞 ══════════════════════════════════
  /** 原版 Ex 的 _：伞面、伞骨、伞杆、雨珠、萤火光晕与滴水点 */
  function buildUmbrella(): void {
    const spot = L.PROPS.umbrella
    const rimRadius = 1.12 // T
    const domeDrop = 0.64 // P
    const shaftLen = 1.95 // B
    const tiltBase = Math.atan2(shaftLen - domeDrop, rimRadius) // A
    const pivotY = quayY + L.CURB.h + 0.04 // C
    const armLen = Math.hypot(rimRadius, shaftLen - domeDrop) // U
    const pivotSwing = Math.asin((pivotY - (quayY + 0.02)) / armLen) // X
    // 伞杆根部落在路缘石内：先斜插入土，再由 H 组回正到伞顶
    const foot = geo.group(root, spot.x + 0.45, pivotY, spot.z - 0.42, Math.atan2(-0.55, -0.84))
    const tilt = geo.group(foot)
    tilt.rotation.z = -(tiltBase + pivotSwing)
    const hub = geo.group(tilt, 0, shaftLen, 0)
    const grey = paint('#c3d0d6', { gloss: 1, emissive: 0.1 })
    const ivory = paint('#f6f8f4', { gloss: 0.9, emissive: 0.18 })
    /** 八瓣伞沿的波浪起伏函数 */
    const scallopAt = (theta: number): number => Math.sin(((theta / (Math.PI / 4)) % 1) * Math.PI)
    /**
     * 伞面参数化：rho 为从伞顶(0)到伞沿(1)的相对半径，theta 为周向角
     *
     * @param rho 相对半径
     * @param theta 周向角（弧度）
     * @param target 写入目标（默认新建）
     * @returns 伞面上的点（局部于 hub 组）
     */
    const surfacePoint = (
      rho: number,
      theta: number,
      target: Vector3 = new three.Vector3()
    ): Vector3 => {
      const scallop = scallopAt(theta)
      const radial = rimRadius * rho * (1 - 0.075 * scallop * rho)
      return target.set(
        Math.cos(theta) * radial,
        -domeDrop * rho * rho + 0.05 * scallop * rho * (1 - rho),
        Math.sin(theta) * radial
      )
    }
    // ── 伞布网格：9 环 × 64 段 ──────────────────────
    const rings = 9
    const segments = 64
    const positions: number[] = []
    const indices: number[] = []
    const probe = new three.Vector3()
    for (let ring = 0; ring <= rings; ring++) {
      for (let seg = 0; seg <= segments; seg++) {
        surfacePoint(ring / rings, (seg / segments) * Math.PI * 2 + 1e-5, probe)
        positions.push(probe.x, probe.y, probe.z)
      }
    }
    for (let ring = 0; ring < rings; ring++) {
      for (let seg = 0; seg < segments; seg++) {
        const a = ring * (segments + 1) + seg
        const b = a + segments + 1
        indices.push(a, a + 1, b, a + 1, b + 1, b)
      }
    }
    const canopyGeometry = registry.own(new three.BufferGeometry())
    canopyGeometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3))
    canopyGeometry.setIndex(indices)
    canopyGeometry.computeVertexNormals()
    const canopy = geo.mesh(
      hub,
      canopyGeometry,
      mats.glass({ tint: '#c2ecf8', opacity: 0.4, streak: 0.7 })
    )
    canopy.layers.set(ctx.LAYER_NOREFLECT)
    canopy.userData.noMerge = true
    // ── 伞沿双圈滚边：白色粗边 + 内侧浅蓝细边（各 64 个采样点，闭合管） ──
    const rimPoints: Vector3[] = []
    for (let i = 0; i < 64; i++) rimPoints.push(surfacePoint(1, (i / 64) * Math.PI * 2 + 1e-5))
    geo.tube(hub, rimPoints, 0.038, ivory, 128, 6, true)
    geo.tube(
      hub,
      rimPoints.map((_, i) =>
        surfacePoint(0.9, (i / 64) * Math.PI * 2 + 1e-5).add(new three.Vector3(0, 0.006, 0))
      ),
      0.016,
      paint('#7fc8e8', { gloss: 0.9, emissive: 0.2 }),
      128,
      5,
      true
    )
    // ── 八根伞骨 + 骨端珠 + 撑杆 ────────────────────
    for (let rib = 0; rib < 8; rib++) {
      const theta = (rib / 8) * Math.PI * 2 + 1e-5
      const ribPoints: Vector3[] = []
      for (let step = 0; step <= 8; step++) {
        ribPoints.push(surfacePoint(step / 8, theta).add(new three.Vector3(0, -0.008, 0)))
      }
      geo.tube(hub, ribPoints, 0.017, grey, 20, 5)
      geo.sphere(
        hub,
        0.037,
        ivory,
        ribPoints[8].x * 1.015,
        ribPoints[8].y,
        ribPoints[8].z * 1.015,
        8
      )
      const strutEnd = surfacePoint(0.56, theta).add(new three.Vector3(0, -0.02, 0))
      geo.bar(hub, [0, -0.72, 0], strutEnd, 0.012, grey, 5)
    }
    // ── 伞顶帽、通风口、中棒、下巢、J 形伞柄与腕绳 ────
    geo.cyl(hub, 0.035, 0.085, 0.09, ivory, 0, 0.035, 0, 12)
    geo.cyl(hub, 0.012, 0.034, 0.17, ivory, 0, 0.16, 0, 8)
    geo.bar(hub, [0, 0.05, 0], [0, -shaftLen + 0.34, 0], 0.033, grey, 8)
    geo.cyl(hub, 0.066, 0.066, 0.13, ivory, 0, -0.72, 0, 12)
    geo.tube(
      hub,
      [
        [0, -shaftLen + 0.42, 0],
        [0, -shaftLen + 0.12, 0],
        [0.04, -shaftLen + 0.01, 0],
        [0.14, -shaftLen - 0, 0],
        [0.22, -shaftLen + 0.07, 0],
        [0.23, -shaftLen + 0.19, 0]
      ],
      0.068,
      ivory,
      32,
      10
    )
    geo.sphere(hub, 0.07, ivory, 0.23, -shaftLen + 0.19, 0, 10)
    geo.cyl(hub, 0.076, 0.076, 0.07, paint(PAL.blue, { gloss: 0.8 }), 0, -shaftLen + 0.42, 0, 12)
    geo.tube(
      hub,
      [
        [0, -shaftLen + 0.4, 0.07],
        [0.03, -shaftLen + 0.28, 0.17],
        [0.02, -shaftLen + 0.14, 0.19]
      ],
      0.011,
      paint(PAL.red),
      10,
      5
    )
    geo.sphere(hub, 0.055, brass, 0.02, -shaftLen + 0.11, 0.19, 10)

    // ── 230 颗雨珠：沿伞沿 56 颗饱满水珠，伞面内侧 174 颗随机扁水珠 ──
    const dropletGeometry = registry.own(new three.SphereGeometry(1, 8, 6))
    const dropletMaterial = mats.unlit('#f6feff', { opacity: 0.92, depthWrite: false })
    const dropletCount = 230
    const droplets = new three.InstancedMesh(dropletGeometry, dropletMaterial, dropletCount)
    const matrix = new three.Matrix4()
    const quaternion = new three.Quaternion()
    const dropletScale = new three.Vector3()
    const dropletNormal = new three.Vector3()
    const dropletPos = new three.Vector3()
    const forwardZ = new three.Vector3(0, 0, 1)
    for (let i = 0; i < dropletCount; i++) {
      const onRim = i < 56
      const theta = onRim ? (i / 56) * Math.PI * 2 + rng.range(-0.03, 0.03) : rng() * Math.PI * 2
      const rho = onRim ? 1 : Math.sqrt(rng.range(0.03, 0.98))
      surfacePoint(rho, theta, dropletPos)
      // 旋转抛物面法线近似：(2ρ·x/T², 1, 2ρ·z/T²)
      dropletNormal
        .set(
          (dropletPos.x * 2 * domeDrop) / (rimRadius * rimRadius),
          1,
          (dropletPos.z * 2 * domeDrop) / (rimRadius * rimRadius)
        )
        .normalize()
      const radius = onRim ? rng.range(0.022, 0.034) : rng.range(0.009, 0.027)
      if (onRim) {
        // 沿沿口垂挂的饱满水滴
        dropletPos.y -= 0.036
        quaternion.identity()
        dropletScale.set(radius * 0.8, radius * 1.35, radius * 0.8)
      } else {
        // 贴附在伞面上的扁水珠，Z 轴对齐法线
        dropletPos.addScaledVector(dropletNormal, 0.012)
        quaternion.setFromUnitVectors(forwardZ, dropletNormal)
        dropletScale.set(radius, radius, radius * 0.55)
      }
      droplets.setMatrixAt(i, matrix.compose(dropletPos, quaternion, dropletScale))
    }
    droplets.layers.set(ctx.LAYER_NOREFLECT)
    droplets.renderOrder = 12
    hub.add(droplets)
    registry.track(droplets)

    // ── 五只伞下萤火光晕：亮度随时间与天气日照呼吸闪烁 ──
    const fireflies: Sprite[] = []
    for (const [rho, theta] of [
      [0.55, 0.7],
      [0.82, 2.9],
      [0.4, 4.4],
      [0.9, 5.5],
      [0.72, 1.9]
    ]) {
      surfacePoint(rho, theta, dropletPos)
      const sprite = fx.glow(
        hub,
        dropletPos.x,
        dropletPos.y + 0.05,
        dropletPos.z,
        '#ffe6a8',
        0.24,
        0.8
      )
      registry.track(sprite.material)
      fireflies.push(sprite)
    }
    ctx.onUpdate((time) => {
      fireflies.forEach((sprite, index) => {
        sprite.material.opacity =
          0.15 +
          0.85 *
            Math.pow(Math.max(0, Math.sin(time * (0.9 + index * 0.23) + index * 2.1)), 6) *
            ctx.weather.sun
      })
    })
    // ── 三个沿伞沿垂滴的滴水点（间隔 2.6 / 3.3 / 4.5 秒） ──
    for (const [theta, interval] of [
      [0.75, 2.6],
      [-0.9, 3.3],
      [1.7, 4.5]
    ]) {
      surfacePoint(1, theta, dropletPos)
      ctx.addDrip(hub, dropletPos.x, dropletPos.y - 0.06, dropletPos.z, interval)
    }
  }

  buildUmbrella()
}
