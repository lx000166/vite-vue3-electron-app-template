/**
 * 港景灯柱与系泊高杆 — 原版 props 的 mx 段
 *
 * 四座码头灯柱（铸铁基座、绿色铜杆、爬梯、玻璃灯罩、六爪灯架、灯顶光晕与停栖/滴水点），
 * 以及两根带反光带的系泊高杆，和它们之间的悬垂缆绳与黄色浮标。
 */
import type { Group, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborPropRegistry } from './propKit'

/**
 * 构建灯柱与系泊高杆（原版 mx）
 *
 * @param ctx 港景构建上下文
 * @param root props 根 Group
 * @param registry 资源归属登记器
 */
export function buildHarborLamps(
  ctx: HarborBuildContext,
  root: Group,
  registry: HarborPropRegistry
): void {
  const { THREE: three, geo, paint, fx, L, PAL } = ctx
  const quayY = L.QUAY_Y
  const lampH = L.LAMP_H
  // ── 材质 ─────────────────────────────────────────
  const iron = paint(PAL.iron, { gloss: 0.6 })
  const ironLight = paint(PAL.ironLight, { gloss: 0.55 })
  const rust = paint(PAL.rust, { gloss: 0.25 })
  const rustDark = paint(PAL.rustDark, { gloss: 0.2 })
  const bulb = paint('#fff1c4', { gloss: 0.8, emissive: 0.85 })
  const brass = paint(PAL.brass, { gloss: 0.9, emissive: 0.1 })
  const verdigris = paint('#4f8f92', { gloss: 0.6 })
  const shadeInner = paint('#f3ead2', { gloss: 0.3, emissive: 0.45, side: three.BackSide })
  const ropeDark = paint('#33424a', { gloss: 0.2 })
  const rng = geo.rng(41)

  // ── 灯柱：逐座构建并返回灯顶世界坐标 ─────────────
  const lampTops: Vector3[] = L.LAMPS.map((lamp, lampIndex) => {
    const unit = geo.group(root, lamp.x, quayY, lamp.z)
    // 铸铁基座：底盘、锥形座、装饰环
    geo.cyl(unit, 0.42, 0.48, 0.16, iron, 0, 0.08, 0, 8)
    geo.cyl(unit, 0.27, 0.38, 0.42, iron, 0, 0.36, 0, 8)
    geo.torus(unit, 0.27, 0.045, ironLight, 0, 0.58, 0).rotation.x = Math.PI / 2
    geo.cyl(unit, 0.17, 0.23, 0.55, iron, 0, 0.84, 0, 12)
    geo.torus(unit, 0.17, 0.035, brass, 0, 1.12, 0).rotation.x = Math.PI / 2
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4
      geo.sphere(unit, 0.045, ironLight, Math.cos(angle) * 0.38, 0.19, Math.sin(angle) * 0.38, 8)
    }
    // 绿色铜杆 + 四根加强筋
    geo.cyl(unit, 0.085, 0.13, lampH - 1.4, iron, 0, 1.1 + (lampH - 1.4) / 2, 0, 12)
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2
      geo.bar(
        unit,
        [Math.cos(angle) * 0.13, 1.15, Math.sin(angle) * 0.13],
        [Math.cos(angle) * 0.09, lampH - 0.4, Math.sin(angle) * 0.09],
        0.018,
        ironLight,
        5
      )
    }
    geo.torus(unit, 0.11, 0.035, ironLight, 0, lampH * 0.55, 0).rotation.x = Math.PI / 2
    // 杆身锈蚀斑块（固定种子 rng 41 的消耗顺序与 lamp 序号相关）
    for (let i = 0; i < 7; i++) {
      const height = rng.range(1.2, lampH - 0.8)
      const radius = 0.132 - (height - 1.1) * 0.0085
      const angle = rng.range(-0.3, 2.6)
      const flake = geo.sphere(
        unit,
        0.05,
        i % 2 ? rust : rustDark,
        Math.cos(angle) * radius,
        height,
        Math.sin(angle) * radius,
        8
      )
      flake.scale.set(0.45, rng.range(1.2, 2.6), 0.8)
      flake.rotation.y = -angle
    }
    // 杆身铭牌
    geo.box(unit, 0.02, 0.34, 0.18, paint(PAL.cream, { gloss: 0.3 }), 0.125, 1.75, 0)
    geo.box(unit, 0.022, 0.06, 0.12, paint(PAL.navy), 0.127, 1.8, 0)
    // 灯头：玻璃球 + 六根灯笼罩筋
    const bulbY = lampH - 0.12
    geo.cyl(unit, 0.17, 0.1, 0.14, iron, 0, lampH - 0.42, 0, 12)
    geo.cyl(unit, 0.2, 0.17, 0.07, brass, 0, lampH - 0.33, 0, 16)
    geo.sphere(unit, 0.25, bulb, 0, bulbY, 0, 16).scale.y = 1.12
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2
      geo.tube(
        unit,
        [
          [Math.cos(angle) * 0.19, lampH - 0.33, Math.sin(angle) * 0.19],
          [Math.cos(angle) * 0.29, bulbY, Math.sin(angle) * 0.29],
          [Math.cos(angle) * 0.2, lampH + 0.17, Math.sin(angle) * 0.2]
        ],
        0.015,
        iron,
        10,
        5
      )
    }
    // 铜绿伞形灯帽、帽沿、顶饰与上下两道大环
    geo.cyl(unit, 0.16, 0.56, 0.24, verdigris, 0, lampH + 0.27, 0, 24, true)
    geo.cyl(unit, 0.155, 0.55, 0.235, shadeInner, 0, lampH + 0.265, 0, 24, true)
    geo.torus(unit, 0.56, 0.028, ironLight, 0, lampH + 0.15, 0, 6, 32).rotation.x = Math.PI / 2
    geo.cyl(unit, 0.1, 0.17, 0.09, iron, 0, lampH + 0.43, 0, 16)
    geo.sphere(unit, 0.075, brass, 0, lampH + 0.53, 0, 10)
    geo.torus(unit, 0.82, 0.06, iron, 0, bulbY - 0.05, 0, 8, 40).rotation.x = Math.PI / 2
    geo.torus(unit, 0.82, 0.018, brass, 0, bulbY + 0.02, 0, 6, 40).rotation.x = Math.PI / 2
    // 四组卷草纹支臂：上爪托住大环，下卷回到杆身
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + 0.4
      geo.tube(
        unit,
        [
          [Math.cos(angle) * 0.3, lampH + 0.34, Math.sin(angle) * 0.3],
          [Math.cos(angle) * 0.68, lampH + 0.22, Math.sin(angle) * 0.68],
          [Math.cos(angle) * 0.82, bulbY, Math.sin(angle) * 0.82]
        ],
        0.022,
        iron,
        12,
        5
      )
      geo.tube(
        unit,
        [
          [Math.cos(angle) * 0.82, bulbY - 0.07, Math.sin(angle) * 0.82],
          [Math.cos(angle) * 0.45, lampH - 0.72, Math.sin(angle) * 0.45],
          [Math.cos(angle) * 0.1, lampH - 0.62, Math.sin(angle) * 0.1]
        ],
        0.018,
        iron,
        12,
        5
      )
    }
    // 灯顶暖色光晕（材质由本次构建登记，随组件卸载释放）
    registry.track(fx.glow(unit, 0, bulbY, 0, '#ffd27a', 1.9, 0.3).material)
    ctx.addPerch(unit, 0, lampH + 0.6, 0, 'roof')
    ctx.addDrip(unit, 0.82, bulbY - 0.11, 0, 3.2 + lampIndex * 0.3)
    ctx.addDrip(unit, -0.41, bulbY - 0.11, 0.71, 4.1)
    return new three.Vector3(lamp.x, quayY + lampH + 0.02, lamp.z)
  })

  // ── 系泊高杆：返回按杆局部方向换算世界坐标的函数 ───
  const buildMast = (
    x: number,
    z: number,
    height: number,
    ry: number
  ): ((along: number, up: number) => Vector3) => {
    const base = geo.group(root, x, quayY, z, ry)
    const pole = paint('#b7bfbc', { gloss: 0.15 })
    geo.cyl(base, 0.13, 0.22, height, pole, 0, height / 2, 0, 12)
    geo.cyl(base, 0.3, 0.34, 0.14, paint(PAL.concreteDark), 0, 0.07, 0, 10)
    // 两道带反光钉的横担
    const bars: [number, number][] = [
      [height - 0.15, 1.7],
      [height - 0.75, 1.2]
    ]
    for (const [barY, barLen] of bars) {
      geo.box(base, barLen, 0.09, 0.11, iron, 0, barY, 0)
      for (const pin of [-1, -0.45, 0.45, 1]) {
        geo.cyl(
          base,
          0.04,
          0.055,
          0.14,
          paint('#e9efec', { gloss: 0.8 }),
          pin * (barLen / 2 - 0.08),
          barY + 0.11,
          0,
          8
        )
        geo.cyl(
          base,
          0.06,
          0.06,
          0.025,
          paint('#7fb6c0', { gloss: 0.8 }),
          pin * (barLen / 2 - 0.08),
          barY + 0.1,
          0,
          8
        )
      }
      geo.bar(base, [-barLen * 0.35, barY, 0.06], [0, barY - 0.45, 0.14], 0.02, iron, 5)
      geo.bar(base, [barLen * 0.35, barY, 0.06], [0, barY - 0.45, 0.14], 0.02, iron, 5)
    }
    // 侧面挂载的灰色浮筒/配电箱
    geo.cyl(base, 0.3, 0.3, 0.62, paint('#8fa3a8', { gloss: 0.5 }), 0, height - 1.7, 0.34, 14)
    geo.cyl(base, 0.33, 0.33, 0.06, iron, 0, height - 1.38, 0.34, 14)
    geo.torus(base, 0.19, 0.035, iron, 0, height - 1.9, 0, 6, 16).rotation.x = Math.PI / 2
    // 爬梯踏钉
    for (let rungY = 2.6, index = 0; rungY < height - 2.4; rungY += 0.45, index++) {
      geo.box(base, 0.22, 0.04, 0.04, iron, (index % 2 ? 1 : -1) * 0.22, rungY, 0)
    }
    // 底部黑黄警示环
    for (let i = 0; i < 5; i++) {
      geo.cyl(
        base,
        0.232 - i * 0.0025,
        0.232 - i * 0.0025,
        0.14,
        paint(i % 2 ? PAL.black : PAL.yellow, { gloss: 0.3 }),
        0,
        0.7 + i * 0.14,
        0,
        12
      )
    }
    ctx.addPerch(base, 0.75, height - 0.03, 0, 'rail')
    return (along: number, up: number) =>
      new three.Vector3(x + Math.cos(ry) * along, quayY + height + up, z - Math.sin(ry) * along)
  }

  /** 系泊高杆的世界坐标换算（每根杆各自闭包） */
  type MastAnchor = (along: number, up: number) => Vector3
  const leftMast: MastAnchor = buildMast(-29.1, 8.4, 9.6, Math.PI / 2 - 0.35)
  const rightMast: MastAnchor = buildMast(29, 21, 8.6, 1.2)

  /** 两点间悬垂缆绳（原版 _，默认半径 0.015） */
  const cable = (from: Vector3, to: Vector3, sag: number, radius = 0.015): void => {
    geo.tube(root, geo.sagPoints(from, to, sag, 14), radius, ropeDark, 36, 4)
  }
  const [lamp0, lamp1, lamp2, lamp3] = lampTops
  // ── 左杆到灯柱 0/1 ────────────────────────────────
  cable(leftMast(-0.75, 0), lamp0, 0.9)
  cable(leftMast(0.75, 0), lamp1, 0.55)
  cable(leftMast(0.35, -0.6), lamp2, 1)
  cable(leftMast(-0.35, -0.6), lamp1.clone().setY(lamp1.y - 0.95), 0.75, 0.018)
  // ── 灯柱串接 ──────────────────────────────────────
  cable(lamp1, lamp2, 0.6)
  cable(lamp2, lamp3, 1.15)
  cable(lamp2.clone().setY(lamp2.y - 0.95), lamp3.clone().setY(lamp3.y - 0.95), 1.3, 0.018)
  // ── 灯柱 3 到右杆 ────────────────────────────────
  cable(lamp3, rightMast(0.75, 0), 0.7)
  cable(lamp3.clone().setY(lamp3.y - 0.95), rightMast(-0.55, -0.6), 0.85, 0.018)
  // 灯柱 1→2、2→3 的缆绳中段套一截黄色警示浮标
  const markedSpans: [Vector3, Vector3, number][] = [
    [lamp1, lamp2, 0.6],
    [lamp2, lamp3, 1.15]
  ]
  for (const [from, to, sag] of markedSpans) {
    const points = geo.sagPoints(from, to, sag, 14)
    geo.bar(root, points[5], points[6], 0.055, paint(PAL.yellow, { gloss: 0.4 }), 6)
  }
}
