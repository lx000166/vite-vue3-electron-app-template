/**
 * 港景渔协仓库外观 — 原版 ox 的移植
 *
 * 覆盖原版仓库外观的全部细节：
 * 波纹板墙体与转角柱、基础压顶、四扇窗（三扇临 z+、一扇临 x0 侧）、两扇卷帘门/装卸口、
 * 双坡金属屋面（椽条、脊瓦、天沟、落水管、锈迹、天窗）、门楣圆盘招牌「汐見漁業協同組合」、
 * 竖幅「第一荷捌所」、雨棚与斜撑、三组雨链、壁灯与线管、地面冰水/污渍与碎冰、
 * 山墙尖顶、屋面检修爬梯、斜射光束、水面焦散、玻璃雨珠、檐口滴水与海鸥停栖点。
 */
import { Shape, type Group, type MeshToonMaterial } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { BuildingParts } from './buildingParts'
import { HARBOR_FONT, HARBOR_FONT_SERIF } from './buildingParts'
import { buildWarehouseInterior } from './warehouseInterior'

/**
 * 构建渔协仓库外观（不含室内道具）
 *
 * @param ctx 港景构建上下文
 * @param parts 建筑零件库
 * @param root 建筑根组
 * @param puddleMaterial 原版 buildingPuddle 程序化修补的独有 toon 材质
 */
export function buildWarehouse(
  ctx: HarborBuildContext,
  parts: BuildingParts,
  root: Group,
  puddleMaterial: MeshToonMaterial
): void {
  const { geo: geoKit, paint, mats, L, PAL, U } = ctx
  const { span, panels, sign, rust, rand, ice, blob, glassBatch, lightShaft, caustics, glow } =
    parts
  const wh = L.WAREHOUSE
  const quayY = L.QUAY_Y
  const wallTop = quayY + wh.wallH
  const floorY = quayY + 0.04
  const zMid = (wh.z0 + wh.z1) / 2
  const ridgeY = wallTop + 1.7
  const wallThickness = 0.3

  // ── 材质速记（全部由共享 paint 缓存持有） ──────────
  const wallPanel = paint('#cddfd9', { gloss: 0.15 })
  const slate = paint('#bcd3ce', { gloss: 0.2 })
  const plinth = paint('#9fb0b1', { gloss: 0.2 })
  const trimTeal = paint('#48808c', { gloss: 0.35 })
  const frameTeal = paint('#40707c', { gloss: 0.35 })
  const undersideCream = paint('#ece7d4', { emissive: 0.27 })
  const skirting = paint('#a9c3bd', { emissive: 0.2 })
  const iron = paint(PAL.iron, { gloss: 0.4 })
  const steel = paint(PAL.steel, { gloss: 0.6, emissive: 0.1 })
  const rustPaint = paint(PAL.rust, { gloss: 0.1 })
  const glass = glassBatch()

  // 卷帘门洞口（z 轴方向临 x1 侧墙面）与各窗洞口
  const shutter = { z0: -9.2, z1: -2.2, y1: quayY + 4.1 }
  const frontWindows = [
    [shutter.z0, shutter.z1, quayY, shutter.y1],
    [-1.55, 0.25, 4.55, 6.75],
    [0.75, 2.45, 4.55, 6.75],
    [-1.55, 2.45, 2.95, 4.15]
  ]
  const sideWindows = [
    [-26.8, -20.3, 3, 5.15],
    [-26.8, -24.9, 5.65, 6.85],
    [-24.5, -22.6, 5.65, 6.85],
    [-22.2, -20.3, 5.65, 6.85]
  ]

  // ── x1 侧（+x 临院）墙面：外板、内衬、压顶 ────────
  panels(wh.z0, wh.z1, quayY, wallTop, frontWindows, (z0, z1, y0, y1) => {
    span(root, wh.x1 - wallThickness + 0.07, wh.x1, y0, y1, z0, z1, wallPanel)
    span(
      root,
      wh.x1 - wallThickness,
      wh.x1 - wallThickness + 0.07,
      y0,
      y1,
      Math.max(z0, wh.z0 + wallThickness),
      Math.min(z1, wh.z1 - wallThickness),
      undersideCream
    )
  })

  // ── z1 侧（+z）墙面（含三扇小高窗） ────────────────
  panels(wh.x0, wh.x1 - wallThickness, quayY, wallTop, sideWindows, (x0, x1, y0, y1) => {
    span(root, x0, x1, y0, y1, wh.z1 - wallThickness + 0.07, wh.z1, wallPanel)
    span(
      root,
      Math.max(x0, wh.x0 + wallThickness),
      x1,
      y0,
      y1,
      wh.z1 - wallThickness,
      wh.z1 - wallThickness + 0.07,
      undersideCream
    )
  })
  span(
    root,
    wh.x0,
    wh.x1 - wallThickness,
    quayY,
    wallTop,
    wh.z0,
    wh.z0 + wallThickness - 0.07,
    wallPanel
  )
  span(
    root,
    wh.x0 + wallThickness,
    wh.x1 - wallThickness,
    quayY,
    wallTop,
    wh.z0 + wallThickness - 0.07,
    wh.z0 + wallThickness,
    undersideCream
  )

  // ── x0 侧（山墙）墙面（含两扇高窗） ────────────────
  const gableWindows = [
    [-7.6, -5.4, 5.6, 6.7],
    [-2.4, -0.2, 5.6, 6.7]
  ]
  panels(
    wh.z0 + wallThickness - 0.07,
    wh.z1 - wallThickness + 0.07,
    quayY,
    wallTop,
    gableWindows,
    (z0, z1, y0, y1) => {
      span(root, wh.x0, wh.x0 + wallThickness - 0.07, y0, y1, z0, z1, wallPanel)
      span(
        root,
        wh.x0 + wallThickness - 0.07,
        wh.x0 + wallThickness,
        y0,
        y1,
        Math.max(z0, wh.z0 + wallThickness),
        Math.min(z1, wh.z1 - wallThickness),
        undersideCream
      )
    }
  )
  // 墙脚防潮踢脚（x0 侧及 z0 侧）
  span(
    root,
    wh.x0 + wallThickness,
    wh.x0 + wallThickness + 0.02,
    quayY,
    quayY + 1,
    wh.z0 + wallThickness,
    wh.z1 - wallThickness,
    skirting
  )
  span(
    root,
    wh.x0 + wallThickness,
    wh.x1 - wallThickness,
    quayY,
    quayY + 1,
    wh.z0 + wallThickness,
    wh.z0 + wallThickness + 0.02,
    skirting
  )

  // ── x1 侧竖向波纹板肋条（避让门窗洞口） ────────────
  for (let z = wh.z0 + 0.35; z < wh.z1; z += 0.55) {
    panels(
      z,
      z + 0.09,
      quayY + 0.45,
      wallTop - 0.05,
      frontWindows.map((rect) => [
        rect[0] - 0.14,
        rect[1] + 0.14,
        rect[2] - 0.12,
        rect[3] + (rect[1] === shutter.z1 ? 0.8 : 0.12)
      ]),
      (start, end, low, high) => span(root, wh.x1, wh.x1 + 0.035, low, high, start, end, slate)
    )
  }
  // ── z1 侧竖向肋条 + x0 侧竖向肋条 ─────────────────
  for (let x = wh.x0 + 0.35; x < wh.x1 - 0.1; x += 0.55) {
    panels(
      x,
      x + 0.09,
      quayY + 0.45,
      wallTop - 0.05,
      sideWindows.map((rect) => [rect[0] - 0.14, rect[1] + 0.14, rect[2] - 0.12, rect[3] + 0.12]),
      (start, end, low, high) => span(root, start, end, low, high, wh.z1, wh.z1 + 0.035, slate)
    )
    span(root, x, x + 0.09, quayY + 0.45, wallTop - 0.05, wh.z0 - 0.035, wh.z0, slate)
  }
  for (let z = wh.z0 + 0.35; z < wh.z1; z += 0.55) {
    span(root, wh.x0 - 0.035, wh.x0, quayY + 0.45, wallTop - 0.05, z, z + 0.09, slate)
  }

  // ── 勒脚压顶与转角柱 ────────────────────────────
  span(
    root,
    wh.x1 - 0.02,
    wh.x1 + 0.08,
    quayY,
    quayY + 0.45,
    wh.z0 - 0.08,
    shutter.z0 - 0.02,
    plinth
  )
  span(
    root,
    wh.x1 - 0.02,
    wh.x1 + 0.08,
    quayY,
    quayY + 0.45,
    shutter.z1 + 0.02,
    wh.z1 + 0.08,
    plinth
  )
  span(root, wh.x0 - 0.08, wh.x1 + 0.08, quayY, quayY + 0.45, wh.z1 - 0.02, wh.z1 + 0.08, plinth)
  span(root, wh.x0 - 0.08, wh.x1 + 0.08, quayY, quayY + 0.45, wh.z0 - 0.08, wh.z0 + 0.02, plinth)
  span(root, wh.x0 - 0.08, wh.x0 + 0.02, quayY, quayY + 0.45, wh.z0, wh.z1, plinth)
  for (const [x, z] of [
    [wh.x1, wh.z1],
    [wh.x1, wh.z0],
    [wh.x0, wh.z1],
    [wh.x0, wh.z0]
  ]) {
    span(root, x - 0.09, x + 0.09, quayY, wallTop, z - 0.09, z + 0.09, trimTeal)
  }

  // ── 窗框、窗棂与玻璃（x1 侧临 z 方向窗） ────────────
  /** 在 x1 侧墙面生成一扇窗：z 范围 [z0,z1]，y 范围 [y0,y1] */
  const windowOnX1 = (
    z0: number,
    z1: number,
    y0: number,
    y1: number,
    bars = 1,
    crossbars = 1
  ): void => {
    const surfaceX = wh.x1 - 0.12
    span(root, surfaceX - 0.1, surfaceX + 0.18, y0 - 0.1, y0, z0 - 0.08, z1 + 0.08, frameTeal)
    span(root, surfaceX - 0.1, surfaceX + 0.16, y1, y1 + 0.09, z0 - 0.08, z1 + 0.08, frameTeal)
    for (let index = 0; index <= bars + 1; index++) {
      const z = z0 + ((z1 - z0) * index) / (bars + 1)
      span(root, surfaceX - 0.05, surfaceX + 0.05, y0, y1, z - 0.04, z + 0.04, frameTeal)
    }
    for (let index = 1; index <= crossbars; index++) {
      const y = y0 + ((y1 - y0) * index) / (crossbars + 1)
      span(root, surfaceX - 0.04, surfaceX + 0.04, y - 0.03, y + 0.03, z0, z1, frameTeal)
    }
    glass.add(z1 - z0, y1 - y0, surfaceX, (y0 + y1) / 2, (z0 + z1) / 2, 0, Math.PI / 2)
  }
  /** 在 z1 侧墙面生成一扇窗：x 范围 [x0,x1]，y 范围 [y0,y1] */
  const windowOnZ1 = (
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    bars = 1,
    crossbars = 1
  ): void => {
    const surfaceZ = wh.z1 - 0.12
    span(root, x0 - 0.08, x1 + 0.08, y0 - 0.1, y0, surfaceZ - 0.1, surfaceZ + 0.18, frameTeal)
    span(root, x0 - 0.08, x1 + 0.08, y1, y1 + 0.09, surfaceZ - 0.1, surfaceZ + 0.16, frameTeal)
    for (let index = 0; index <= bars + 1; index++) {
      const x = x0 + ((x1 - x0) * index) / (bars + 1)
      span(root, x - 0.04, x + 0.04, y0, y1, surfaceZ - 0.05, surfaceZ + 0.05, frameTeal)
    }
    for (let index = 1; index <= crossbars; index++) {
      const y = y0 + ((y1 - y0) * index) / (crossbars + 1)
      span(root, x0, x1, y - 0.03, y + 0.03, surfaceZ - 0.04, surfaceZ + 0.04, frameTeal)
    }
    glass.add(x1 - x0, y1 - y0, (x0 + x1) / 2, (y0 + y1) / 2, surfaceZ)
  }
  windowOnX1(-1.55, 0.25, 4.55, 6.75, 1, 1)
  windowOnX1(0.75, 2.45, 4.55, 6.75, 1, 1)
  windowOnX1(-1.55, 2.45, 2.95, 4.15, 3, 0)
  windowOnZ1(-26.8, -20.3, 3, 5.15, 4, 1)
  windowOnZ1(-26.8, -24.9, 5.65, 6.85)
  windowOnZ1(-24.5, -22.6, 5.65, 6.85)
  windowOnZ1(-22.2, -20.3, 5.65, 6.85)

  // x0 山墙两扇高窗：窗台板、中梃与玻璃
  for (const rect of gableWindows) {
    span(
      root,
      wh.x0 - 0.05,
      wh.x0 + wallThickness + 0.03,
      rect[2] - 0.08,
      rect[2],
      rect[0] - 0.06,
      rect[1] + 0.06,
      frameTeal
    )
    span(
      root,
      wh.x0 + 0.1,
      wh.x0 + 0.16,
      rect[2],
      rect[3],
      (rect[0] + rect[1]) / 2 - 0.04,
      (rect[0] + rect[1]) / 2 + 0.04,
      frameTeal
    )
    glass.add(
      rect[1] - rect[0],
      rect[3] - rect[2],
      wh.x0 + 0.13,
      (rect[2] + rect[3]) / 2,
      (rect[0] + rect[1]) / 2,
      0,
      Math.PI / 2
    )
  }

  // ── x1 侧卷帘门（装卸口） ─────────────────────────
  const shutterHeaderY = quayY + 3.2
  const shutterSlatLight = paint('#b4c6c9', { gloss: 0.6 })
  const shutterSlatDark = paint('#94abb0', { gloss: 0.4 })
  for (let y = shutterHeaderY + 0.1, index = 0; y < shutter.y1 - 0.01; y += 0.105, index++) {
    span(
      root,
      wh.x1 - 0.07 - (index % 2) * 0.025,
      wh.x1 - 0.02 - (index % 2) * 0.025,
      y,
      Math.min(y + 0.1, shutter.y1),
      shutter.z0,
      shutter.z1,
      index % 2 ? shutterSlatDark : shutterSlatLight
    )
  }
  // 卷帘门箱体、卷轴与吊环
  span(
    root,
    wh.x1 - 0.12,
    wh.x1 + 0.03,
    shutterHeaderY,
    shutterHeaderY + 0.11,
    shutter.z0,
    shutter.z1,
    iron
  )
  for (const z of [-7.4, -4]) {
    geoKit.torus(root, 0.1, 0.022, iron, wh.x1 + 0.05, shutterHeaderY + 0.02, z, 6, 12).rotation.y =
      Math.PI / 2
  }
  geoKit.rbox(
    root,
    0.42,
    0.62,
    shutter.z1 - shutter.z0 + 0.4,
    0.1,
    paint('#7d9aa0', { gloss: 0.5 }),
    wh.x1 + 0.12,
    shutter.y1 + 0.33,
    (shutter.z0 + shutter.z1) / 2
  )
  // 卷帘门两侧导轨与黄黑警示条
  for (const z of [shutter.z0 - 0.09, shutter.z1 + 0.09]) {
    span(root, wh.x1 - 0.2, wh.x1 + 0.12, quayY, shutter.y1 + 0.05, z - 0.09, z + 0.09, frameTeal)
    for (let y = quayY + 0.05; y < quayY + 1.2; y += 0.3) {
      span(
        root,
        wh.x1 + 0.12,
        wh.x1 + 0.135,
        y,
        y + 0.15,
        z - 0.09,
        z + 0.09,
        paint(PAL.yellow, { gloss: 0.3 })
      )
    }
  }
  span(
    root,
    wh.x1 - wallThickness,
    wh.x1 + 0.14,
    quayY,
    quayY + 0.05,
    shutter.z0,
    shutter.z1,
    plinth
  )

  // ── 双坡屋面结构 ────────────────────────────────
  const roofTilt = Math.atan2(ridgeY - wallTop, wh.z1 - zMid)
  const eaveOverhang = 0.45
  const slopeLength = (wh.z1 - zMid + eaveOverhang) / Math.cos(roofTilt)
  const roofX0 = wh.x0 - 0.3
  const roofX1 = wh.x1 + 0.3
  const roofTopMat = paint('#86aeb4', { gloss: 0.45 })
  const roofRibMat = paint('#9cc1c5', { gloss: 0.55 })
  const roofEdgeMat = paint('#5f8b94', { gloss: 0.3 })
  /** 南坡天窗洞口 [x0,x1,z0,z1]（在坡面局部坐标内） */
  const roofSkylights = [
    [-26.9, -25.3, 1.3, 6],
    [-24.2, -22.6, 1.3, 6],
    [-21.5, -19.9, 1.3, 6]
  ]
  /** 两片坡面分组：[0]=北坡（L=+1 原版），[1]=南坡（L=-1） */
  const roofGroups: Group[] = []
  for (const side of [1, -1]) {
    const hinge = geoKit.group(root, 0, ridgeY + 0.03, zMid)
    const slope = geoKit.group(hinge)
    slope.rotation.x = side * roofTilt
    roofGroups.push(slope)
    const holes = side > 0 ? roofSkylights : []
    /** 北坡用局部坐标 (x, zLocal)；南坡把同一世界 z 映射为负的局部 z */
    const place = (a: number, b: number): [number, number] => (side > 0 ? [a, b] : [-b, -a])
    // 屋面板（避让天窗洞口，厚 0.09）
    panels(roofX0, roofX1, 0, slopeLength, holes, (x0, x1, z0, z1) => {
      const [p0, p1] = place(z0, z1)
      span(slope, x0, x1, 0, 0.09, p0, p1, roofTopMat)
    })
    // 竖向屋面板肋条
    for (let x = roofX0 + 0.04; x < roofX1 - 0.05; x += 0.46) {
      panels(
        x,
        x + 0.1,
        0,
        slopeLength,
        holes.map((rect) => [rect[0] - 0.1, rect[1] + 0.1, rect[2] - 0.1, rect[3] + 0.1]),
        (x0, x1, z0, z1) => {
          const [p0, p1] = place(z0, z1)
          span(slope, x0, x1, 0.09, 0.145, p0, p1, roofRibMat)
        }
      )
    }
    // 檐口横向压条
    for (const z of [0.55, slopeLength - 0.45]) {
      const [p0, p1] = place(z, z + 0.08)
      span(slope, roofX0, roofX1, 0.14, 0.175, p0, p1, roofEdgeMat)
    }
    // 山墙封边与檐口封边
    for (const x of [roofX0 - 0.07, roofX1]) {
      const [p0, p1] = place(0, slopeLength)
      span(slope, x, x + 0.07, -0.08, 0.17, p0, p1, trimTeal)
    }
    {
      const [p0, p1] = place(slopeLength, slopeLength + 0.05)
      span(slope, roofX0, roofX1, -0.07, 0.1, p0, p1, trimTeal)
    }
    // 天沟圆管（檐口）
    const gutter = geoKit.cyl(
      slope,
      0.11,
      0.11,
      roofX1 - roofX0 + 0.1,
      paint('#6f8c93', { gloss: 0.5 }),
      (roofX0 + roofX1) / 2,
      -0.09,
      side * (slopeLength + 0.08),
      10
    )
    gutter.rotation.z = Math.PI / 2
    // 屋面锈渍与苔斑（9 处，随机位置与尺寸）
    for (let index = 0; index < 9; index++) {
      const x = rand.range(roofX0 + 0.4, roofX1 - 1)
      const z = rand() < 0.6 ? rand.range(slopeLength - 1.3, slopeLength - 0.2) : rand.range(0.2, 1)
      blob(
        slope,
        index % 2 ? rustPaint : paint('#b58b72', { gloss: 0.2 }),
        x,
        0.151 + index * 6e-4,
        (side > 0 ? 1 : -1) * z,
        rand.range(0.12, 0.4),
        rand.range(0.08, 0.26),
        40 + index
      )
    }
    if (side > 0) {
      // 北坡三扇天窗的木质窗框（洞口已在面板与肋条中预留）
      for (const rect of roofSkylights) {
        const [x0, x1, z0, z1] = rect
        for (const x of [x0 - 0.08, x1]) {
          span(slope, x, x + 0.08, 0, 0.2, z0 - 0.08, z1 + 0.08, frameTeal)
        }
        for (const z of [z0 - 0.08, z1]) {
          span(slope, x0, x1, 0, 0.2, z, z + 0.08, frameTeal)
        }
        span(slope, (x0 + x1) / 2 - 0.02, (x0 + x1) / 2 + 0.02, 0.04, 0.12, z0, z1, frameTeal)
        span(slope, x0, x1, 0.05, 0.1, (z0 + z1) / 2 - 0.025, (z0 + z1) / 2 + 0.025, frameTeal)
      }
    }
  }
  // 天窗玻璃：贴在北坡屋面的倾斜平面上
  for (const [x0, x1, z0, z1] of roofSkylights) {
    const zCenter = (z0 + z1) / 2
    glass.add(
      x1 - x0,
      z1 - z0,
      (x0 + x1) / 2,
      ridgeY + 0.12 - zCenter * Math.sin(roofTilt),
      zMid + zCenter * Math.cos(roofTilt),
      -Math.PI / 2 + roofTilt,
      0
    )
  }
  // 屋脊盖管
  const ridgeCap = geoKit.cyl(
    root,
    0.16,
    0.16,
    roofX1 - roofX0 + 0.15,
    roofEdgeMat,
    (roofX0 + roofX1) / 2,
    ridgeY + 0.14,
    zMid,
    10
  )
  ridgeCap.rotation.z = Math.PI / 2
  // 两座屋脊通风帽
  for (const x of [-26.2, -21.4]) {
    geoKit.cyl(root, 0.26, 0.34, 0.45, steel, x, ridgeY + 0.45, zMid, 12)
    for (let index = 0; index < 3; index++) {
      geoKit.cyl(root, 0.36, 0.36, 0.035, iron, x, ridgeY + 0.55 + index * 0.08, zMid, 14)
    }
    geoKit.cyl(root, 0.06, 0.46, 0.22, steel, x, ridgeY + 0.88, zMid, 14)
  }

  // ── 山墙尖顶（挤出三角轮廓） ──────────────────────
  const gableShape = new Shape()
  gableShape.moveTo(wh.z0, wallTop)
  gableShape.lineTo(wh.z1, wallTop)
  gableShape.lineTo(zMid, ridgeY)
  gableShape.closePath()
  const gableGeometry = geoKit.extrude(gableShape, wallThickness)
  gableGeometry.rotateY(-Math.PI / 2)
  geoKit.mesh(root, gableGeometry, wallPanel, wh.x1, 0, 0)
  geoKit.mesh(root, gableGeometry, wallPanel, wh.x0 + wallThickness, 0, 0)
  // 山墙斜檐口饰条
  for (let z = wh.z0 + 0.35; z < wh.z1; z += 0.55) {
    const top =
      wallTop + (ridgeY - wallTop) * (1 - Math.abs(z + 0.045 - zMid) / (wh.z1 - zMid)) - 0.1
    if (top - wallTop > 0.1) {
      span(root, wh.x1, wh.x1 + 0.035, wallTop, top, z, z + 0.09, slate)
      span(root, wh.x0 - 0.035, wh.x0, wallTop, top, z, z + 0.09, slate)
    }
  }
  span(root, wh.x1 - 0.02, wh.x1 + 0.06, wallTop - 0.08, wallTop + 0.04, wh.z0, wh.z1, trimTeal)

  // ── 门楣大招牌「汐見漁業協同組合」 ──────────────────
  const combineSignTexture = geoKit.canvasTexture(1024, 140, (surface, width, height) => {
    surface.fillStyle = '#f2ecd6'
    surface.fillRect(0, 0, width, height)
    surface.strokeStyle = '#2c4a63'
    surface.lineWidth = 9
    surface.strokeRect(10, 10, width - 20, height - 20)
    surface.fillStyle = '#23425c'
    surface.textAlign = 'center'
    surface.textBaseline = 'middle'
    surface.font = `bold 86px ${HARBOR_FONT_SERIF}`
    surface.fillText('汐見漁業協同組合', width / 2, height / 2 + 5)
    const speckle = geoKit.rng(9)
    for (let index = 0; index < 260; index++) {
      surface.fillStyle = speckle() < 0.7 ? 'rgba(242,236,214,0.7)' : 'rgba(170,96,56,0.45)'
      surface.fillRect(speckle() * width, speckle() * height, 2 + speckle() * 9, 1 + speckle() * 4)
    }
  })
  span(
    root,
    wh.x1 + 0.03,
    wh.x1 + 0.09,
    wallTop + 0.1,
    wallTop + 0.98,
    zMid - 3.3,
    zMid + 3.3,
    frameTeal
  )
  sign(root, combineSignTexture, 6.45, 0.78, wh.x1 + 0.1, wallTop + 0.54, zMid, Math.PI / 2, {
    emissive: 0.18
  })

  // 竖幅招牌「第一荷捌所」
  const auctionSignTexture = geoKit.canvasTexture(128, 384, (surface, width, height) => {
    surface.fillStyle = '#2f6f7c'
    surface.fillRect(0, 0, width, height)
    surface.strokeStyle = '#f4f0df'
    surface.lineWidth = 6
    surface.strokeRect(8, 8, width - 16, height - 16)
    surface.fillStyle = '#f4f0df'
    surface.textAlign = 'center'
    surface.font = `bold 66px ${HARBOR_FONT}`
    ;[...'第一荷捌所'].forEach((char, index) => {
      surface.fillText(char, width / 2, 78 + index * 68)
    })
  })
  sign(root, auctionSignTexture, 0.48, 1.44, wh.x1 + 0.09, quayY + 2.3, -10.1, Math.PI / 2)

  // ── 落水管（三处，箍环固定） ──────────────────────
  const pipeMat = paint('#7f9ca1', { gloss: 0.5 })
  for (const [x, z, dir] of [
    [wh.x1 + 0.2, wh.z1 + 0.16, 1],
    [wh.x0 - 0.16, wh.z1 + 0.16, 1],
    [wh.x1 + 0.2, wh.z0 - 0.16, -1]
  ]) {
    geoKit.tube(
      root,
      [
        [x, wallTop - 0.22, z + dir * 0.34],
        [x, wallTop - 0.55, z],
        [x, wallTop - 1.2, z],
        [x, quayY + 0.6, z],
        [x, quayY + 0.2, z + dir * 0.12],
        [x + 0.05, quayY + 0.14, z + dir * 0.28]
      ],
      0.075,
      pipeMat,
      30,
      8
    )
    for (const y of [quayY + 1.3, quayY + 3, quayY + 4.6]) {
      geoKit.torus(root, 0.09, 0.02, iron, x, y, z, 6, 12).rotation.x = Math.PI / 2
    }
  }

  // ── 锈渍贴片（墙面与檐口） ────────────────────────
  for (const [x, y] of [
    [-20.6, 3.04],
    [-25.8, 3.04],
    [-23.4, 3.04]
  ]) {
    rust(root, x, 2.95 - 0.55, y, 0.7, 1)
  }
  for (const x of [-24.7, -22.4, -26.95]) rust(root, x, 6.5, wh.z1 + 0.045, 0.55, 1.3)
  for (const z of [-10.3, 0.5, 2.7]) {
    rust(root, wh.x1 + 0.05, z === 0.5 ? 3.55 : 6.2, z, 0.6, 1.5, Math.PI / 2)
  }
  rust(root, wh.x1 + 0.35, shutter.y1 + 0.02, -3.4, 0.9, 0.6, Math.PI / 2)

  // ── 外墙壁灯、线管、小配电箱 ──────────────────────
  geoKit.bar(
    root,
    [wh.x1, shutter.y1 + 0.95, -1.9],
    [wh.x1 + 0.55, shutter.y1 + 1.1, -1.9],
    0.035,
    iron
  )
  geoKit.cyl(
    root,
    0.06,
    0.24,
    0.2,
    paint('#3f6f74', { gloss: 0.6 }),
    wh.x1 + 0.56,
    shutter.y1 + 1,
    -1.9,
    14
  )
  geoKit.sphere(
    root,
    0.09,
    paint('#ffe6a8', { emissive: 0.8 }),
    wh.x1 + 0.56,
    shutter.y1 + 0.89,
    -1.9,
    10
  )
  glow(root, wh.x1 + 0.6, shutter.y1 + 0.85, -1.9, '#ffd98a', 0.85, 0.35)
  geoKit.rbox(
    root,
    0.14,
    0.7,
    0.55,
    0.03,
    paint('#d6d9cf', { gloss: 0.4 }),
    wh.x1 + 0.08,
    quayY + 1.9,
    -10.1 + 9
  )
  geoKit.tube(
    root,
    [
      [wh.x1 + 0.08, quayY + 2.25, -1.1],
      [wh.x1 + 0.1, quayY + 2.9, -1.2],
      [wh.x1 + 0.1, shutter.y1 + 0.9, -1.6],
      [wh.x1 + 0.1, shutter.y1 + 1, -1.9]
    ],
    0.022,
    iron,
    24,
    5
  )

  // ── 室内地坪（略高于码头面）与分格缝 ──────────────
  span(
    root,
    wh.x0 + wallThickness,
    wh.x1 - wallThickness,
    quayY,
    floorY,
    wh.z0 + wallThickness,
    wh.z1 - wallThickness,
    paint('#b4c2c0', { gloss: 0.3, emissive: 0.1 })
  )
  const jointMat = paint('#8fa2a3', { emissive: 0.08 })
  for (let x = wh.x0 + 2.2; x < wh.x1 - 1; x += 2.2) {
    span(
      root,
      x,
      x + 0.03,
      floorY,
      floorY + 0.003,
      wh.z0 + wallThickness,
      wh.z1 - wallThickness,
      jointMat
    )
  }
  span(
    root,
    wh.x0 + wallThickness,
    wh.x1 - wallThickness,
    floorY,
    floorY + 0.003,
    zMid,
    zMid + 0.03,
    jointMat
  )
  // 卷帘门前排水格栅
  for (let z = -9; z < -2.3; z += 0.22) {
    span(root, -21.9, -21.6, floorY, floorY + 0.012, z, z + 0.12, iron)
  }

  // ── 地面潮湿污渍、积水与碎冰 ──────────────────────
  const dampMat = paint('#90a7a9', { gloss: 0.6, emissive: 0.08 })
  blob(root, dampMat, -22.4, floorY + 0.006, -7, 1.5, 1, 3)
  blob(root, puddleMaterial, -20.5, floorY + 0.014, -5.6, 0.95, 1.3, 4).layers.set(
    ctx.LAYER_NOREFLECT
  )
  blob(root, puddleMaterial, -22.5, floorY + 0.016, -7.4, 1, 0.7, 5)
  blob(root, puddleMaterial, -20.4, floorY + 0.018, -2.3, 0.8, 0.7, 6)
  blob(root, puddleMaterial, -23.6, floorY + 0.02, -0.6, 0.9, 0.8, 7)
  blob(root, dampMat, -20, floorY + 0.01, -3.5, 0.9, 1.1, 8)
  blob(root, dampMat, -18.6, quayY + 0.008, -4.6, 0.8, 1.8, 11)
  blob(root, puddleMaterial, -18.55, quayY + 0.016, -5.8, 0.55, 0.9, 12)
  for (let index = 0; index < 60; index++) {
    ice(
      root,
      -20.3 + rand.range(-0.7, 0.8),
      floorY + 0.04,
      -5.2 + rand.range(-1.3, 1.3),
      rand.range(0.035, 0.09)
    )
  }
  for (let index = 0; index < 22; index++) {
    ice(
      root,
      -18.7 + rand.range(-0.45, 0.45),
      quayY + 0.04,
      -4.4 + rand.range(-1.4, 1.2),
      rand.range(0.03, 0.075)
    )
  }

  // ── 仓库室内（货物、杆秤、价目牌、桌椅、灯具等） ──
  buildWarehouseInterior(ctx, parts, root, {
    FL: floorY,
    TOP: wallTop,
    RIDGE: ridgeY,
    ZM: zMid,
    T: wallThickness,
    W: wh
  })

  // ── 屋脊两侧检修立柱与斜撑 ────────────────────────
  const roofBraceMat = paint('#6d8890', { emissive: 0.12 })
  for (const x of [-25.9, -22.6]) {
    span(
      root,
      x - 0.06,
      x + 0.06,
      wallTop - 0.14,
      wallTop,
      wh.z0 + wallThickness,
      wh.z1 - wallThickness,
      roofBraceMat
    )
    span(root, x - 0.045, x + 0.045, wallTop, ridgeY, zMid - 0.045, zMid + 0.045, roofBraceMat)
    for (const side of [-1, 1]) {
      geoKit.bar(
        root,
        [x, wallTop - 0.05, zMid + side * 3.6],
        [x, ridgeY - 0.1, zMid],
        0.04,
        roofBraceMat,
        6
      )
    }
  }

  // ── 斜射阳光光束（沿太阳方向 × 0.8 起始，反向延伸长度） ──
  const sunDir = U.uSunDir.value
  const sunShaft = (
    from: [number, number, number],
    length: number,
    radiusFrom: number,
    radiusTo: number,
    strength: number,
    squash = 1
  ): void => {
    const start: [number, number, number] = [
      from[0] + sunDir.x * 0.8,
      from[1] + sunDir.y * 0.8,
      from[2] + sunDir.z * 0.8
    ]
    const end: [number, number, number] = [
      from[0] - sunDir.x * length,
      from[1] - sunDir.y * length,
      from[2] - sunDir.z * length
    ]
    lightShaft(root, start, end, radiusFrom, radiusTo, { strength, squash })
  }
  sunShaft([-19.1, 5.7, -0.65], 4.8, 0.55, 0.95, 0.55)
  sunShaft([-19.1, 5.7, 1.6], 4.8, 0.5, 0.9, 0.46)
  sunShaft([-23.5, 6.25, 2.9], 5.5, 0.45, 0.9, 0.48)
  // 天窗透下的两束光（沿坡面法线偏向屋脊）
  const skyY = ridgeY - 3.6 * Math.sin(roofTilt)
  const skyZ = zMid + 3.6 * Math.cos(roofTilt)
  sunShaft([-23.4, skyY, skyZ], 8, 0.55, 1.15, 0.38)
  sunShaft([-20.7, skyY, skyZ], 7.6, 0.45, 0.95, 0.34)

  // 天窗焦散（贴在两片坡面内侧）
  caustics(roofGroups[1], roofX1 - roofX0 - 1, 6.4, (roofX0 + roofX1) / 2, -0.03, -3.5, {
    strength: 0.45,
    scale: 1.4
  })
  caustics(roofGroups[0], roofX1 - roofX0 - 1, 1.1, (roofX0 + roofX1) / 2, -0.03, 0.65, {
    strength: 0.4
  })

  // 全部玻璃面合并为单个不参与反射的网格（带雨珠/雨痕着色器）
  glass.build(root, mats.glass({ opacity: 0.1, streak: 0.45 }))

  // ── 檐口滴水与屋脊海鸥停栖点 ──────────────────────
  for (const x of [-27.6, -25.2, -22.4, -19.6]) {
    ctx.addDrip(root, x, wallTop - 0.3, wh.z1 + eaveOverhang + 0.1, rand.range(1.8, 3.6))
  }
  ctx.addDrip(root, wh.x1 + 0.34, shutter.y1 + 0.02, -6.2, 2.6)
  ctx.addDrip(root, wh.x1 + 0.36, wallTop - 0.05, wh.z1 + 0.35, 3)
  for (const x of [-27.2, -23.8, -19.3]) ctx.addPerch(root, x, ridgeY + 0.3, zMid, 'roof')
}
