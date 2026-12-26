/**
 * 港景候船室外观 — 原版 lx 的移植
 *
 * 覆盖原版候船室外部全部细节：
 * 条石台基与木地板、米色墙板与转角柱、四扇大窗（窗台/窗框中梃/玻璃雨珠）、
 * 青色墙裙与横梁、正面格栅移门与门框五金、榫卯梁柱、木质檐口与瓦口、
 * 四面坡金属屋面（屋面板/瓦楞/封边/天沟）、三处锈渍、落水管、檐下射灯、
 * 招牌「汐見港 待合所」、候车长椅与立牌「のりば FERRY →」、盆栽/生锈十字架等。
 * 室内、光束、焦散、滴水点与屋顶海鸥停栖点也在本函数末尾注册。
 */
import type { Group, MeshToonMaterial } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { BuildingParts } from './buildingParts'
import { HARBOR_FONT, HARBOR_FONT_SERIF } from './buildingParts'
import { buildWaitingRoomInterior } from './waitingRoomInterior'

/**
 * 构建候船室外观与围护结构（室内陈设在 waitingRoomInterior.ts）
 *
 * @param ctx 港景构建上下文
 * @param parts 建筑零件库
 * @param root 建筑根组
 * @param puddleMaterial 原版 buildingPuddle 修补的独有 toon 材质
 */
export function buildWaitingRoom(
  ctx: HarborBuildContext,
  parts: BuildingParts,
  root: Group,
  puddleMaterial: MeshToonMaterial
): void {
  const { geo: geoKit, paint, mats, L, PAL: palette, U } = ctx
  const { span, panels, sign, rust, rand, blob, glassBatch } = parts
  const room = L.WAITING_ROOM
  const quayY = L.QUAY_Y
  const baseY = quayY + 0.05
  const wallTop = quayY + room.wallH
  const ceilingY = wallTop - 0.2
  const wallThickness = 0.24

  // ── 材质速记（全部由共享 paint 缓存持有） ──────────
  const cream = paint('#efe9d8', { gloss: 0.15 })
  const ceilingMat = paint('#f4eeda', { emissive: 0.22 })
  const mintSkirt = paint('#9cc4bb', { emissive: 0.2 })
  const plinth = paint('#9fb0b1', { gloss: 0.2 })
  const tealFrame = paint('#3f7f86', { gloss: 0.5, emissive: 0.08 })
  const deepTeal = paint('#3c6f7c', { gloss: 0.4 })
  const iron = paint(palette.iron, { gloss: 0.4, emissive: 0.1 })
  const wood = paint(palette.wood, { gloss: 0.35, emissive: 0.2 })
  const woodLight = paint(palette.woodLight, { gloss: 0.35, emissive: 0.2 })
  const woodDark = paint(palette.woodDark, { gloss: 0.25, emissive: 0.18 })
  const eaveMetal = paint('#a9bfc1', { gloss: 0.3 })
  const roofBase = paint('#7fa9a8', { gloss: 0.5 })
  const roofTile = paint('#95bcba', { gloss: 0.55 })
  const rustPaint = paint(palette.rust, { gloss: 0.15 })
  const stainPaint = paint('#c98d62', { gloss: 0.15 })
  const glass = glassBatch()

  // ── 台基、木地板与基座压顶 ────────────────────────
  span(root, room.x0, room.x1, quayY, baseY - 0.012, room.z0, room.z1, plinth)
  const deckLight = paint('#c9a57c', { gloss: 0.35, emissive: 0.16 })
  const deckDark = paint('#bd9870', { gloss: 0.35, emissive: 0.16 })
  for (let z = room.z0 + wallThickness, index = 0; z < room.z1 - 0.14; z += 0.4, index++) {
    span(
      root,
      room.x0 + wallThickness,
      room.x1 - 0.14,
      baseY - 0.012,
      baseY,
      z,
      Math.min(z + 0.385, room.z1 - 0.14),
      index % 2 ? deckLight : deckDark
    )
  }

  // ── 墙体与四扇大窗 ────────────────────────────────
  /** 左墙（x0 侧）大窗洞口 [z0,z1,y0,y1] */
  const sideWindow = [[13.3, 15.1, 3.9, 5.1]]
  panels(room.z0, room.z1, quayY, ceilingY, sideWindow, (z0, z1, y0, y1) => {
    span(root, room.x0, room.x0 + wallThickness - 0.06, y0, y1, z0, z1, cream)
    span(
      root,
      room.x0 + wallThickness - 0.06,
      room.x0 + wallThickness,
      y0,
      y1,
      Math.max(z0, room.z0 + wallThickness),
      Math.min(z1, room.z1 - 0.14),
      ceilingMat
    )
  })
  span(
    root,
    room.x0 + wallThickness - 0.06,
    room.x1 - 0.14,
    quayY,
    ceilingY,
    room.z0,
    room.z0 + wallThickness - 0.06,
    cream
  )
  span(
    root,
    room.x0 + wallThickness,
    room.x1 - 0.14,
    quayY,
    ceilingY,
    room.z0 + wallThickness - 0.06,
    room.z0 + wallThickness,
    ceilingMat
  )
  // 墙裙（浅青瓷砖）与深色压顶
  span(
    root,
    room.x0 + wallThickness,
    room.x0 + wallThickness + 0.025,
    baseY,
    baseY + 1,
    room.z0 + wallThickness,
    room.z1 - 0.14,
    mintSkirt
  )
  span(
    root,
    room.x0 + wallThickness,
    room.x1 - 0.14,
    baseY,
    baseY + 1,
    room.z0 + wallThickness,
    room.z0 + wallThickness + 0.025,
    mintSkirt
  )
  span(
    root,
    room.x0 + wallThickness,
    room.x0 + wallThickness + 0.05,
    baseY + 1,
    baseY + 1.07,
    room.z0 + wallThickness,
    room.z1 - 0.14,
    woodDark
  )
  span(
    root,
    room.x0 + wallThickness,
    room.x1 - 0.14,
    baseY + 1,
    baseY + 1.07,
    room.z0 + wallThickness,
    room.z0 + wallThickness + 0.05,
    woodDark
  )
  // 左墙大窗：窗台、竖梃与玻璃
  span(root, room.x0 - 0.05, room.x0 + wallThickness + 0.04, 3.82, 3.9, 13.22, 15.18, tealFrame)
  span(root, room.x0 + 0.08, room.x0 + 0.14, 3.9, 5.1, 14.17, 14.23, tealFrame)
  glass.add(1.8, 1.2, room.x0 + 0.11, 4.5, 14.2, 0, Math.PI / 2)

  // 外墙竖向板缝/压条
  for (let z = room.z0 + 0.9; z < room.z1; z += 1.1) {
    span(root, room.x0 - 0.025, room.x0, quayY + 0.4, ceilingY, z, z + 0.05, plinth)
  }
  for (let x = room.x0 + 0.9; x < room.x1 - 0.3; x += 1.1) {
    span(root, x, x + 0.05, quayY + 0.4, ceilingY, room.z0 - 0.025, room.z0, plinth)
  }
  // 墙脚勒脚
  span(root, room.x0 - 0.06, room.x0, quayY, quayY + 0.4, room.z0 - 0.06, room.z1, plinth)
  span(root, room.x0, room.x1, quayY, quayY + 0.4, room.z0 - 0.06, room.z0, plinth)
  // 左墙外侧洗手池与毛巾环/挂架
  geoKit.rbox(
    root,
    1.1,
    0.8,
    0.42,
    0.05,
    paint('#e3e8e2', { gloss: 0.5 }),
    -22.2,
    quayY + 0.75,
    room.z0 - 0.25
  )
  geoKit.torus(root, 0.26, 0.02, iron, -22.4, quayY + 0.75, room.z0 - 0.47, 6, 20)
  for (let i = -3; i <= 3; i++) {
    span(
      root,
      -22.66,
      -22.14,
      quayY + 0.75 + i * 0.07,
      quayY + 0.765 + i * 0.07,
      room.z0 - 0.48,
      room.z0 - 0.465,
      iron
    )
  }

  // ── 右侧（x1）正立面：窗框、格栅门、雨棚框架 ────────
  const beamY = quayY + 0.28
  const sillY = 5.02
  const headerY = 5.55
  const faceX = room.x1 - 0.08
  const faceZ = room.z1 - 0.08
  span(root, room.x1 - 0.16, room.x1, quayY, beamY, room.z0, room.z1, plinth)
  for (const [y0, y1] of [
    [beamY, beamY + 0.07],
    [sillY, sillY + 0.08],
    [headerY - 0.05, headerY + 0.02]
  ]) {
    span(root, faceX - 0.06, faceX + 0.06, y0, y1, room.z0, room.z1, tealFrame)
  }
  for (let z = room.z0; z <= room.z1 + 0.01; z += 1.98) {
    const mullion = Math.min(Math.max(z, room.z0 + 0.06), room.z1 - 0.08)
    span(
      root,
      faceX - 0.055,
      faceX + 0.065,
      beamY,
      ceilingY,
      mullion - 0.045,
      mullion + 0.045,
      tealFrame
    )
  }
  span(root, faceX - 0.07, faceX + 0.07, headerY, ceilingY, room.z0, room.z1, deepTeal)
  glass.add(
    room.z1 - room.z0 - 0.1,
    sillY - beamY,
    faceX,
    (beamY + sillY) / 2,
    (room.z0 + room.z1) / 2,
    0,
    Math.PI / 2
  )
  glass.add(
    room.z1 - room.z0 - 0.1,
    headerY - sillY,
    faceX,
    (sillY + headerY) / 2,
    (room.z0 + room.z1) / 2,
    0,
    Math.PI / 2
  )
  span(
    root,
    faceX + 0.04,
    faceX + 0.09,
    quayY + 1.25,
    quayY + 1.31,
    room.z0 + 0.1,
    room.z1 - 0.1,
    tealFrame
  )

  // 正面格栅移门（z 轴方向，两扇固定窗在两侧）
  const doorX0 = -26.9
  const doorX1 = -25.3
  for (const [x0, x1] of [
    [room.x0, doorX0],
    [doorX1, room.x1]
  ]) {
    span(root, x0, x1, quayY, beamY, room.z1 - 0.16, room.z1, plinth)
    span(root, x0, x1, beamY, beamY + 0.07, faceZ - 0.06, faceZ + 0.06, tealFrame)
    glass.add(x1 - x0 - 0.06, sillY - beamY, (x0 + x1) / 2, (beamY + sillY) / 2, faceZ)
  }
  // 门槛与上部横梁
  span(root, doorX0, doorX1, quayY, quayY + 0.06, room.z1 - 0.18, room.z1 + 0.06, iron)
  for (const [y0, y1] of [
    [sillY, sillY + 0.08],
    [headerY - 0.05, headerY + 0.02]
  ]) {
    span(root, room.x0, room.x1, y0, y1, faceZ - 0.06, faceZ + 0.06, tealFrame)
  }
  for (const x of [room.x0 + 0.06, doorX0, doorX1, -23.45, -21.7, room.x1 - 0.07]) {
    span(root, x - 0.045, x + 0.045, quayY, ceilingY, faceZ - 0.055, faceZ + 0.065, tealFrame)
  }
  span(root, room.x0, room.x1, headerY, ceilingY, faceZ - 0.07, faceZ + 0.07, deepTeal)
  glass.add(
    room.x1 - room.x0 - 0.1,
    headerY - sillY,
    (room.x0 + room.x1) / 2,
    (sillY + headerY) / 2,
    faceZ
  )
  span(
    root,
    doorX1,
    room.x1 - 0.1,
    quayY + 1.25,
    quayY + 1.31,
    faceZ + 0.04,
    faceZ + 0.09,
    tealFrame
  )

  // 中央木格栅移门（四扇格栅、横档、铜拉手、门槛石）
  const doorLeft = -25.75
  const doorRight = -24.15
  const doorZ = room.z1 + 0.05
  for (const x of [doorLeft, doorRight]) {
    span(root, x - 0.06, x + 0.06, quayY + 0.08, sillY - 0.02, doorZ - 0.04, doorZ + 0.04, woodDark)
  }
  for (const y of [quayY + 0.08, quayY + 0.95, sillY - 0.12]) {
    span(root, doorLeft, doorRight, y, y + 0.1, doorZ - 0.035, doorZ + 0.035, woodDark)
  }
  span(
    root,
    doorLeft + 0.06,
    doorRight - 0.06,
    quayY + 0.18,
    quayY + 0.95,
    doorZ - 0.015,
    doorZ + 0.015,
    wood
  )
  glass.add(
    doorRight - doorLeft - 0.1,
    sillY - quayY - 1.15,
    (doorLeft + doorRight) / 2,
    (quayY + 1.05 + sillY - 0.12) / 2,
    doorZ
  )
  // 拉手与推板
  span(
    root,
    doorLeft + 0.13,
    doorLeft + 0.19,
    quayY + 1.35,
    quayY + 1.75,
    doorZ + 0.04,
    doorZ + 0.09,
    paint(palette.brass, { gloss: 1, emissive: 0.25 })
  )
  span(
    root,
    doorX0 - 0.05,
    doorRight + 0.15,
    sillY - 0.02,
    sillY + 0.06,
    room.z1 - 0.04,
    doorZ + 0.09,
    iron
  )
  // 门口地垫
  span(
    root,
    doorX0 + 0.15,
    doorX1 - 0.15,
    baseY,
    baseY + 0.035,
    room.z1 - 1.25,
    room.z1 - 0.3,
    paint('#5f8e88', { emissive: 0.15 })
  )
  for (let index = 0; index < 6; index++) {
    span(
      root,
      doorX0 + 0.25,
      doorX1 - 0.25,
      baseY + 0.035,
      baseY + 0.042,
      room.z1 - 1.15 + index * 0.14,
      room.z1 - 1.1 + index * 0.14,
      paint('#8fbcae', { emissive: 0.18 })
    )
  }

  // 门前地面湿渍
  blob(root, puddleMaterial, -25.9, quayY + 0.012, room.z1 + 0.5, 0.8, 0.38, 21)

  // ── 外墙四面板：外米色板、内衬，以及窗贝壳杉板 ─────
  /** 前立面三扇大窗洞口 [x0,x1,y0,y1] */
  const frontWindows = [-24.9, -21.4, 14.7, 17.8]
  panels(
    room.x0 - 0.05,
    room.x1 + 0.05,
    room.z0 - 0.05,
    room.z1 + 0.05,
    [frontWindows],
    (x0, x1, y0, y1) => {
      span(root, x0, x1, ceilingY, wallTop, y0, y1, eaveMetal)
    }
  )
  panels(
    room.x0 + wallThickness,
    room.x1 - 0.16,
    room.z0 + wallThickness,
    room.z1 - 0.16,
    [frontWindows],
    (x0, x1, y0, y1) => {
      span(root, x0, x1, ceilingY - 0.012, ceilingY, y0, y1, ceilingMat)
    }
  )
  // 檐口封板（四面）与滴水瓦口
  for (const [x0, x1, z0, z1] of [
    [room.x0 - 0.1, room.x1 + 0.1, room.z0 - 0.1, room.z0 + 0.08],
    [room.x0 - 0.1, room.x1 + 0.1, room.z1 - 0.08, room.z1 + 0.1],
    [room.x0 - 0.1, room.x0 + 0.08, room.z0 + 0.08, room.z1 - 0.08],
    [room.x1 - 0.08, room.x1 + 0.1, room.z0 + 0.08, room.z1 - 0.08]
  ]) {
    span(root, x0, x1, wallTop - 0.05, wallTop + 0.24, z0, z1, cream)
    span(root, x0 - 0.04, x1 + 0.04, wallTop + 0.24, wallTop + 0.31, z0 - 0.04, z1 + 0.04, deepTeal)
  }
  // 三扇大窗之间的细框与玻璃
  const [winStart, winEnd, winLow, winHigh] = frontWindows
  for (const [x0, x1, z0, z1] of [
    [winStart - 0.14, winEnd + 0.14, winLow - 0.14, winLow],
    [winStart - 0.14, winEnd + 0.14, winHigh, winHigh + 0.14],
    [winStart - 0.14, winStart, winLow, winHigh],
    [winEnd, winEnd + 0.14, winLow, winHigh]
  ]) {
    span(root, x0, x1, wallTop, wallTop + 0.26, z0, z1, tealFrame)
  }
  span(
    root,
    (winStart + winEnd) / 2 - 0.03,
    (winStart + winEnd) / 2 + 0.03,
    wallTop + 0.18,
    wallTop + 0.25,
    winLow,
    winHigh,
    tealFrame
  )
  span(
    root,
    winStart,
    winEnd,
    wallTop + 0.18,
    wallTop + 0.24,
    (winLow + winHigh) / 2 - 0.025,
    (winLow + winHigh) / 2 + 0.025,
    tealFrame
  )
  glass.add(
    winEnd - winStart,
    winHigh - winLow,
    (winStart + winEnd) / 2,
    wallTop + 0.22,
    (winLow + winHigh) / 2,
    -Math.PI / 2,
    0
  )

  // 屋面挑檐椽条（沿 z 向每 1.3m 一根）
  for (let x = room.x0 + 1.3; x < room.x1; x += 1.3) {
    panels(
      room.z0 + 0.1,
      room.z1 - 0.1,
      0,
      1,
      x > winStart - 0.2 && x < winEnd + 0.2 ? [[winLow - 0.14, winHigh + 0.14, -1, 2]] : [],
      (z0, z1) => span(root, x, x + 0.05, wallTop, wallTop + 0.015, z0, z1, plinth)
    )
  }
  // 屋面上的三处浅棕修补/苔斑
  for (const [x0, x1, z0, z1] of [
    [-27.2, 13.1, 0.9, 0.5],
    [-21.6, 19, 0.7, 0.35],
    [-25.9, 18.8, 0.4, 0.6]
  ]) {
    span(root, x0, x0 + z0, wallTop, wallTop + 0.02, x1, x1 + z1, stainPaint)
  }

  // ── 屋顶上的避雷针/旗杆与小型设备 ──────────────────
  geoKit.cyl(root, 0.14, 0.14, 0.55, iron, -27, wallTop + 0.27, 18.6, 10)
  geoKit.cyl(root, 0.24, 0.24, 0.07, iron, -27, wallTop + 0.6, 18.6, 12)
  geoKit.bar(root, [-27.3, wallTop, 13], [-27.3, wallTop + 1.5, 13], 0.03, iron)
  for (let index = 0; index < 4; index++) {
    geoKit.bar(
      root,
      [-27.3 - 0.45 + index * 0.06, wallTop + 1.5 - index * 0.22, 13],
      [-27.3 + 0.45 - index * 0.06, wallTop + 1.5 - index * 0.22, 13],
      0.018,
      iron,
      5
    )
  }
  geoKit.rbox(root, 1, 0.45, 0.8, 0.08, paint('#dfe6e1', { gloss: 0.5 }), -26, wallTop + 0.23, 14)

  // ── 四面坡金属屋面（原版由两个旋转 Group 拼合的檐口与瓦楞） ──────────
  const eaveBaseY = 5.5
  const eaveOverhang = 0.58
  /** 前坡（z1 侧）檐板组，绕 x 轴外翻 0.17rad */
  const frontEave = geoKit.group(root, 0, eaveBaseY, room.z1)
  frontEave.rotation.x = 0.17
  span(frontEave, room.x0 - 0.2, room.x1 + eaveOverhang, 0, 0.05, 0, eaveOverhang, roofBase)
  for (let x = room.x0 - 0.15; x < room.x1 + eaveOverhang - 0.05; x += 0.3) {
    span(frontEave, x, x + 0.09, 0.05, 0.085, 0, eaveOverhang, roofTile)
  }
  span(
    frontEave,
    room.x0 - 0.2,
    room.x1 + eaveOverhang,
    -0.05,
    0.06,
    eaveOverhang,
    eaveOverhang + 0.04,
    rustPaint
  )
  /** 右坡（x1 侧）檐板组，绕 z 轴下翻 -0.17rad */
  const rightEave = geoKit.group(root, room.x1, eaveBaseY, 0)
  rightEave.rotation.z = -0.17
  span(rightEave, 0, eaveOverhang, 0, 0.049, room.z0 - 0.1, room.z1, roofBase)
  for (let z = room.z0; z < room.z1 - 0.05; z += 0.3) {
    span(rightEave, 0, eaveOverhang, 0.049, 0.084, z, z + 0.09, roofTile)
  }
  span(
    rightEave,
    eaveOverhang,
    eaveOverhang + 0.04,
    -0.05,
    0.06,
    room.z0 - 0.1,
    room.z1 + 0.3,
    rustPaint
  )

  // 屋面板上的 12 组锈渍/苔斑（前后坡各半），随主随机序列
  for (let index = 0; index < 12; index++) {
    const x = rand.range(room.x0, room.x1 - 0.2)
    const width = rand.range(0.15, 0.6)
    const depth = rand.range(0.1, 0.3)
    blob(
      frontEave,
      index % 2 ? rustPaint : stainPaint,
      x + width / 2,
      0.093 + index * 6e-4,
      eaveOverhang - depth * 0.4,
      width * 0.6,
      depth * 0.5,
      60 + index
    )
    const z = rand.range(room.z0, room.z1 - 0.7)
    blob(
      rightEave,
      index % 2 ? stainPaint : rustPaint,
      eaveOverhang - depth * 0.4,
      0.092 + index * 6e-4,
      z + width / 2,
      depth * 0.5,
      width * 0.6,
      80 + index
    )
  }
  // 檐口斜撑木
  for (const x of [-27.8, -24.6, -22, -20.3]) {
    geoKit.bar(
      root,
      [x, eaveBaseY - 0.45, room.z1],
      [x, eaveBaseY - 0.08, room.z1 + 0.45],
      0.025,
      iron,
      6
    )
  }
  for (const z of [12.3, 16, 19.6]) {
    geoKit.bar(
      root,
      [room.x1, eaveBaseY - 0.45, z],
      [room.x1 + 0.45, eaveBaseY - 0.08, z],
      0.025,
      iron,
      6
    )
  }

  // ── 落水管、锈渍与设备箱 ──────────────────────────
  geoKit.tube(
    root,
    [
      [room.x0 - 0.12, eaveBaseY, room.z1 + 0.35],
      [room.x0 - 0.14, eaveBaseY - 0.3, room.z1 + 0.1],
      [room.x0 - 0.14, quayY + 0.4, room.z1 + 0.1],
      [room.x0 - 0.1, quayY + 0.12, room.z1 + 0.35]
    ],
    0.07,
    paint('#7f9ca1', { gloss: 0.5 }),
    40,
    8
  )
  rust(root, room.x0 - 0.035, 4.4, 17.5, 0.8, 1.7, -Math.PI / 2)
  rust(root, -25.3, 4.6, room.z0 - 0.035, 0.7, 1.5, Math.PI)
  rust(root, room.x1 + 0.03, quayY + 0.16, 14.3, 0.5, 0.3, Math.PI / 2)

  // ── 门头招牌「汐見港 待合所」 ────────────────────
  const stationSignTexture = geoKit.canvasTexture(1024, 180, (surface, width, height) => {
    surface.fillStyle = '#2f6f78'
    surface.fillRect(0, 0, width, height)
    surface.strokeStyle = '#f4f0dc'
    surface.lineWidth = 7
    surface.strokeRect(14, 14, width - 28, height - 28)
    surface.fillStyle = '#f7f3e2'
    surface.textAlign = 'center'
    surface.textBaseline = 'middle'
    surface.font = `bold 104px ${HARBOR_FONT_SERIF}`
    surface.fillText('汐見港 待合所', width / 2, height / 2 + 6)
    const speckle = geoKit.rng(5)
    for (let index = 0; index < 200; index++) {
      surface.fillStyle = speckle() < 0.7 ? 'rgba(130,190,190,0.45)' : 'rgba(181,104,60,0.5)'
      surface.fillRect(speckle() * width, speckle() * height, 2 + speckle() * 10, 1 + speckle() * 4)
    }
  })
  for (const x of [-26.3, -21.7]) {
    geoKit.bar(root, [x, wallTop + 0.25, room.z1], [x, wallTop + 0.5, room.z1], 0.05, iron, 6)
  }
  span(
    root,
    -26.72,
    -21.28,
    wallTop + 0.42,
    wallTop + 1.42,
    room.z1 - 0.07,
    room.z1 + 0.04,
    tealFrame
  )
  sign(root, stationSignTexture, 5.25, 0.9, -24, wallTop + 0.92, room.z1 + 0.05, 0, {
    emissive: 0.2
  })

  // ── 吊挂式站牌「のりば FERRY →」 ──────────────────
  const ferrySignTexture = geoKit.canvasTexture(256, 128, (surface, width, height) => {
    surface.fillStyle = '#f4f0dc'
    surface.fillRect(0, 0, width, height)
    surface.fillStyle = '#23505c'
    surface.textAlign = 'center'
    surface.font = `bold 56px ${HARBOR_FONT}`
    surface.fillText('のりば', width / 2, 66)
    surface.font = `26px ${HARBOR_FONT}`
    surface.fillText('FERRY  →', width / 2, 108)
  })
  geoKit.bar(root, [room.x1 + 0.05, 5.3, 19.3], [room.x1 + 0.75, 5.3, 19.3], 0.025, iron, 6)
  for (const side of [-1, 1]) {
    sign(
      root,
      ferrySignTexture,
      0.62,
      0.34,
      room.x1 + 0.46,
      5,
      19.3 + side * 0.022,
      side > 0 ? 0 : Math.PI,
      { emissive: 0.25 }
    )
  }
  span(root, room.x1 + 0.13, room.x1 + 0.79, 4.81, 5.19, 19.285, 19.315, tealFrame)
  for (const x of [room.x1 + 0.25, room.x1 + 0.66]) {
    geoKit.bar(root, [x, 5.19, 19.3], [x, 5.3, 19.3], 0.01, iron, 4)
  }

  // ── 候船室室内（长椅、挂钟、海报、火炉、吊扇等） ────
  buildWaitingRoomInterior(ctx, parts, root, {
    FL: baseY,
    CEIL: ceilingY,
    T: wallThickness,
    W: room,
    wood,
    woodL: woodLight,
    woodD: woodDark,
    iron,
    frame: tealFrame
  })

  // ── 室内斜射光束（沿太阳方向偏移 0.7 起始） ────────
  const sunDir = U.uSunDir.value
  const sunShaft = (
    from: [number, number, number],
    length: number,
    radiusFrom: number,
    radiusTo: number,
    strength: number
  ): void => {
    parts.lightShaft(
      root,
      [from[0] + sunDir.x * 0.7, from[1] + sunDir.y * 0.7, from[2] + sunDir.z * 0.7],
      [from[0] - sunDir.x * length, from[1] - sunDir.y * length, from[2] - sunDir.z * length],
      radiusFrom,
      radiusTo,
      { strength }
    )
  }
  sunShaft([-22.6, wallTop, 16.7], 5, 0.65, 1.05, 0.4)
  sunShaft([-20, 4.9, 14.6], 3.7, 0.4, 0.75, 0.34)

  // ── 室内地面焦散（三块，含边距） ────────────────────
  const floorCaustic = (x0: number, x1: number, z0: number, z1: number): void => {
    parts.caustics(root, x1 - x0, z1 - z0, (x0 + x1) / 2, ceilingY - 0.035, (z0 + z1) / 2, {
      strength: 0.5,
      scale: 1.5
    })
  }
  floorCaustic(
    room.x0 + wallThickness,
    frontWindows[0] - 0.1,
    room.z0 + wallThickness,
    room.z1 - 0.18
  )
  floorCaustic(frontWindows[0], room.x1 - 0.18, room.z0 + wallThickness, frontWindows[2] - 0.1)

  // 全部门窗玻璃合并（候船室使用更通透的雨珠玻璃）
  glass.build(root, mats.glass({ opacity: 0.08, streak: 0.42 }))

  // ── 屋檐滴水与屋顶海鸥停栖点 ──────────────────────
  for (const x of [-27.3, -23, -20.4]) {
    ctx.addDrip(root, x, eaveBaseY - 0.14, room.z1 + eaveOverhang + 0.02, rand.range(1.6, 3.4))
  }
  for (const z of [13.1, 17.4]) {
    ctx.addDrip(root, room.x1 + eaveOverhang + 0.02, eaveBaseY - 0.14, z, rand.range(1.8, 3.6))
  }
  ctx.addPerch(root, -26, wallTop + 0.46, 14, 'roof')
  for (const [x, z] of [
    [-20, 13.5],
    [-20, 17.6],
    [-27.6, room.z0 + 0.01]
  ]) {
    ctx.addPerch(root, x, wallTop + 0.31, z, 'roof')
  }
}
