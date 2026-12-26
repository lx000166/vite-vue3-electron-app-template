/**
 * 港景渔协仓库室内与门前陈设 — 原版 Ow(s,t,e,n) 的移植
 *
 * 覆盖原版仓库场景中除墙体/屋面外的全部物件：
 * 成摞泡沫箱与蓝色塑料筐、大鱼台（碎冰、整鱼、红鱼的摆放）、小电子秤与旋转指针、
 * 泡沫箱打包台（胶带、标签、绿指示灯）、立式冷藏柜与玻璃门、吊挂牌「本日の競り値」、
 * 三色吊灯、安全帽架、挂衣、价签与冰铲、桌子上的秤砣/杯子/热水瓶/盆栽、
 * 蓝色水带与黄铜水枪、吊装射灯、浮球串、橙色缆绳盘、金色光晕、蓝色吊扇、
 * 以及右墙温度/压力表盘与 onUpdate 指针微摆。
 */
import { CircleGeometry, Shape, type Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { HARBOR_FONT, type BuildingParts } from './buildingParts'

/**
 * 构建仓库室内陈设并注册动态更新
 *
 * @param ctx 港景构建上下文
 * @param parts 建筑零件库
 * @param root 建筑根组
 * @param dims 仓库高度/厚度参数（原版 n：FL/TOP/RIDGE/ZM/T/W）
 */
export function buildWarehouseInterior(
  ctx: HarborBuildContext,
  parts: BuildingParts,
  root: Group,
  dims: {
    FL: number
    TOP: number
    RIDGE: number
    ZM: number
    T: number
    W: HarborBuildContext['L']['WAREHOUSE']
  }
): void {
  const { geo: geoKit, paint, mats, PAL: palette } = ctx
  const { span, sign, rand, stack, styro, crate, fish, ice, glow } = parts
  const { FL: floorY, TOP: topY, T: thickness, W: wh } = dims
  const iron = paint(palette.iron, { gloss: 0.5, emissive: 0.1 })
  const scaleMat = paint('#c3d0d3', { gloss: 0.8, emissive: 0.18 })
  const whiteMat = paint('#f2f5ef', { gloss: 0.6, emissive: 0.2 })
  const wood = paint(palette.wood, { gloss: 0.2, emissive: 0.18 })
  const woodDark = paint(palette.woodDark, { gloss: 0.2, emissive: 0.15 })
  const rubber = paint(palette.rubber, { gloss: 0.6, emissive: 0.1 })

  // ── 沿墙成摞的泡沫箱/塑料筐（原版 15 组堆叠） ──────
  stack(root, -24.6, floorY, -4.6, 0.1, 'SSSSF')
  stack(root, -24.55, floorY, -3.85, 0.05, 'CCCK')
  stack(root, -25.75, floorY, -4.3, -0.05, 'SSSSSS')
  stack(root, -25.6, floorY, -1.5, 1.6, 'CCCCC')
  stack(root, -24.85, floorY, -1.55, 1.55, 'SSSI')
  stack(root, -23.6, floorY, 0.9, 0.15, 'SSSF')
  stack(root, -22.45, floorY, 1, -0.1, 'CCK')
  stack(root, -23.5, floorY, 1.75, 0, 'CC')
  stack(root, -20.3, floorY, 1.7, 0.02, 'SSF')
  stack(root, -21.45, floorY, 1.8, -0.06, 'CCCC')
  stack(root, -27.4, floorY, -9.8, 0, 'SSSSSSS')
  stack(root, -26.25, floorY, -9.85, 0.03, 'CCCCC')
  stack(root, -25.1, floorY, -9.8, -0.04, 'SSSS')
  stack(root, -20.1, floorY, -8.75, 1.62, 'SF')
  styro(root, -20.15, floorY, -7.6, 1.5, 'ice')

  // ── 大鱼台：不锈钢台面、冰层、整鱼与红鱼 ───────────
  const benchX = -20.75
  const benchZ = -4.05
  span(
    root,
    benchX - 0.62,
    benchX + 0.62,
    floorY + 0.82,
    floorY + 0.9,
    benchZ - 1.25,
    benchZ + 1.25,
    scaleMat
  )
  for (const x of [-0.62, 0.57]) {
    span(
      root,
      benchX + x,
      benchX + x + 0.05,
      floorY + 0.9,
      floorY + 0.99,
      benchZ - 1.25,
      benchZ + 1.25,
      scaleMat
    )
  }
  for (const z of [-1.25, 1.2]) {
    span(
      root,
      benchX - 0.62,
      benchX + 0.62,
      floorY + 0.9,
      floorY + 0.99,
      benchZ + z,
      benchZ + z + 0.05,
      scaleMat
    )
  }
  for (const x of [-0.52, 0.52]) {
    for (const z of [-1.1, 1.1]) {
      geoKit.bar(
        root,
        [benchX + x, floorY, benchZ + z],
        [benchX + x, floorY + 0.82, benchZ + z],
        0.045,
        iron
      )
    }
  }
  span(
    root,
    benchX - 0.52,
    benchX + 0.52,
    floorY + 0.25,
    floorY + 0.29,
    benchZ - 1.1,
    benchZ + 1.1,
    iron
  )
  // 台面碎冰
  for (let index = 0; index < 34; index++) {
    ice(root, benchX + rand.range(-0.5, 0.5), floorY + 0.93, benchZ + rand.range(-1.1, 1.1), 0.07)
  }
  // 台面九条整鱼（第 2、6 条为红鱼）
  for (let index = 0; index < 9; index++) {
    fish(
      root,
      benchX + rand.range(-0.22, 0.22),
      floorY + 0.99,
      benchZ - 0.95 + index * 0.235,
      rand.range(-0.25, 0.25) + (index % 3 === 0 ? Math.PI : 0),
      1.7,
      index === 2 || index === 6
    )
  }
  crate(root, benchX, floorY + 0.29, benchZ - 0.45, Math.PI / 2)
  styro(root, benchX, floorY + 0.29, benchZ + 0.55, Math.PI / 2, 'lid')

  // ── 小电子秤（台面旁，带刻度盘与旋转指针） ─────────
  const dialX = -20.55
  const dialZ = -6.75
  geoKit.rbox(
    root,
    1.15,
    0.2,
    1.05,
    0.04,
    paint('#4c7f88', { gloss: 0.6, emissive: 0.14 }),
    dialX,
    floorY + 0.11,
    dialZ
  )
  span(
    root,
    dialX - 0.52,
    dialX + 0.52,
    floorY + 0.21,
    floorY + 0.235,
    dialZ - 0.47,
    dialZ + 0.47,
    scaleMat
  )
  for (let index = -3; index <= 3; index++) {
    span(
      root,
      dialX - 0.5,
      dialX + 0.5,
      floorY + 0.235,
      floorY + 0.242,
      dialZ + index * 0.13,
      dialZ + index * 0.13 + 0.03,
      iron
    )
  }
  geoKit.bar(
    root,
    [dialX - 0.62, floorY + 0.1, dialZ],
    [dialX - 0.62, floorY + 1.35, dialZ],
    0.06,
    paint('#4c7f88', { gloss: 0.6, emissive: 0.14 })
  )
  const dialHead = geoKit.cyl(
    root,
    0.36,
    0.36,
    0.2,
    whiteMat,
    dialX - 0.62,
    floorY + 1.66,
    dialZ,
    20
  )
  dialHead.rotation.z = Math.PI / 2
  // 圆盘刻度贴图
  const dialTexture = geoKit.canvasTexture(256, 256, (surface) => {
    surface.fillStyle = '#f7f4e6'
    surface.beginPath()
    surface.arc(128, 128, 126, 0, 7)
    surface.fill()
    surface.strokeStyle = '#2b3a44'
    surface.fillStyle = '#2b3a44'
    surface.lineWidth = 3
    surface.font = `bold 24px ${HARBOR_FONT}`
    surface.textAlign = 'center'
    surface.textBaseline = 'middle'
    for (let index = 0; index < 40; index++) {
      const angle = (index / 40) * Math.PI * 2 - Math.PI / 2
      const inner = index % 5 ? 110 : 100
      surface.beginPath()
      surface.moveTo(128 + Math.cos(angle) * inner, 128 + Math.sin(angle) * inner)
      surface.lineTo(128 + Math.cos(angle) * 120, 128 + Math.sin(angle) * 120)
      surface.stroke()
      if (index % 5 === 0) {
        surface.fillText(
          String((index / 5) * 25),
          128 + Math.cos(angle) * 80,
          128 + Math.sin(angle) * 80
        )
      }
    }
    surface.fillText('kg', 128, 170)
  })
  const dialFace = geoKit.mesh(
    root,
    parts.ownGeometry(new CircleGeometry(0.32, 24)),
    mats.textured(dialTexture, { emissive: 0.3 }),
    dialX - 0.515,
    floorY + 1.66,
    dialZ
  )
  dialFace.rotation.y = Math.PI / 2
  // 指针（动态旋转）
  const needle = geoKit.group(root, dialX - 0.5, floorY + 1.66, dialZ, Math.PI / 2)
  needle.userData.dynamic = true
  geoKit.box(needle, 0.02, 0.27, 0.012, paint(palette.red, { emissive: 0.4 }), 0, 0.11, 0)
  geoKit.sphere(needle, 0.035, iron, 0, 0, 0, 8)
  stack(root, dialX, floorY + 0.245, dialZ, Math.PI / 2, 'F')

  // ── 泡沫箱打包台（白色台体、盖子、胶带、标签、指示灯） ──
  const packX = wh.x0 + thickness + 0.05
  geoKit.rbox(root, 1.15, 0.95, 2.4, 0.08, whiteMat, packX + 0.58, floorY + 0.55, -3)
  geoKit.rbox(
    root,
    1.2,
    0.14,
    2.45,
    0.05,
    paint('#d5e3e5', { gloss: 0.7, emissive: 0.2 }),
    packX + 0.58,
    floorY + 1.08,
    -3
  )
  for (const z of [-3.6, -2.4]) {
    span(root, packX + 1.18, packX + 1.24, floorY + 1.03, floorY + 1.1, z - 0.3, z + 0.3, iron)
  }
  for (let z = -4.05; z < -3.5; z += 0.11) {
    span(root, packX + 1.155, packX + 1.17, floorY + 0.18, floorY + 0.45, z, z + 0.05, iron)
  }
  geoKit.sphere(
    root,
    0.035,
    paint('#66f0a8', { emissive: 0.9 }),
    packX + 1.17,
    floorY + 0.75,
    -2,
    8
  )
  span(
    root,
    packX + 1.155,
    packX + 1.165,
    floorY + 0.62,
    floorY + 0.85,
    -3.4,
    -2.6,
    paint('#3f8fd0', { emissive: 0.3 })
  )
  // 立式冷藏柜
  geoKit.rbox(
    root,
    1,
    2.7,
    1.5,
    0.06,
    paint('#e3ebe8', { gloss: 0.7, emissive: 0.18 }),
    packX + 0.5,
    floorY + 1.38,
    -7
  )
  span(root, packX + 1, packX + 1.015, floorY + 0.1, floorY + 2.65, -7.01, -6.99, iron)
  for (const z of [-7.14, -6.86]) {
    geoKit.bar(root, [packX + 1.06, floorY + 1.3, z], [packX + 1.06, floorY + 2, z], 0.03, scaleMat)
  }
  span(
    root,
    packX + 1,
    packX + 1.01,
    floorY + 2.3,
    floorY + 2.5,
    -7.55,
    -7.2,
    paint('#8fe6d8', { emissive: 0.7 })
  )

  // ── 吊挂牌「本日の競り値、12月24日」 ───────────────
  const priceBoardTexture = geoKit.canvasTexture(1024, 512, (surface, width, height) => {
    surface.fillStyle = '#2d5a52'
    surface.fillRect(0, 0, width, height)
    const grain = geoKit.rng(31)
    for (let index = 0; index < 500; index++) {
      surface.fillStyle = `rgba(220,240,230,${grain() * 0.05})`
      surface.fillRect(grain() * width, grain() * height, 20 + grain() * 90, 2 + grain() * 10)
    }
    surface.textBaseline = 'middle'
    surface.textAlign = 'center'
    surface.fillStyle = '#fff3b0'
    surface.font = `bold 66px ${HARBOR_FONT}`
    surface.fillText('本日の競り値、12月24日', width / 2, 56)
    surface.strokeStyle = 'rgba(240,250,240,0.85)'
    surface.lineWidth = 5
    surface.beginPath()
    surface.moveTo(40, 100)
    surface.lineTo(width - 40, 104)
    surface.stroke()
    surface.textAlign = 'left'
    surface.font = `bold 56px ${HARBOR_FONT}`
    const fishPrices = [
      ['アジ', '¥480'],
      ['サバ', '¥360'],
      ['イワシ', '¥220'],
      ['イカ', '¥920']
    ]
    const premiumPrices = [
      ['マダイ', '¥1,850'],
      ['ヒラメ', '¥2,300'],
      ['サザエ', '¥1,100'],
      ['ワカメ', '¥300']
    ]
    fishPrices.forEach(([name, price], index) => {
      surface.fillStyle = '#f4fbf4'
      surface.fillText(name, 48, 160 + index * 80)
      surface.fillStyle = '#ffd98a'
      surface.fillText(price, 270, 160 + index * 80)
    })
    premiumPrices.forEach(([name, price], index) => {
      surface.fillStyle = '#f4fbf4'
      surface.fillText(name, 530, 160 + index * 80)
      surface.fillStyle = index === 1 ? '#ff9d8a' : '#ffd98a'
      surface.fillText(price, 760, 160 + index * 80)
    })
    surface.fillStyle = '#bfeee8'
    surface.font = `38px ${HARBOR_FONT}`
    surface.fillText('/kg　　午後は雨のち晴れ　氷は節約！', 48, height - 30)
    surface.strokeStyle = '#bfeee8'
    surface.lineWidth = 4
    surface.beginPath()
    surface.ellipse(930, height - 40, 42, 20, 0, 0, 7)
    surface.moveTo(888, height - 40)
    surface.lineTo(860, height - 62)
    surface.lineTo(860, height - 18)
    surface.lineTo(888, height - 40)
    surface.stroke()
  })
  const boardZ = wh.z0 + thickness
  span(root, -23.92, -19.48, floorY + 1.3, floorY + 3.55, boardZ + 0.02, boardZ + 0.07, woodDark)
  sign(root, priceBoardTexture, 4.2, 2.05, -21.7, floorY + 2.43, boardZ + 0.085, 0, {
    emissive: 0.35
  })
  span(root, -23.9, -19.5, floorY + 1.27, floorY + 1.33, boardZ + 0.02, boardZ + 0.2, wood)
  // 价签色块
  for (const [x, color] of [
    [-22.9, '#ffffff'],
    [-22.6, '#fff0a0'],
    [-20.6, '#ffb0a0']
  ] as const) {
    span(
      root,
      x,
      x + 0.18,
      floorY + 1.33,
      floorY + 1.37,
      boardZ + 0.1,
      boardZ + 0.14,
      paint(color, { emissive: 0.4 })
    )
  }
  span(
    root,
    -20.2,
    -19.75,
    floorY + 1.33,
    floorY + 1.43,
    boardZ + 0.08,
    boardZ + 0.18,
    paint('#3f8fd0', { emissive: 0.2 })
  )
  // 板上方的搁架
  span(root, -27.9, -25, floorY + 3.02, floorY + 3.14, boardZ, boardZ + 0.08, woodDark)

  // 四顶安全帽（两两成对）与帽檐
  ;[palette.white, '#2c4a63', palette.white, '#33403f'].forEach((color, index) => {
    const rowX = -27.6 + index * 0.72
    for (const offset of [-0.14, 0.14]) {
      const helmetMat = paint(color, { gloss: 0.8, emissive: 0.18 })
      geoKit.cyl(root, 0.12, 0.1, 0.62, helmetMat, rowX + offset, floorY + 2.68, boardZ + 0.18, 10)
      geoKit.torus(
        root,
        0.12,
        0.022,
        paint('#9aa9ac', { emissive: 0.15 }),
        rowX + offset,
        floorY + 2.99,
        boardZ + 0.18,
        6,
        14
      ).rotation.x = Math.PI / 2
      geoKit.rbox(
        root,
        0.2,
        0.16,
        0.36,
        0.07,
        helmetMat,
        rowX + offset,
        floorY + 2.36,
        boardZ + 0.26
      )
      geoKit.box(root, 0.21, 0.04, 0.37, rubber, rowX + offset, floorY + 2.27, boardZ + 0.26)
    }
  })

  // ── 两件挂着的防水围裙（橙色与绿色，挤出造型） ─────
  const apronShape = new Shape()
  apronShape.moveTo(-0.16, 0)
  apronShape.lineTo(0.16, 0)
  apronShape.lineTo(0.18, -0.4)
  apronShape.lineTo(0.38, -0.55)
  apronShape.lineTo(0.42, -1.35)
  apronShape.lineTo(-0.42, -1.35)
  apronShape.lineTo(-0.38, -0.55)
  apronShape.lineTo(-0.18, -0.4)
  apronShape.closePath()
  const apronGeometry = geoKit.extrude(apronShape, 0.04)
  ;[
    ['#ee7a3c', -24.65],
    ['#4f9a7c', -23.95 - 0.05]
  ].forEach(([color, x], index) => {
    const centerX = Number(x) - index * 0.1
    geoKit.mesh(
      root,
      apronGeometry,
      paint(String(color), { gloss: 0.6, emissive: 0.2 }),
      centerX,
      floorY + 3.02,
      boardZ + 0.06 + index * 0.05
    )
    geoKit.torus(
      root,
      0.13,
      0.015,
      iron,
      centerX,
      floorY + 3.1,
      boardZ + 0.08 + index * 0.05,
      5,
      14,
      Math.PI
    )
  })

  // ── 潮汐表（左墙小挂牌） ──────────────────────────
  const tideTexture = geoKit.canvasTexture(256, 320, (surface, width, height) => {
    surface.fillStyle = '#fbf8ee'
    surface.fillRect(0, 0, width, height)
    surface.fillStyle = '#c4544a'
    surface.fillRect(0, 0, width, 58)
    surface.fillStyle = '#fff'
    surface.font = `bold 38px ${HARBOR_FONT}`
    surface.textAlign = 'center'
    surface.fillText('潮汐表 12月', width / 2, 42)
    surface.fillStyle = '#33505e'
    surface.font = `18px ${HARBOR_FONT}`
    for (let index = 0; index < 31; index++) {
      const x = 22 + (index % 7) * 35
      const y = 88 + Math.floor(index / 7) * 46
      surface.fillStyle = index % 7 === 0 ? '#c4544a' : '#33505e'
      surface.fillText(String(index + 1), x, y)
      surface.fillStyle = '#3e7fa6'
      surface.fillRect(x - 12, y + 8, 24 * (0.3 + ((index * 7) % 10) / 14), 6)
    }
  })
  sign(root, tideTexture, 0.9, 1.12, wh.x0 + thickness + 0.03, floorY + 2.7, -5.1, Math.PI / 2, {
    emissive: 0.3
  })

  // ── 安全警示牌「安全第一」 ────────────────────────
  const safetyTexture = geoKit.canvasTexture(384, 256, (surface, width, height) => {
    surface.fillStyle = '#f6cf3a'
    surface.fillRect(0, 0, width, height)
    surface.fillStyle = '#2b2f33'
    surface.font = `bold 92px ${HARBOR_FONT}`
    surface.textAlign = 'center'
    surface.fillText('安全第一', width / 2, 112)
    surface.font = `bold 40px ${HARBOR_FONT}`
    surface.fillText('足元注意・手洗い励行', width / 2, 196)
    surface.lineWidth = 12
    surface.strokeStyle = '#2b2f33'
    surface.strokeRect(8, 8, width - 16, height - 16)
  })
  sign(root, safetyTexture, 1.5, 1, wh.x0 + thickness + 0.03, floorY + 2.8, 0.9, Math.PI / 2, {
    emissive: 0.3
  })

  // ── 木桌、砝码、搪瓷杯、热水瓶、茶壶、盆栽与簸箕 ───
  const tableX = -25.6
  const tableZ = 1.95
  span(
    root,
    tableX - 0.95,
    tableX + 0.95,
    floorY + 0.94,
    floorY + 1.02,
    tableZ - 0.52,
    tableZ + 0.52,
    wood
  )
  for (const x of [-0.85, 0.85]) {
    for (const z of [-0.43, 0.43]) {
      geoKit.box(root, 0.09, 0.94, 0.09, woodDark, tableX + x, floorY + 0.47, tableZ + z)
    }
  }
  span(
    root,
    tableX + 0.25,
    tableX + 0.85,
    floorY + 0.6,
    floorY + 0.93,
    tableZ - 0.45,
    tableZ + 0.45,
    woodDark
  )
  geoKit.sphere(
    root,
    0.035,
    paint(palette.brass, { gloss: 1, emissive: 0.3 }),
    tableX + 0.55,
    floorY + 0.77,
    tableZ - 0.46,
    8
  )
  for (const side of [-1, 1]) {
    const book = geoKit.box(
      root,
      0.36,
      0.035,
      0.5,
      paint('#fbf6e6', { emissive: 0.3 }),
      tableX + side * 0.185 - 0.2,
      floorY + 1.045,
      tableZ
    )
    book.rotation.z = side * 0.07
  }
  for (let row = 0; row < 6; row++) {
    for (const side of [-1, 1]) {
      span(
        root,
        tableX - 0.2 + side * 0.19 - 0.13,
        tableX - 0.2 + side * 0.19 + 0.13,
        floorY + 1.064,
        floorY + 1.068,
        tableZ - 0.18 + row * 0.07,
        tableZ - 0.165 + row * 0.07,
        paint('#56708a', { emissive: 0.2 })
      )
    }
  }
  // 挂在桌边的红柄小工具
  geoKit.bar(
    root,
    [tableX - 0.02, floorY + 1.09, tableZ + 0.1],
    [tableX + 0.18, floorY + 1.09, tableZ + 0.3],
    0.018,
    paint(palette.red, { emissive: 0.3 }),
    6
  )
  // 保温瓶
  geoKit.cyl(
    root,
    0.09,
    0.08,
    0.19,
    paint('#f4f0e2', { gloss: 0.8, emissive: 0.25 }),
    tableX + 0.6,
    floorY + 1.12,
    tableZ + 0.22,
    12
  )
  geoKit.torus(
    root,
    0.055,
    0.016,
    paint('#f4f0e2', { gloss: 0.8, emissive: 0.25 }),
    tableX + 0.71,
    floorY + 1.12,
    tableZ + 0.22,
    6,
    10
  )
  // 茶壶
  geoKit.cyl(root, 0.14, 0.17, 0.04, iron, tableX - 0.72, floorY + 1.04, tableZ - 0.2, 14)
  geoKit.bar(
    root,
    [tableX - 0.72, floorY + 1.05, tableZ - 0.2],
    [tableX - 0.72, floorY + 1.55, tableZ - 0.3],
    0.022,
    iron
  )
  geoKit.bar(
    root,
    [tableX - 0.72, floorY + 1.55, tableZ - 0.3],
    [tableX - 0.45, floorY + 1.68, tableZ - 0.1],
    0.022,
    iron
  )
  geoKit.cyl(
    root,
    0.06,
    0.17,
    0.17,
    paint('#3f8f7c', { gloss: 0.7, emissive: 0.2 }),
    tableX - 0.42,
    floorY + 1.62,
    tableZ - 0.08,
    14
  )
  glow(root, tableX - 0.42, floorY + 1.48, tableZ - 0.08, '#ffd98a', 0.9, 0.4)
  // 小盒与海绵/粉笔
  span(
    root,
    tableX + 0.2,
    tableX + 0.72,
    floorY + 1.02,
    floorY + 1.07,
    tableZ - 0.33,
    tableZ - 0.09,
    woodDark
  )
  for (let row = 0; row < 9; row++) {
    for (let col = 0; col < 3; col++) {
      geoKit.sphere(
        root,
        0.022,
        wood,
        tableX + 0.24 + row * 0.055,
        floorY + 1.085,
        tableZ - 0.29 + col * 0.07,
        6
      )
    }
  }
  // 桌脚边的红色灭火器/铁桶
  geoKit.cyl(
    root,
    0.26,
    0.26,
    0.09,
    paint('#c4544a', { gloss: 0.5, emissive: 0.18 }),
    tableX - 0.1,
    floorY + 0.62,
    tableZ - 0.95,
    14
  )
  for (let index = 0; index < 3; index++) {
    const angle = (index / 3) * Math.PI * 2
    geoKit.bar(
      root,
      [tableX - 0.1 + Math.cos(angle) * 0.12, floorY + 0.6, tableZ - 0.95 + Math.sin(angle) * 0.12],
      [tableX - 0.1 + Math.cos(angle) * 0.24, floorY, tableZ - 0.95 + Math.sin(angle) * 0.24],
      0.03,
      iron,
      6
    )
  }

  // ── 带轮小推车与车上的泡沫箱 ──────────────────────
  const cart = geoKit.group(root, -20.45, floorY, -0.7, -0.45)
  span(cart, -0.55, 0.55, 0.22, 0.3, -0.75, 0.75, paint('#4f9a8c', { gloss: 0.5, emissive: 0.16 }))
  for (const x of [-0.5, 0.5]) {
    for (const z of [-0.6, 0.6]) {
      const wheel = geoKit.cyl(cart, 0.13, 0.13, 0.1, rubber, x, 0.13, z, 12)
      wheel.rotation.z = Math.PI / 2
    }
  }
  for (const x of [-0.48, 0.48]) {
    geoKit.bar(cart, [x, 0.28, 0.72], [x, 1.15, 0.9], 0.035, scaleMat)
  }
  geoKit.bar(cart, [-0.5, 1.15, 0.9], [0.5, 1.15, 0.9], 0.045, scaleMat)
  stack(cart, 0, 0.3, -0.12, Math.PI / 2, 'SSF')

  // ── 蓝色水带、黄铜水枪与地面盘管 ──────────────────
  const hoseMat = paint('#4f86c6', { gloss: 0.7, emissive: 0.18 })
  const hoseX = wh.x1 - thickness - 0.14
  const hoseZ = -10
  for (let index = 0; index < 4; index++) {
    geoKit.torus(
      root,
      0.34 - index * 0.025,
      0.04,
      hoseMat,
      hoseX - index * 0.035,
      floorY + 1.5,
      hoseZ,
      6,
      22
    ).rotation.y = Math.PI / 2
  }
  geoKit.cyl(root, 0.11, 0.11, 0.2, iron, hoseX, floorY + 1.5, hoseZ, 10).rotation.z = Math.PI / 2
  geoKit.tube(
    root,
    [
      [hoseX - 0.1, floorY + 1.2, hoseZ],
      [-19.7, floorY + 0.05, -9.5],
      [-20.9, floorY + 0.05, -8.6],
      [-21.3, floorY + 0.05, -6.9],
      [-22.6, floorY + 0.05, -6.2],
      [-22.9, floorY + 0.05, -7.6],
      [-22.1, floorY + 0.05, -7.9],
      [-21.6, floorY + 0.06, -7.3]
    ],
    0.045,
    hoseMat,
    90,
    6
  )
  geoKit.bar(
    root,
    [-21.6, floorY + 0.06, -7.3],
    [-21.35, floorY + 0.09, -7],
    0.06,
    paint(palette.brass, { gloss: 1, emissive: 0.2 }),
    8
  )

  // ── 三盏吊装工矿灯（吊杆、灯罩、灯泡与光晕） ───────
  for (const [x, z] of [
    [-22.4, -5.4],
    [-22.4, -0.4],
    [-25.9, -6.2]
  ]) {
    geoKit.bar(root, [x, topY - 0.1, z], [x, floorY + 3.95, z], 0.015, iron, 5)
    geoKit.cyl(
      root,
      0.09,
      0.38,
      0.3,
      paint('#3f8f7c', { gloss: 0.7, emissive: 0.15 }),
      x,
      floorY + 3.82,
      z,
      18
    )
    geoKit.sphere(root, 0.12, paint('#ffefc0', { emissive: 0.9 }), x, floorY + 3.65, z, 10)
    glow(root, x, floorY + 3.55, z, '#ffd98a', 1.3, 0.4)
  }

  // ── 北墙前的一串七只彩色浮球与下垂绳索 ─────────────
  const buoyColors = [
    paint('#ee7a3c', { gloss: 0.8, emissive: 0.2 }),
    paint('#f6cf3a', { gloss: 0.8, emissive: 0.2 }),
    paint('#7fd0c4', { gloss: 0.9, emissive: 0.25 })
  ]
  for (let index = 0; index < 7; index++) {
    geoKit.sphere(
      root,
      0.19,
      buoyColors[index % 3],
      wh.x0 + thickness + 0.2,
      floorY + 2.6 - (index % 2) * 0.12,
      -9.4 + index * 0.34,
      12
    )
  }
  geoKit.tube(
    root,
    geoKit.sagPoints(
      [wh.x0 + thickness + 0.2, floorY + 2.8, -9.6],
      [wh.x0 + thickness + 0.2, floorY + 2.8, -7],
      0.2
    ),
    0.022,
    paint(palette.ropeTan, { emissive: 0.2 })
  )

  // ── 橙色缆绳盘（四圈平放在地面） ──────────────────
  const ropeTan = paint(palette.ropeTan, { emissive: 0.18 })
  for (let index = 0; index < 4; index++) {
    geoKit.torus(
      root,
      0.42 - index * 0.02,
      0.055,
      ropeTan,
      -27.2,
      floorY + 0.07 + index * 0.09,
      0.6,
      6,
      22
    ).rotation.x = Math.PI / 2
  }

  // ── 台秤指针每帧微摆（原版 onUpdate） ──────────────
  ctx.onUpdate((time) => {
    if (needle.children.length) {
      needle.rotation.z = -1.9 + Math.sin(time * 9) * 0.008 + Math.sin(time * 0.7) * 0.02
    }
  })
}
