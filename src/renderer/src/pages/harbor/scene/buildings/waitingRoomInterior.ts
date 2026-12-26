/**
 * 港景候船室室内陈设 — 原版 Bw(s,t,e,n) 的移植
 *
 * 覆盖原版候船室室内的全部细节：
 * 三组挂衣架（木格栅背板、斜挂衣架杆、钢管骨架）、蓝色小帽与雨伞桶、粉色小球、
 * 班次时刻表、圆形挂钟（动态时针/分针/秒针/摆锤）、两幅海报（渔火祭、津波避难）、
 * 留言板（便签、告示、夹子、红回形针）、暖炉（烟筒、水壶、把手）、白色水壶与炉灰、
 * 盆栽（四十片叶子）、立式伞架与两把长柄伞、风车（动态叶片）、垃圾桶、
 * 两盏吸顶灯与金色光晕；末尾注册钟摆/风车逐帧更新。
 */
import {
  CatmullRomCurve3,
  CircleGeometry,
  DoubleSide,
  Shape,
  ShapeGeometry,
  Vector3,
  type Group,
  type MeshToonMaterial
} from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { HARBOR_FONT, HARBOR_FONT_SERIF, type BuildingParts } from './buildingParts'

/** 候船室内构建所需的外部材质与尺寸（原版 n） */
export interface WaitingRoomInteriorOptions {
  /** 室内地面高度（原版 FL/S） */
  FL: number
  /** 天花高度（原版 CEIL/D） */
  CEIL: number
  /** 墙厚（原版 T/b） */
  T: number
  /** 候船室布局矩形（原版 W/d） */
  W: HarborBuildContext['L']['WAITING_ROOM']
  /** 木色材质（原版 C） */
  wood: MeshToonMaterial
  /** 浅木色材质（原版 U） */
  woodL: MeshToonMaterial
  /** 深木色材质（原版 X） */
  woodD: MeshToonMaterial
  /** 铁色材质（原版 A） */
  iron: MeshToonMaterial
  /** 青绿色窗框材质（原版 P） */
  frame: MeshToonMaterial
}

/**
 * 构建候船室室内陈设并注册逐帧更新
 *
 * @param ctx 港景构建上下文
 * @param parts 建筑零件库
 * @param root 建筑根组
 * @param opts 室内尺寸与共享材质速记
 */
export function buildWaitingRoomInterior(
  ctx: HarborBuildContext,
  parts: BuildingParts,
  root: Group,
  opts: WaitingRoomInteriorOptions
): void {
  const { geo: geoKit, paint, mats, PAL: palette } = ctx
  const { span, sign, rand } = parts
  const {
    FL: floorY,
    CEIL: ceilingY,
    T: wallThickness,
    W: room,
    wood,
    woodL,
    woodD,
    iron,
    frame
  } = opts
  /** 室内左墙（x0 向内偏移墙厚） */
  const innerX = room.x0 + wallThickness
  /** 室内后墙内侧起点 z（原版 b=z0+T） */
  const innerZ = room.z0 + wallThickness
  const wallCream = paint('#f3ead2', { gloss: 0.7, emissive: 0.22 })
  const brass = paint(palette.brass, { gloss: 1, emissive: 0.25 })
  const porcelain = paint('#fbfaf2', { gloss: 0.6, emissive: 0.25 })

  // ── 挂衣架（原版 T：三组） ────────────────────────
  /**
   * 生成一组落地挂衣架
   *
   * @param x 组中心 x
   * @param z 组中心 z
   * @param ry 绕 y 转角
   * @param width 宽度
   */
  const coatRack = (x: number, z: number, ry: number, width: number): Group => {
    const rack = geoKit.group(root, x, floorY, z, ry)
    // 木格栅背板（四条，深浅木色相间）
    for (let index = 0; index < 4; index++) {
      span(
        rack,
        -width / 2,
        width / 2,
        0.6,
        0.68,
        -0.34 + index * 0.18,
        -0.19 + index * 0.18,
        index % 2 ? wood : woodL
      )
    }
    // 三层倾斜搁板
    for (let index = 0; index < 3; index++) {
      const shelf = geoKit.box(
        rack,
        width,
        0.16,
        0.06,
        index % 2 ? wood : woodL,
        0,
        0.9 + index * 0.22,
        -0.4 - index * 0.04
      )
      shelf.rotation.x = -0.18
    }
    // 钢管立柱与前后撑杆
    for (const xOffset of [-width / 2 + 0.15, 0, width / 2 - 0.15]) {
      geoKit.bar(rack, [xOffset, 0, 0.28], [xOffset, 0.6, 0.28], 0.045, iron)
      geoKit.bar(rack, [xOffset, 0, -0.3], [xOffset, 0.62, -0.3], 0.045, iron)
      geoKit.bar(rack, [xOffset, 0.6, -0.34], [xOffset, 1.42, -0.52], 0.04, iron)
      geoKit.bar(rack, [xOffset, 0.58, -0.32], [xOffset, 0.58, 0.32], 0.035, iron)
    }
    return rack
  }
  coatRack(-25.3, innerZ + 0.62, 0, 3.6)
  coatRack(innerX + 0.62, 16.6, Math.PI / 2, 3.6)
  coatRack(-21.15, 15.3, -Math.PI / 2, 3)

  // ── 衣帽架上的小物：蓝帽、粉球、蓝瓶与白盖 ───────────
  geoKit.rbox(
    root,
    0.45,
    0.42,
    0.72,
    0.1,
    paint('#2c4a63', { gloss: 0.4, emissive: 0.15 }),
    -21.05,
    floorY + 0.89,
    16.2,
    0.15
  )
  geoKit.torus(root, 0.13, 0.025, iron, -21.05, floorY + 1.1, 16.2, 6, 14, Math.PI).rotation.y =
    Math.PI / 2
  geoKit.sphere(root, 0.06, paint(palette.pink, { emissive: 0.3 }), -20.8, floorY + 0.86, 16.55, 8)
  geoKit.cyl(
    root,
    0.08,
    0.08,
    0.28,
    paint('#5aa9d6', { gloss: 0.8, emissive: 0.25 }),
    -21.15,
    floorY + 0.82,
    14.4,
    10
  )
  geoKit.cyl(root, 0.045, 0.045, 0.07, porcelain, -21.15, floorY + 0.99, 14.4, 8)

  // ── 船班时刻表 ────────────────────────────────────
  const timetableTexture = geoKit.canvasTexture(640, 512, (surface, width, height) => {
    surface.fillStyle = '#ece7d2'
    surface.fillRect(0, 0, width, height)
    surface.fillStyle = '#4c7590'
    surface.fillRect(0, 0, width, 82)
    surface.fillStyle = '#f7f4e4'
    surface.textAlign = 'center'
    surface.textBaseline = 'middle'
    surface.font = `bold 46px ${HARBOR_FONT}`
    surface.fillText('汐見港　船の時刻表', width / 2, 43)
    surface.fillStyle = '#6a8494'
    surface.font = `bold 30px ${HARBOR_FONT}`
    const columns = ['汐見 発', '青島 着', '青島 発', '汐見 着']
    columns.forEach((label, index) => surface.fillText(label, 90 + index * 153, 118))
    const rows = [
      ['6:40', '7:05', '7:20', '7:45'],
      ['9:10', '9:35', '9:50', '10:15'],
      ['11:30', '11:55', '12:10', '12:35'],
      ['14:00', '14:25', '14:40', '15:05'],
      ['16:20', '16:45', '17:00', '17:25'],
      ['18:10', '18:35', '18:50', '19:15']
    ]
    surface.font = `36px ${HARBOR_FONT}`
    rows.forEach((row, index) => {
      const y = 166 + index * 52
      if (index % 2) {
        surface.fillStyle = 'rgba(110,160,170,0.18)'
        surface.fillRect(16, y - 26, width - 32, 52)
      }
      surface.fillStyle = index === 4 ? '#b4544a' : '#3f5a68'
      row.forEach((time, column) => surface.fillText(time, 90 + column * 153, y))
    })
    surface.fillStyle = '#8a9a98'
    surface.font = `24px ${HARBOR_FONT}`
    surface.fillText('※荒天の場合は欠航することがあります', width / 2, height - 24)
    const speckle = geoKit.rng(13)
    for (let index = 0; index < 220; index++) {
      surface.fillStyle = `rgba(250,246,228,${0.12 + speckle() * 0.3})`
      surface.fillRect(speckle() * width, speckle() * height, 3 + speckle() * 26, 1 + speckle() * 6)
    }
  })
  span(root, -23.42, -20.58, floorY + 1.22, floorY + 3.55, innerZ + 0.02, innerZ + 0.06, woodD)
  sign(root, timetableTexture, 2.65, 2.14, -22, floorY + 2.385, innerZ + 0.075, 0, {
    emissive: 0.3
  })

  // ── 圆形挂钟（汐見時計店）与动态指针/摆锤 ────────────
  const clockFaceTexture = geoKit.canvasTexture(256, 256, (surface) => {
    surface.fillStyle = '#fbf8ea'
    surface.beginPath()
    surface.arc(128, 128, 127, 0, 7)
    surface.fill()
    surface.fillStyle = '#2b3a44'
    surface.textAlign = 'center'
    surface.textBaseline = 'middle'
    surface.font = `bold 30px ${HARBOR_FONT_SERIF}`
    for (let hour = 1; hour <= 12; hour++) {
      const angle = (hour / 12) * Math.PI * 2 - Math.PI / 2
      surface.fillText(String(hour), 128 + Math.cos(angle) * 96, 128 + Math.sin(angle) * 96)
    }
    for (let minute = 0; minute < 60; minute++) {
      const angle = (minute / 60) * Math.PI * 2
      surface.fillRect(128 + Math.cos(angle) * 118 - 2, 128 + Math.sin(angle) * 118 - 2, 4, 4)
    }
    surface.font = `18px ${HARBOR_FONT}`
    surface.fillText('汐見時計店', 128, 172)
  })
  const clock = geoKit.group(root, -24.85, floorY + 2.75, innerZ + 0.02)
  clock.rotation.z = 0.14
  clock.userData.dynamic = true
  geoKit.cyl(clock, 0.6, 0.6, 0.12, woodD, 0, 0, 0.06, 28).rotation.x = Math.PI / 2
  geoKit.torus(clock, 0.54, 0.05, brass, 0, 0, 0.13, 8, 32)
  geoKit.mesh(
    clock,
    parts.ownGeometry(new CircleGeometry(0.52, 32)),
    mats.textured(clockFaceTexture, { emissive: 0.32 }),
    0,
    0,
    0.128
  )
  /**
   * 生成钟表指针
   *
   * @param length 指针长度
   * @param width 指针宽度
   * @param z 指针所在平面 z
   * @param material 指针材质
   */
  const clockHand = (
    length: number,
    width: number,
    z: number,
    material: MeshToonMaterial
  ): Group => {
    const hand = geoKit.group(clock, 0, 0, z)
    hand.userData.dynamic = true
    geoKit.box(hand, width, length, 0.012, material, 0, length * 0.38, 0)
    return hand
  }
  const hourHand = clockHand(0.3, 0.05, 0.15, iron)
  const minuteHand = clockHand(0.44, 0.032, 0.165, iron)
  const secondHand = clockHand(0.47, 0.012, 0.18, paint(palette.red, { emissive: 0.35 }))
  geoKit.sphere(clock, 0.035, brass, 0, 0, 0.19, 8)
  const pendulum = geoKit.group(clock, 0, -0.55, 0.06)
  pendulum.userData.dynamic = true
  geoKit.box(pendulum, 0.025, 0.42, 0.02, brass, 0, -0.21, 0)
  geoKit.sphere(pendulum, 0.1, brass, 0, -0.45, 0, 12).scale.z = 0.3

  // ── 左墙两幅海报：渔火祭与津波避难场所 ───────────────
  const festivalPosterTexture = geoKit.canvasTexture(256, 360, (surface, width, height) => {
    const gradient = surface.createLinearGradient(0, 0, 0, height)
    gradient.addColorStop(0, '#244a78')
    gradient.addColorStop(1, '#e8835a')
    surface.fillStyle = gradient
    surface.fillRect(0, 0, width, height)
    const fireworkRand = geoKit.rng(3)
    for (let index = 0; index < 9; index++) {
      const centerX = 40 + fireworkRand() * 176
      const centerY = 50 + fireworkRand() * 140
      surface.strokeStyle = ['#ffd98a', '#8fe6d8', '#ff9d8a'][index % 3]
      surface.lineWidth = 3
      for (let spoke = 0; spoke < 10; spoke++) {
        const angle = (spoke / 10) * 6.28
        surface.beginPath()
        surface.moveTo(centerX + Math.cos(angle) * 9, centerY + Math.sin(angle) * 9)
        surface.lineTo(centerX + Math.cos(angle) * 30, centerY + Math.sin(angle) * 30)
        surface.stroke()
      }
    }
    surface.fillStyle = '#fff6dc'
    surface.textAlign = 'center'
    surface.font = `bold 46px ${HARBOR_FONT_SERIF}`
    surface.fillText('汐見の', width / 2, 260)
    surface.fillText('漁火まつり', width / 2, 312)
  })
  sign(root, festivalPosterTexture, 1, 1.4, innerX + 0.035, floorY + 2.45, 17.7, Math.PI / 2, {
    emissive: 0.3
  })

  const evacuationPosterTexture = geoKit.canvasTexture(256, 360, (surface, width, height) => {
    surface.fillStyle = '#eef6f2'
    surface.fillRect(0, 0, width, height)
    surface.fillStyle = '#2f8f86'
    surface.fillRect(0, 0, width, 70)
    surface.fillRect(0, height - 60, width, 60)
    surface.fillStyle = '#fff'
    surface.textAlign = 'center'
    surface.font = `bold 34px ${HARBOR_FONT}`
    surface.fillText('津波避難場所', width / 2, 46)
    surface.fillText('高台へ →', width / 2, height - 19)
    surface.fillStyle = '#2f8f86'
    surface.beginPath()
    surface.moveTo(20, 260)
    surface.lineTo(130, 120)
    surface.lineTo(240, 260)
    surface.fill()
    surface.strokeStyle = '#3e7fa6'
    surface.lineWidth = 9
    for (let row = 0; row < 2; row++) {
      surface.beginPath()
      for (let x = 20; x <= 236; x += 6) {
        surface.lineTo(x, 280 + row * 16 + Math.sin(x / 18) * 7)
      }
      surface.stroke()
    }
  })
  sign(
    root,
    evacuationPosterTexture,
    0.95,
    1.33,
    innerX + 0.035,
    floorY + 2.45,
    16.3,
    Math.PI / 2,
    { emissive: 0.3 }
  )

  // 左墙留言板底板、五张彩色便签
  span(root, innerX + 0.02, innerX + 0.06, floorY + 1.5, floorY + 3, 18.4, 19.55, woodD)
  ;['#fdf8e8', '#ffe39a', '#cdeee6', '#f7c9c2', '#fdf8e8'].forEach((color, index) => {
    span(
      root,
      innerX + 0.06,
      innerX + 0.07 + index * 0.001,
      floorY + 1.65 + (index % 3) * 0.4,
      floorY + 1.98 + (index % 3) * 0.4,
      18.5 + (index % 2) * 0.5 + index * 0.03,
      18.86 + (index % 2) * 0.5 + index * 0.03,
      paint(color, { emissive: 0.35 })
    )
  })

  // ── 留言板：木框软木板、九张彩纸、便签、红回形针、图钉与挂绳 ────
  const boardX = -22.55
  const notesZ = room.z1 - 0.65
  span(
    root,
    boardX - 0.8,
    boardX + 0.8,
    floorY + 0.82,
    floorY + 0.9,
    notesZ - 0.36,
    notesZ + 0.36,
    woodL
  )
  span(
    root,
    boardX - 0.74,
    boardX + 0.74,
    floorY + 0.3,
    floorY + 0.36,
    notesZ - 0.3,
    notesZ + 0.3,
    wood
  )
  for (const x of [-0.72, 0.72]) {
    for (const z of [-0.28, 0.28]) {
      geoKit.bar(
        root,
        [boardX + x, floorY, notesZ + z],
        [boardX + x, floorY + 0.82, notesZ + z],
        0.035,
        woodD
      )
    }
  }
  const noteColors = ['#c4544a', '#3e7fa6', '#e9c35a', '#5fa463']
  for (let index = 0; index < 9; index++) {
    span(
      root,
      boardX - 0.62 + index * 0.09,
      boardX - 0.55 + index * 0.09,
      floorY + 0.36,
      floorY + 0.66 + (index % 3) * 0.04,
      notesZ - 0.2,
      notesZ + 0.2,
      paint(noteColors[index % 4], { emissive: 0.2 })
    )
  }
  // 板上夹着的书写板/告示夹
  const boardTop = floorY + 0.9
  geoKit.rbox(
    root,
    0.95,
    0.54,
    0.34,
    0.09,
    paint('#a4623f', { gloss: 0.7, emissive: 0.2 }),
    boardX - 0.05,
    boardTop + 0.29,
    notesZ
  )
  for (const side of [1, -1]) {
    const faceZ = notesZ + side * 0.172
    span(
      root,
      boardX - 0.45,
      boardX + 0.02,
      boardTop + 0.09,
      boardTop + 0.47,
      faceZ - 0.006,
      faceZ + 0.006,
      paint('#e6d5ab', { emissive: 0.25 })
    )
    for (let index = 0; index < 7; index++) {
      span(
        root,
        boardX - 0.43 + index * 0.065,
        boardX - 0.408 + index * 0.065,
        boardTop + 0.11,
        boardTop + 0.45,
        faceZ - 0.01,
        faceZ + 0.01,
        woodD
      )
    }
    span(
      root,
      boardX + 0.08,
      boardX + 0.36,
      boardTop + 0.3,
      boardTop + 0.45,
      faceZ - 0.008,
      faceZ + 0.008,
      paint('#ffe9a8', { emissive: 0.8 })
    )
    span(
      root,
      boardX + 0.25,
      boardX + 0.262,
      boardTop + 0.31,
      boardTop + 0.44,
      faceZ - 0.012,
      faceZ + 0.012,
      paint(palette.red, { emissive: 0.5 })
    )
    for (const xOffset of [0.12, 0.31]) {
      geoKit.cyl(
        root,
        0.062,
        0.062,
        0.06,
        brass,
        boardX + xOffset,
        boardTop + 0.16,
        faceZ + side * 0.02,
        14
      ).rotation.x = Math.PI / 2
    }
  }
  geoKit.bar(
    root,
    [boardX + 0.35, boardTop + 0.55, notesZ],
    [boardX + 0.72, boardTop + 1.35, notesZ - 0.05],
    0.012,
    paint(palette.steel, { gloss: 1, emissive: 0.2 }),
    5
  )
  geoKit.sphere(root, 0.028, brass, boardX + 0.72, boardTop + 1.35, notesZ - 0.05, 8)
  geoKit.torus(root, 0.24, 0.022, woodD, boardX - 0.05, boardTop + 0.55, notesZ, 6, 16, Math.PI)

  // ── 暖炉：底座、炉身、烟筒、提手、水壶与壶盖 ─────────
  const stoveX = -20.75
  const stoveZ = room.z1 - 0.7
  geoKit.cyl(root, 0.52, 0.52, 0.07, woodL, stoveX, floorY + 0.82, stoveZ, 24)
  geoKit.bar(root, [stoveX, floorY, stoveZ], [stoveX, floorY + 0.82, stoveZ], 0.06, iron)
  geoKit.cyl(root, 0.28, 0.34, 0.05, iron, stoveX, floorY + 0.025, stoveZ, 16)
  const kettleX = stoveX + 0.1
  const kettleZ = stoveZ + 0.05
  const kettleBaseY = floorY + 0.855
  geoKit.cyl(root, 0.2, 0.22, 0.5, wallCream, kettleX, kettleBaseY + 0.27, kettleZ, 20)
  geoKit.cyl(
    root,
    0.215,
    0.215,
    0.07,
    paint('#5f9d96', { gloss: 0.8, emissive: 0.2 }),
    kettleX,
    kettleBaseY + 0.1,
    kettleZ,
    20
  )
  geoKit.sphere(root, 0.2, wallCream, kettleX, kettleBaseY + 0.52, kettleZ, 16).scale.y = 0.45
  geoKit.sphere(root, 0.045, iron, kettleX, kettleBaseY + 0.635, kettleZ, 8)
  geoKit.tube(
    root,
    [
      [kettleX - 0.16, kettleBaseY + 0.25, kettleZ],
      [kettleX - 0.33, kettleBaseY + 0.34, kettleZ],
      [kettleX - 0.4, kettleBaseY + 0.52, kettleZ]
    ],
    0.035,
    wallCream,
    12,
    8
  )
  geoKit.torus(
    root,
    0.15,
    0.035,
    iron,
    kettleX + 0.2,
    kettleBaseY + 0.3,
    kettleZ,
    6,
    14,
    Math.PI
  ).rotation.z = -Math.PI / 2
  geoKit.sphere(
    root,
    0.022,
    paint('#ff8a5c', { emissive: 0.9 }),
    kettleX - 0.02,
    kettleBaseY + 0.17,
    kettleZ + 0.222,
    6
  )
  // 炉边三只小杯/小壶
  for (const [dx, dz, height] of [
    [-0.3, 0.18, 0.15],
    [-0.2, -0.25, 0.15],
    [-0.34, -0.1, 0.19]
  ]) {
    geoKit.cyl(
      root,
      0.072,
      0.055,
      height,
      porcelain,
      stoveX + dx,
      kettleBaseY + height / 2,
      stoveZ + dz,
      12
    )
  }
  // 绿色小罐
  geoKit.cyl(
    root,
    0.09,
    0.09,
    0.24,
    paint('#4c8c6a', { gloss: 0.7, emissive: 0.2 }),
    stoveX + 0.05,
    kettleBaseY + 0.12,
    stoveZ - 0.3,
    14
  )
  geoKit.cyl(root, 0.095, 0.095, 0.035, brass, stoveX + 0.05, kettleBaseY + 0.255, stoveZ - 0.3, 14)

  // ── 盆栽：花盆、支架、四十片叶子与五枝垂藤 ───────────
  const plantX = -20.85
  const plantZ = innerZ + 0.75
  const plantBaseY = floorY + 1.35
  geoKit.cyl(root, 0.32, 0.32, 0.05, woodD, plantX, plantBaseY, plantZ, 18)
  for (let index = 0; index < 4; index++) {
    const angle = (index * Math.PI) / 2 + 0.6
    geoKit.bar(
      root,
      [plantX + Math.cos(angle) * 0.34, floorY, plantZ + Math.sin(angle) * 0.34],
      [plantX + Math.cos(angle) * 0.2, plantBaseY, plantZ + Math.sin(angle) * 0.2],
      0.03,
      iron,
      6
    )
  }
  geoKit.cyl(
    root,
    0.29,
    0.2,
    0.36,
    paint('#d98a66', { gloss: 0.4, emissive: 0.2 }),
    plantX,
    plantBaseY + 0.2,
    plantZ,
    18
  )
  geoKit.cyl(
    root,
    0.32,
    0.32,
    0.06,
    paint('#e59c78', { gloss: 0.4, emissive: 0.2 }),
    plantX,
    plantBaseY + 0.39,
    plantZ,
    18
  )
  // 叶片轮廓（心形）
  const leafShape = new Shape()
  leafShape.moveTo(0, -0.14)
  leafShape.bezierCurveTo(0.06, -0.07, 0.15, 0.03, 0.08, 0.09)
  leafShape.bezierCurveTo(0.04, 0.12, 0, 0.09, 0, 0.06)
  leafShape.bezierCurveTo(0, 0.09, -0.04, 0.12, -0.08, 0.09)
  leafShape.bezierCurveTo(-0.15, 0.03, -0.06, -0.07, 0, -0.14)
  const leafGeometry = parts.ownGeometry(new ShapeGeometry(leafShape, 6))
  const leafMaterials = [palette.leaf, palette.leafLight, palette.leafDark].map((color) =>
    paint(color, { gloss: 0.5, emissive: 0.25, side: DoubleSide })
  )
  /** 在指定位置长出一片随机朝向/大小的叶子 */
  const leafAt = (x: number, y: number, z: number, scale: number): void => {
    const leaf = geoKit.mesh(root, leafGeometry, rand.pick(leafMaterials), x, y, z)
    leaf.scale.setScalar(scale)
    leaf.rotation.set(
      -0.9 + rand.range(-0.6, 0.6),
      rand.range(0, 6.28),
      rand.range(-0.6, 0.6),
      'YXZ'
    )
  }
  for (let index = 0; index < 40; index++) {
    leafAt(
      plantX + rand.range(-0.3, 0.3),
      plantBaseY + 0.45 + rand() * 0.28,
      plantZ + rand.range(-0.3, 0.3),
      rand.range(0.9, 1.45)
    )
  }
  const vineMat = paint('#5c8a52', { emissive: 0.2 })
  for (const [dirX, dirZ, drop] of [
    [1, 0.2, 0.95],
    [0.3, 1, 1.35],
    [-1, 0.4, 0.7],
    [0.8, 0.9, 1.05],
    [-0.4, 1, 0.55]
  ]) {
    const length = Math.hypot(dirX, dirZ)
    const nx = dirX / length
    const nz = dirZ / length
    const points: [number, number, number][] = [
      [plantX + nx * 0.2, plantBaseY + 0.44, plantZ + nz * 0.2],
      [plantX + nx * 0.4, plantBaseY + 0.45, plantZ + nz * 0.4],
      [plantX + nx * 0.47, plantBaseY + 0.1, plantZ + nz * 0.47],
      [plantX + nx * 0.45, plantBaseY - drop, plantZ + nz * 0.45]
    ]
    const curve = new CatmullRomCurve3(points.map((point) => new Vector3(...point)))
    geoKit.tube(root, points, 0.012, vineMat, 16, 4)
    for (let t = 0.2; t <= 1; t += 0.11) {
      const point = curve.getPoint(t)
      leafAt(
        point.x + rand.range(-0.08, 0.08),
        point.y,
        point.z + rand.range(-0.08, 0.08),
        rand.range(0.65, 1.05)
      )
    }
  }

  // ── 立式伞架与两把长柄伞（深蓝与红色） ───────────────
  const rackX = -24.85
  const rackZ = room.z1 - 0.55
  geoKit.torus(root, 0.25, 0.02, iron, rackX, floorY + 0.72, rackZ, 6, 18).rotation.x = Math.PI / 2
  geoKit.cyl(root, 0.27, 0.27, 0.06, iron, rackX, floorY + 0.03, rackZ, 16)
  for (let index = 0; index < 4; index++) {
    const angle = (index * Math.PI) / 2
    geoKit.bar(
      root,
      [rackX + Math.cos(angle) * 0.25, floorY, rackZ + Math.sin(angle) * 0.25],
      [rackX + Math.cos(angle) * 0.25, floorY + 0.72, rackZ + Math.sin(angle) * 0.25],
      0.02,
      iron,
      5
    )
  }
  for (const [color, dx, dz] of [
    ['#2c4a63', -0.08, 0.05],
    ['#d9493f', 0.09, -0.04]
  ] as const) {
    const umbrellaMat = paint(color, { gloss: 0.8, emissive: 0.2 })
    geoKit.cyl(root, 0.085, 0.012, 0.85, umbrellaMat, rackX + dx, floorY + 0.55, rackZ + dz, 8)
    geoKit.bar(
      root,
      [rackX + dx, floorY + 0.95, rackZ + dz],
      [rackX + dx, floorY + 1.22, rackZ + dz],
      0.018,
      woodD,
      6
    )
    geoKit.torus(
      root,
      0.065,
      0.02,
      woodD,
      rackX + dx + 0.065,
      floorY + 1.22,
      rackZ + dz,
      6,
      10,
      Math.PI
    )
  }

  // ── 落地电风扇（网罩、三片浅蓝叶片与动态转头） ────────
  const fan = geoKit.group(root, -27, floorY, room.z1 - 1, 2.2)
  geoKit.cyl(fan, 0.28, 0.32, 0.08, porcelain, 0, 0.04, 0, 18)
  geoKit.bar(fan, [0, 0.05, 0], [0, 0.95, 0], 0.035, porcelain)
  geoKit.cyl(fan, 0.12, 0.12, 0.24, porcelain, 0, 1, -0.08, 14).rotation.x = Math.PI / 2
  const rotor = geoKit.group(fan, 0, 1, 0.09)
  rotor.userData.dynamic = true
  for (let index = 0; index < 3; index++) {
    const blade = geoKit.group(rotor)
    blade.rotation.z = (index / 3) * Math.PI * 2
    geoKit
      .sphere(blade, 0.16, paint('#8fd6e0', { gloss: 0.9, emissive: 0.3 }), 0, 0.18, 0, 10)
      .scale.set(0.8, 1.15, 0.12)
  }
  geoKit.sphere(rotor, 0.06, frame, 0, 0, 0.02, 10)
  for (const radius of [0.38, 0.26, 0.13]) {
    geoKit.torus(fan, radius, 0.008, porcelain, 0, 1, 0.16, 4, 24)
  }
  geoKit.torus(fan, 0.38, 0.008, porcelain, 0, 1, 0.03, 4, 24)
  for (let index = 0; index < 8; index++) {
    const angle = (index / 8) * Math.PI * 2
    geoKit.bar(
      fan,
      [0, 1, 0.17],
      [Math.cos(angle) * 0.38, 1 + Math.sin(angle) * 0.38, 0.16],
      0.006,
      porcelain,
      4
    )
  }

  // ── 垃圾桶（开口圆筒 + 桶箍） ──────────────────────
  geoKit.cyl(
    root,
    0.24,
    0.2,
    0.62,
    paint('#5f8f96', { gloss: 0.6, emissive: 0.16 }),
    -23,
    floorY + 0.31,
    innerZ + 0.55,
    14,
    true
  )
  geoKit.torus(root, 0.24, 0.025, iron, -23, floorY + 0.62, innerZ + 0.55, 6, 18).rotation.x =
    Math.PI / 2

  // ── 两盏吸顶灯与暖色光晕 ──────────────────────────
  for (const [x, z] of [
    [-25.9, 16],
    [-22, 13.6]
  ]) {
    geoKit.cyl(root, 0.34, 0.34, 0.07, iron, x, ceilingY - 0.05, z, 18)
    geoKit.sphere(
      root,
      0.28,
      paint('#fff3cf', { emissive: 0.85 }),
      x,
      ceilingY - 0.1,
      z,
      14
    ).scale.y = 0.45
    parts.glow(root, x, ceilingY - 0.3, z, '#ffd98a', 1.2, 0.3)
  }

  // ── 逐帧动画：钟摆、时针/分针、秒针跳动、摆锤摆动与风车旋转 ──
  ctx.onUpdate((time) => {
    const clockSeconds = 998 + time / 60
    hourHand.rotation.z = -((clockSeconds / 720) % 1) * Math.PI * 2
    minuteHand.rotation.z = -((clockSeconds / 60) % 1) * Math.PI * 2
    secondHand.rotation.z = (-(Math.floor(time) % 60) / 60) * Math.PI * 2
    pendulum.rotation.z = Math.sin(time * Math.PI) * 0.2
    rotor.rotation.z = time * 9
  })
}
