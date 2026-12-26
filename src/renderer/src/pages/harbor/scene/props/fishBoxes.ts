/**
 * 港景物产 — 原版 props 的 xx 段：两组水产鱼箱、泡沫保温箱、木托盘与塑料周转箱
 *
 * 全部细节逐项移植：白色泡沫箱（箱体、盒盖、卡扣、铆钉、贴纸、碎冰、鱼获、把手）、
 * 带绳索/浮球的塑料箱、木托盘、三张 Canvas 绘制并做旧的标签贴纸。
 * 随机数统一来自 rng(77)，每次调用的消耗顺序与原版一致。
 */
import type { Group, Material, Object3D } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { FONT, type HarborPropFx, type HarborPropRegistry } from './propKit'

/** 泡沫箱内盛放物：碎冰 / 冰鲜鱼 / 空箱 */
type FishBoxDisplay = 'fish' | 'ice' | null | undefined

/** 塑料箱内盛放物：盘绳 / 浮球 / 空箱 */
type CrateFilling = 'rope' | 'floats' | null | undefined

/**
 * 构建水产鱼箱与堆叠箱具（原版 xx）
 *
 * @param ctx 港景构建上下文
 * @param root props 根 Group
 * @param propFx 贴花/做旧辅助
 * @param registry 资源归属登记器
 */
export function buildFishBoxes(
  ctx: HarborBuildContext,
  root: Group,
  propFx: HarborPropFx,
  registry: HarborPropRegistry
): void {
  const { THREE: three, geo, paint, mats, L, PAL } = ctx
  const quayY = L.QUAY_Y
  const rng = geo.rng(77)
  // ── 材质 ─────────────────────────────────────────
  const foamTones = [
    paint('#f1f6f3', { gloss: 0.6 }),
    paint('#e4eeec', { gloss: 0.65 }),
    paint('#f4f3e9', { gloss: 0.55 })
  ]
  const seam = paint('#c3d3d3', { gloss: 0.5 })
  const handle = paint('#4b6670')
  const crateTones = [
    paint(PAL.blueCrate, { gloss: 0.55 }),
    paint('#3576b4', { gloss: 0.55 }),
    paint('#4ea6c9', { gloss: 0.55 })
  ]
  const iceMat = paint('#e2f7fb', { gloss: 0.9, emissive: 0.22 })
  const fishBlue = paint('#8eabbd', { gloss: 0.95 })
  const fishSalmon = paint('#e98d6a', { gloss: 0.8 })
  const fishEye = paint('#1f2d33', { gloss: 1 })
  const wood = paint(PAL.wood, { gloss: 0.2 })
  const woodDark = paint(PAL.woodDark, { gloss: 0.2 })
  /** 碎冰：共用的二十面体（自建几何，卸载时释放） */
  const iceChunk = registry.own(new three.IcosahedronGeometry(1, 0))
  /** 鱼尾：共用的三棱锥（自建几何，卸载时释放） */
  const fishTail = registry.own(new three.ConeGeometry(0.09, 0.15, 3))

  // ── 三张标签贴纸：CanvasTexture → 做旧 toon 材质 ───
  const labels = [
    '\u6C50\u898B\u6F01\u5354\u300012',
    '\u3057\u304A\u307F\u6C34\u7523\u300007',
    '\u6C50\u898B\u6E2F\u3000\u9BAE\u9B5A'
  ].map((text, index) =>
    mats.textured(
      geo.canvasTexture(256, 64, (painter, width, height) => {
        painter.fillStyle = '#eef3ee'
        painter.fillRect(0, 0, width, height)
        painter.fillStyle = ['#2f6f98', '#c4544a', '#2c4a63'][index]
        painter.font = `bold 34px ${FONT}`
        painter.textAlign = 'center'
        painter.textBaseline = 'middle'
        painter.fillText(text, width / 2, height / 2 + 2)
        propFx.weather(painter, width, height, 5 + index, { rust: 3, speck: 120, fade: 0.14 })
      })
    )
  )

  /**
   * 摆一条冰鲜鱼（原版 xx 的 _）
   *
   * @param parent 父节点
   * @param x 局部 x
   * @param y 局部 y
   * @param z 局部 z
   * @param ry 偏航
   * @param material 鱼身材质（银蓝或三文鱼橙）
   */
  function addDisplayedFish(
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    ry: number,
    material: Material
  ): void {
    const fish = geo.group(parent, x, y, z, ry)
    geo.sphere(fish, 1, material, 0, 0, 0, 12).scale.set(0.3, 0.075, 0.11)
    geo.sphere(fish, 1, foamTones[0], 0.02, -0.018, 0, 10).scale.set(0.25, 0.062, 0.095)
    const tail = geo.mesh(fish, fishTail, material, -0.34, 0, 0)
    tail.rotation.z = -Math.PI / 2
    tail.scale.z = 1
    tail.scale.x = 0.3
    geo.sphere(fish, 0.022, fishEye, 0.19, 0.058, 0.04, 8)
  }

  /**
   * 摆一只白色泡沫水产箱（原版 xx 的 R）
   *
   * @param parent 父节点
   * @param x 局部 x
   * @param y 局部 y
   * @param z 局部 z
   * @param ry 偏航
   * @param display 冰鲜展示方式（null 为空箱）
   * @param sticker 贴纸索引（undefined 为不贴）
   * @returns 箱组
   */
  function addFishBox(
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    ry: number,
    display: FishBoxDisplay,
    sticker: number | undefined
  ): Group {
    const box = geo.group(parent, x, y, z, ry)
    const W = 1.18
    const H = 0.44
    const D = 0.78
    const T = 0.065
    const foam = rng.pick(foamTones)
    // 箱底与四壁
    geo.box(box, W - 0.04, T, D - 0.04, foam, 0, T / 2 + 0.01, 0)
    for (const side of [-1, 1]) {
      geo.box(box, W, H, T, foam, 0, H / 2, side * (D / 2 - T / 2))
      geo.box(box, T, H, D - 2 * T, foam, side * (W / 2 - T / 2), H / 2, 0)
      // 箱口翻边与把手槽
      geo.rbox(box, W + 0.07, 0.06, 0.085, 0.02, foam, 0, H - 0.02, side * (D / 2 - 0.025))
      geo.rbox(box, 0.085, 0.06, D, 0.02, foam, side * (W / 2 - 0.025), H - 0.02, 0)
      geo.box(box, 0.012, 0.075, 0.28, handle, side * (W / 2 + 0.003), H * 0.68, 0)
      // 箱壁横竖加强筋
      geo.box(box, W - 0.1, 0.035, 0.02, seam, 0, H * 0.16, side * (D / 2 + 0.006))
      for (const rib of [-0.46, -0.34, 0.34, 0.46]) {
        geo.box(box, 0.035, H * 0.5, 0.02, seam, rib, H * 0.48, side * (D / 2 + 0.006))
      }
    }
    // 贴纸：不论是否展示内容，只要传入索引就贴
    if (sticker !== undefined) {
      propFx.decal(box, 0.56, 0.16, labels[sticker], 0, H * 0.52, D / 2 + 0.004)
    }
    if (display) {
      // 冰面 + 40 块碎冰
      geo.box(box, W - 0.14, 0.04, D - 0.14, iceMat, 0, H - 0.16, 0)
      for (let i = 0; i < 40; i++) {
        const chunk = geo.mesh(
          box,
          iceChunk,
          iceMat,
          rng.range(-0.48, 0.48),
          H - 0.12 + rng.range(0, 0.05),
          rng.range(-0.28, 0.28)
        )
        chunk.scale.setScalar(rng.range(0.045, 0.085))
        chunk.rotation.set(rng() * 3, rng() * 3, rng() * 3)
      }
      if (display === 'fish') {
        for (let k = 0; k < 6; k++) {
          addDisplayedFish(
            box,
            rng.range(-0.18, 0.2),
            H - 0.03 + k * 0.006,
            -0.25 + k * 0.1,
            rng.range(-0.35, 0.35) + (k % 2 ? Math.PI : 0),
            k === 4 ? fishSalmon : fishBlue
          )
        }
      }
    }
    return box
  }

  /**
   * 摆一只条纹塑料周转箱（原版 xx 的 T）
   *
   * @param parent 父节点
   * @param x 局部 x
   * @param y 局部 y
   * @param z 局部 z
   * @param ry 偏航
   * @param filling 箱内盛放物（null/undefined 为空箱）
   */
  function addCrate(
    parent: Object3D,
    x: number,
    y: number,
    z: number,
    ry: number,
    filling?: CrateFilling
  ): void {
    const crate = geo.group(parent, x, y, z, ry)
    const W = 1.12
    const H = 0.56
    const D = 0.76
    const plastic = rng.pick(crateTones)
    // 箱底、四角圆立柱与口沿
    geo.box(crate, W - 0.06, 0.05, D - 0.06, plastic, 0, 0.035, 0)
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        geo.rbox(
          crate,
          0.1,
          H,
          0.1,
          0.025,
          plastic,
          sx * (W / 2 - 0.05),
          H / 2,
          sz * (D / 2 - 0.05)
        )
      }
    }
    for (const side of [-1, 1]) {
      // 三道横筋（前后与左右）
      const rails: [number, number][] = [
        [0.05, 0.1],
        [H * 0.55, 0.045],
        [H - 0.045, 0.09]
      ]
      for (const [railY, railH] of rails) {
        geo.box(crate, W - 0.16, railH, 0.045, plastic, 0, railY, side * (D / 2 - 0.03))
        geo.box(crate, 0.045, railH, D - 0.16, plastic, side * (W / 2 - 0.03), railY, 0)
      }
      // 大面积竖筋
      for (let i = -3; i <= 3; i++) {
        geo.box(crate, 0.04, H - 0.08, 0.035, plastic, i * 0.135, H / 2, side * (D / 2 - 0.035))
      }
      for (let i = -2; i <= 2; i++) {
        geo.box(crate, 0.035, H - 0.08, 0.04, plastic, side * (W / 2 - 0.035), H / 2, i * 0.12)
      }
      // 侧面把手孔
      geo.box(crate, 0.02, 0.07, 0.24, handle, side * (W / 2 - 0.004), H - 0.045, 0)
    }
    if (filling === 'rope') {
      const ropColors = [paint(PAL.rope, { gloss: 0.2 }), paint(PAL.ropeTan, { gloss: 0.2 })]
      for (let i = 0; i < 5; i++) {
        const coil = geo.torus(
          crate,
          rng.range(0.16, 0.27),
          0.045,
          ropColors[i % 4 === 3 ? 1 : 0],
          rng.range(-0.1, 0.1),
          0.14 + i * 0.085,
          rng.range(-0.05, 0.05),
          6,
          24
        )
        coil.rotation.set(Math.PI / 2 + rng.range(-0.14, 0.14), rng.range(-0.14, 0.14), 0)
      }
      geo.tube(
        crate,
        [
          [0.25, 0.46, 0],
          [0.5, 0.62, 0.2],
          [0.62, 0.4, 0.34],
          [0.66, 0.1, 0.38]
        ],
        0.045,
        ropColors[0],
        16,
        6
      )
    }
    if (filling === 'floats') {
      for (let i = 0; i < 8; i++) {
        geo.sphere(
          crate,
          0.15,
          paint(rng.pick(['#f0903f', '#f6cf3a', '#f6f1e4']), { gloss: 0.8 }),
          -0.33 + (i % 4) * 0.22,
          0.44 + rng.range(-0.02, 0.08),
          i < 4 ? -0.16 : 0.16,
          12
        )
      }
    }
  }

  /**
   * 木托盘（原版 xx 的 P）：工位垫板 + 三条垫梁与挡块
   *
   * 原版 P(B, A, C, U) 固定放在码头面高度 QUAY_Y：A 为局部 x、C 为局部 z、U 为偏航。
   *
   * @param parent 父节点
   * @param x 局部 x
   * @param z 局部 z
   * @param ry 偏航（默认 0）
   * @returns 托盘组
   */
  function buildPallet(parent: Object3D, x: number, z: number, ry = 0): Group {
    const pallet = geo.group(parent, x, quayY, z, ry)
    for (let i = -3; i <= 3; i++) {
      geo.box(pallet, 0.3, 0.05, 1.25, i % 2 ? wood : woodDark, i * 0.4, 0.165, 0)
    }
    for (const row of [-1, 0, 1]) {
      geo.box(pallet, 2.7, 0.04, 0.16, woodDark, 0, 0.02, row * 0.54)
      for (const block of [-1.2, 0, 1.2]) {
        geo.box(pallet, 0.24, 0.1, 0.16, wood, block, 0.09, row * 0.54)
      }
    }
    return pallet
  }

  // ── A 区：鱼市主摊（六只白箱 + 冰鲜鱼箱，叠放展示） ──
  {
    const spot = L.PROPS.fishBoxesA
    const lot = geo.group(root, spot.x, 0, spot.z, Math.PI / 2 - 0.06)
    buildPallet(lot, 0, 0, 0)
    const baseY = quayY + 0.19
    for (let column = 0; column < 2; column++) {
      for (let row = 0; row < 4 - column; row++) {
        addFishBox(
          lot,
          -0.65 + column * 1.3 + rng.range(-0.04, 0.04),
          baseY + row * 0.45,
          rng.range(-0.04, 0.04),
          rng.range(-0.06, 0.06),
          row === 3 - column ? (column ? 'fish' : 'ice') : null,
          (row + column) % 3
        )
      }
    }
    addCrate(lot, 1.95, quayY, 0.1, 0.12)
    addCrate(lot, 1.92, quayY + 0.57, 0.08, -0.08, 'rope')
    addFishBox(lot, -0.2, quayY, 1.25, 0.25, 'fish', 0)
    addCrate(lot, -1.9, quayY, -0.05, -0.1, 'floats')
  }

  // ── B 区：近仓库的泡沫箱/周转箱混堆 ──────────────────
  {
    const spot = L.PROPS.fishBoxesB
    const lot = geo.group(root, spot.x, 0, spot.z, 0.35)
    buildPallet(lot, -0.1, -0.1, 0)
    const baseY = quayY + 0.19
    // 三只装浮球的塑料箱
    for (let i = 0; i < 3; i++) {
      addCrate(
        lot,
        -0.72 + rng.range(-0.04, 0.04),
        baseY + i * 0.57,
        rng.range(-0.05, 0.05),
        rng.range(-0.08, 0.08),
        i === 2 ? 'floats' : null
      )
    }
    // 其上叠两只装盘绳的塑料箱
    for (let i = 0; i < 2; i++) {
      addCrate(lot, 0.55, baseY + i * 0.57, -0.08, rng.range(-0.07, 0.07), i === 1 ? 'rope' : null)
    }
    addFishBox(lot, 0.55, baseY + 1.14, -0.08, 0.14, 'ice', 1)
    addFishBox(lot, 1.95, quayY, 0.45, -0.3, null, 2)
    addFishBox(lot, 1.93, quayY + 0.45, 0.43, -0.18, 'fish', 0)
    addCrate(lot, 0, quayY, 1.25, -0.2, 'rope')
    const sideways = addFishBox(lot, -1.75, quayY + 0.02, 0.55, Math.PI / 2 + 0.1, null, 1)
    sideways.rotation.z = 0.04
  }
}
