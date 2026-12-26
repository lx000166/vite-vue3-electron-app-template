/**
 * 港景地形 — 基座铜质铭牌、系船柱、岸壁铁梯与挂环/落水管件（原版 Cw / Iw / Lw）
 *
 * - Cw：基座正面（z = +30.4）的深色底座线脚、黄铜边框、渐变铜色蚀刻铭牌「汐見漁港」
 * - Iw：沿 L.BOLLARDS 克隆预加载的 Sculta 系船柱 GLB（法兰盘、螺栓、柱身、柱帽、吊环），
 *       逐个注册海鸥停栖点；模板在页面 loading 阶段预加载完成，仍可参与首次静态合批
 * - Lw：五架岸边铁梯（弯管梯梁、踏棍、墙面固定脚、端盖），以及沿墙分布的系缆挂环、
 *       卸扣、橡胶垫片与落水管（部分带滴水点）
 */
import type { Group, Material, Mesh } from 'three'
import type { HarborTerrainScope } from './types'
import type { HarborWallFace } from '../data/layout'
import { getHarborBollardTemplate } from '../resources'

/**
 * 构建基座正面铜质铭牌（原版 Cw）
 *
 * @param scope 地形构建作用域
 */
export function addBaseNameplate(scope: HarborTerrainScope): void {
  const { ctx, root, owned } = scope
  const { THREE, geo, paint, mats, L, PAL } = ctx
  const half = L.BASE.half
  const bottom = L.BASE.bottom
  const basePaint = paint('#3b545f', { gloss: 0.35 })
  const brassPaint = paint(PAL.brass, { gloss: 0.9, emissive: 0.12 })

  // ── 深色底座线脚 + 黄铜细边（前后左右围一圈）+ 黄铜铭牌底板 ──────────
  geo.rbox(root, half * 2 + 0.8, 0.8, half * 2 + 0.8, 0.12, basePaint, 0, bottom - 0.4, 0)
  const rim = half + 0.4
  for (const side of [-1, 1]) {
    geo.box(root, rim * 2 - 0.3, 0.05, 0.03, brassPaint, 0, bottom - 0.09, side * rim)
    geo.box(root, 0.03, 0.05, rim * 2 - 0.3, brassPaint, side * rim, bottom - 0.09, 0)
  }
  geo.rbox(root, 9.4, 0.6, 0.12, 0.05, brassPaint, 0, bottom - 0.45, rim + 0.02)

  // ── 蚀刻铭牌：借用预加载的 PNG 贴图（铜色拉丝渐变 + 内框 + 港名与副标题） ──
  const planeGeometry = owned.geometry(new THREE.PlaneGeometry(9, 0.5))
  geo.mesh(
    root,
    planeGeometry,
    mats.textured(ctx.textures.baseNameplate, { emissive: 0.22, gloss: 0.5 }),
    0,
    bottom - 0.45,
    rim + 0.085
  )
  // 铭牌两端固定铆钉
  for (const x of [-4.55, 4.55]) geo.sphere(root, 0.07, brassPaint, x, bottom - 0.45, rim + 0.09, 8)
}

/**
 * 构建九座系船柱并注册海鸥停栖点（原版 Iw）
 *
 * @param scope 地形构建作用域
 */
export function addBollards(scope: HarborTerrainScope): void {
  const { ctx, root } = scope
  const { geo, paint, L, PAL } = ctx
  const darkIron = paint('#323b43', { gloss: 0.45 })
  const paleIron = paint(PAL.ironLight, { gloss: 0.45 })
  const rustPaint = paint('#8a5540', { gloss: 0.2 })
  const topY = L.BOLLARD_TOP
  /** GLB 材质名 → 原版共享 toon 漆（按名称显式映射，不读取 GLB 的 PBR 参数） */
  const materialMap: Record<string, Material> = {
    harbor_iron_dark: darkIron,
    harbor_iron_light: paleIron,
    harbor_rust: rustPaint
  }

  /**
   * 克隆一份 Sculta 系船柱模板并按材质名替换为共享 paint
   *
   * 模板由页面统一 loader 预加载，保证首帧前所有子网格都已入组、能被静态合批和小件规则扫描。
   * 共享几何保留；克隆仅替换材质引用并打开投影/接收阴影，不修改模板本身。
   *
   * @returns 可直接挂入柱位组的系船柱克隆
   */
  const instantiateBollard = (): Group => {
    const model = getHarborBollardTemplate().clone(true)
    model.traverse((object) => {
      const mesh = object as Mesh
      if (!mesh.isMesh) return
      const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
      const mappedMaterials = sourceMaterials.map((material) => {
        const replacement = materialMap[material.name]
        if (!replacement) throw new Error(`Unknown harbor bollard material: ${material.name}`)
        return replacement
      })
      mesh.material = Array.isArray(mesh.material) ? mappedMaterials : mappedMaterials[0]
      mesh.castShadow = true
      mesh.receiveShadow = true
    })
    return model
  }

  for (const bollard of L.BOLLARDS) {
    const group = geo.group(root, bollard.x, L.QUAY_Y, bollard.z)
    // 一份 Sculta GLB 模板在九个柱位复用；坐标/朝向与原版 addBollards 完全一致
    group.add(instantiateBollard())
    // 海鸥停栖点：注册在根组上的柱顶世界坐标
    ctx.addPerch(root, bollard.x, topY, bollard.z, 'bollard')
  }
}

/**
 * 构建岸边铁梯、墙面挂环组件与落水管（原版 Lw）
 *
 * 注：原版调用为 Lw(s, t, n)，第三参 n（岸壁段列表）在函数体内未使用，故此处不接收。
 *
 * @param scope 地形构建作用域
 */
export function addWallFittings(scope: HarborTerrainScope): void {
  const { ctx, root } = scope
  const { geo, paint, L, PAL } = ctx
  const rustPaint = paint('#a4603a', { gloss: 0.4, emissive: 0.05 })
  const darkRust = paint(PAL.rustDark, { gloss: 0.3, emissive: 0.05 })
  const ironPaint = paint(PAL.iron, { gloss: 0.5 })
  const rubberPad = paint('#b58a6c', { gloss: 0.15 })
  const pipeInner = paint('#24363c')

  /** 墙面朝向 → [x 方向, z 方向]；安装组绕 y 旋转 atan2(x, z) 使局部 +z 朝墙外 */
  const faceVectors: Record<HarborWallFace, [number, number]> = {
    '+x': [1, 0],
    '-x': [-1, 0],
    '+z': [0, 1],
    '-z': [0, -1]
  }
  /** 在墙面 (x,z) 处建立朝向 face 的安装组（局部 +z 指向墙外） */
  const mountAt = (x: number, z: number, face: HarborWallFace): Group => {
    const [dirX, dirZ] = faceVectors[face]
    return geo.group(root, x, 0, z, Math.atan2(dirX, dirZ))
  }

  // ── 五架岸边铁梯：两根弯管梯梁（从水下弯上码头并翻卷成扶手）──────────
  for (const ladder of L.LADDERS) {
    const mount = mountAt(ladder.x, ladder.z, ladder.face)
    const railBottom = -2.5
    for (const x of [-0.32, 0.32]) {
      geo.tube(
        mount,
        [
          [x, railBottom, 0.24],
          [x, 0, 0.24],
          [x, 1.95, 0.24],
          [x, 2.45, 0.2],
          [x, 2.68, 0],
          [x, 2.55, -0.28],
          [x, 2, -0.4]
        ],
        0.045,
        rustPaint,
        40,
        7
      )
      // 四个墙面固定脚（短横撑）
      for (const y of [1.5, 0.2, -1.2, -2.3]) {
        geo.bar(mount, [x, y, 0.24], [x, y, 0], 0.035, darkRust, 6)
      }
      // 梯梁顶部墙面法兰盖
      geo.cyl(mount, 0.09, 0.09, 0.03, darkRust, x, 2.015, -0.4, 10)
    }
    // 踏棍：从 y=1.82 每 0.34 一根直到水下，每三根中有一根用深锈色
    let index = 0
    for (let y = 1.82; y > railBottom + 0.1; y -= 0.34, index++) {
      geo.bar(
        mount,
        [-0.32, y, 0.24],
        [0.32, y, 0.24],
        0.032,
        index % 3 === 1 ? darkRust : rustPaint,
        6
      )
    }
  }

  // ── 第一组墙面件：橡胶垫 + 四颗铆钉 + 两只圆环 + 下垂挂带 ────────────
  const faces = {
    front: [-22, -6, 10, 24],
    left: [-15, 0, 18],
    right: [13, 24.5],
    back: [-21],
    innerX: [-14.8, -11.2, -5.2, -1.8, 2.6, 7.4],
    innerZ: [-6, -0.8, 12.6, 27]
  }
  /** [墙点 x, 墙点 z, 安装面, 高度偏移] */
  type WallMount = [number, number, HarborWallFace, number?]
  const hooks: WallMount[] = [
    ...faces.front.map((x): [number, number, HarborWallFace] => [x, 30, '+z']),
    ...faces.left.map((z): [number, number, HarborWallFace] => [-30, z, '-x']),
    ...faces.right.map((z): [number, number, HarborWallFace] => [30, z, '+x']),
    ...faces.back.map((x): [number, number, HarborWallFace] => [x, -30, '-z']),
    ...faces.innerX.map((z): [number, number, HarborWallFace] => [-12, z, '+x']),
    ...faces.innerZ.map((x): [number, number, HarborWallFace] => [x, 10, '-z']),
    [4.6, 7.2, '-z', -0.3]
  ]
  for (const [x, z, face, offset = 0] of hooks) {
    const mount = mountAt(x, z, face)
    geo.rbox(mount, 0.34, 0.34, 0.06, 0.02, darkRust, 0, 1.25 + offset, 0.09)
    for (const [boltX, boltY] of [
      [-0.11, -0.11],
      [0.11, -0.11],
      [-0.11, 0.11],
      [0.11, 0.11]
    ] as [number, number][]) {
      geo.sphere(mount, 0.03, ironPaint, boltX, 1.25 + offset + boltY, 0.125, 6)
    }
    geo.torus(mount, 0.07, 0.035, ironPaint, 0, 1.25 + offset, 0.13, 6, 12)
    geo.torus(mount, 0.2, 0.038, rustPaint, 0, 1.03 + offset, 0.17, 7, 22).rotation.x = -0.12
    geo.box(mount, 0.09, 0.5, 0.012, rubberPad, 0.02, 0.58 + offset, 0.082)
  }

  // ── 第二组墙面件：开口管套 + 深色内芯 + 铜环 + 两条下垂挂带；部分注册滴水点 ──
  /** [墙点 x, 墙点 z, 安装面, 高度] */
  const outlets: [number, number, HarborWallFace, number][] = [
    [-10, 30, '+z', 0.95],
    [13, 30, '+z', 1.05],
    [-12, -9.8, '+x', 1],
    [30, 21, '+x', 0.9],
    [-30, 8, '-x', 1],
    [22.8 - 17, 10, '-z', 1.2],
    [27.5, 10, '-z', 1]
  ]
  for (const [x, z, face, height] of outlets) {
    const mount = mountAt(x, z, face)
    // 开口圆筒横放（绕 x 轴转 90°），深色内芯同样横放
    geo.cyl(mount, 0.17, 0.17, 0.34, darkRust, 0, height, 0.08, 14, true).rotation.x = Math.PI / 2
    geo.cyl(mount, 0.12, 0.12, 0.02, pipeInner, 0, height, 0.13, 14).rotation.x = Math.PI / 2
    geo.torus(mount, 0.17, 0.03, rustPaint, 0, height, 0.25, 6, 18)
    geo.box(mount, 0.16, 0.55, 0.01, rubberPad, 0, height - 0.48, 0.084)
    geo.box(mount, 0.07, 0.4, 0.01, rubberPad, 0.02, height - 0.95, 0.086)
    // 原版仅朝 +x 与 -z 的管件带滴水
    if (face === '+x' || face === '-z') ctx.addDrip(mount, 0, height - 0.18, 0.27, 1.4)
  }
}
