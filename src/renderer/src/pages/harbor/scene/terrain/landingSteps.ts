/**
 * 港景地形 — 上下船平台与台阶（原版 Tw / Ew）
 *
 * 平台：顶点色砌体台身 + 单层错缝砌石侧面 + 湿地面材质顶板，
 * 顶面有黄色警示边线、灰色防滑槽，临水侧挂橡胶护舷（钢螺栓），
 * 另有两只系缆桩与三处圆形排水口（带方形基座）。
 *
 * 台阶：五级顶点色踏步（侧面单/双层错缝砌石）+ 湿地面材质踏板 + 黄色防滑条，
 * 底部基座与侧墙，顶部装三根带铜球头的扶手立柱与两道铜管扶手。
 */
import type { HarborTerrainScope } from './types'
import { createWallFrame } from './wallFrame'
import { layMasonryCourses } from './masonryBuilder'

/**
 * 构建上下船平台（原版 Tw）
 *
 * 使用独立随机序列 rng(8)；湿地面材质取 '#c4cecc' 底色。
 *
 * @param scope 地形构建作用域
 */
export function addLandingPlatform(scope: HarborTerrainScope): void {
  const { ctx, root, masonry, wetGround } = scope
  const { geo, paint, L, PAL } = ctx
  const rng = geo.rng(8)
  const landing = L.LANDING
  const top = landing.y
  const slabMaterial = wetGround.material({ color: '#c4cecc' })

  // ── 台身：顶点色砌体（带底面）；外侧两面单层错缝砌石 ────────────────
  masonry.box(
    landing.x0 + 0.1,
    landing.x1,
    -0.42,
    top - 0.1,
    landing.z0 + 0.1,
    landing.z1,
    '#aab6b3',
    true
  )
  const eastSide = createWallFrame(
    landing.x1,
    landing.z0 + 0.1,
    -1,
    0,
    landing.x1 - landing.x0 - 0.1
  )
  layMasonryCourses(masonry, eastSide, rng, -0.42, top - 0.18, 1, { chips: 0.2 })
  const frontSide = createWallFrame(
    landing.x0 + 0.1,
    landing.z0 + 0.1,
    0,
    1,
    landing.z1 - landing.z0 - 0.1
  )
  layMasonryCourses(masonry, frontSide, rng, -0.42, top - 0.18, 1, { chips: 0.2 })

  // ── 顶板：18cm 厚湿地面材质板，不投影 ──────────────────────────────
  const slab = geo.box(
    root,
    landing.x1 - landing.x0,
    0.18,
    landing.z1 - landing.z0,
    slabMaterial,
    (landing.x0 + landing.x1) / 2,
    top - 0.09,
    (landing.z0 + landing.z1) / 2
  )
  slab.castShadow = false

  // ── 黄色警示边线：前沿一条 + 左侧一条 ──────────────────────────────
  const warningPaint = paint('#e9cf63', { gloss: 0.4 })
  geo.box(
    root,
    landing.x1 - landing.x0 - 0.1,
    0.012,
    0.14,
    warningPaint,
    (landing.x0 + landing.x1) / 2,
    top + 0.006,
    landing.z0 + 0.16
  )
  geo.box(
    root,
    0.14,
    0.012,
    landing.z1 - landing.z0 - 0.4,
    warningPaint,
    landing.x0 + 0.16,
    top + 0.0065,
    (landing.z0 + landing.z1) / 2 + 0.1
  )

  // ── 三条纵向防滑槽 ─────────────────────────────────────────────────
  const groovePaint = paint('#9aa9a9')
  for (const x of [2.9, 4.6, 6.3]) {
    geo.box(
      root,
      0.04,
      0.008,
      landing.z1 - landing.z0 - 0.35,
      groovePaint,
      x,
      top + 0.004,
      (landing.z0 + landing.z1) / 2 + 0.1
    )
  }

  // ── 临水侧四只橡胶护舷（圆角盒）与钢螺栓 ────────────────────────────
  const rubberPaint = paint(PAL.rubber, { gloss: 0.35 })
  const steelPaint = paint(PAL.steel, { gloss: 0.7 })
  for (const x of [1.7, 3.35, 5.7, 7.35]) {
    geo.rbox(root, 0.26, 1.05, 0.16, 0.07, rubberPaint, x, 0.13, landing.z0 - 0.04)
    for (const y of [0.48, -0.2]) geo.sphere(root, 0.045, steelPaint, x, y, landing.z0 - 0.125, 8)
  }

  // ── 两只系缆桩：底座板 + 两根立柱 + 横杆 ────────────────────────────
  const cleatPaint = paint('#323b43', { gloss: 0.5 })
  for (const x of [2.3, 6.9]) {
    geo.box(root, 0.5, 0.04, 0.18, cleatPaint, x, top + 0.02, landing.z0 + 0.42)
    for (const offset of [-0.1, 0.1]) {
      geo.cyl(root, 0.045, 0.06, 0.16, cleatPaint, x + offset, top + 0.1, landing.z0 + 0.42, 10)
    }
    geo.bar(
      root,
      [x - 0.27, top + 0.19, landing.z0 + 0.42],
      [x + 0.27, top + 0.19, landing.z0 + 0.42],
      0.055,
      cleatPaint,
      10
    )
  }

  // ── 三处圆形排水口：八边形竖井（顶点色）+ 方形井座（顶点色，带底）──────
  for (const x of [1.55, 4.5, 7.5]) {
    const ring: [number, number][] = []
    for (let i = 0; i < 8; i++) {
      const angle = -(i / 8) * Math.PI * 2
      ring.push([x + Math.cos(angle) * 0.3, 7.95 + Math.sin(angle) * 0.3])
    }
    masonry.prism(ring, L.BASE.bottom, -0.4, '#a7b3b0')
    masonry.box(x - 0.4, x + 0.4, -0.62, -0.42, 7.95 - 0.4, 7.95 + 0.4, '#b5bfbb', true)
  }
}

/**
 * 构建五级入水台阶（原版 Ew）
 *
 * 使用独立随机序列 rng(19)；湿地面材质取 '#ccd4d1' 底色。
 *
 * @param scope 地形构建作用域
 */
export function addSteps(scope: HarborTerrainScope): void {
  const { ctx, root, masonry, wetGround } = scope
  const { geo, paint, L, PAL } = ctx
  const rng = geo.rng(19)
  const steps = L.STEPS
  const stepCount = 5
  const stepWidth = (steps.x1 - steps.x0) / stepCount
  const stepRise = (steps.yHigh - steps.yLow) / stepCount
  const treadMaterial = wetGround.material({ color: '#ccd4d1' })
  const nosingPaint = paint('#e6d27a', { gloss: 0.35 })

  // ── 五级踏步：砌体台身 + 阶梯状砌石侧面 + 湿地面材质踏板 + 黄色防滑条 ──
  for (let step = 0; step < stepCount; step++) {
    const startX = steps.x0 + stepWidth * step
    const endX = startX + stepWidth
    const treadTop = steps.yLow + stepRise * (step + 1)
    masonry.box(
      startX + 0.02,
      endX,
      -0.6,
      treadTop - 0.09,
      steps.z0 + 0.12,
      steps.z1,
      '#acb7b4',
      true
    )
    const side = createWallFrame(endX, steps.z0 + 0.12, -1, 0, stepWidth - 0.02)
    layMasonryCourses(masonry, side, rng, -0.6, treadTop - 0.09, step < 2 ? 1 : 2, { chips: 0.12 })
    const isTopStep = step === stepCount - 1
    const tread = geo.box(
      root,
      stepWidth + 0.05,
      0.1,
      steps.z1 - steps.z0,
      treadMaterial,
      (startX + endX) / 2 - 0.025,
      treadTop - 0.048 + (isTopStep ? 0.014 : 0),
      (steps.z0 + steps.z1) / 2
    )
    tread.castShadow = false
    geo.box(
      root,
      0.1,
      0.014,
      steps.z1 - steps.z0 - 0.5,
      nosingPaint,
      startX + 0.06,
      treadTop + 0.006 + (isTopStep ? 0.014 : 0),
      (steps.z0 + steps.z1) / 2 + 0.2
    )
  }

  // ── 台阶底部基座与前侧挡墙 ──────────────────────────────────────────
  masonry.box(
    steps.x0,
    steps.x1 + 0.12,
    L.BASE.bottom,
    -0.6,
    steps.z0 + 0.6,
    steps.z0 + 1.2,
    '#a7b3b0'
  )
  masonry.box(
    steps.x1 - 0.5,
    steps.x1 + 0.12,
    -0.6,
    steps.yHigh - 0.1,
    steps.z0 + 0.1,
    steps.z1,
    '#b4beba',
    true
  )

  // ── 铜管扶手：三根立柱（铜球头 + 法兰座）+ 上下两道弯管 ──────────────
  const copperPaint = paint('#b96a42', { gloss: 0.5 })
  const rustPaint = paint(PAL.rustDark, { gloss: 0.4 })
  const railZ = steps.z0 + 0.24
  /** 取 x 所在踏步的踏面高度（超出范围取最上/最下一级） */
  const stepTopAt = (x: number): number =>
    steps.yLow + stepRise * (Math.min(stepCount - 1, Math.floor((x - steps.x0) / stepWidth)) + 1)
  const postXs = [steps.x0 + 0.3, steps.x0 + 1.85, steps.x1 - 0.2]
  for (const x of postXs) {
    geo.bar(root, [x, stepTopAt(x), railZ], [x, stepTopAt(x) + 0.95, railZ], 0.045, rustPaint, 8)
    geo.sphere(root, 0.065, copperPaint, x, stepTopAt(x) + 0.97, railZ, 8)
    geo.cyl(root, 0.11, 0.11, 0.03, rustPaint, x, stepTopAt(x) + 0.015, railZ, 10)
  }
  geo.tube(
    root,
    postXs.map((x): [number, number, number] => [x, stepTopAt(x) + 0.93, railZ]),
    0.045,
    copperPaint,
    24,
    7
  )
  geo.tube(
    root,
    postXs.map((x): [number, number, number] => [x, stepTopAt(x) + 0.5, railZ]),
    0.028,
    copperPaint,
    24,
    6
  )
}
