/**
 * 港景自动售货机 — 原版 props 的 Mx 段
 *
 * 珊瑚红机身 + 白色灯箱背板 + 三排商品（瓶装饮料 / 罐装饮料 / 高罐能量饮料），
 * 价签条与发光按钮、玻璃雨痕面板、顶部「潮風ドリンク」波浪招牌、
 * 冷热饮双色标贴、空罐回收提示贴纸、机身流锈、棚顶铁皮与杂物、侧挂蓝色回收桶。
 * 顶部灯箱招牌、价签条、冷热饮标贴、空罐回收提示与回收桶标签均借用预加载 PNG 贴图
 * （做旧已烘入；纹理归页面 loader 所有，这里只借用不释放）。
 */
import type { Group, MeshToonMaterial } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborPropFx, HarborPropRegistry } from './propKit'

/**
 * 构建自动售货机（原版 Mx）
 *
 * @param ctx 港景构建上下文
 * @param root props 根 Group
 * @param propFx 贴花/做旧辅助
 * @param registry 资源归属登记器
 */
export function buildVendingMachine(
  ctx: HarborBuildContext,
  root: Group,
  propFx: HarborPropFx,
  registry: HarborPropRegistry
): void {
  const { THREE: three, geo, paint, mats, fx, L, PAL } = ctx
  const spot = L.VENDING
  const unit = geo.group(root, spot.x, L.QUAY_Y, spot.z, spot.ry)
  const rng = geo.rng(9)
  // ── 材质 ─────────────────────────────────────────
  const body = paint('#d9695c', { gloss: 0.65 })
  const bodyDark = paint('#b24f47', { gloss: 0.55 })
  const light = paint('#f4f2ea', { gloss: 0.5, emissive: 0.1 })
  const trim = paint('#c6d0d4', { gloss: 0.95 })
  const dark = paint('#2b3a42', { gloss: 0.3 })
  const rustA = paint(PAL.rust, { gloss: 0.25 })
  const rustB = paint(PAL.rustDark, { gloss: 0.2 })

  // ── 机壳 ─────────────────────────────────────────
  geo.box(unit, 1.6, 2.5, 0.66, body, 0, 1.33, -0.14)
  geo.box(unit, 0.08, 2.5, 0.27, body, -0.76, 1.33, 0.32)
  geo.box(unit, 0.38, 2.5, 0.27, body, 0.61, 1.33, 0.32)
  geo.box(unit, 1.14, 0.3, 0.27, body, -0.15, 2.43, 0.32)
  geo.box(unit, 1.14, 0.92, 0.27, body, -0.15, 0.54, 0.32)
  geo.rbox(unit, 1.66, 0.12, 0.98, 0.04, bodyDark, 0, 2.62, 0)
  geo.box(unit, 1.5, 0.1, 0.82, dark, 0, 0.05, 0)
  for (const footX of [-0.68, 0.68]) {
    geo.cyl(unit, 0.06, 0.07, 0.09, trim, footX, 0.045, 0.32, 8)
  }
  // 陈列窗暖白背光板
  const backlight = mats.unlit('#fdf6de')
  geo.mesh(
    unit,
    registry.own(new three.PlaneGeometry(1.14, 1.28)),
    backlight,
    -0.15,
    1.64,
    0.195
  ).castShadow = false

  // ── 商品配色与价签 ────────────────────────────────
  const productColors = [
    '#e0524a',
    '#3f8fd0',
    '#5fa463',
    '#f6cf3a',
    '#8a5a44',
    '#f09a4a',
    '#4fb8c0',
    '#f4f4ee',
    '#7c6fb0'
  ]
  const shelfYs = [1.06, 1.49, 1.92]
  const priceMaterial = mats.unlit(ctx.textures.vendingPriceStrip)

  // ── 三层货架与商品 ────────────────────────────────
  shelfYs.forEach((shelfY, rowIndex) => {
    geo.box(unit, 1.14, 0.035, 0.2, trim, -0.15, shelfY - 0.02, 0.3)
    geo.mesh(
      unit,
      registry.own(new three.PlaneGeometry(1.12, 0.085)),
      priceMaterial,
      -0.15,
      shelfY - 0.06,
      0.442
    ).castShadow = false
    geo.box(unit, 1.14, 0.1, 0.04, dark, -0.15, shelfY - 0.06, 0.41)
    for (let col = 0; col < 6; col++) {
      const px = -0.625 + col * 0.19
      const color = productColors[(col + rowIndex * 4) % productColors.length]
      const product: MeshToonMaterial = paint(color, { gloss: 0.8, emissive: 0.22 })
      if (rowIndex === 2) {
        // 顶层：细长罐/瓶（罐身、白色标签环、锥形瓶颈、瓶盖）
        geo.cyl(unit, 0.065, 0.065, 0.2, product, px, shelfY + 0.1, 0.31, 12)
        geo.cyl(unit, 0.067, 0.067, 0.07, light, px, shelfY + 0.1, 0.31, 12)
        geo.cyl(
          unit,
          0.028,
          0.063,
          0.07,
          paint('#d8f2f0', { gloss: 1, emissive: 0.3 }),
          px,
          shelfY + 0.235,
          0.31,
          12
        )
        geo.cyl(unit, 0.03, 0.03, 0.035, product, px, shelfY + 0.287, 0.31, 10)
      } else {
        // 中下层：短罐/瓶 + 白色标签带 + 两端金属箍 + 正面色标
        const canHeight = rowIndex ? 0.21 : 0.25
        geo.cyl(unit, 0.068, 0.068, canHeight, product, px, shelfY + canHeight / 2, 0.31, 12)
        geo.cyl(
          unit,
          0.069,
          0.069,
          canHeight * 0.25,
          light,
          px,
          shelfY + canHeight * 0.58,
          0.31,
          12
        )
        for (const band of [0.008, canHeight - 0.006]) {
          geo.cyl(unit, 0.062, 0.062, 0.018, trim, px, shelfY + band, 0.31, 12)
        }
        geo.sphere(
          unit,
          0.022,
          paint(productColors[(col + rowIndex + 3) % productColors.length], { emissive: 0.2 }),
          px,
          shelfY + canHeight * 0.58,
          0.378,
          8
        )
      }
      // 货架前沿的冷/热发光选购按钮
      geo.box(
        unit,
        0.09,
        0.035,
        0.02,
        paint(rowIndex === 0 && col < 3 ? '#ff7a5c' : '#66d4ff', {
          gloss: 0.8,
          emissive: 0.75
        }),
        px,
        shelfY - 0.115,
        0.462
      )
    }
    geo.box(unit, 1.14, 0.06, 0.02, dark, -0.15, shelfY - 0.115, 0.445)
  })

  // ── 陈列窗玻璃（带雨珠/斜雨痕的玻璃着色器，不参与反射） ──
  geo
    .mesh(
      unit,
      registry.own(new three.PlaneGeometry(1.14, 1.36)),
      mats.glass({ opacity: 0.08, streak: 0.45 }),
      -0.15,
      1.6,
      0.475
    )
    .layers.set(ctx.LAYER_NOREFLECT)
  // 窗框：左右竖框 + 上下横框
  for (const frameX of [-0.735, 0.435]) geo.box(unit, 0.05, 1.38, 0.05, trim, frameX, 1.6, 0.47)
  for (const frameY of [0.91, 2.29]) geo.box(unit, 1.22, 0.05, 0.05, trim, -0.15, frameY, 0.47)

  // ── 顶部「潮風ドリンク」灯箱招牌：借用预加载 PNG 贴图 ──
  geo.mesh(
    unit,
    registry.own(new three.PlaneGeometry(1.34, 0.26)),
    mats.unlit(ctx.textures.vendingHeader),
    -0.06,
    2.43,
    0.458
  ).castShadow = false

  // ── 投币/选货面板 ────────────────────────────────
  geo.box(unit, 0.28, 0.62, 0.03, trim, 0.61, 1.6, 0.462)
  geo.box(unit, 0.035, 0.11, 0.02, dark, 0.56, 1.8, 0.48)
  geo.box(unit, 0.19, 0.035, 0.02, dark, 0.61, 1.64, 0.48)
  geo.box(unit, 0.13, 0.07, 0.02, paint('#8ff0b0', { emissive: 0.85 }), 0.61, 1.5, 0.48)
  geo.cyl(unit, 0.05, 0.05, 0.05, trim, 0.66, 1.8, 0.49, 12).rotation.x = Math.PI / 2
  geo.box(unit, 0.14, 0.11, 0.05, dark, 0.61, 1.19, 0.462)

  // ── 冷/热饮双色标贴（上蓝「つめたい」/下橙「あったか」）：借用预加载 PNG ──
  propFx.decal(unit, 0.2, 0.4, ctx.textures.vendingTemperatureSign, 0.61, 2.2, 0.458, {
    emissive: 0.3
  })

  // ── 取货口挡板与翻板 ──────────────────────────────
  geo.box(unit, 0.86, 0.3, 0.04, dark, -0.2, 0.42, 0.458)
  geo.box(unit, 0.92, 0.04, 0.09, trim, -0.2, 0.58, 0.475)
  geo.box(unit, 0.92, 0.04, 0.09, trim, -0.2, 0.26, 0.475)
  geo.box(unit, 0.8, 0.14, 0.02, paint('#48606c', { gloss: 0.9 }), -0.2, 0.47, 0.485).rotation.x =
    -0.25

  // ── 空罐回收提示贴纸：借用预加载 PNG（做旧已烘入，默认 emissive） ──
  propFx.decal(unit, 0.78, 0.19, ctx.textures.vendingRecycleNotice, -0.2, 0.77, 0.458)

  // ── 机身两侧锈斑（16 处）与底沿锈点（8 处） ─────────
  for (let i = 0; i < 16; i++) {
    const side = i % 2 ? 1 : -1
    const spotY = rng() < 0.7 ? rng.range(0.1, 0.45) : rng.range(2.2, 2.55)
    geo
      .sphere(unit, 0.045, i % 3 ? rustA : rustB, side * 0.801, spotY, rng.range(-0.4, 0.4), 8)
      .scale.set(0.12, rng.range(0.6, 2.2), rng.range(0.6, 1.6))
  }
  for (let i = 0; i < 8; i++) {
    geo
      .sphere(unit, 0.035, rustB, rng.range(-0.74, 0.74), rng.range(0.1, 0.2), 0.455, 8)
      .scale.set(rng.range(1, 2.6), 1, 0.2)
  }

  // ── 倾斜的防雨棚顶：条板、卷边圆管与杂物 ────────────
  const canopy = geo.group(unit, 0, 2.98, 0.14)
  canopy.rotation.x = 0.2
  const panelA = paint('#8faab0', { gloss: 0.6 })
  const panelB = paint('#7c979e', { gloss: 0.55 })
  for (let i = 0; i < 15; i++) {
    const boardX = -0.98 + i * 0.14
    geo.box(canopy, 0.142, 0.035, 1.45, i % 2 ? panelA : panelB, boardX, 0, 0)
    geo.cyl(canopy, 0.042, 0.042, 1.45, i % 2 ? panelB : panelA, boardX, 0.012, 0, 8).rotation.x =
      Math.PI / 2
    if (rng() < 0.75) {
      geo.box(
        canopy,
        0.1,
        0.05,
        rng.range(0.1, 0.5),
        rng() < 0.5 ? rustA : rustB,
        boardX,
        0.022,
        0.72 - rng.range(0.05, 0.25)
      )
    }
    geo.box(canopy, 0.13, 0.04, 0.03, rustB, boardX, 0, 0.73)
  }
  for (let i = 0; i < 6; i++) {
    geo.box(
      canopy,
      rng.range(0.16, 0.4),
      0.02,
      rng.range(0.14, 0.4),
      i % 2 ? rustA : rustB,
      rng.range(-0.8, 0.8),
      0.052,
      rng.range(-0.55, 0.45),
      rng()
    )
  }
  // 两根棚架支撑扁钢
  for (const strutX of [-0.86, 0.86]) {
    geo.bar(unit, [strutX, 0, -0.45], [strutX, 3.08, -0.45], 0.04, rustB, 6)
    geo.bar(unit, [strutX, 2.45, -0.45], [strutX, 2.85, 0.55], 0.028, rustB, 6)
  }

  // ── 停栖点、滴水点与机身暖光 ──────────────────────
  ctx.addPerch(unit, -0.4, 3.04, 0, 'roof')
  ctx.addDrip(unit, -0.6, 2.81, 0.86, 2.2)
  ctx.addDrip(unit, 0.45, 2.81, 0.86, 3)
  registry.track(fx.glow(unit, -0.15, 1.6, 0.75, '#fff0b8', 2.3, 0.16).material)

  // ── 左侧蓝色回收桶（罐/瓶投放口） ────────────────────
  const bin = geo.group(unit, -1.3, 0, 0.05, 0.15)
  geo.cyl(bin, 0.34, 0.31, 0.95, paint('#4ea6c9', { gloss: 0.55 }), 0, 0.475, 0, 18)
  geo.sphere(bin, 0.345, paint('#e9f2f0', { gloss: 0.6 }), 0, 0.95, 0, 18).scale.y = 0.45
  for (const handleX of [-0.12, 0.12]) {
    geo.torus(bin, 0.075, 0.022, dark, handleX, 1.04, 0.22, 6, 16).rotation.x = -0.9
  }
  for (const bandY of [0.1, 0.85]) {
    geo.torus(bin, 0.335, 0.02, trim, 0, bandY, 0, 4, 28).rotation.x = Math.PI / 2
  }
  // 回收桶标签：借用预加载 PNG（默认 emissive）
  propFx.decal(bin, 0.36, 0.18, ctx.textures.vendingBinLabel, 0, 0.55, 0.337)
  // 滚落在地上的红色空罐
  geo
    .cyl(unit, 0.07, 0.07, 0.22, paint(PAL.red, { gloss: 0.9 }), -0.95, 0.072, 0.85, 12)
    .rotation.set(Math.PI / 2, 0, 0.8)
}
