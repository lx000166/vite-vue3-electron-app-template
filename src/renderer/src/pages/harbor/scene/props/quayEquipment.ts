/**
 * 港景码头作业装备 — 原版 props 的 _x 段
 *
 * 依次还原：晾网架（三跨钢管支架 + 四张交织风摆渔网 + 浮球串与垂网）、
 * 手摇绞盘（齿盘、卷筒、曲柄与底座锈屑）、吊杆（可轻摆的吊钩、吊索、盘绳）、
 * 成组浮标（车削浮体 + Canvas 编号环带 + 警示旗与串绳）、
 * 仓库外墙的挂钩风摆装饰网、玻璃浮球串、绿色盘绳与小渔篮。
 */
import type { BufferGeometry, Group, Material, MeshToonMaterial, Object3D, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { FONT, buildWovenNet, type HarborPropFx, type HarborPropRegistry } from './propKit'

/**
 * 构建码头作业装备（原版 _x）
 *
 * @param ctx 港景构建上下文
 * @param root props 根 Group
 * @param propFx 贴花/做旧辅助
 * @param registry 资源归属登记器
 */
export function buildQuayEquipment(
  ctx: HarborBuildContext,
  root: Group,
  propFx: HarborPropFx,
  registry: HarborPropRegistry
): void {
  const { THREE: three, geo, paint, mats, L, PAL } = ctx
  const quayY = L.QUAY_Y
  const rng = geo.rng(123)

  // ── 材质 ─────────────────────────────────────────
  const iron = paint(PAL.iron, { gloss: 0.6 })
  const ironLight = paint(PAL.ironLight, { gloss: 0.55 })
  const steel = paint(PAL.steel, { gloss: 0.8 })
  const rust = paint(PAL.rust, { gloss: 0.3 })
  const rustDark = paint(PAL.rustDark, { gloss: 0.25 })
  const rope = paint(PAL.rope, { gloss: 0.25 })
  const ropeTan = paint(PAL.ropeTan, { gloss: 0.2 })
  const wood = paint(PAL.wood, { gloss: 0.25 })
  /** 浮球配色（橙/黄/珊瑚红/米白/青绿/天蓝，高光并微自发光） */
  const floatColors = ['#f0873c', '#f6cf3a', '#e05a48', '#f6f1e4', '#4fb8a8', '#5fa9d4'].map(
    (color) => paint(color, { gloss: 0.95, emissive: 0.12 })
  )

  /**
   * 系绳浮球（原版 _x 的 w）：球体 + 三条米色捆绑绳圈
   *
   * @param parent 父节点
   * @param x 局部 x
   * @param y 局部 y
   * @param z 局部 z
   * @param radius 球半径
   * @param material 球体材质
   */
  const addFloat = (
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    radius: number,
    material: Material
  ): void => {
    geo.sphere(parent, radius, material, x, y, z, 14)
    geo.torus(parent, radius * 1.02, 0.016, ropeTan, x, y, z, 4, 20).rotation.x = Math.PI / 2
    geo.torus(parent, radius * 1.02, 0.016, ropeTan, x, y, z, 4, 20)
    geo.torus(parent, radius * 1.02, 0.016, ropeTan, x, y, z, 4, 20).rotation.y = Math.PI / 2
  }

  // ═══ 一、晾网架 ═══════════════════════════════════
  {
    const spot = L.PROPS.netRack
    const rack = geo.group(root, spot.x, quayY, spot.z)
    const topY = 3.1
    const spanX = 4
    const halfZ = 1.25
    // ── 三跨钢管支架 ────────────────────────────────
    for (const x of [-spanX, 0, spanX]) {
      for (const side of [-halfZ, halfZ]) {
        geo.bar(rack, [x, 0, side * 1.18], [x, topY, side * 0.8], 0.07, iron, 8)
        geo.cyl(rack, 0.17, 0.2, 0.1, rustDark, x, 0.05, side * 1.18, 8)
        geo.sphere(rack, 0.1, rust, x, topY, side * 0.8, 8)
      }
      geo.bar(rack, [x, topY, -halfZ * 0.8], [x, topY, halfZ * 0.8], 0.055, iron)
      geo.bar(rack, [x, topY * 0.45, -halfZ * 1.02], [x, topY * 0.45, halfZ * 1.02], 0.04, rust)
      for (let i = 0; i < 3; i++) {
        geo
          .sphere(rack, 0.085, rust, x, rng.range(0.4, topY - 0.4), halfZ, 8)
          .scale.set(0.8, 2, 0.8)
      }
    }
    for (const z of [-halfZ * 0.8, halfZ * 0.8]) {
      geo.bar(rack, [-spanX - 0.4, topY, z], [spanX + 0.4, topY, z], 0.06, iron)
    }
    geo.bar(rack, [-spanX - 0.4, topY, 0], [spanX + 0.4, topY, 0], 0.045, rust)
    geo.bar(rack, [-spanX, 0.2, -halfZ * 1.15], [0, topY - 0.2, -halfZ * 0.83], 0.03, ironLight)

    /**
     * 挂一张交织渔网（原版 _x 的 P）：波浪形网格映射 + 风摆材质
     *
     * @param fromX 左端 x
     * @param toX 右端 x
     * @param zBase 悬挂底部 z
     * @param drop 下垂深度
     * @param bulge 外鼓方向（+1 / -1）
     * @param color 网线颜色
     * @param seed 网格波浪相位种子
     */
    const addNet = (
      fromX: number,
      toX: number,
      zBase: number,
      drop: number,
      bulge: number,
      color: string,
      seed: number
    ): void => {
      const phase = geo.rng(seed)() * 6
      const netPoint = (u: number, v: number, target: Vector3): Vector3 => {
        const ripple = Math.sin(u * 17 + phase) * 0.11 + Math.sin(u * 7.3 + phase * 2) * 0.09
        const scallop = Math.abs(Math.sin(u * Math.PI * 3 + phase)) * 0.34
        return target.set(
          fromX + (toX - fromX) * u + Math.sin(v * 5 + u * 9) * 0.04,
          topY + 0.07 - v * (drop - scallop * v),
          zBase + bulge * (0.08 + v * 0.24) + ripple * (0.3 + v)
        )
      }
      const columns = Math.round((toX - fromX) / 0.24)
      const rows = Math.round(drop / 0.24)
      const geometry = buildWovenNet(
        three,
        netPoint,
        columns,
        rows,
        0.014,
        (v) => v * v,
        9,
        registry
      )
      const mesh = geo.mesh(rack, geometry, mats.sway(color, { amp: 0.17, speed: 1.9, freq: 0.75 }))
      mesh.userData.noMerge = true
    }
    // 四张渔网：前后错落悬挂
    addNet(-3.85, -0.35, halfZ * 0.8, 2.45, 1, '#3f8478', 1)
    addNet(0.3, 2.7, halfZ * 0.8, 2, 1, '#a97a4c', 2)
    addNet(-2.6, 2.2, -halfZ * 0.8, 2.6, -1, '#4a7f98', 3)
    addNet(-3.9, -1.6, 0, 1.6, 1, '#58967f', 4)
    // 顶杆上堆叠的网团/帆布团
    for (let i = 0; i < 9; i++) {
      const roll = geo.sphere(
        rack,
        0.24,
        paint(i % 3 ? '#3f8478' : '#a97a4c', { gloss: 0.2 }),
        rng.range(-3.6, 3.4),
        topY + 0.06,
        rng.range(-0.7, 0.7),
        10
      )
      roll.scale.set(rng.range(1.2, 2.2), 0.3, rng.range(0.8, 1.4))
      roll.rotation.y = rng() * 3
    }
    // 前沿系绳
    const topRope = geo.sagPoints(
      [-spanX, topY - 0.04, halfZ * 0.9],
      [spanX, topY - 0.04, halfZ * 0.9],
      0,
      2
    )
    geo.tube(rack, topRope, 0.03, ropeTan, 12, 5)
    // 两跨下垂浮球串
    const swags: [number, number][] = [
      [-spanX, 0],
      [0, spanX]
    ]
    for (const [fromX, toX] of swags) {
      const swag = geo.sagPoints([fromX, topY, halfZ * 1.05], [toX, topY, halfZ * 1.05], 0.55, 10)
      geo.tube(rack, swag, 0.028, rope, 30, 5)
      for (let i = 1; i < 10; i++) {
        addFloat(
          rack,
          swag[i].x,
          swag[i].y - 0.13,
          swag[i].z + 0.05,
          0.14,
          floatColors[(i + (fromX < 0 ? 0 : 3)) % floatColors.length]
        )
      }
    }
    // 四根垂下的挂绳与成串浮球
    for (let i = 0; i < 4; i++) {
      const x = 3 + i * 0.36
      const drop = rng.range(1.4, 2.4)
      const z = halfZ * 0.82 + (i % 2) * 0.1
      geo.tube(
        rack,
        [
          [x, topY, z],
          [x + 0.03, topY - drop * 0.5, z + 0.12],
          [x - 0.02, topY - drop, z + 0.2]
        ],
        0.02,
        rope,
        14,
        5
      )
      for (let j = 0; j < 3; j++) {
        const along = (j + 1) / 3
        addFloat(
          rack,
          x,
          topY - drop * along,
          z + 0.21 * along,
          0.165 - j * 0.012,
          floatColors[(i * 2 + j) % floatColors.length]
        )
      }
    }
    // 地面蜿蜒的备用浮球绳
    const groundRope: [number, number, number][] = []
    for (let i = 0; i < 9; i++) {
      groundRope.push([-3.4 + i * 0.55, 0.17, halfZ * 1.85 + Math.sin(i * 0.9) * 0.3])
    }
    geo.tube(rack, groundRope, 0.03, rope, 60, 5)
    groundRope.forEach((point, index) => {
      addFloat(rack, point[0], point[1], point[2], 0.17, floatColors[index % 3])
    })
    ctx.addPerch(rack, -1.5, topY + 0.06, halfZ * 0.8, 'rail')
    ctx.addPerch(rack, 2.2, topY + 0.06, -halfZ * 0.8, 'rail')
  }

  // ═══ 二、手摇绞盘 ════════════════════════════════
  const winchSpot = L.PROPS.winch
  {
    const winch = geo.group(root, winchSpot.x, quayY, winchSpot.z, 0)
    /**
     * 挤出带五个减重孔的齿盘（原版 _x 的 v）
     *
     * @param outer 齿顶半径
     * @param teeth 齿数
     * @param holeScale 孔半径相对齿顶半径的比例
     * @returns 挤出几何（由 kit 登记释放）
     */
    const buildSprocket = (outer: number, teeth: number, holeScale: number): BufferGeometry => {
      const shape = new three.Shape()
      for (let i = 0; i < teeth * 4; i++) {
        const angle = (i / (teeth * 4)) * Math.PI * 2
        const radius = i % 4 < 2 ? outer : outer * 0.85
        if (i) shape.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius)
        else shape.moveTo(radius, 0)
      }
      shape.closePath()
      for (let i = 0; i < 5; i++) {
        const angle = (i / 5) * Math.PI * 2
        const hole = new three.Path()
        hole.absarc(
          Math.cos(angle) * outer * 0.48,
          Math.sin(angle) * outer * 0.48,
          outer * holeScale,
          0,
          Math.PI * 2,
          true
        )
        shape.holes.push(hole)
      }
      return geo.extrude(shape, 0.09)
    }
    // 底板与四颗地脚螺栓
    geo.box(winch, 1.7, 0.1, 1.15, rustDark, 0, 0.05, 0)
    for (const bx of [-0.75, 0.75]) {
      for (const bz of [-0.47, 0.47]) {
        geo.cyl(winch, 0.06, 0.06, 0.06, ironLight, bx, 0.13, bz, 6)
      }
    }
    // 两侧带三角减重孔的支架立板
    const bracketShape = new three.Shape()
    bracketShape.moveTo(-0.55, 0)
    bracketShape.lineTo(0.55, 0)
    bracketShape.lineTo(0.17, 1.05)
    bracketShape.quadraticCurveTo(0, 1.22, -0.17, 1.05)
    bracketShape.closePath()
    const bracketHole = new three.Path()
    bracketHole.moveTo(-0.24, 0.16)
    bracketHole.lineTo(0.24, 0.16)
    bracketHole.lineTo(0, 0.62)
    bracketHole.closePath()
    bracketShape.holes.push(bracketHole)
    const bracketGeometry = geo.extrude(bracketShape, 0.1)
    for (const bracketX of [-0.62, 0.52]) {
      const bracket = geo.mesh(winch, bracketGeometry, iron, bracketX, 0.1, 0)
      bracket.rotation.y = Math.PI / 2
    }
    /** 沿 x 轴方向的轴/滚筒（原版 _x 的 P） */
    const addAxle = (
      y: number,
      z: number,
      radius: number,
      length: number,
      material: Material
    ): void => {
      geo.cyl(winch, radius, radius, length, material, 0, y, z, 14).rotation.z = Math.PI / 2
    }
    // 主轴与卷筒
    addAxle(0.95, 0, 0.06, 1.75, steel)
    addAxle(0.95, 0, 0.24, 1, rust)
    // 卷绕的钢缆（十三圈，其中三圈为锈暗色）
    for (let i = 0; i < 13; i++) {
      geo.torus(
        winch,
        0.265,
        0.038,
        i % 5 === 2 ? rustDark : ironLight,
        -0.42 + i * 0.07,
        0.95,
        0,
        6,
        24
      ).rotation.y = Math.PI / 2
    }
    // 卷筒端部法兰
    for (const flangeX of [-0.5, 0.48]) {
      geo.cyl(winch, 0.4, 0.4, 0.05, iron, flangeX, 0.95, 0, 24).rotation.z = Math.PI / 2
    }
    // 大齿盘与小齿盘（啮合）
    const bigGear = geo.mesh(winch, buildSprocket(0.5, 22, 0.16), rust, 0.66, 0.95, 0)
    bigGear.rotation.y = Math.PI / 2
    const smallGear = geo.mesh(winch, buildSprocket(0.19, 9, 0.12), ironLight, 0.66, 0.47, 0.5)
    smallGear.rotation.y = Math.PI / 2
    // 曲柄、摇把与紧固件
    addAxle(0.47, 0.5, 0.045, 1.6, steel)
    geo.bar(winch, [0.5, 0.1, 0.5], [0.58, 0.47, 0.5], 0.05, iron)
    geo.bar(winch, [-0.55, 0.1, 0.5], [-0.58, 0.47, 0.5], 0.05, iron)
    geo.bar(winch, [0.72, 1.5, -0.35], [0.72, 1.34, -0.12], 0.035, steel)
    geo.sphere(winch, 0.06, iron, 0.72, 1.5, -0.35, 8)
    geo.bar(winch, [0.86, 0.47, 0.5], [0.86, 0.95, 0.82], 0.045, rustDark)
    geo.cyl(winch, 0.075, 0.075, 0.1, iron, 0.86, 0.47, 0.5, 10).rotation.z = Math.PI / 2
    geo.cyl(winch, 0.062, 0.062, 0.34, wood, 1.06, 0.95, 0.82, 10).rotation.z = Math.PI / 2
    geo.cyl(winch, 0.075, 0.075, 0.04, iron, 1.25, 0.95, 0.82, 10).rotation.z = Math.PI / 2
    // 底座上的锈屑
    for (let i = 0; i < 10; i++) {
      geo
        .sphere(
          winch,
          0.05,
          i % 2 ? rust : rustDark,
          rng.range(-0.8, 0.8),
          0.105,
          rng.range(-0.5, 0.5),
          8
        )
        .scale.set(rng.range(1, 2.4), 0.12, rng.range(1, 2))
    }
  }

  // ═══ 三、吊杆 ════════════════════════════════════
  {
    const spot = L.PROPS.davit
    const davit = geo.group(root, spot.x - 0.35, quayY, spot.z)
    const teal = paint('#3f9c96', { gloss: 0.55 })
    // 底座、锚栓与立柱
    geo.cyl(davit, 0.46, 0.5, 0.16, iron, 0, 0.08, 0, 10)
    for (let i = 0; i < 6; i++) {
      geo.sphere(davit, 0.055, rust, Math.cos(i) * 0.38, 0.18, Math.sin(i) * 0.38, 8)
    }
    geo.cyl(davit, 0.17, 0.2, 2.7, teal, 0, 1.45, 0, 14)
    for (const bandY of [0.34, 1.6, 2.72]) {
      geo.cyl(davit, 0.23, 0.23, 0.1, rustDark, 0, bandY, 0, 14)
    }
    // 吊臂：主臂、斜撑、拉索与上段加粗套
    const tip = new three.Vector3(2.45, 3.85, 0)
    geo.bar(davit, [0, 2.65, 0], [tip.x, tip.y, 0], 0.11, teal, 10)
    geo.bar(davit, [0, 1.35, 0], [1.3, 3.25, 0], 0.055, iron)
    geo.bar(davit, [0, 3.35, 0], [tip.x, tip.y + 0.04, 0], 0.022, steel, 6)
    geo.bar(davit, [0, 2.7, 0], [0, 3.4, 0], 0.07, teal)
    // 臂端与根部的滑轮组
    const pulleySpots: [number, number][] = [
      [tip.x, tip.y],
      [0.14, 2.66]
    ]
    for (const [px, py] of pulleySpots) {
      geo.cyl(davit, 0.17, 0.17, 0.07, steel, px, py, 0, 18).rotation.x = Math.PI / 2
      for (const side of [-1, 1]) {
        geo.cyl(davit, 0.2, 0.2, 0.025, rust, px, py, side * 0.055, 18).rotation.x = Math.PI / 2
      }
      geo.cyl(davit, 0.05, 0.05, 0.18, iron, px, py, 0, 8).rotation.x = Math.PI / 2
    }
    // 吊臂上的五个锈点（注意原版先以随机 x 调一次 sphere，再覆盖最终位置）
    for (let i = 0; i < 5; i++) {
      const along = 0.4 * i + 0.3
      geo
        .sphere(davit, 0.06, rust, rng.range(0.3, 2.1), 0, 0, 8)
        .position.set(along, 2.65 + along * 0.49 + 0.06, 0.07)
    }
    // 可随风轻摆的吊钩组（动态组，由 onUpdate 驱动）
    const hook = geo.group(davit, tip.x + 0.17, tip.y, 0)
    hook.userData.dynamic = true
    geo.bar(hook, [0, 0, 0], [0, -2, 0], 0.022, iron, 6)
    geo.rbox(hook, 0.24, 0.34, 0.14, 0.05, paint(PAL.yellow, { gloss: 0.6 }), 0, -2.1, 0)
    geo.box(hook, 0.25, 0.06, 0.15, paint(PAL.black, { gloss: 0.4 }), 0, -2.1, 0)
    geo.cyl(hook, 0.035, 0.035, 0.18, steel, 0, -2.35, 0, 8)
    geo.torus(hook, 0.14, 0.035, iron, 0, -2.56, 0, 6, 20, Math.PI * 1.45).rotation.z =
      Math.PI * 0.9
    ctx.onUpdate((time) => {
      hook.rotation.z = Math.sin(time * 1.3) * 0.05
      hook.rotation.x = Math.sin(time * 0.9 + 1) * 0.04
    })
    ctx.addPerch(davit, 0, 3.42, 0, 'rail')
    // 从绞盘绕到吊杆再上到臂端的钢索
    const dx = winchSpot.x - davit.position.x
    const dz = winchSpot.z - davit.position.z
    geo.tube(
      davit,
      [
        [dx, 1.2, dz],
        [dx * 0.5, 1.6, dz * 0.55],
        [0.12, 2.5, 0.02]
      ],
      0.022,
      iron,
      20,
      5
    )
    geo.bar(davit, [0.14, 2.83, 0], [tip.x, tip.y + 0.17, 0], 0.02, iron, 5)
    // 后侧地面的四圈盘绳与绳头
    for (let i = 0; i < 4; i++) {
      geo.torus(
        davit,
        0.52 - i * 0.07,
        0.07,
        rope,
        -1.25,
        0.07 + i * 0.05,
        -1.35,
        6,
        32
      ).rotation.x = Math.PI / 2
    }
    geo.tube(
      davit,
      [
        [-0.75, 0.07, -1.35],
        [-0.5, 0.07, -0.85],
        [-0.9, 0.07, -0.45]
      ],
      0.065,
      rope,
      14,
      6
    )
  }

  // ═══ 四、成组浮标 ════════════════════════════════
  {
    const spot = L.PROPS.buoys
    const buoyRoot = geo.group(root, spot.x, quayY, spot.z)
    /** 浮标车削轮廓：[半径, 高度] */
    const profile = [
      [0, 0],
      [0.34, 0.02],
      [0.56, 0.18],
      [0.66, 0.48],
      [0.66, 0.78],
      [0.56, 1.06],
      [0.32, 1.26],
      [0.13, 1.33],
      [0, 1.34]
    ].map(([radius, height]) => new three.Vector2(radius, height))
    const lathe = registry.own(new three.LatheGeometry(profile, 24))
    /**
     * 浮标腰部编号环带的 Canvas 贴图材质（原版 _x 的 T）
     *
     * @param text 编号文字（重复三次）
     * @param background 环带底色
     * @param ink 文字色
     * @param seed 做旧种子
     */
    const stripeMaterial = (
      text: string,
      background: string,
      ink: string,
      seed: number
    ): MeshToonMaterial =>
      mats.textured(
        geo.canvasTexture(512, 80, (painter, width, height) => {
          painter.fillStyle = background
          painter.fillRect(0, 0, width, height)
          painter.fillStyle = ink
          painter.font = `bold 58px ${FONT}`
          painter.textAlign = 'center'
          painter.textBaseline = 'middle'
          for (let i = 0; i < 3; i++) {
            painter.fillText(text, ((i + 0.5) * width) / 3, height / 2 + 3)
          }
          propFx.weather(painter, width, height, seed, { rust: 16, speck: 380, fade: 0.14 })
        })
      )
    /**
     * 摆一只浮标（原版 _x 的 P）
     *
     * @param x 局部 x
     * @param y 局部 y
     * @param z 局部 z
     * @param scale 整体缩放
     * @param bodyColor 浮体漆色
     * @param text 环带编号
     * @param bandColor 环带底色
     * @param ink 环带文字色
     * @param yaw 偏航
     * @param tiltX 俯仰（默认 0）
     * @param roll 侧倾（默认 0）
     * @returns 浮标组
     */
    const addBuoy = (
      x: number,
      y: number,
      z: number,
      scale: number,
      bodyColor: string,
      text: string,
      bandColor: string,
      ink: string,
      yaw: number,
      tiltX = 0,
      roll = 0
    ): Group => {
      const unit = geo.group(buoyRoot, x, y, z, yaw)
      unit.rotation.set(tiltX, yaw, roll)
      unit.scale.setScalar(scale)
      geo.mesh(unit, lathe, paint(bodyColor, { gloss: 0.7 }))
      geo.mesh(
        unit,
        registry.own(new three.CylinderGeometry(0.672, 0.672, 0.3, 32, 1, true)),
        stripeMaterial(text, bandColor, ink, text.length + Math.round(scale * 10)),
        0,
        0.63,
        0
      )
      for (const ringY of [0.47, 0.79]) {
        geo.torus(unit, 0.672, 0.022, ironLight, 0, ringY, 0, 4, 32).rotation.x = Math.PI / 2
      }
      geo.cyl(unit, 0.14, 0.14, 0.14, iron, 0, 1.36, 0, 10)
      geo.torus(unit, 0.15, 0.04, rustDark, 0, 1.55, 0, 6, 18)
      // 六枚藤壶/锈斑
      for (let i = 0; i < 6; i++) {
        const angle = rng() * 6.28
        geo
          .sphere(
            unit,
            0.07,
            rust,
            Math.cos(angle) * 0.6,
            rng.range(0.14, 0.3),
            Math.sin(angle) * 0.6,
            8
          )
          .scale.set(0.5, rng.range(0.8, 1.5), 0.5)
      }
      return unit
    }
    addBuoy(-0.9, 0, -0.3, 1, '#e8684a', '\u6C50 07', '#f4f0e2', '#8b3a30', 0.4)
    addBuoy(0.7, 0, 0.3, 0.86, '#f6cf3a', '\u7B2C3', '#f4f0e2', '#2c4a63', -0.5)
    addBuoy(-0.1, 0.45, 1.55, 0.68, '#f2f1e8', '12', '#d9584a', '#fbf4e4', 1.2, 1.15, 0.3)
    // 带灯杆与橙色警示旗的青绿色浮标
    const greenBuoy = addBuoy(2.05, 0, -0.8, 0.62, '#3f9c96', '\u6C50 5', '#f4f0e2', '#1f5f66', 0.2)
    geo.bar(greenBuoy, [0, 1.35, 0], [0, 4.1, 0], 0.045, steel, 6)
    geo.sphere(greenBuoy, 0.14, paint(PAL.red, { gloss: 0.8, emissive: 0.2 }), 0, 4.15, 0, 10)
    geo.box(
      greenBuoy,
      0.56,
      0.36,
      0.02,
      paint(PAL.orange, { gloss: 0.2, side: three.DoubleSide }),
      0.3,
      3.6,
      0
    )
    // 串起浮标的米色粗缆（两段）
    geo.tube(
      buoyRoot,
      [
        [-0.9, 1.55, -0.3],
        [-0.3, 0.5, 0.45],
        [0.3, 0.06, 1],
        [0.7, 0.4, 1],
        [0.7, 1.34, 0.3]
      ],
      0.04,
      ropeTan,
      40,
      6
    )
    geo.tube(
      buoyRoot,
      [
        [0.7, 1.34, 0.3],
        [1.5, 0.05, 0.3],
        [2.3, 0.05, 0.9],
        [1.7, 0.05, 1.5],
        [1.2, 0.05, 1.1]
      ],
      0.04,
      ropeTan,
      40,
      6
    )
  }

  // ═══ 五、仓库外墙的渔具挂饰 ═══════════════════════
  {
    const wallX = L.WAREHOUSE.x1
    const wall = geo.group(root, wallX, quayY, -10)
    const pegs = [wood, paint('#c9ab6a', { gloss: 0.3 }), steel]
    const meshColors = [
      mats.sway('#3f8478', { amp: 0.04, speed: 1.6 }),
      mats.sway('#5b7d9a', { amp: 0.04, speed: 1.8 }),
      mats.sway('#b08a58', { amp: 0.035, speed: 1.4 })
    ]
    // ── 三根斜挂钩，各挂一张小风摆网 ────────────────
    const pegsSpec: [number, number, number][] = [
      [-0.5, 3.6, 0.85],
      [0.15, 3.1, 1],
      [0.85, 3.9, 0.75]
    ]
    pegsSpec.forEach(([pegZ, pegTop, pegBase], index) => {
      const top = new three.Vector3(0.22, pegTop, pegZ + 0.12)
      geo.bar(wall, [pegBase, 0.02, pegZ], [top.x, top.y, top.z], 0.045, pegs[index], 8)
      geo.cyl(wall, 0.065, 0.065, 0.16, iron, pegBase, 0.08, pegZ, 8)
      const hangRadius = 0.34
      const ring = geo.torus(
        wall,
        hangRadius,
        0.028,
        ironLight,
        top.x + 0.03,
        top.y + hangRadius,
        top.z,
        6,
        28
      )
      ring.rotation.y = Math.PI / 2
      // 绕挂钩垂下的一圈风摆网：参数 u 绕环，v 向下收拢
      const netPoint = (u: number, v: number, target: Vector3): Vector3 => {
        const angle = u * Math.PI * 2
        const radius = hangRadius * (1 - 0.72 * v * v)
        return target.set(
          top.x + 0.03 + v * 0.38 + Math.sin(angle) * 0.02,
          top.y + hangRadius + Math.sin(angle) * radius - v * v * 0.55,
          top.z + Math.cos(angle) * radius
        )
      }
      const net = geo.mesh(
        wall,
        buildWovenNet(three, netPoint, 13, 5, 0.011, (v) => v, 6, registry),
        meshColors[index]
      )
      net.userData.noMerge = true
    })
    // ── 玻璃浮球/漆桶挂件（顶部半圆提梁） ─────────────
    /**
     * 挂一只带提梁的罩形玻璃浮球（原版 _x 的 T）
     *
     * @param x 局部 x
     * @param z 局部 z
     * @param radius 球体/罩半径
     * @param color 罩体颜色
     * @param withGlass 是否带内发光玻璃球
     */
    const addGlassFloat = (
      x: number,
      z: number,
      radius: number,
      color: string,
      withGlass: boolean
    ): void => {
      const unit = geo.group(wall, x, 0, z)
      const shell = paint(color, { gloss: 0.6, side: three.DoubleSide })
      geo.cyl(unit, radius, radius * 0.78, radius * 1.7, shell, 0, radius * 0.85, 0, 20, true)
      geo.cyl(unit, radius * 0.78, radius * 0.78, 0.03, shell, 0, 0.015, 0, 20)
      geo.torus(unit, radius, 0.028, shell, 0, radius * 1.7, 0, 6, 24).rotation.x = Math.PI / 2
      geo.torus(unit, radius * 0.9, 0.012, ironLight, 0, radius * 0.85, 0, 4, 24).rotation.x =
        Math.PI / 2
      if (withGlass) {
        geo.cyl(
          unit,
          radius * 0.93,
          radius * 0.93,
          0.02,
          paint('#8fd8d4', { gloss: 1, emissive: 0.25 }),
          0,
          radius * 1.42,
          0,
          20
        )
      }
      const handle = geo.torus(unit, radius, 0.016, steel, 0, radius * 1.7, 0, 5, 24, Math.PI)
      handle.rotation.x = withGlass ? -0.9 : 0.75
    }
    addGlassFloat(1.35, -0.75, 0.34, PAL.blue, true)
    addGlassFloat(1.55, 0.05, 0.28, '#e8684a', false)
    addGlassFloat(1.2, 1.55, 0.31, '#aebbc0', true)
    // 靠墙木柄与网兜
    geo.bar(wall, [0.6, 0.12, 1.3], [0.05, 2.3, 1.45], 0.035, pegs[0], 6)
    geo.box(wall, 0.2, 0.12, 0.5, paint(PAL.blue, { gloss: 0.4 }), 0.6, 0.16, 1.3)
    for (let i = -4; i <= 4; i++) {
      geo.box(wall, 0.16, 0.09, 0.025, paint(PAL.cream), 0.6, 0.055, 1.3 + i * 0.05)
    }
    // 绿色盘绳与散开的绳头
    for (let i = 0; i < 3; i++) {
      geo.torus(
        wall,
        0.42 - i * 0.03,
        0.055,
        paint('#5fa463', { gloss: 0.6 }),
        0.75,
        0.06 + i * 0.085,
        2.45,
        6,
        30
      ).rotation.x = Math.PI / 2
    }
    geo.tube(
      wall,
      [
        [1.1, 0.06, 2.4],
        [1.4, 0.06, 2],
        [1.25, 0.06, 1.6],
        [1.2, 0.55, 1.55]
      ],
      0.05,
      paint('#5fa463', { gloss: 0.6 }),
      24,
      6
    )
  }
}
