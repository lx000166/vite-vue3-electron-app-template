/**
 * 港景标识、风向袋与旗帜 — 原版 props 的 wx 段
 *
 * - 汐见渔港木制大招牌：Canvas 绘制港口名/告示/锚形线稿并做旧，双坡雨檐、花槽与小花
 * - 注意落水警示牌：Canvas 绘制黄色警示三角与波浪线稿，管柱、立板与橙白救生圈
 * - 风向袋：固定风向基座 + 旋转风标 + 五节逐节摆动的红白布袋（onUpdate 逐帧驱动）
 * - 渔旗三面：大漁旗与两面小旗（原版 propsFlag 顶点风摆补丁、正反双面贴图）
 * - 灯柱与风向袋之间的三角串旗：非索引 BufferGeometry，带 aSway 权重的五色风摆旗
 */
import type { BufferGeometry, Group, Object3D, Side, Texture, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborToonPatch } from '../materials/toon'
import { FONT, FONT_SERIF, type HarborPropFx, type HarborPropRegistry } from './propKit'

/**
 * 构建标识、风向袋与旗帜（原版 wx）
 *
 * @param ctx 港景构建上下文
 * @param root props 根 Group
 * @param propFx 贴花/做旧辅助
 * @param registry 资源归属登记器
 */
export function buildSignsAndFlags(
  ctx: HarborBuildContext,
  root: Group,
  propFx: HarborPropFx,
  registry: HarborPropRegistry
): void {
  const { THREE: three, geo, paint, mats, L, PAL, U } = ctx
  const quayY = L.QUAY_Y
  const rng = geo.rng(5150)
  // ── 材质 ─────────────────────────────────────────
  const iron = paint(PAL.iron, { gloss: 0.6 })
  const steel = paint(PAL.steel, { gloss: 0.8 })
  const wood = paint(PAL.wood, { gloss: 0.25 })
  const woodDark = paint(PAL.woodDark, { gloss: 0.25 })
  const rust = paint(PAL.rust, { gloss: 0.25 })

  // ═══ 一、渔港大招牌 ══════════════════════════════
  {
    const spot = L.PROPS.harborSign
    const board = geo.group(root, spot.x, quayY, spot.z, 0.32)
    // ── 招牌面 1024×512：底、顶栏、港名、英文、锚形与告示 ──
    const signMap = geo.canvasTexture(1024, 512, (painter, width, height) => {
      painter.fillStyle = '#eef0e2'
      painter.fillRect(0, 0, width, height)
      painter.fillStyle = '#2f6f86'
      painter.fillRect(0, 0, width, 62)
      painter.fillStyle = '#f6f4e6'
      painter.font = `bold 36px ${FONT}`
      painter.textAlign = 'center'
      painter.textBaseline = 'middle'
      painter.fillText('\u6C50\u898B\u753A\u6F01\u696D\u5354\u540C\u7D44\u5408', width / 2, 33)
      painter.fillStyle = '#23485c'
      painter.font = `bold 176px ${FONT_SERIF}`
      painter.fillText('\u6C50\u898B\u6F01\u6E2F', width / 2, 182)
      painter.font = `36px ${FONT}`
      painter.fillStyle = '#4b7180'
      painter.fillText('SHIOMI FISHING PORT', width / 2, 296)
      // 锚形线稿
      painter.strokeStyle = '#4f9aa0'
      painter.lineWidth = 8
      painter.beginPath()
      painter.moveTo(80, 480)
      painter.lineTo(80, 345)
      painter.lineTo(250, 345)
      painter.moveTo(80, 400)
      painter.lineTo(300, 400)
      painter.stroke()
      painter.fillStyle = '#d9584a'
      painter.beginPath()
      painter.arc(300, 400, 14, 0, Math.PI * 2)
      painter.fill()
      // 告示文字
      painter.fillStyle = '#23485c'
      painter.font = `30px ${FONT}`
      painter.textAlign = 'left'
      painter.fillText(
        '\u3053\u306E\u4ED8\u8FD1\u3067\u306E\u3064\u308A\u30FB\u904A\u6CF3\u306F',
        380,
        366
      )
      painter.fillText(
        '\u6F01\u8239\u306E\u51FA\u5165\u308A\u306B\u3054\u6CE8\u610F\u304F\u3060\u3055\u3044',
        380,
        410
      )
      painter.fillStyle = '#b4483e'
      painter.fillText('\u662D\u548C\u4E94\u5341\u516B\u5E74\u3000\u6C50\u898B\u753A', 380, 460)
      propFx.weather(painter, width, height, 31, { rust: 34, speck: 1600, fade: 0.14 })
    })
    // ── 双立柱与混凝土柱脚 ──────────────────────────
    for (const postX of [-2.05, 2.05]) {
      geo.box(board, 0.18, 3.3, 0.18, woodDark, postX, 1.65, -0.06)
      geo.box(board, 0.26, 0.16, 0.26, rust, postX, 0.08, -0.06)
    }
    // ── 木板、贴花、横档、边框与铆钉 ────────────────
    geo.box(board, 3.95, 2, 0.12, wood, 0, 2.05, -0.04)
    propFx.decal(board, 3.75, 1.82, signMap, 0, 2.05, 0.03, { gloss: 0.2 })
    for (const railY of [1.08, 3.02]) geo.box(board, 4, 0.1, 0.17, woodDark, 0, railY, -0.02)
    for (const stileX of [-1.93, 1.93]) geo.box(board, 0.1, 2, 0.17, woodDark, stileX, 2.05, -0.02)
    for (const rivetX of [-1.93, 1.93]) {
      for (const rivetY of [1.08, 3.02]) geo.sphere(board, 0.04, rust, rivetX, rivetY, 0.08, 8)
    }
    // ── 双坡灰蓝铁皮雨檐 ────────────────────────────
    for (const side of [-1, 1]) {
      const eave = geo.box(
        board,
        4.6,
        0.07,
        0.42,
        paint('#5d7d86', { gloss: 0.5 }),
        0,
        3.38,
        -0.06 + side * 0.17
      )
      eave.rotation.x = side * 0.45
    }
    geo.bar(board, [-2.3, 3.48, -0.06], [2.3, 3.48, -0.06], 0.045, iron)
    ctx.addPerch(board, 1, 3.52, -0.06, 'rail')
    ctx.addDrip(board, -1.4, 3.27, 0.3, 3.4)
    // ── 檐下木花槽与二十六丛叶团/小花 ────────────────
    geo.box(board, 1.5, 0.34, 0.42, woodDark, -0.6, 0.17, 0.3)
    for (let i = 0; i < 26; i++) {
      const leafX = -0.6 + rng.range(-0.66, 0.66)
      const leafZ = 0.3 + rng.range(-0.15, 0.15)
      geo.sphere(
        board,
        0.13,
        paint(rng.pick([PAL.leaf, PAL.leafLight, PAL.leafDark]), { gloss: 0.3 }),
        leafX,
        0.38 + rng.range(0, 0.1),
        leafZ,
        8
      )
      if (i % 3 === 0) {
        geo.sphere(
          board,
          0.055,
          paint(rng.pick(['#8fb6ee', '#b9a2e8', '#f4f4ee']), { emissive: 0.2 }),
          leafX,
          0.55 + rng.range(0, 0.06),
          leafZ + 0.03,
          8
        )
      }
    }
  }

  // ═══ 二、注意落水警示牌与救生圈 ══════════════════
  {
    const spot = L.PROPS.warnSign
    const sign = geo.group(root, spot.x + 2.7, quayY, spot.z - 0.55, 0.42)
    // ── 警示面 512×640：黄底黑框、三角感叹符与落水小人 ──
    const warnMap = geo.canvasTexture(512, 640, (painter, width, height) => {
      painter.fillStyle = '#f7d445'
      painter.fillRect(0, 0, width, height)
      painter.strokeStyle = '#2b2f33'
      painter.lineWidth = 16
      painter.strokeRect(18, 18, width - 36, height - 36)
      painter.beginPath()
      painter.moveTo(width / 2, 52)
      painter.lineTo(width - 90, 330)
      painter.lineTo(90, 330)
      painter.closePath()
      painter.fillStyle = '#fdf8e8'
      painter.fill()
      painter.strokeStyle = '#d0453c'
      painter.lineWidth = 24
      painter.lineJoin = 'round'
      painter.stroke()
      // 三角内的落水者图示
      painter.fillStyle = '#2b2f33'
      painter.strokeStyle = '#2b2f33'
      painter.lineWidth = 17
      painter.lineCap = 'round'
      painter.beginPath()
      painter.arc(290, 172, 20, 0, Math.PI * 2)
      painter.fill()
      painter.beginPath()
      painter.moveTo(268, 196)
      painter.lineTo(230, 228)
      painter.lineTo(266, 250)
      painter.moveTo(258, 206)
      painter.lineTo(302, 222)
      painter.moveTo(230, 228)
      painter.lineTo(198, 202)
      painter.stroke()
      // 两道蓝绿色水波
      painter.lineWidth = 11
      painter.strokeStyle = '#2f7f9e'
      for (let wave = 0; wave < 2; wave++) {
        painter.beginPath()
        for (let x = 150; x <= 362; x += 4) {
          const y = 278 + wave * 24 + Math.sin(x * 0.09) * 8
          if (x === 150) painter.moveTo(x, y)
          else painter.lineTo(x, y)
        }
        painter.stroke()
      }
      painter.textAlign = 'center'
      painter.textBaseline = 'middle'
      painter.fillStyle = '#b9352e'
      painter.font = `bold 112px ${FONT}`
      painter.fillText('\u6CE8\u610F\u843D\u6C34', width / 2, 438)
      painter.fillStyle = '#2b2f33'
      painter.font = `bold 40px ${FONT}`
      painter.fillText('\u8DB3\u5143\u304C\u3059\u3079\u308A\u307E\u3059', width / 2, 540)
      propFx.weather(painter, width, height, 63, { rust: 30, speck: 1200, fade: 0.13 })
    })
    // ── 钢管立柱、混凝土座、钢立板与贴花 ─────────────
    geo.cyl(sign, 0.07, 0.07, 2.5, steel, 0, 1.25, -0.06, 10)
    geo.cyl(sign, 0.22, 0.26, 0.14, paint(PAL.concreteDark), 0, 0.07, -0.06, 10)
    geo.box(sign, 1.26, 1.55, 0.06, steel, 0, 2.15, 0)
    propFx.decal(sign, 1.2, 1.49, warnMap, 0, 2.15, 0.033, { gloss: 0.25 })
    for (const boltY of [1.55, 2.75]) geo.sphere(sign, 0.035, iron, 0, boltY, 0.05, 8)
    for (let i = 0; i < 4; i++) {
      geo.sphere(sign, 0.045, rust, 0.02, 0.4 + i * 0.27, -0, 8).scale.set(0.8, 2, 0.6)
    }
    ctx.addPerch(sign, 0, 2.94, 0, 'rail')
    // ── 橙白救生圈（四段白色反光带）与挂绳 ────────────
    const lifebuoy = geo.group(sign, 0.62, 0.55, 0.06)
    lifebuoy.rotation.set(-0.18, -0.15, 0.1)
    geo.torus(lifebuoy, 0.42, 0.12, paint(PAL.orange, { gloss: 0.7 }), 0, 0, 0, 10, 36)
    for (let i = 0; i < 4; i++) {
      const bandAngle = (i * Math.PI) / 2 + Math.PI / 4
      const band = geo.torus(
        lifebuoy,
        0.42,
        0.127,
        paint('#f6f4ea', { gloss: 0.7 }),
        0,
        0,
        0,
        10,
        8,
        0.4
      )
      band.rotation.z = bandAngle - 0.2
    }
    geo.torus(lifebuoy, 0.55, 0.018, paint(PAL.ropeTan), 0, 0, 0.04, 5, 36)
  }

  // ── 初始风向（uWind）：旗帜与风向袋共享的基准角 ──────
  const windX = U.uWind.value.x
  const windY = U.uWind.value.y
  const windAngle = Math.atan2(-windY, windX)
  const windsockSpot = L.PROPS.windsock

  // ═══ 三、风向袋 ══════════════════════════════════
  {
    const pole = geo.group(root, windsockSpot.x, quayY, windsockSpot.z)
    pole.rotation.z = 0.075
    const poleH = 6
    geo.cyl(pole, 0.055, 0.09, poleH, steel, 0, poleH / 2, 0, 10)
    geo.cyl(pole, 0.3, 0.36, 0.2, paint(PAL.concreteDark), 0, 0.1, 0, 10)
    // 红白相间的杆脚护套
    for (let i = 0; i < 5; i++) {
      geo.cyl(
        pole,
        0.093 - i * 0.002,
        0.095 - i * 0.002,
        0.24,
        paint(i % 2 ? PAL.white : PAL.red, { gloss: 0.5 }),
        0,
        0.55 + i * 0.24,
        0,
        10
      )
    }
    geo.sphere(pole, 0.1, paint(PAL.brass, { gloss: 1 }), 0, poleH + 0.06, 0, 10)
    geo.bar(pole, [0.36, 0.02, 0.1], [0.04, 2.2, 0], 0.018, iron, 5)
    // 风标旋转轴组（绕 y 随风摆动）
    const vane = geo.group(pole, 0, poleH - 0.15, 0, windAngle)
    vane.userData.dynamic = true
    geo.torus(vane, 0.4, 0.028, iron, 0.38, 0, 0, 6, 28).rotation.y = Math.PI / 2
    for (const [spokeY, spokeZ] of [
      [0.4, 0],
      [-0.4, 0],
      [0, 0.4],
      [0, -0.4]
    ]) {
      geo.bar(vane, [0, 0, 0], [0.38, spokeY, spokeZ], 0.012, iron, 4)
    }
    // 五节锥形布袋：每节为前一节的子组，逐帧摆动
    const segments: Group[] = []
    let parent: Group = vane
    let mountX = 0.38
    const segLength = 0.44
    for (let i = 0; i < 5; i++) {
      const segment = geo.group(parent, mountX, 0, 0)
      segment.userData.dynamic = true
      const nearRadius = 0.4 - i * 0.05
      const farRadius = 0.4 - (i + 1) * 0.05
      const cloth = paint(i % 2 ? '#f8f5ea' : '#e2543f', {
        gloss: 0.2,
        side: three.DoubleSide,
        emissive: 0.08
      })
      geo.cyl(
        segment,
        farRadius,
        nearRadius,
        segLength + 0.02,
        cloth,
        segLength / 2,
        0,
        0,
        20,
        true
      ).rotation.z = -Math.PI / 2
      segments.push(segment)
      parent = segment
      mountX = segLength
    }
    ctx.onUpdate((time) => {
      // 无雨时风标更稳定；有雨时摆动幅度更大（原版 rain < 0.6 ? 0.1 : 0）
      const gust = ctx.weather.rain < 0.6 ? 0.1 : 0
      vane.rotation.y = windAngle + Math.sin(time * 0.7) * 0.14 + Math.sin(time * 1.9) * 0.05
      segments.forEach((segment, index) => {
        segment.rotation.z =
          (index === 0 ? -0.14 : -0.035) -
          gust * 0.5 +
          Math.sin(time * 4.1 - index * 0.95) * (0.035 + index * 0.022)
        segment.rotation.y = Math.sin(time * 3 - index * 0.8 + 1) * (0.02 + index * 0.02)
      })
    })
  }

  // ═══ 四、旗帜（大漁旗 / 漁 / 汐） ══════════════════
  /** 旗布顶点风摆补丁（原版 propsFlag） */
  const flagPatch: HarborToonPatch = {
    key: 'propsFlag',
    vertexPars: 'attribute float aSway;',
    vertex: `transformed.z += sin(uTime * 5.4 - position.x * 3.2 + position.y * 0.8) * 0.2 * aSway;
      transformed.y += (sin(uTime * 3.7 - position.x * 2.1) * 0.07 - 0.14) * aSway;`
  }
  /**
   * 挂一面双面旗（原版 wx 的 b）：正反两张 PlaneGeometry 与两份材质
   *
   * @param parent 旗杆组
   * @param texture 旗面贴图
   * @param width 旗宽
   * @param height 旗高
   * @param x 局部 x（旗杆连接点）
   * @param y 局部 y
   * @param z 局部 z
   * @returns 动态旗组
   */
  const addFlag = (
    parent: Object3D,
    texture: Texture,
    width: number,
    height: number,
    x: number,
    y: number,
    z: number
  ): Group => {
    // 正面：平移使左边缘贴旗杆，aSway 按离杆距离幂次增大
    const frontGeometry = registry.own(new three.PlaneGeometry(width, height, 28, 10))
    frontGeometry.translate(width / 2, 0, 0)
    geo.addSway(frontGeometry, (position) => Math.pow(position.x / width, 0.8))
    const flag = geo.group(parent, x, y, z, windAngle)
    flag.userData.dynamic = true
    // 背面：克隆几何 + 水平翻转 UV，保证文字从背面看方向正确
    const backGeometry = registry.own(frontGeometry.clone())
    const flipUv = backGeometry.attributes.uv
    for (let i = 0; i < flipUv.count; i++) flipUv.setX(i, 1 - flipUv.getX(i))
    const sides: [BufferGeometry, Side][] = [
      [frontGeometry, three.FrontSide],
      [backGeometry, three.BackSide]
    ]
    for (const [geometry, side] of sides) {
      const material = mats.textured(texture, { side, emissive: 0.16 })
      mats.patchToon(material, flagPatch)
      geo.mesh(flag, geometry, material).userData.noMerge = true
    }
    ctx.onUpdate((time) => {
      flag.rotation.y = windAngle + Math.sin(time * 0.83 + x) * 0.12
    })
    return flag
  }

  // ── 大漁旗：藏蓝底、金色放射纹、红日、海浪、白字 ────
  {
    const flagMap = geo.canvasTexture(512, 340, (painter, width, height) => {
      painter.fillStyle = '#2f6fa6'
      painter.fillRect(0, 0, width, height)
      painter.fillStyle = '#f6cf3a'
      for (let ray = 0; ray < 16; ray++) {
        const angle = (ray / 16) * Math.PI * 2
        painter.beginPath()
        painter.moveTo(width * 0.5, height * 0.42)
        painter.arc(width * 0.5, height * 0.42, 420, angle, angle + Math.PI / 20)
        painter.closePath()
        painter.fill()
      }
      painter.fillStyle = '#e24a3b'
      painter.beginPath()
      painter.arc(width * 0.5, height * 0.4, 112, 0, Math.PI * 2)
      painter.fill()
      // 两层蓝白海浪纹
      for (let wave = 0; wave < 2; wave++) {
        painter.fillStyle = wave ? '#eef7f2' : '#1f4f7c'
        for (let x = -20; x < width + 40; x += 76) {
          painter.beginPath()
          painter.arc(x + wave * 38, height - 10 + wave * 16, 54, Math.PI, 0)
          painter.fill()
        }
      }
      painter.fillStyle = '#fdf7e6'
      painter.strokeStyle = '#2b2f33'
      painter.lineWidth = 10
      painter.font = `bold 118px ${FONT_SERIF}`
      painter.textAlign = 'center'
      painter.textBaseline = 'middle'
      painter.strokeText('\u5927\u6F01', width * 0.5, height * 0.42)
      painter.fillText('\u5927\u6F01', width * 0.5, height * 0.42)
      painter.font = `bold 40px ${FONT}`
      painter.lineWidth = 6
      painter.strokeText('\u6C50\u898B\u4E38', width * 0.14, 34)
      painter.fillText('\u6C50\u898B\u4E38', width * 0.14, 34)
      painter.fillStyle = '#e24a3b'
      painter.fillRect(0, 0, 14, height)
      propFx.weather(painter, width, height, 88, { rust: 3, speck: 700, fade: 0.1 })
    })
    const mast = geo.group(root, -27.4, quayY, 22)
    mast.rotation.z = 0.05
    geo.cyl(mast, 0.055, 0.085, 5.2, woodDark, 0, 2.6, 0, 8)
    geo.cyl(mast, 0.3, 0.34, 0.26, paint(PAL.concreteDark), 0, 0.13, 0, 8)
    geo.sphere(mast, 0.11, paint(PAL.brass, { gloss: 1 }), 0, 5.27, 0, 10)
    addFlag(mast, flagMap, 2.6, 1.7, 0, 4.25, 0)
    // 旗杆斜拉绳
    geo.bar(mast, [0, 4.4, 0], [1.3, 0.1, 1.1], 0.012, steel, 4)
  }
  // ── 两面小渔旗：橙底「漁」与黄底「汐」 ──────────────
  const smallFlags: [string, number, number, number][] = [
    ['#e8684a', -12, 26.4, 2.6],
    ['#f6cf3a', -11.2, 27, 2.2]
  ]
  smallFlags.forEach(([background, x, z, poleH], index) => {
    const pole = geo.group(root, x, quayY, z)
    pole.rotation.z = index ? -0.1 : 0.08
    geo.cyl(pole, 0.028, 0.035, poleH, steel, 0, poleH / 2, 0, 6)
    const flagMap = geo.canvasTexture(128, 96, (painter, width, height) => {
      painter.fillStyle = background
      painter.fillRect(0, 0, width, height)
      painter.fillStyle = '#fdf7e6'
      painter.font = `bold 52px ${FONT_SERIF}`
      painter.textAlign = 'center'
      painter.textBaseline = 'middle'
      painter.fillText(index ? '\u6C50' : '\u6F01', width / 2, height / 2 + 3)
    })
    addFlag(pole, flagMap, 0.95, 0.68, 0, poleH - 0.4, 0)
  })

  // ═══ 五、灯柱到风向袋的三角串旗 ═══════════════════════
  {
    const lamp = L.LAMPS[3]
    const start = new three.Vector3(lamp.x, quayY + 5.1, lamp.z)
    const end = new three.Vector3(
      windsockSpot.x - Math.sin(0.075) * 4.7,
      quayY + 4.7,
      windsockSpot.z
    )
    const ropePoints = geo.sagPoints(start, end, 0.75, 40)
    geo.tube(root, ropePoints, 0.018, paint(PAL.ropeTan), 60, 4)
    const pennantColors = ['#e8684a', '#f6cf3a', '#4fb8c0', '#f8f5ea', '#5f8fd0']
    /** 每面三角旗：[挂绳左点, 挂绳右点, 下垂尖点] */
    type Pennant = [Vector3, Vector3, Vector3]
    const pennantGroups: Pennant[][] = pennantColors.map(() => [])
    for (let i = 1; i < 38; i += 2) {
      const left = ropePoints[i]
      const right = ropePoints[i + 1]
      const tip = new three.Vector3().lerpVectors(left, right, 0.5)
      pennantGroups[(i >> 1) % pennantColors.length].push([
        left,
        right,
        tip.add(new three.Vector3(windX * 0.14, -0.55, windY * 0.14))
      ])
    }
    // 每种颜色合并为一个非索引风摆网格
    pennantGroups.forEach((pennants, colorIndex) => {
      const positions: number[] = []
      const normals: number[] = []
      const sways: number[] = []
      const normal = new three.Vector3()
      for (const [left, right, tip] of pennants) {
        const midLeft = left.clone().lerp(tip, 0.5)
        const midRight = right.clone().lerp(tip, 0.5)
        // 三个三角形：[挂点左, 中点左, 挂点右] [挂点右, 中点左, 中点右] [中点左, 尖点, 中点右]
        const triangles: [Vector3, Vector3, Vector3, number, number, number][] = [
          [left, midLeft, right, 0, 0.5, 0],
          [right, midLeft, midRight, 0, 0.5, 0.5],
          [midLeft, tip, midRight, 0.5, 1, 0.5]
        ]
        normal.subVectors(right, left).cross(new three.Vector3().subVectors(tip, left)).normalize()
        if (normal.z < 0) normal.negate()
        for (const [p1, p2, p3, w1, w2, w3] of triangles) {
          const vertices: [Vector3, number][] = [
            [p1, w1],
            [p2, w2],
            [p3, w3]
          ]
          for (const [position, weight] of vertices) {
            positions.push(position.x, position.y, position.z)
            normals.push(normal.x, normal.y, normal.z)
            sways.push(weight)
          }
        }
      }
      const geometry = registry.own(new three.BufferGeometry())
      geometry.setAttribute('position', new three.Float32BufferAttribute(positions, 3))
      geometry.setAttribute('normal', new three.Float32BufferAttribute(normals, 3))
      geometry.setAttribute('aSway', new three.Float32BufferAttribute(sways, 1))
      geo.mesh(
        root,
        geometry,
        mats.sway(pennantColors[colorIndex], {
          amp: 0.2,
          speed: 5,
          freq: 1.6,
          emissive: 0.14
        })
      ).userData.noMerge = true
    })
  }
}
