/**
 * 港景地形 — 码头铺面与护轮坎（原版 Dg / Sw / ww）
 *
 * 码头面是整块 ShapeGeometry 湿地面（湿地面材质由 yc 提供），其上依次铺：
 * - 折断的伸缩缝/车道线/边缘线（沿路径逐段生成的细长盒，不参与反射）
 * - 44 块不规则修补色斑与 520 个小圆污渍
 * - 系船柱底座色斑与三条金属固定片
 * - 三块矩形盖板、九处龟裂、排水篦子、圆形井盖
 * - 地面「１〜４」编号（CanvasTexture 做旧数字，透明贴花）
 * - 八处碎石与落叶（二十面体 / 七边形圆片）
 *
 * 护轮坎沿码头临水边缘分段挤出带倒角的截面，随机在端部留缺口并塞入苔藓碎石，
 * 最后生成平铺的警示条纹 CanvasTexture 贴到坎体上。
 */
import type { CanvasTexture, Material, Mesh, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborTerrainScope } from './types'
import { FONT } from './wallFrame'

/**
 * 构建码头铺面（原版 Dg）
 *
 * 使用独立随机序列 rng(905)；湿地面材质取 scope.wetGround（PAL.concrete 底色）。
 *
 * @param scope 地形构建作用域
 */
export function addQuayDeck(scope: HarborTerrainScope): void {
  const { ctx, root, owned, wetGround } = scope
  const { THREE, geo, paint, mats, L, PAL } = ctx
  const rng = geo.rng(905)
  const quayY = L.QUAY_Y
  const slipway = L.SLIPWAY

  // ── 码头面：L 形铺面轮廓（挖去下水斜坡与港池），湿地面材质 ──────────
  const deckShape = new THREE.Shape()
  const deckOutline: [number, number][] = [
    [-30, 30],
    [30, 30],
    [30, 10],
    [slipway.x1, 10],
    [slipway.x1, slipway.z1],
    [slipway.x0, slipway.z1],
    [slipway.x0, 10],
    [-12, 10],
    [-12, -30],
    [-30, -30]
  ]
  deckOutline.forEach(([x, z], index) => {
    if (index) deckShape.lineTo(x, -z)
    else deckShape.moveTo(x, -z)
  })
  const deckGeometry = owned.geometry(new THREE.ShapeGeometry(deckShape))
  deckGeometry.rotateX(-Math.PI / 2)
  const deck = geo.mesh(
    root,
    deckGeometry,
    wetGround.material({ color: PAL.concrete }),
    0,
    quayY,
    0
  )
  deck.castShadow = false
  deck.layers.set(ctx.LAYER_NOREFLECT)

  /** 标记为不投影、且不参与反射（LAYER_NOREFLECT）的铺面细节对象 */
  const noReflect = (object: Mesh): Mesh => {
    object.castShadow = false
    object.layers.set(ctx.LAYER_NOREFLECT)
    return object
  }
  /** 判断平面点是否落在某个水洼椭圆内（按比例放大） */
  const insidePuddle = (x: number, z: number, scale = 1.12): boolean =>
    L.PUDDLES.some(
      (puddle) =>
        ((x - puddle.x) / (puddle.rx * scale)) ** 2 + ((z - puddle.z) / (puddle.rz * scale)) ** 2 <
        1
    )
  /** 判断平面点是否在可施工的码头面内（四周留边、位于 L 形区域且避开斜坡） */
  const onDeck = (x: number, z: number, margin = 0.6): boolean =>
    x > -30 + margin &&
    x < 30 - margin &&
    z < 30 - margin &&
    z > -30 + margin &&
    (z > 10 + margin || x < -12 - margin) &&
    !(x > slipway.x0 - 0.6 - margin && x < slipway.x1 + 0.6 + margin && z < slipway.z1 + margin)

  // ── 伸缩缝 / 车道线 / 边缘线：沿线段每 0.2m 采样，仅在有效码头面上生成 ──
  const seamPaint = paint('#a2afae', { gloss: 0.1 })
  const seamHighlight = paint('#e3e8e3', { gloss: 0.2 })
  /**
   * 沿 (x0,z0)→(x1,z1) 画出若干细长盒线段
   *
   * @param x0 起点 x
   * @param z0 起点 z
   * @param x1 终点 x
   * @param z1 终点 z
   * @param width 线宽
   * @param material 材质
   * @param y 高度（默认码头面）
   * @param thickness 盒厚（默认 0.014）
   * @param dash 虚线周期（0 = 实线）
   */
  const strokeLine = (
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    width: number,
    material: Material,
    y = quayY,
    thickness = 0.014,
    dash = 0
  ): void => {
    const totalLength = Math.hypot(x1 - x0, z1 - z0)
    const steps = Math.ceil(totalLength / 0.2)
    const angle = Math.atan2(-(z1 - z0), x1 - x0)
    let activeStart = -1
    for (let step = 0; step <= steps; step++) {
      const t = step / steps
      const px = x0 + (x1 - x0) * t
      const pz = z0 + (z1 - z0) * t
      let drawing = step < steps && onDeck(px, pz, 0.3) && !insidePuddle(px, pz, 1.05)
      if (drawing && dash && Math.floor((t * totalLength) / dash) % 2) drawing = false
      if (drawing && activeStart < 0) activeStart = t
      if (!drawing && activeStart >= 0) {
        const mid = (activeStart + t) / 2
        const segmentLength = (t - activeStart) * totalLength
        if (segmentLength > 0.15) {
          noReflect(
            geo.box(
              root,
              segmentLength,
              thickness,
              width,
              material,
              x0 + (x1 - x0) * mid,
              y,
              z0 + (z1 - z0) * mid,
              angle
            )
          )
        }
        activeStart = -1
      }
    }
  }

  // 前方码头：纵向伸缩缝（宽灰缝 + 靠左的浅色高光细线）
  for (const x of [-24, -17.6, -11.8, -5.9, 0, 6.2, 12.4, 26.6]) {
    strokeLine(x, 10.5, x, 30, 0.055, seamPaint)
    strokeLine(x + 0.05, 10.5, x + 0.05, 30, 0.025, seamHighlight, quayY + 0.001)
  }
  strokeLine(20.6, 19.5, 20.6, 30, 0.055, seamPaint)
  // 斜坡两侧的横向缝
  for (const z of [16.4, 23.2]) {
    strokeLine(-30, z, 30, z, 0.055, seamPaint, quayY + 5e-4)
    strokeLine(-30, z + 0.05, 30, z + 0.05, 0.025, seamHighlight, quayY + 0.0015)
  }
  // 左侧码头横向缝与一条纵向缝
  for (const z of [-13.5, -7, -0.5, 6]) strokeLine(-30, z, -12.5, z, 0.055, seamPaint, quayY + 5e-4)
  strokeLine(-21, -30, -21, 10, 0.055, seamPaint)

  // ── 不规则修补色斑（16 段极坐标抖动的闭合形状挤出成薄片）────────────
  /**
   * 生成一块不规则色斑/圆形污渍
   *
   * @param x 中心 x
   * @param z 中心 z
   * @param radiusX 沿 x 半径
   * @param radiusZ 沿 z 半径
   * @param material 材质
   * @param y 高度
   * @param rotation 绕 y 轴旋转
   * @returns 生成的网格
   */
  const addBlob = (
    x: number,
    z: number,
    radiusX: number,
    radiusZ: number,
    material: Material,
    y: number,
    rotation = 0
  ): Mesh => {
    const shape = new THREE.Shape()
    const segments = 16
    const phaseA = rng() * 6
    const phaseB = rng() * 6
    for (let i = 0; i <= segments; i++) {
      const angle = (i / segments) * Math.PI * 2
      const wobble =
        1 +
        0.22 * Math.sin(angle * 3 + phaseA) +
        0.14 * Math.sin(angle * 5 + phaseB) +
        rng.range(-0.08, 0.08)
      const px = Math.cos(angle) * radiusX * wobble
      const pz = Math.sin(angle) * radiusZ * wobble
      if (i === 0) shape.moveTo(px, pz)
      else if (i < segments) shape.lineTo(px, pz)
    }
    const geometry = owned.geometry(new THREE.ShapeGeometry(shape))
    geometry.rotateX(-Math.PI / 2)
    const blob = noReflect(geo.mesh(root, geometry, material, x, y, z))
    blob.rotation.y = rotation
    return blob
  }

  const blobTones = [paint('#c8d0ce'), paint('#cfd5d1'), paint('#cbd1cb'), paint('#c4cecd')]
  let blobCount = 0
  for (let attempt = 0; attempt < 500 && blobCount < 44; attempt++) {
    const x = rng.range(-29, 29)
    const z = rng.range(-29, 29)
    const radiusX = rng.range(0.25, 1.3)
    const radiusZ = radiusX * rng.range(0.35, 0.75)
    if (!onDeck(x, z, radiusX) || insidePuddle(x, z, 1.5)) continue
    addBlob(
      x,
      z,
      radiusX,
      radiusZ,
      rng.pick(blobTones),
      quayY + 0.006 + blobCount * 4e-5,
      rng() * 3
    )
    blobCount++
  }

  // ── 圆形小污渍（七边形圆片，随机压扁/拉长）──────────────────────────
  const spotTones = [paint('#bac6c6'), paint('#dbe0db')]
  const spotGeometry = owned.geometry(new THREE.CircleGeometry(1, 7))
  spotGeometry.rotateX(-Math.PI / 2)
  for (let attempt = 0; attempt < 520; attempt++) {
    const x = rng.range(-29, 29)
    const z = rng.range(-29, 29)
    if (!onDeck(x, z, 0.3) || insidePuddle(x, z)) continue
    const spot = noReflect(geo.mesh(root, spotGeometry, rng.pick(spotTones), x, quayY + 0.0095, z))
    const radius = rng.range(0.025, 0.085)
    spot.scale.set(radius, 1, radius * rng.range(0.6, 1))
  }

  // ── 系船柱底座：锈色不规则垫片 + 三条金属压条 ──────────────────────
  const bollardPad = paint('#c4a68c')
  const clampStrip = paint('#aab3b1', { gloss: 0.2 })
  for (const bollard of L.BOLLARDS) {
    addBlob(
      bollard.x + rng.range(-0.1, 0.1),
      bollard.z + rng.range(-0.1, 0.1),
      0.62,
      0.55,
      bollardPad,
      quayY + 0.0105,
      rng() * 3
    )
    const frontRow = bollard.z > 10.5
    for (let i = 0; i < 3; i++) {
      const offset = (i - 1) * 0.16
      const strip = frontRow
        ? geo.box(
            root,
            0.035,
            0.004,
            rng.range(0.3, 0.5),
            clampStrip,
            bollard.x + offset,
            quayY + 0.011,
            bollard.z - 0.55,
            rng.range(-0.3, 0.3)
          )
        : geo.box(
            root,
            rng.range(0.3, 0.45),
            0.004,
            0.035,
            clampStrip,
            bollard.x + 0.55,
            quayY + 0.011,
            bollard.z + offset,
            rng.range(-0.3, 0.3)
          )
      noReflect(strip)
    }
  }

  // ── 三块检修盖板：深色边框 + 浅色盖板 ──────────────────────────────
  const hatchTop = paint('#d9ddd8', { gloss: 0.1 })
  const hatches: [number, number, number, number, number][] = [
    [-3.5, 24.8, 2.6, 1.3, 0.03],
    [20.5, 27, 1.6, 1.1, -0.05],
    [-17.2, -4, 1.2, 1.8, 0.02]
  ]
  for (const [x, z, width, depth, rotation] of hatches) {
    noReflect(
      geo.box(root, width + 0.1, 0.012, depth + 0.1, seamPaint, x, quayY + 0.002, z, rotation)
    )
    noReflect(geo.box(root, width, 0.016, depth, hatchTop, x, quayY + 0.003, z, rotation))
  }

  // ── 混凝土地面龟裂：九条随机折线，每步一段渐细的深色细条 ───────────
  const crackPaint = paint('#8e9d9e')
  const crackSeeds: [number, number, number][] = [
    [-9.5, 19.5, 0.5],
    [7.5, 27, 2.6],
    [23, 24, -1.2],
    [-19, 6.5, 1.9],
    [12, 17.5, -0.4],
    [-24, 21, 1.2],
    [-15, -5.5, -1.5],
    [-1, 28, 0.2],
    [28, 27, 2.1]
  ]
  for (const [seedX, seedZ, seedHeading] of crackSeeds) {
    let x = seedX
    let z = seedZ
    let heading = seedHeading
    const count = rng.int(6, 11)
    for (let i = 0; i < count; i++) {
      const step = rng.range(0.18, 0.42)
      heading += rng.range(-0.7, 0.7)
      const nextX = x + Math.cos(heading) * step
      const nextZ = z + Math.sin(heading) * step
      if (onDeck(nextX, nextZ, 0.3) && !insidePuddle(nextX, nextZ)) {
        noReflect(
          geo.box(
            root,
            step * 1.08,
            0.005,
            0.028 * (1 - i / (count + 2)),
            crackPaint,
            (x + nextX) / 2,
            quayY + 0.0105,
            (z + nextZ) / 2,
            -heading
          )
        )
      }
      x = nextX
      z = nextZ
    }
  }

  // ── 前沿排水篦子：外框、内框、15 根格栅条、横梁 ─────────────────────
  const grateFrame = paint('#8b9798', { gloss: 0.5 })
  const grateDark = paint('#33474d', { gloss: 0.3 })
  const grateBar = paint(PAL.ironLight, { gloss: 0.7 })
  const grateZ = 28.4
  for (let x = -28.5; x < 28.4; x += 3) {
    const center = x + 1.5
    noReflect(geo.box(root, 2.96, 0.016, 0.46, grateFrame, center, quayY + 0.002, grateZ))
    noReflect(geo.box(root, 2.82, 0.018, 0.32, grateDark, center, quayY + 0.004, grateZ))
    for (let i = 0; i < 15; i++) {
      noReflect(
        geo.box(root, 0.07, 0.012, 0.32, grateBar, x + 0.14 + i * 0.195, quayY + 0.012, grateZ)
      )
    }
    noReflect(geo.box(root, 2.82, 0.012, 0.035, grateBar, center, quayY + 0.013, grateZ))
  }

  // ── 三处圆形井盖：外圈、盖面、两道同心环、八片径向防滑纹与中心条 ────
  const coverOuter = paint('#7f8c90', { gloss: 0.55 })
  const coverRing = paint('#5a686e', { gloss: 0.4 })
  const covers: [number, number][] = [
    [-17.2, 8.8],
    [8, 17.6],
    [23, 27]
  ]
  for (const [x, z] of covers) {
    noReflect(geo.cyl(root, 0.68, 0.68, 0.014, grateFrame, x, quayY + 0.004, z, 28))
    noReflect(geo.cyl(root, 0.6, 0.6, 0.018, coverOuter, x, quayY + 0.008, z, 28))
    for (const ring of [0.48, 0.3]) {
      const torus = noReflect(geo.torus(root, ring, 0.016, coverRing, x, quayY + 0.017, z, 4, 30))
      torus.rotation.x = Math.PI / 2
    }
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2
      noReflect(
        geo.box(
          root,
          0.16,
          0.008,
          0.05,
          coverRing,
          x + Math.cos(angle) * 0.39,
          quayY + 0.019,
          z + Math.sin(angle) * 0.39,
          -angle
        )
      )
    }
    for (const offset of [-0.12, 0.12]) {
      noReflect(geo.box(root, 0.1, 0.008, 0.05, grateDark, x + offset, quayY + 0.019, z))
    }
  }

  // ── 地面漆线：白色斑马线/停车线与黄色禁停边线 ────────────────────────
  const lineWhite = paint('#eef0e8', { gloss: 0.25 })
  const lineYellow = paint('#e8d58a', { gloss: 0.25 })
  strokeLine(-12, 12.4, 16.2, 12.4, 0.14, lineWhite, quayY + 0.004, 0.016, 1.3)
  strokeLine(25.6, 12.4, 29.4, 12.4, 0.14, lineWhite, quayY + 0.004, 0.016, 1.3)
  strokeLine(-14, -16, -14, 10.4, 0.12, lineYellow, quayY + 0.004, 0.016)
  strokeLine(-14, 11, -14, 11.5, 0.12, lineYellow, quayY + 0.004, 0.016)

  // ── 地面编号「１〜４」：CanvasTexture 绘字后随机挖蚀 90 个圆孔 ────────
  const labelDefs: [string, number, number, number][] = [
    ['\uFF11', -10.9, 12, 0],
    ['\uFF12', -1.2, 11.7, 0],
    ['\uFF13', 27, 11.8, 0],
    ['\uFF14', -14.9, -6.5, Math.PI / 2]
  ]
  for (const [label, x, z, rotation] of labelDefs) {
    const labelTexture = geo.canvasTexture(128, 128, (context) => {
      context.clearRect(0, 0, 128, 128)
      context.fillStyle = 'rgba(245,247,240,0.85)'
      context.font = `bold 104px ${FONT}`
      context.textAlign = 'center'
      context.textBaseline = 'middle'
      context.fillText(label, 64, 70)
      context.globalCompositeOperation = 'destination-out'
      const wear = geo.rng(label.charCodeAt(0))
      for (let i = 0; i < 90; i++) {
        context.beginPath()
        context.arc(wear() * 128, wear() * 128, wear.range(1, 4), 0, 7)
        context.fill()
      }
    })
    const labelGeometry = owned.geometry(new THREE.PlaneGeometry(0.95, 0.95))
    labelGeometry.rotateX(-Math.PI / 2)
    const labelMesh = noReflect(
      geo.mesh(
        root,
        labelGeometry,
        mats.textured(labelTexture, { transparent: true, emissive: 0.05 }),
        x,
        quayY + 0.014,
        z
      )
    )
    labelMesh.rotation.y = rotation
  }

  // ── 碎石与落叶：八处沙砾堆，每处 14 颗石子 + 6 片落叶 ───────────────
  const pebbleTones = [paint('#aab2ae'), paint('#c9c3a9'), paint('#8a9494')]
  const leafTones = [paint('#97b46a'), paint('#c9a457'), paint('#6fae6a')]
  const pebbleGeometry = owned.geometry(new THREE.IcosahedronGeometry(1, 0))
  const debrisZones: [number, number][] = [
    [-28.8, 27],
    [-17.5, -12.8],
    [28.6, 28.4],
    [-13.5, -16],
    [-29, 9],
    [-27.5, 29],
    [16.1, 13],
    [-12.8, 9.7]
  ]
  for (const [zoneX, zoneZ] of debrisZones) {
    for (let i = 0; i < 14; i++) {
      const x = zoneX + rng.range(-1, 1)
      const z = zoneZ + rng.range(-1, 1)
      if (!onDeck(x, z, 0.1)) continue
      // 碎石保持投影与默认 layer（原版未调用 y() 包裹）
      const pebble = geo.mesh(root, pebbleGeometry, rng.pick(pebbleTones), x, quayY + 0.02, z)
      const radius = rng.range(0.025, 0.085)
      pebble.scale.set(radius, radius * 0.6, radius * rng.range(0.7, 1.2))
      pebble.rotation.y = rng() * 6
    }
    for (let i = 0; i < 6; i++) {
      const x = zoneX + rng.range(-1.6, 1.6)
      const z = zoneZ + rng.range(-1.6, 1.6)
      if (!onDeck(x, z, 0.1)) continue
      const leaf = noReflect(
        geo.mesh(root, spotGeometry, rng.pick(leafTones), x, quayY + 0.016 + i * 6e-4, z)
      )
      leaf.scale.set(0.13, 1, 0.06)
      leaf.rotation.y = rng() * 6
    }
  }
}

/**
 * 生成护轮坎的警示条纹贴图（原版 Sw）
 *
 * 黄底黑斜纹 + 90 块锈斑/掉漆 + 45 道细划痕；256×256，重复平铺。
 *
 * @param ctx 港景构建上下文
 * @returns 已设置 RepeatWrapping 的 CanvasTexture
 */
export function createCurbHazardTexture(ctx: HarborBuildContext): CanvasTexture {
  const { THREE, geo, PAL } = ctx
  const texture = geo.canvasTexture(256, 256, (g, width, height) => {
    const rng = geo.rng(31)
    g.fillStyle = PAL.yellow
    g.fillRect(0, 0, width, height)
    g.fillStyle = '#30353a'
    for (let i = -2; i < 4; i++) {
      g.beginPath()
      const start = i * 128
      g.moveTo(start, 0)
      g.lineTo(start + 64, 0)
      g.lineTo(start + 64 - height, height)
      g.lineTo(start - height, height)
      g.closePath()
      g.fill()
      g.beginPath()
      const shifted = start + 256
      g.moveTo(shifted, 0)
      g.lineTo(shifted + 64, 0)
      g.lineTo(shifted + 64 - height, height)
      g.lineTo(shifted - height, height)
      g.closePath()
      g.fill()
    }
    for (let i = 0; i < 90; i++) {
      g.fillStyle = rng() < 0.7 ? 'rgba(196,203,198,0.9)' : 'rgba(150,120,90,0.55)'
      const cx = rng() * width
      const cy = rng() * height
      const radius = rng.range(1.5, 7)
      g.beginPath()
      for (let k = 0; k < 6; k++) {
        const angle = (k / 6) * 6.283
        const r = radius * rng.range(0.4, 1.4)
        if (k) g.lineTo(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r)
        else g.moveTo(cx + r, cy)
      }
      g.fill()
    }
    g.strokeStyle = 'rgba(225,230,225,0.55)'
    g.lineWidth = 1.5
    for (let i = 0; i < 45; i++) {
      const cx = rng() * width
      const cy = rng() * height
      g.beginPath()
      g.moveTo(cx, cy)
      g.lineTo(cx + rng.range(-30, 30), cy + rng.range(-8, 8))
      g.stroke()
    }
  })
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  return texture
}

/**
 * 构建码头护轮坎（原版 ww）
 *
 * 使用独立随机序列 rng(62)。沿四段临水边缘（左后方、平台前、台阶与斜坡之间、斜坡右侧）
 * 挤出带倒角的截面，随机截短并在缺口处填四块苔藓碎石，最后贴上警示条纹纹理。
 *
 * @param scope 地形构建作用域
 */
export function addQuayCurbs(scope: HarborTerrainScope): void {
  const { ctx, root, owned } = scope
  const { THREE, geo, paint, mats, L } = ctx
  const rng = geo.rng(62)
  const positions: number[] = []
  const normals: number[] = []
  const uvs: number[] = []
  const quayY = L.QUAY_Y
  const curbWidth = L.CURB.w
  const curbHeight = L.CURB.h
  /** 贴图平铺密度：截面弧长与沿墙距离都除以该值换算成 UV */
  const uvScale = 1.25
  /** 护轮坎截面轮廓（横向偏移, 高度偏移）：顶面做出 0.055 的倒角 */
  const profile: [number, number][] = [
    [0, 0],
    [0, curbHeight - 0.055],
    [0.055, curbHeight],
    [curbWidth - 0.055, curbHeight],
    [curbWidth, curbHeight - 0.055],
    [curbWidth, 0]
  ]
  /** 截面各顶点累计弧长 */
  const arcLengths = [0]
  for (let i = 1; i < profile.length; i++) {
    arcLengths.push(
      arcLengths[i - 1] +
        Math.hypot(profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1])
    )
  }

  /** 追加一个三角形：位置、面法线、UV */
  const pushVertex = (
    a: Vector3,
    b: Vector3,
    c: Vector3,
    uvA: [number, number],
    uvB: [number, number],
    uvC: [number, number]
  ): void => {
    const ab = new THREE.Vector3().subVectors(b, a)
    const ac = new THREE.Vector3().subVectors(c, a)
    const normal = ab.cross(ac).normalize()
    const points: [Vector3, [number, number]][] = [
      [a, uvA],
      [b, uvB],
      [c, uvC]
    ]
    for (const [point, uv] of points) {
      positions.push(point.x, point.y, point.z)
      normals.push(normal.x, normal.y, normal.z)
      uvs.push(uv[0], uv[1])
    }
  }

  /**
   * 沿一条轴挤出护轮坎的一段
   *
   * @param axis 'x' 表示沿 x 方向延伸、横向沿 z；'z' 反之
   * @param from 起点（沿墙轴坐标）
   * @param to 终点（沿墙轴坐标）
   * @param lateral 截面原点（横轴坐标）
   * @param notch 0 无缺口；1/-1 在末端把靠某一侧的上倒角压低 0.09
   */
  const addCurbRun = (
    axis: 'x' | 'z',
    from: number,
    to: number,
    lateral: number,
    notch: number
  ): void => {
    const pointAt = (along: number, profileIndex: number): Vector3 => {
      const [offset, height] = profile[profileIndex]
      let y = quayY + height
      if (
        notch &&
        along === to &&
        profileIndex >= 1 &&
        profileIndex <= 4 &&
        (notch > 0 ? profileIndex >= 3 : profileIndex <= 2)
      ) {
        y -= 0.09
      }
      return axis === 'x'
        ? new THREE.Vector3(along, y, lateral + offset)
        : new THREE.Vector3(lateral + offset, y, along)
    }
    /** 按轴切换三角形绕序，保证外/内侧面朝向正确 */
    const pushTri = (
      a: Vector3,
      b: Vector3,
      c: Vector3,
      uvA: [number, number],
      uvB: [number, number],
      uvC: [number, number]
    ): void => {
      if (axis === 'z') pushVertex(a, c, b, uvA, uvC, uvB)
      else pushVertex(a, b, c, uvA, uvB, uvC)
    }
    // 六个截面分段各挤出两个三角形
    for (let i = 0; i < profile.length - 1; i++) {
      const startLow = pointAt(from, i)
      const endLow = pointAt(to, i)
      const endHigh = pointAt(to, i + 1)
      const startHigh = pointAt(from, i + 1)
      const uvStartLow: [number, number] = [from / uvScale, arcLengths[i] / uvScale]
      const uvEndLow: [number, number] = [to / uvScale, arcLengths[i] / uvScale]
      const uvEndHigh: [number, number] = [to / uvScale, arcLengths[i + 1] / uvScale]
      const uvStartHigh: [number, number] = [from / uvScale, arcLengths[i + 1] / uvScale]
      pushTri(startLow, endHigh, endLow, uvStartLow, uvEndHigh, uvEndLow)
      pushTri(startLow, startHigh, endHigh, uvStartLow, uvStartHigh, uvEndHigh)
    }
    // 两端封口：以底部第一个截面点为扇形中心
    for (let i = 1; i < profile.length - 1; i++) {
      const capUv: [number, number] = [0.1, 0.1]
      pushTri(
        pointAt(from, 0),
        pointAt(from, i + 1),
        pointAt(from, i),
        capUv,
        [0.2, 0.2],
        [0.2, 0.1]
      )
      pushTri(pointAt(to, 0), pointAt(to, i), pointAt(to, i + 1), capUv, [0.2, 0.1], [0.2, 0.2])
    }
  }

  /** 缺口处填充的苔藓碎石材质与几何 */
  const mossMaterial = paint('#bfc6c2')
  const mossGeometry = owned.geometry(new THREE.IcosahedronGeometry(1, 0))
  /**
   * 沿一条边逐段生成护轮坎，随机位置留缺口并塞入四块苔藓碎石
   *
   * @param axis 延伸轴
   * @param from 起点
   * @param to 终点
   * @param lateral 横轴原点
   */
  const addCurbEdge = (axis: 'x' | 'z', from: number, to: number, lateral: number): void => {
    let cursor = from
    while (cursor < to - 0.05) {
      let length = rng.range(1.7, 2.1)
      if (to - cursor - length < 0.8) length = to - cursor
      const chipped = rng() < 0.16
      const end = cursor + length - 0.14 - (chipped ? rng.range(0.15, 0.35) : 0)
      addCurbRun(axis, cursor, end, lateral, chipped ? (rng() < 0.5 ? 1 : -1) : 0)
      if (chipped) {
        for (let i = 0; i < 4; i++) {
          const along = end + rng.range(0.05, 0.3)
          const across = lateral + rng.range(0, curbWidth)
          const moss = geo.mesh(
            root,
            mossGeometry,
            mossMaterial,
            axis === 'x' ? along : across,
            quayY + 0.04,
            axis === 'x' ? across : along
          )
          const size = rng.range(0.035, 0.09)
          moss.scale.set(size, size * 0.7, size)
          moss.rotation.set(rng() * 3, rng() * 3, rng() * 3)
        }
      }
      cursor += length
    }
  }

  addCurbEdge('z', -17.2, 10.45, -12 - curbWidth)
  addCurbEdge('x', -12, L.LANDING.x0 - 0.1, 10)
  addCurbEdge('x', L.STEPS.x1 + 0.2, L.SLIPWAY.x0 - 0.45, 10)
  addCurbEdge('x', L.SLIPWAY.x1 + 0.45, 30, 10)

  const curbGeometry = owned.geometry(new THREE.BufferGeometry())
  curbGeometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  curbGeometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
  curbGeometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2))
  geo.mesh(
    root,
    curbGeometry,
    mats.textured(createCurbHazardTexture(ctx), {
      emissive: 0.07,
      gloss: 0.35,
      side: THREE.DoubleSide
    })
  )
}
