/**
 * 港景地形 — 下水斜坡与斜坡上的木船摆件（原版 Aw / Rw）
 *
 * 斜坡（Aw）：斜面基层 + 3×5 块防滑铺板 + 两列排水/防滑凸条 + 两侧挡墙与
 * 按坡度裁剪的错缝砌石 + 两条路缘石（端部倒角、顶部黄色压顶）+ 排水口铜环与黑管。
 *
 * 木船（Rw）：「しおさい丸」木船摆件，斜放在斜坡上。由 8 个横剖面 × 16 段的
 * 双舷外板（逐片随机木色/涂装色）、艉板、龙骨/舷缘/护舷圆管、两面船名贴片、
 * 两只桨与桨架、座板、船首饰环以及一根系到码头铜环的缆绳组成。
 */
import type { Vector3 } from 'three'
import type { HarborTerrainScope } from './types'
import { clipToFloor, layMasonryCourses } from './masonryBuilder'
import { createWallFrame, FONT_SERIF, type HarborVec3, type HarborWallFrame } from './wallFrame'

/**
 * 构建下水斜坡（原版 Aw）
 *
 * 使用独立随机序列 rng(23)。
 *
 * @param scope 地形构建作用域
 */
export function addSlipway(scope: HarborTerrainScope): void {
  const { ctx, root, masonry } = scope
  const { geo, paint, L } = ctx
  const rng = geo.rng(23)
  const slipway = L.SLIPWAY
  const bottom = L.BASE.bottom
  /** 斜坡纵向坡度（dy/dz） */
  const slope = (slipway.yHigh - slipway.yLow) / (slipway.z1 - slipway.z0)
  /** 斜坡面上 z 处的高度 */
  const heightAt = (z: number): number => slipway.yLow + (z - slipway.z0) * slope
  /** 斜坡面上一点 [x, y, z]（可沿法向外的竖直方向抬高 lift） */
  const onSlope = (x: number, z: number, lift = 0): HarborVec3 => [x, heightAt(z) + lift, z]

  // ── 斜面基层（比铺板低 0.03）────────────────────────────────────────
  masonry.quad(
    onSlope(slipway.x0, slipway.z1, -0.03),
    onSlope(slipway.x0, slipway.z0, -0.03),
    onSlope(slipway.x1, slipway.z0, -0.03),
    onSlope(slipway.x1, slipway.z1, -0.03),
    '#8d9b9b'
  )

  // ── 3×5 块铺板：板缝留 0.025，最下一排靠坡顶不留缝 ──────────────────
  const columns = 3
  const rows = 5
  const tileWidth = (slipway.x1 - slipway.x0) / columns
  const tileDepth = (slipway.z1 - slipway.z0) / rows
  const tileTones = ['#c5ccc8', '#bdc6c3', '#cbd0ca', '#c1c9c3']
  for (let col = 0; col < columns; col++) {
    for (let row = 0; row < rows; row++) {
      const x0 = slipway.x0 + tileWidth * col + 0.025
      const x1 = slipway.x0 + tileWidth * (col + 1) - 0.025
      const z0 = slipway.z0 + tileDepth * row + 0.025
      const z1 = slipway.z0 + tileDepth * (row + 1) - (row === rows - 1 ? 0 : 0.025)
      masonry.quad(
        onSlope(x0, z1),
        onSlope(x1, z1),
        onSlope(x1, z0),
        onSlope(x0, z0),
        rng.pick(tileTones)
      )
    }
  }

  // ── 两列防滑凸条：每 0.62m 一组，浅色顶面 + 深色后斜面 + 前过渡面 ────
  const ridgeCenter = (slipway.x0 + slipway.x1) / 2
  for (let z = slipway.z0 + 0.4; z < slipway.z1 - 0.5; z += 0.62) {
    for (const [left, right] of [
      [slipway.x0 + 0.35, ridgeCenter - 0.06],
      [ridgeCenter + 0.06, slipway.x1 - 0.35]
    ] as [number, number][]) {
      const ridgeTop = '#e2e6e0'
      const ridgeBack = '#8a9a9a'
      masonry.quad(
        onSlope(left, z + 0.1, 0.035),
        onSlope(right, z + 0.1, 0.035),
        onSlope(right, z - 0.02, 0.035),
        onSlope(left, z - 0.02, 0.035),
        ridgeTop
      )
      masonry.quad(
        onSlope(left, z - 0.02, 0.035),
        onSlope(right, z - 0.02, 0.035),
        onSlope(right, z - 0.1, 0),
        onSlope(left, z - 0.1, 0),
        ridgeBack
      )
      masonry.quad(
        onSlope(left, z + 0.14, 0),
        onSlope(right, z + 0.14, 0),
        onSlope(right, z + 0.1, 0.035),
        onSlope(left, z + 0.1, 0.035),
        ridgeTop
      )
    }
  }

  // ── 斜坡两侧挡墙：坡脚端面与两道斜坡侧壁 ────────────────────────────
  masonry.quad(
    [slipway.x1, bottom, slipway.z0],
    [slipway.x0, bottom, slipway.z0],
    [slipway.x0, slipway.yLow, slipway.z0],
    [slipway.x1, slipway.yLow, slipway.z0],
    '#a5b2b0'
  )
  masonry.quad(
    [slipway.x0, bottom, slipway.z0],
    [slipway.x0, bottom, 10.2],
    [slipway.x0, heightAt(10.2), 10.2],
    [slipway.x0, slipway.yLow, slipway.z0],
    '#aebab7'
  )
  masonry.quad(
    [slipway.x1, bottom, 10.2],
    [slipway.x1, bottom, slipway.z0],
    [slipway.x1, slipway.yLow, slipway.z0],
    [slipway.x1, heightAt(10.2), 10.2],
    '#aebab7'
  )

  // ── 斜坡两侧错缝砌石：沿坡面走向，用坡面曲线裁掉砌石下半部 ──────────
  const run = slipway.z1 - 10
  const leftSide = createWallFrame(slipway.x0, slipway.z1, 0, -1, run)
  const rightSide = createWallFrame(slipway.x1, 10, 0, 1, run)
  const leftFloor = (t: number): number => heightAt(slipway.z1 - t) - 0.02
  const rightFloor = (t: number): number => heightAt(10 + t) - 0.02
  const sideFrames: [HarborWallFrame, (t: number) => number][] = [
    [leftSide, leftFloor],
    [rightSide, rightFloor]
  ]
  for (const [frame, floor] of sideFrames) {
    // 砌石层下方先补一层底色（裁剪到坡面以上）
    const clipped = clipToFloor(
      [
        [0, -1],
        [run, -1],
        [run, 1.99],
        [0, 1.99]
      ],
      floor
    )
    for (let i = 1; i < clipped.length - 1; i++) {
      masonry.tri(
        frame.p(clipped[0][0], clipped[0][1], -0.05),
        frame.p(clipped[i][0], clipped[i][1], -0.05),
        frame.p(clipped[i + 1][0], clipped[i + 1][1], -0.05),
        '#77878a'
      )
    }
    layMasonryCourses(masonry, frame, rng, -0.6, 2, 4, { floor, chips: 0.08 })
  }

  // ── 两侧路缘石：每 1.5m 一块八边倒角石（顶点色）+ 顶部黄色压顶 ──────
  const curbTones = ['#dadfd9', '#d0d7d3']
  const curbCapPaint = paint('#f0c93c', { gloss: 0.4 })
  const curbRanges: [number, number][] = [
    [slipway.x0 - 0.42, slipway.x0 + 0.08],
    [slipway.x1 - 0.08, slipway.x1 + 0.42]
  ]
  for (const [minX, maxX] of curbRanges) {
    for (let startZ = 10; startZ < slipway.z1 - 0.1; startZ += 1.5) {
      const endZ = Math.min(slipway.z1, startZ + 1.46)
      const bevel = 0.07
      masonry.prism(
        [
          [minX + bevel, endZ],
          [maxX - bevel, endZ],
          [maxX, endZ - bevel],
          [maxX, startZ + bevel],
          [maxX - bevel, startZ],
          [minX + bevel, startZ],
          [minX, startZ + bevel],
          [minX, endZ - bevel]
        ],
        1.9,
        2.24,
        rng.pick(curbTones),
        true
      )
    }
    geo.rbox(root, 0.54, 0.1, 0.55, 0.03, curbCapPaint, (minX + maxX) / 2, 2.27, 10.28)
  }

  // ── 斜坡脚排水口：铜环 + 黑色短管 ──────────────────────────────────
  geo.torus(
    root,
    0.16,
    0.035,
    paint('#a4603a', { gloss: 0.4 }),
    22.6,
    2.04,
    19.5,
    6,
    18
  ).rotation.x = Math.PI / 2
  geo.cyl(root, 0.1, 0.12, 0.08, paint('#323b43', { gloss: 0.5 }), 22.6, 2.04, 19.7, 10)
}

/**
 * 构建斜坡上的「しおさい丸」木船摆件（原版 Rw）
 *
 * 使用独立随机序列 rng(57)；每片外板的木色选择都消耗随机数，顺序与原版一致。
 *
 * @param scope 地形构建作用域
 */
export function addSlipwayBoat(scope: HarborTerrainScope): void {
  const { ctx, root, owned } = scope
  const { THREE, geo, paint, mats, L, PAL } = ctx
  const rng = geo.rng(57)
  const slipway = L.SLIPWAY
  const slope = Math.atan((slipway.yHigh - slipway.yLow) / (slipway.z1 - slipway.z0))
  /** 船体在斜坡上的搁置点 z / y */
  const seatZ = 13.9
  const seatY = slipway.yLow + (seatZ - slipway.z0) * Math.tan(slope)
  /** 随坡倾斜的安装组 */
  const mount = geo.group(root, 20.3, seatY, seatZ)
  mount.rotation.x = -slope
  /** 船体自身组：抬高 0.17 并偏航 0.14 */
  const boat = geo.group(mount, 0, 0.17, 0, 0.14)

  // ── 船体线型函数 ───────────────────────────────────────────────────
  const length = 5
  const halfBeam = 1.75
  const depth = 0.72
  /** 平滑阶跃（原版 d） */
  const ease = (from: number, to: number, t: number): number => {
    const k = Math.min(1, Math.max(0, (t - from) / (to - from)))
    return k * k * (3 - 2 * k)
  }
  /** 船宽的一半（原版 g）：首尾收尖，0.65 之后略收窄 */
  const halfWidth = (t: number): number =>
    (halfBeam / 2) *
    Math.max(0.03, Math.pow(Math.sin((Math.min(1, t * 1.35) * Math.PI) / 2), 0.75)) *
    (1 - 0.24 * ease(0.65, 1, t))
  /** 舷侧高度（原版 S） */
  const sideHeight = (t: number): number =>
    depth * (0.78 + 0.22 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08)))
  /** 龙骨上翘（原版 w） */
  const keelLift = (t: number): number => 0.1 * Math.sin(Math.PI * t)
  /**
   * 船体表面一点（原版 D）：t 沿船长为 0–1，angle 沿船体横截面周向（0 右舷 → 龙骨 → 左舷）
   *
   * @param t 纵向位置（0 船艉 → 1 船艏）
   * @param angle 横截面角度
   * @param offset 沿截面法向外扩的距离
   * @returns 船体组局部坐标
   */
  const hullPoint = (t: number, angle: number, offset = 0): Vector3 => {
    const cosA = Math.cos(angle)
    const sinA = Math.sin(angle)
    const x = halfWidth(t) * Math.sign(cosA) * Math.pow(Math.abs(cosA), 0.8)
    const y = keelLift(t) + sideHeight(t) * Math.pow(Math.max(0, sinA), 0.75)
    return new THREE.Vector3(x + cosA * offset, y + sinA * offset, (t - 0.5) * length)
  }

  // ── 船壳外板：8 个横剖面 × 16 段，每段两个三角形 ────────────────────
  const timberTones = ['#a88a69', '#96795a', '#b39775']
  /** 船壳涂装：左舷/右舷自上而下四条色带，最下一条（band 3）始终用木色 */
  const paintBands: (string | null)[] = ['#b9685c', '#dfe0d4', '#7ea8a3', null]
  const sections = 8
  const segments = 16
  for (let section = 0; section < sections; section++) {
    const angleLow = (section / sections) * Math.PI
    const angleHigh = ((section + 1) / sections) * Math.PI
    const band = Math.min(section, sections - 1 - section)
    const offsetLow = section < sections / 2 ? 0.028 : 0
    const offsetHigh = section < sections / 2 ? 0 : 0.028
    for (let j = 0; j < segments; j++) {
      const t0 = j / segments
      const t1 = (j + 1) / segments
      const bandTone = paintBands[band]
      // 原版：G === 3 || a() < 0.14 ? a.pick(b) : v[G]；band 3 对应 null，必取木色
      const tone = bandTone === null || rng() < 0.14 ? rng.pick(timberTones) : bandTone
      const p0 = hullPoint(t0, angleLow, offsetLow)
      const p1 = hullPoint(t1, angleLow, offsetLow)
      const p2 = hullPoint(t1, angleHigh, offsetHigh)
      const p3 = hullPoint(t0, angleHigh, offsetHigh)
      const geometry = owned.geometry(
        new THREE.BufferGeometry().setFromPoints([p0, p2, p1, p0, p3, p2])
      )
      geometry.computeVertexNormals()
      geo.mesh(boat, geometry, paint(tone, { gloss: 0.3, side: THREE.DoubleSide }))
    }
    // 每条横剖面的板缝压条（P 型圆管）：首条不铺
    const seamPoints: Vector3[] = []
    for (let j = 0; j <= segments; j++) {
      seamPoints.push(hullPoint(j / segments, angleLow, section <= sections / 2 ? 0.02 : 0.005))
    }
    if (section > 0) geo.tube(boat, seamPoints, 0.012, paint('#5c4a3a'), 32, 4)
  }

  // ── 艉板：以艉部中点为中心的三角扇 + 艉缘圆管 ──────────────────────
  const stemLine: Vector3[] = []
  for (let i = 0; i <= sections; i++) stemLine.push(hullPoint(1, (i / sections) * Math.PI))
  const sternFan: Vector3[] = []
  const sternCenter = new THREE.Vector3(0, keelLift(1), length / 2)
  for (let i = 0; i < sections; i++) sternFan.push(sternCenter, stemLine[i], stemLine[i + 1])
  const sternGeometry = owned.geometry(new THREE.BufferGeometry().setFromPoints(sternFan))
  sternGeometry.computeVertexNormals()
  geo.mesh(boat, sternGeometry, paint('#8f6d4e', { side: THREE.DoubleSide, gloss: 0.2 }))
  geo.tube(boat, stemLine, 0.04, paint(PAL.woodDark, { gloss: 0.2 }), 24, 6)

  // ── 龙骨护条、艏柱弯管、两舷缘护木 ────────────────────────────────
  const darkWood = paint(PAL.woodDark, { gloss: 0.3 })
  const keelLine: Vector3[] = []
  for (let j = 0; j <= segments; j++) keelLine.push(hullPoint(j / segments, Math.PI / 2, 0.045))
  geo.tube(boat, keelLine, 0.055, darkWood, 36, 6)
  geo.tube(
    boat,
    [
      keelLine[0].clone().add(new THREE.Vector3(0, 0.02, -0.02)),
      new THREE.Vector3(0, sideHeight(0) * 0.5, -length / 2 - 0.1),
      new THREE.Vector3(0, -0.02, -length / 2 - 0.04)
    ],
    0.06,
    darkWood,
    12,
    6
  )
  for (const gunwaleAngle of [0.015, Math.PI - 0.015]) {
    const gunwalePoints: Vector3[] = []
    for (let j = 0; j <= segments; j++) {
      gunwalePoints.push(hullPoint(j / segments, gunwaleAngle, 0.045))
    }
    geo.tube(boat, gunwalePoints, 0.052, darkWood, 36, 6)
  }

  // ── 船名贴片「しおさい丸」：两舷各一面，按船壳切向与朝外法向贴放 ────
  const nameTexture = geo.canvasTexture(256, 64, (g) => {
    g.clearRect(0, 0, 256, 64)
    g.fillStyle = 'rgba(38,66,84,0.85)'
    g.font = `bold 44px ${FONT_SERIF}`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('しおさい丸', 128, 34)
  })
  for (const side of [-1, 1]) {
    const angle = Math.PI / 2 - side * 1.2
    const position = hullPoint(0.56, angle, 0.07)
    const tangent = new THREE.Vector3()
      .subVectors(hullPoint(0.56, angle + 0.05), hullPoint(0.56, angle - 0.05))
      .normalize()
    const outward = new THREE.Vector3()
      .crossVectors(new THREE.Vector3(0, 0, 1), tangent)
      .normalize()
    if (outward.x * side < 0) outward.negate()
    const plateGeometry = owned.geometry(new THREE.PlaneGeometry(1.3, 0.3))
    const plate = geo.mesh(
      boat,
      plateGeometry,
      mats.textured(nameTexture, { transparent: true, side: THREE.DoubleSide }),
      position.x,
      position.y,
      position.z
    )
    plate.lookAt(new THREE.Vector3().copy(position).add(outward))
    plate.castShadow = false
  }

  // ── 桨与桨架：两根划桨横放在船舷（船体安装组坐标），端头带桨架环 ────
  const oarPaint = paint('#8b6a4c', { gloss: 0.25 })
  const oarCapPaint = paint(PAL.woodLight)
  for (const z of [-1.5, 1.35]) {
    const oar = geo.cyl(mount, 0.11, 0.11, 2.3, oarPaint, 0.05, 0.11, z, 12)
    oar.rotation.z = Math.PI / 2
    for (const x of [-1.11, 1.21]) {
      geo.cyl(mount, 0.085, 0.085, 0.02, oarCapPaint, x, 0.11, z, 12).rotation.z = Math.PI / 2
    }
  }

  // ── 撑杆、座板与横档 ────────────────────────────────────────────────
  geo.bar(
    mount,
    [1.5, 0.08, -1.3],
    [1.75, 0.09, 1.9],
    0.045,
    paint(PAL.woodLight, { gloss: 0.2 }),
    8
  )
  const seat = geo.rbox(
    mount,
    0.26,
    0.045,
    0.95,
    0.02,
    paint('#c99a68', { gloss: 0.25 }),
    1.46,
    0.075,
    -1.75
  )
  seat.rotation.y = 0.08
  geo.bar(mount, [1.66, 0.09, 1.75], [1.9, 0.09, 1.82], 0.04, darkWood, 8)

  // ── 船首圆环与系泊缆绳：从船首到码头铜环（22.6, 2.06, 19.5）────────
  root.updateMatrixWorld(true)
  const bowEye = boat.localToWorld(new THREE.Vector3(0, 0.45, length / 2 + 0.03))
  geo.torus(boat, 0.07, 0.02, paint(PAL.iron), 0, 0.45, length / 2 + 0.05, 6, 12)
  const postTop = new THREE.Vector3(22.6, 2.06, 19.5)
  const ropeMid = new THREE.Vector3().lerpVectors(bowEye, postTop, 0.5)
  ropeMid.y = slipway.yLow + (ropeMid.z - slipway.z0) * Math.tan(slope) + 0.12
  ropeMid.x += 0.35
  geo.tube(root, [bowEye, ropeMid, postTop], 0.04, paint(PAL.ropeTan), 40, 6)
}
