/**
 * 港景山坡与岸线构建 — 原版 landscape 前半段 Jg + 后半段 jg（含原版灯塔）的移植
 *
 * 构建顺序严格对应原版：
 * Jg：四层台地与挡土墙/压顶石/墙顶草 → 四段石阶与栏绳 → 台地边缘踏石 → 四栋民家
 * → 山顶红架、石灯笼与陶罐 → 津波避难路告示牌 → 树木/灌木/花丛/墙顶与岸边杂草/苔藓
 * → 风摆三角形网格 → 山顶暖光光晕；
 * jg：内侧防波堤石砌与设备 → 原版灯塔（塔基/条纹塔身/铭牌/舷窗/平台/灯室/光晕/光束/开灯更新）
 * → 外海远堤、航标、四脚消波块 → 潮痕顶点色合并网格与风摆海藻网格。
 *
 * Jg 主序列随机数为独立的 `ctx.geo.rng(91)`，四栋民家各自使用 `ctx.geo.rng(seed * 131)`；
 * jg 使用独立的 `ctx.geo.rng(207)`。民家屋顶与停栖/滴水、堤顶栏杆、消波块等全部 FX 挂点
 * 均接入 `ctx.addPerch / ctx.addDrip / ctx.fx.glow`，实参随机数保持原位抽取。
 */
import {
  BufferGeometry,
  Color,
  OctahedronGeometry,
  PlaneGeometry,
  Shape,
  Vector3,
  type Group,
  type Material,
  type Texture
} from 'three'
import { HARBOR_PALETTE } from '../data/palette'
import type { HarborBuildContext } from '../core/buildContext'
import {
  HARBOR_HOUSES,
  HARBOR_LANDSCAPE_LEVELS,
  HARBOR_RAILING_LINES,
  HARBOR_STAIRS,
  HARBOR_TERRACE_POLYGONS,
  type HarborLandscapeHouse,
  type HarborLandscapePoint
} from './landscapeData'
import {
  createFoliageClusterGeometry,
  createSwayTriangleBuilder,
  createTerraceStoneGeometry,
  distanceToPolyline,
  isPointInPolygon,
  type HarborVec3
} from './landscapeHelpers'
import { buildShoreDetails } from './shoreDetails'

/** 构建山坡所需的贴图（由页面统一 PNG loader 预加载并设置 sRGB / anisotropy） */
export interface HarborLandscapeTextures {
  /** 原版「津波避難路」告示牌贴图，本阶段用于唯一一块牌面 */
  evacuationSign: Texture
}

/** 一次山坡/岸线构建所拥有的非共享资源 */
interface LandscapeExtras {
  /** 直接 new / 合并 / 辅助函数生成、需在卸载时释放的几何 */
  geometries: Set<BufferGeometry>
  /** 直接 new、未交给共享材质库持有的专用材质（如潮痕顶点色材质） */
  materials: Set<Material>
}

/**
 * 本模块创建的“非 kit 资源”归属表。
 *
 * ctx.geo.dispose() 只释放 kit 自己缓存/挤出的几何；hu/Gd 块石与叶团、uu 风摆网格、
 * Octahedron 花瓣、Plane 招牌面、岸线合并几何、消波块及潮痕专用材质由本模块直接创建，
 * 因此按根 Group 登记，由 disposeHarborLandscape 在卸载时释放。WeakMap 不阻止根组被回收。
 */
const landscapeExtras = new WeakMap<Group, LandscapeExtras>()

// ── 5.1 减微小几何：植被风摆叶片/草叶减量参数（数值均为实际写入量） ──
/** 每丛草叶实际写入片数（原版 6 片，减量后保留 5 片） */
const GRASS_CLUMP_BLADES = 5
/** 每簇墙顶草实际写入片数（原版 7 片，减量后保留 5 片） */
const RIDGE_TUFT_BLADES = 5
/** 树冠风摆小叶写入比例（原版按 count 全写，现按约 65% 写入） */
const FOLIAGE_LICK_RATIO = 0.65
/** 树冠风摆小叶写入数量下限，避免小树冠收缩后过稀 */
const MIN_FOLIAGE_LICKS = 4

/**
 * 释放一次山坡/岸线构建所创建的专用几何与非共享材质
 *
 * 不释放共享几何工具 ctx.geo 与共享材质库内的材质。组件卸载时调用本函数；
 * 共享几何工具与共享材质由 HarborRuntime 统一释放。
 * 重复调用无副作用。
 *
 * @param root buildHarborLandscape 返回的根组
 */
export function disposeHarborLandscape(root: Group): void {
  const extras = landscapeExtras.get(root)
  if (!extras) return
  for (const geometry of extras.geometries) geometry.dispose()
  for (const material of extras.materials) material.dispose()
  extras.geometries.clear()
  extras.materials.clear()
  landscapeExtras.delete(root)
}

/**
 * 构建完整山坡与岸线景观根组（原版 Jg 后接完整 jg，含原版灯塔）
 *
 * 不会把根组添加到 scene；由调用方通过 primitive 挂载。返回根组 `name = 'landscape'`。
 * `userData.batchRoot = true` 由 HarborRuntime 静态合批消费。
 * 构建抛错时会释放已登记专用几何与非共享材质并原样抛出，kit 自有几何仍由调用方统一 dispose。
 *
 * @param ctx 运行时共享构建上下文（材质库、几何工具、布局/配色、FX、停栖/滴水注册）
 * @param textures 统一 loader 预加载完成的告示牌贴图
 * @returns 名为 landscape 的根 Group
 */
export function buildHarborLandscape(
  ctx: HarborBuildContext,
  textures: HarborLandscapeTextures
): Group {
  const materials = ctx.mats
  const kit = ctx.geo
  const root = kit.group(null)
  root.name = 'landscape'
  // 标记为静态合批根组：HarborRuntime 会在挂载完成后合并静态 painted 网格
  root.userData.batchRoot = true
  const extras: LandscapeExtras = {
    geometries: new Set<BufferGeometry>(),
    materials: new Set<Material>()
  }
  landscapeExtras.set(root, extras)

  /** 登记由本模块直接创建、需随根组释放的几何 */
  function own<T extends BufferGeometry>(geometry: T): T {
    extras.geometries.add(geometry)
    return geometry
  }

  /** 登记由本模块直接创建、需随根组释放的非共享材质 */
  function ownMaterial<T extends Material>(material: T): T {
    extras.materials.add(material)
    return material
  }

  try {
    // ── 随机源、材质速记与共享专用几何 ──────────────
    /** 主序列种子随机（山体、石阶、踏石、招牌污渍占位、全部植被） */
    const rng = kit.rng(91)
    /** 风摆三角形累计器（uu）：草叶、墙顶草、阳台帘子与叶团表面 */
    const swayTriangles = createSwayTriangleBuilder()
    /** 挡土墙块石基础几何（hu），所有石块共用同一实例 */
    const terraceStoneGeometry = own(createTerraceStoneGeometry())
    /** 原版 h：带高光/自发光强度的共享 toon 材质（默认 gloss 0.15、emissive 0） */
    const tint = (
      color: string,
      gloss = 0.15,
      emissive = 0
    ): ReturnType<HarborBuildContext['paint']> => materials.paint(color, { gloss, emissive })

    /** 挡土墙常规石块配色（原版 u） */
    const stoneColors = ['#a7b0aa', '#b6bcb2', '#959f9c', '#c3c6ba', '#8d9a8f']
    /** 各层台地顶部的草皮色（由山脚到山顶） */
    const terraceTurfColors = ['#8fbd74', '#97c479', '#89b872', '#9cc87c']

    /**
     * 植被数量减量判定：每 4 株只写入前 3 株（约减 25%）
     *
     * 仅决定是否写入网格，不改变随机数抽取顺序与拒绝采样的占位记录，
     * 因此后续植被布局与随机流保持原版一致。
     *
     * @param ordinal 已成功采样的株序号（从 0 起）
     * @returns 是否写入该株
     */
    function emitPlant(ordinal: number): boolean {
      return ordinal % 4 !== 3
    }

    /**
     * 贴地苔藓/细草减量判定：每 10 片只写入前 7 片（约减 30%）
     *
     * 仅决定是否写入三角形，随机数仍按原版逐片抽取。
     *
     * @param blade 叶片序号（从 0 起）
     * @returns 是否写入该片
     */
    function emitMoss(blade: number): boolean {
      return blade % 10 < 7
    }

    // ── 四层台地：深色崖壁 + 草皮顶层（原版 14–87 行） ──
    /**
     * 把台地多边形挤出为水平地层（原版 f）
     *
     * Shape 的 y 取 -z，挤出后绕 X 轴 -90° 使体积从 y=fromY 升至 toY。
     */
    function addTerraceLayer(
      polygon: readonly HarborLandscapePoint[],
      fromY: number,
      toY: number,
      material: ReturnType<typeof tint>
    ): void {
      const shape = new Shape()
      polygon.forEach(([x, z], index) => {
        if (index) shape.lineTo(x, -z)
        else shape.moveTo(x, -z)
      })
      const geometry = kit.extrude(shape, toY - fromY)
      geometry.rotateX(-Math.PI / 2)
      kit.mesh(root, geometry, material, 0, fromY, 0)
    }

    /** 墙顶草簇序号（用于每 4 簇减 1 簇的确定性减量） */
    let ridgeTuftOrdinal = 0

    /**
     * 在墙顶长出一簇风摆草叶（原版 m）
     *
     * 减量：每簇由原版 7 片减为 5 片，且每 4 簇只写入 3 簇；仍按原版 7 片逐片抽取随机数，
     * 被减掉的草簇也完整消耗随机数，因此后续墙体与植被布局不变。
     *
     * @param x 草簇中心 x
     * @param baseY 墙顶高度
     * @param z 草簇中心 z
     * @param leanX 草叶 x 向倾斜分量（原版 F）
     * @param leanZ 草叶 z 向倾斜分量（原版 O）
     */
    function addRidgeTuft(x: number, baseY: number, z: number, leanX: number, leanZ: number): void {
      const color = rng.pick(['#6fa760', '#82b768', '#5c9660'])
      const visible = emitPlant(ridgeTuftOrdinal++)
      for (let blade = 0; blade < 7; blade++) {
        const offset = rng.range(-0.18, 0.18)
        const length = rng.range(0.18, 0.5)
        if (!visible || blade >= RIDGE_TUFT_BLADES) continue
        const bx = x + offset * Math.abs(leanZ)
        const bz = z + offset * Math.abs(leanX)
        swayTriangles.tri(
          color,
          { amp: 0.06, speed: 2 },
          [bx - 0.045 * Math.abs(leanZ), baseY + 0.03, bz - 0.045 * Math.abs(leanX)],
          [bx + leanX * 0.07, baseY - length, bz + leanZ * 0.07],
          [bx + 0.045 * Math.abs(leanZ), baseY + 0.03, bz + 0.045 * Math.abs(leanX)],
          [leanX * 0.5, 0.85, leanZ * 0.5],
          0,
          1,
          0
        )
      }
    }

    /**
     * 以圆形放射方式添加一丛草叶（原版 p）
     *
     * 减量：每丛由原版 6 片减为 5 片；仍按原版 6 片逐片抽取随机数，
     * 仅跳过末 1 片写入，避免影响后续植被随机布局。
     *
     * @param x 草丛中心 x
     * @param baseY 根部高度
     * @param z 草丛中心 z
     * @param scale 丛大小缩放（原版 F，默认 1）
     * @param visible 是否写入网格（默认 true；false 时仍完整抽取随机数，供数量减量使用）
     */
    function addGrassClump(x: number, baseY: number, z: number, scale = 1, visible = true): void {
      const color = rng.pick(['#79b264', '#93c56e', '#649f62', '#a7cc74'])
      for (let blade = 0; blade < 6; blade++) {
        const angle = rng.range(0, Math.PI * 2)
        const radius = rng.range(0, 0.14) * scale
        const length = rng.range(0.16, 0.38) * scale
        if (!visible || blade >= GRASS_CLUMP_BLADES) continue
        const bx = x + Math.cos(angle) * radius
        const bz = z + Math.sin(angle) * radius
        const sideX = Math.sin(angle) * 0.04 * scale
        const sideZ = -Math.cos(angle) * 0.04 * scale
        swayTriangles.tri(
          color,
          { amp: 0.07, speed: 2.4 },
          [bx - sideX, baseY, bz - sideZ],
          [
            bx + Math.cos(angle) * length * 0.35,
            baseY + length,
            bz + Math.sin(angle) * length * 0.35
          ],
          [bx + sideX, baseY, bz + sideZ],
          [0, 1, 0],
          0,
          1,
          0
        )
      }
    }

    HARBOR_TERRACE_POLYGONS.forEach((polygon, levelIndex) => {
      const baseY = HARBOR_LANDSCAPE_LEVELS[levelIndex]
      const topY = HARBOR_LANDSCAPE_LEVELS[levelIndex + 1]
      // 崖壁主体（顶部留 7cm 给草皮），随后铺草皮顶层
      addTerraceLayer(polygon, baseY, topY - 0.07, tint('#67736a', 0.05))
      addTerraceLayer(polygon, topY - 0.07, topY, tint(terraceTurfColors[levelIndex], 0.12))

      // 多边形有向面积两倍：决定法线朝外方向（沿用原版绕序约定）
      let doubleArea = 0
      for (let index = 0; index < polygon.length; index++) {
        const [x1, z1] = polygon[index]
        const [x2, z2] = polygon[(index + 1) % polygon.length]
        doubleArea += x1 * z2 - x2 * z1
      }

      for (let edgeIndex = 0; edgeIndex < polygon.length; edgeIndex++) {
        const [x1, z1] = polygon[edgeIndex]
        const [x2, z2] = polygon[(edgeIndex + 1) % polygon.length]
        const edgeLength = Math.hypot(x2 - x1, z2 - z1)
        const dirX = (x2 - x1) / edgeLength
        const dirZ = (z2 - z1) / edgeLength
        // 朝外法线的 z / x 分量：与原版同名中间量顺序一致
        const normalZ = doubleArea > 0 ? dirZ : -dirZ
        const normalX = doubleArea > 0 ? -dirX : dirX
        const edgeAngle = Math.atan2(normalZ, normalX)
        const rows = 4
        const rowHeight = (topY - baseY - 0.06) / rows

        // 崖壁四层错缝块石：首层随机混入苔藓色，偶数层首块缩短形成错缝
        for (let row = 0; row < rows; row++) {
          let cursor = 0
          let firstBlock = true
          while (cursor < edgeLength - 0.05) {
            let blockLength = rng.range(0.46, 0.92) * (firstBlock && row % 2 ? 0.55 : 1)
            firstBlock = false
            if (edgeLength - cursor - blockLength < 0.28) blockLength = edgeLength - cursor
            const mossy = row === 0 && rng() < 0.45
            const color = mossy ? rng.pick(['#7f9a78', '#728f70']) : rng.pick(stoneColors)
            const block = kit.mesh(
              root,
              terraceStoneGeometry,
              tint(color, 0.22),
              x1 + dirX * (cursor + blockLength / 2),
              baseY + rowHeight * (row + 0.5),
              z1 + dirZ * (cursor + blockLength / 2)
            )
            block.rotation.y = edgeAngle
            block.scale.set(blockLength - 0.045, rowHeight - 0.04, rng.range(0.08, 0.17))
            cursor += blockLength
          }
        }

        // 墙顶压顶石：略向外挑出，顶面随机轻微起伏，部分位置长草
        let capCursor = 0
        while (capCursor < edgeLength - 0.05) {
          let capLength = rng.range(0.55, 1.05)
          if (edgeLength - capCursor - capLength < 0.3) capLength = edgeLength - capCursor
          kit.box(
            root,
            capLength - 0.04,
            0.11,
            0.3,
            tint(rng.pick(['#c9ccc0', '#bcc2b8', '#d3d4c8']), 0.25),
            x1 + dirX * (capCursor + capLength / 2) - normalZ * 0.03,
            topY - 0.035 + rng.range(-0.006, 0.006),
            z1 + dirZ * (capCursor + capLength / 2) - normalX * 0.03,
            edgeAngle
          )
          if (rng() < 0.45) {
            // 两个随机抽样在原版中先算 x 再算 z，保持取数顺序
            const tuftX = x1 + dirX * (capCursor + capLength * rng()) + normalZ * 0.17
            const tuftZ = z1 + dirZ * (capCursor + capLength * rng()) + normalX * 0.17
            addRidgeTuft(tuftX, topY, tuftZ, normalZ, normalX)
          }
          capCursor += capLength
        }
      }
    })

    // ── 四段石阶、铁栏绳与立柱（原版 131–171 行） ────
    HARBOR_STAIRS.forEach((stair, stairIndex) => {
      const runPerStep = (stair.z0 - stair.z1) / 7
      const risePerStep = (stair.y1 - stair.y0) / 7
      for (let step = 0; step < 7; step++) {
        const stepStartZ = stair.z0 - runPerStep * step
        const stepDepth = stepStartZ - stair.z1
        const bodyHeight = risePerStep * (step + 1) - 0.06
        kit.box(
          root,
          stair.w - 0.1,
          bodyHeight,
          stepDepth,
          tint('#9aa5a0', 0.1),
          stair.x,
          stair.y0 + bodyHeight / 2,
          stepStartZ - stepDepth / 2
        )
        kit.box(
          root,
          stair.w - 0.04,
          0.075,
          runPerStep + 0.05,
          tint(step % 2 ? '#cfd2c8' : '#c4cac0', 0.3),
          stair.x + rng.range(-0.02, 0.02),
          stair.y0 + risePerStep * (step + 1) - 0.04,
          stepStartZ - runPerStep / 2
        )
      }
      // 仅前两段（k < 2）安装斜向扶手绳与三根短立柱
      if (stairIndex < 2) {
        const postX = stair.x + stair.w / 2 - 0.1
        const railMaterial = tint(HARBOR_PALETTE.ironLight, 0.6)
        const railStart: HarborVec3 = [postX, stair.y0 + 0.75, stair.z0 - 0.15]
        const railEnd: HarborVec3 = [postX, stair.y1 + 0.75, stair.z1 + 0.1]
        kit.bar(root, railStart, railEnd, 0.032, railMaterial)
        for (const t of [0.04, 0.5, 0.96]) {
          const postZ = railStart[2] + (railEnd[2] - railStart[2]) * t
          const postTop = railStart[1] + (railEnd[1] - railStart[1]) * t
          kit.bar(
            root,
            [postX, postTop - 0.75, postZ],
            [postX, postTop, postZ],
            0.026,
            railMaterial
          )
        }
      }
    })

    // ── 栏杆折线上的踏石（原版 172–198 行） ──────────
    /** 台地高度采样：由最高层向下判断点落在哪一层，落在所有多边形外则取山脚 */
    function terraceHeightAt(px: number, pz: number): number {
      for (let layer = HARBOR_TERRACE_POLYGONS.length - 1; layer >= 0; layer--) {
        if (isPointInPolygon(HARBOR_TERRACE_POLYGONS[layer], px, pz)) {
          return HARBOR_LANDSCAPE_LEVELS[layer + 1]
        }
      }
      return HARBOR_LANDSCAPE_LEVELS[0]
    }

    for (const line of HARBOR_RAILING_LINES) {
      for (let segment = 0; segment < line.length - 1; segment++) {
        const [startX, startZ] = line[segment]
        const [endX, endZ] = line[segment + 1]
        const segmentLength = Math.hypot(endX - startX, endZ - startZ)
        for (let along = 0.2; along < segmentLength; along += 0.56) {
          const px = startX + ((endX - startX) * along) / segmentLength + rng.range(-0.09, 0.09)
          const pz = startZ + ((endZ - startZ) * along) / segmentLength + rng.range(-0.09, 0.09)
          // 与原版 y = new Be(0.5,0.56,1,6) + e.mesh 等价：复用 kit 缓存的同尺寸六边台
          const stone = kit.cyl(
            root,
            0.5,
            0.56,
            1,
            tint(rng.pick(['#cdd0c4', '#bfc5ba', '#d8d8cc']), 0.3),
            px,
            terraceHeightAt(px, pz) + 0.022,
            pz,
            6
          )
          stone.scale.set(rng.range(0.45, 0.66), 0.055, rng.range(0.4, 0.56))
          stone.rotation.y = rng.range(0, 3)
        }
      }
    }

    // ── 四栋民家（原版 200–540 行） ─────────────────
    /**
     * 民家立面窗（原版 g）
     *
     * @param parent 所属民家组
     * @param x 窗中心局部 x
     * @param y 窗中心局部 y
     * @param z 窗中心局部 z
     * @param width 玻璃区宽度
     * @param height 玻璃区高度
     * @param lit 是否亮暖灯（false 为青蓝玻璃）
     * @param ry 绕 y 轴朝向（侧面窗为 ±π/2）
     */
    function addHouseWindow(
      parent: Group,
      x: number,
      y: number,
      z: number,
      width: number,
      height: number,
      lit: boolean,
      ry = 0
    ): void {
      const frame = kit.group(parent, x, y, z, ry)
      const frameMaterial = tint('#5d4a3c', 0.2)
      kit.box(frame, width + 0.12, height + 0.12, 0.05, frameMaterial, 0, 0, 0)
      kit.box(
        frame,
        width,
        height,
        0.04,
        lit
          ? materials.paint('#ffe9b8', { emissive: 0.45 })
          : materials.paint('#8fb9c4', { gloss: 0.9, emissive: 0.1 }),
        0,
        0,
        0.022
      )
      const panelCount = Math.max(1, Math.round(width / 0.24))
      for (let index = 1; index < panelCount; index++) {
        kit.box(
          frame,
          0.025,
          height,
          0.02,
          frameMaterial,
          -width / 2 + (width * index) / panelCount,
          0,
          0.048
        )
      }
      kit.box(frame, width, 0.025, 0.02, frameMaterial, 0, height * 0.14, 0.048)
      kit.box(frame, 0.05, height, 0.03, frameMaterial, 0, 0, 0.052)
      kit.box(frame, width + 0.22, 0.06, 0.14, tint('#8a6a50', 0.25), 0, -height / 2 - 0.085, 0.045)
    }

    /**
     * 搭建一栋民家（原版 S）
     *
     * 每栋使用独立 `kit.rng(house.seed * 131)`，涵盖木条配色、盆栽与滴水时长占位。
     *
     * @param house 民家数据
     */
    function buildHouse(house: HarborLandscapeHouse): void {
      const group = kit.group(root, house.x, house.y, house.z, house.ry)
      const localRng = kit.rng(house.seed * 131)
      const { w, d, wallH } = house
      const timber = tint('#7a5b45', 0.2)
      const darkTimber = tint('#5d4434', 0.2)
      const plinthH = 0.18
      const eaveY = plinthH + wallH

      // 勒脚与墙体
      kit.box(group, w + 0.18, plinthH, d + 0.18, tint('#8f9a97', 0.2), 0, plinthH / 2, 0)
      kit.box(group, w, wallH, d, tint(house.wall, 0.12, 0.04), 0, plinthH + wallH / 2, 0)

      // 前后与两侧的木条护墙板
      const battenH = 0.62
      for (let px = -w / 2 + 0.1; px < w / 2; px += 0.2) {
        const material = tint(localRng.pick(['#9a7658', '#8d6b50', '#a5815f']), 0.2)
        kit.box(group, 0.17, battenH, 0.035, material, px, plinthH + battenH / 2, d / 2 + 0.012)
        kit.box(group, 0.17, battenH, 0.035, material, px, plinthH + battenH / 2, -d / 2 - 0.012)
      }
      for (let pz = -d / 2 + 0.1; pz < d / 2; pz += 0.2) {
        for (const side of [-1, 1]) {
          kit.box(
            group,
            0.035,
            battenH,
            0.17,
            tint(localRng.pick(['#9a7658', '#8d6b50']), 0.2),
            side * (w / 2 + 0.012),
            plinthH + battenH / 2,
            pz
          )
        }
      }
      kit.box(group, w + 0.08, 0.06, d + 0.08, darkTimber, 0, plinthH + battenH, 0)

      // 四角柱、檐下横梁与山墙三角
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          kit.box(group, 0.11, wallH, 0.11, timber, (sx * w) / 2, plinthH + wallH / 2, (sz * d) / 2)
        }
      }
      kit.box(group, w + 0.1, 0.09, d + 0.1, timber, 0, eaveY - 0.045, 0)

      const atticRise = d * 0.36 + 0.12
      const eaveOverhang = 0.34
      const eaveHalfSpan = d / 2 + eaveOverhang
      const gableShape = new Shape()
      gableShape.moveTo(-d / 2, 0)
      gableShape.lineTo(d / 2, 0)
      gableShape.lineTo(0, (atticRise * (d / 2)) / eaveHalfSpan + 0.04)
      gableShape.closePath()
      const gableGeometry = kit.extrude(gableShape, w - 0.02)
      gableGeometry.translate(0, 0, -(w - 0.02) / 2)
      gableGeometry.rotateY(Math.PI / 2)
      kit.mesh(group, gableGeometry, tint(house.wall, 0.12, 0.04), 0, eaveY, 0)

      // 双坡瓦屋面：明暗屋面主色由 Color 在线性空间插值/缩放后转回十六进制
      const eaveRoofY = eaveY - 0.04
      const roofPitch = Math.atan2(atticRise, eaveHalfSpan)
      const rafterLength = Math.hypot(atticRise, eaveHalfSpan)
      const roofBase = new Color(house.roof)
      const roofLight = '#' + roofBase.clone().lerp(new Color('#ffffff'), 0.14).getHexString()
      const roofDark = '#' + roofBase.clone().multiplyScalar(0.78).getHexString()
      const roofWidth = w + 0.56

      for (const side of [-1, 1]) {
        const roofSlope = kit.group(group, 0, eaveRoofY + atticRise / 2, (side * eaveHalfSpan) / 2)
        roofSlope.rotation.x = side * roofPitch
        kit.box(roofSlope, roofWidth, 0.085, rafterLength, tint(roofDark, 0.45), 0, 0.02, 0)
        const tileCount = Math.round(roofWidth / 0.21)
        for (let tileIndex = 0; tileIndex <= tileCount; tileIndex++) {
          const px = -roofWidth / 2 + 0.05 + ((roofWidth - 0.1) * tileIndex) / tileCount
          // 原版 d = new Be(1,1,1,6,1,false) + e.mesh：用 kit.cyl 产生同尺寸单位六边柱
          const tile = kit.cyl(
            roofSlope,
            1,
            1,
            1,
            tint(tileIndex % 3 === 1 ? roofLight : house.roof, 0.6),
            px,
            0.066,
            0,
            6
          )
          tile.scale.set(0.052, rafterLength, 0.052)
          tile.rotation.x = Math.PI / 2
          const ridgeCap = kit.cyl(
            roofSlope,
            1,
            1,
            1,
            tint(roofLight, 0.5),
            px,
            0.064,
            side * (rafterLength / 2),
            6
          )
          ridgeCap.scale.set(0.064, 0.05, 0.064)
          ridgeCap.rotation.x = Math.PI / 2
        }
        for (let rail = 1; rail < 4; rail++) {
          kit.box(
            roofSlope,
            roofWidth,
            0.028,
            0.035,
            tint(roofDark, 0.3),
            0,
            0.075,
            -rafterLength / 2 + (rafterLength * rail) / 4
          )
        }
        for (const end of [-1, 1]) {
          kit.box(
            roofSlope,
            0.09,
            0.14,
            rafterLength + 0.02,
            tint(roofDark, 0.45),
            end * (roofWidth / 2),
            0.05,
            0
          )
        }
        kit.box(
          group,
          roofWidth - 0.06,
          0.09,
          0.06,
          darkTimber,
          0,
          eaveRoofY - 0.035,
          side * (eaveHalfSpan - 0.07)
        )
      }

      // 屋脊梁、脊瓦与两端鬼瓦/圆饰
      const ridgeY = eaveRoofY + atticRise + 0.09
      kit.box(group, roofWidth + 0.06, 0.17, 0.2, tint(roofDark, 0.5), 0, ridgeY, 0)
      const ridgeBeam = kit.cyl(group, 1, 1, 1, tint(roofLight, 0.6), 0, ridgeY + 0.1, 0, 6)
      ridgeBeam.scale.set(0.085, roofWidth + 0.14, 0.085)
      ridgeBeam.rotation.z = Math.PI / 2
      for (const end of [-1, 1]) {
        kit.rbox(
          group,
          0.14,
          0.34,
          0.28,
          0.05,
          tint(roofDark, 0.5),
          end * (roofWidth / 2 + 0.06),
          ridgeY + 0.08,
          0
        )
        kit.sphere(
          group,
          0.055,
          tint(roofLight, 0.6),
          end * (roofWidth / 2 + 0.06),
          ridgeY + 0.3,
          0,
          8
        )
      }

      // 屋脊两处海鸥停栖点与两处屋檐滴水点；滴水时长仍按原版顺序从本栋独立随机源抽取，
      // 在调用实参时完成两次取数，保证后续盆栽数量、颜色与位置不变。
      ctx.addPerch(group, -w * 0.3, ridgeY + 0.19, 0, 'roof')
      ctx.addPerch(group, w * 0.28, ridgeY + 0.19, 0, 'roof')
      ctx.addDrip(group, -w * 0.33, eaveRoofY - 0.05, eaveHalfSpan, localRng.range(2.5, 4))
      ctx.addDrip(group, w * 0.41, eaveRoofY - 0.05, eaveHalfSpan, localRng.range(3, 5))

      // 正门门框、双扇玻璃门扇与门槛/雨棚
      const doorZ = d / 2 + 0.03
      const doorX = -w * 0.2
      kit.box(group, 0.98, 1.22, 0.06, darkTimber, doorX, plinthH + 0.61, doorZ)
      for (const side of [-1, 1]) {
        kit.box(
          group,
          0.42,
          1.08,
          0.03,
          materials.paint(side < 0 ? '#ffedc2' : '#c9dcd6', {
            emissive: side < 0 ? 0.4 : 0.15,
            gloss: 0.4
          }),
          doorX + side * 0.22,
          plinthH + 0.58,
          doorZ + 0.04
        )
        for (let rail = 0; rail < 4; rail++) {
          kit.box(
            group,
            0.42,
            0.022,
            0.02,
            timber,
            doorX + side * 0.22,
            plinthH + 0.28 + rail * 0.25,
            doorZ + 0.062
          )
        }
        kit.box(
          group,
          0.022,
          1.08,
          0.02,
          timber,
          doorX + side * 0.22,
          plinthH + 0.58,
          doorZ + 0.064
        )
      }
      kit.box(group, 1.15, 0.09, 0.42, tint('#aab3ae', 0.3), doorX, 0.09, doorZ + 0.2)

      const canopy = kit.group(group, doorX, plinthH + 1.4, doorZ + 0.24)
      canopy.rotation.x = 0.34
      kit.box(canopy, 1.3, 0.05, 0.56, tint(roofDark, 0.5), 0, 0, 0)
      for (let px = -0.56; px <= 0.57; px += 0.16) {
        kit.box(canopy, 0.055, 0.035, 0.57, tint(house.roof, 0.6), px, 0.038, 0)
      }

      // 正面、右侧、左侧窗；奶油色门牌、落水管、空调外机与风扇罩
      addHouseWindow(
        group,
        w * 0.24,
        plinthH + 0.98,
        d / 2 + 0.02,
        Math.min(1.25, w * 0.34),
        0.66,
        house.seed % 2 === 1
      )
      addHouseWindow(group, w / 2 + 0.02, plinthH + 1.02, -0.1, 0.8, 0.58, false, Math.PI / 2)
      addHouseWindow(group, -w / 2 - 0.02, plinthH + 1.02, 0.1, 0.7, 0.5, true, -Math.PI / 2)
      kit.box(
        group,
        0.2,
        0.3,
        0.04,
        tint('#eee6cf', 0.2, 0.2),
        doorX + 0.66,
        plinthH + 0.98,
        doorZ + 0.02
      )
      kit.cyl(
        group,
        0.035,
        0.035,
        wallH,
        tint('#7d8f97', 0.6),
        w / 2 + 0.05,
        plinthH + wallH / 2,
        d / 2 + 0.06,
        6
      )
      kit.rbox(
        group,
        0.56,
        0.38,
        0.24,
        0.04,
        tint('#dde3e1', 0.4),
        w * 0.33,
        plinthH + 0.22,
        d / 2 + 0.16
      )
      kit.torus(
        group,
        0.12,
        0.018,
        tint('#8b999d', 0.4),
        w * 0.33 - 0.08,
        plinthH + 0.22,
        d / 2 + 0.285,
        4,
        14
      )

      // 门外一排小盆栽：先抽花盆 z 抖动（含会触发 break 的最后一次），再抽盆/叶色
      for (let potIndex = 0; potIndex < 4; potIndex++) {
        const px = doorX + 0.78 + potIndex * 0.27
        const pz = doorZ + 0.2 + localRng.range(-0.05, 0.1)
        if (px > w * 0.33 - 0.32) break
        kit.cyl(
          group,
          0.11,
          0.08,
          0.17,
          tint(localRng.pick(['#c0785a', '#5f86a0', '#dcd6c4']), 0.4),
          px,
          0.085,
          pz,
          8
        )
        kit.sphere(
          group,
          0.12,
          tint(localRng.pick(['#5e9c64', '#84b86c', '#e89a9a', '#8aa6dc']), 0.2),
          px,
          0.25,
          pz,
          7
        )
      }

      // 第三栋（seed === 3）门旁红色信箱（原版逗号表达式先于阳台判断执行）
      if (house.seed === 3) {
        kit.cyl(group, 0.035, 0.035, 0.5, darkTimber, w / 2 - 0.1, 0.25, d / 2 + 0.55, 6)
        kit.rbox(
          group,
          0.34,
          0.28,
          0.24,
          0.07,
          tint(HARBOR_PALETTE.red, 0.6, 0.08),
          w / 2 - 0.1,
          0.62,
          d / 2 + 0.55
        )
        kit.box(group, 0.2, 0.025, 0.02, tint('#4a2320'), w / 2 - 0.1, 0.66, d / 2 + 0.68)
      }

      // 带阳台的民家（seed === 7）：窗、楼板、木栏、钢斜撑与五条风摆门帘
      if (house.balcony) {
        const floorY = plinthH + 1.52
        const slabZ = d / 2 + 0.34
        addHouseWindow(group, -w * 0.18, floorY + 0.42, d / 2 + 0.02, 1.2, 0.62, true)
        kit.box(group, w * 0.86, 0.09, 0.66, tint('#b7bfba', 0.3), 0, floorY, slabZ)
        const railWood = tint('#6b4f3d', 0.3)
        kit.box(group, w * 0.86, 0.055, 0.06, railWood, 0, floorY + 0.44, slabZ + 0.3)
        for (let px = -w * 0.43; px <= w * 0.431; px += (w * 0.86) / 14) {
          kit.box(group, 0.04, 0.42, 0.04, railWood, px, floorY + 0.23, slabZ + 0.3)
        }
        for (const side of [-1, 1]) {
          kit.box(group, 0.055, 0.055, 0.6, railWood, side * w * 0.43, floorY + 0.44, slabZ)
          kit.bar(
            group,
            [side * w * 0.4, floorY, slabZ],
            [side * w * 0.4, floorY + 0.93, slabZ + 0.14],
            0.025,
            tint(HARBOR_PALETTE.steel, 0.6)
          )
        }
        const curtainRailZ = slabZ + 0.14
        const curtainTopY = floorY + 0.9
        kit.bar(
          group,
          [-w * 0.42, curtainTopY, curtainRailZ],
          [w * 0.42, curtainTopY, curtainRailZ],
          0.02,
          tint(HARBOR_PALETTE.steel, 0.7)
        )
        // 门帘顶点需要民家的世界矩阵（原版在此显式刷新，之后不再依赖后续渲染更新）
        group.updateWorldMatrix(true, false)
        const curtains: [string, number, number][] = [
          ['#f6f7f2', 0.34, 0.46],
          ['#7fb6d6', 0.28, 0.38],
          ['#f2b7ad', 0.24, 0.3],
          ['#f6f7f2', 0.5, 0.5],
          ['#f3d768', 0.22, 0.34]
        ]
        let curtainX = -w * 0.36
        for (const [color, width, drop] of curtains) {
          for (let quarter = 0; quarter < 4; quarter++) {
            const u0 = quarter / 4
            const u1 = (quarter + 1) / 4
            const pointAt = (localX: number, v: number): HarborVec3 =>
              new Vector3(localX, curtainTopY - drop * v, curtainRailZ + 0.015)
                .applyMatrix4(group.matrixWorld)
                .toArray() as HarborVec3
            const normal = new Vector3(0, 0.3, 1)
              .normalize()
              .applyQuaternion(group.quaternion)
              .toArray() as HarborVec3
            const swayOptions = { amp: 0.09, speed: 2.6, emissive: 0.1 }
            swayTriangles.tri(
              color,
              swayOptions,
              pointAt(curtainX, u0),
              pointAt(curtainX, u1),
              pointAt(curtainX + width, u1),
              normal,
              u0,
              u1,
              u1
            )
            swayTriangles.tri(
              color,
              swayOptions,
              pointAt(curtainX, u0),
              pointAt(curtainX + width, u1),
              pointAt(curtainX + width, u0),
              normal,
              u0,
              u1,
              u0
            )
          }
          curtainX += width + 0.08
        }
      }
    }

    // 四栋民家严格按数据顺序搭建；各自动用自己的局部随机源，不影响主序列
    for (const house of HARBOR_HOUSES) buildHouse(house)

    // ── 山顶红色木架/小祠构件（原版 541–603 行） ────
    {
      const summitY = HARBOR_LANDSCAPE_LEVELS[4]
      const vermilion = tint('#d4543f', 0.45, 0.06)
      const charcoal = tint('#3b3a40', 0.3)
      const shrineX = -26.9
      const shrineZ = -26.55

      // 两根朱红立柱、石柱础、横梁与中央饰件
      for (const side of [-1, 1]) {
        kit.cyl(
          root,
          0.075,
          0.095,
          1.5,
          vermilion,
          shrineX + side * 0.6,
          summitY + 0.75,
          shrineZ,
          10
        )
        kit.cyl(
          root,
          0.12,
          0.13,
          0.14,
          tint('#99a19c', 0.3),
          shrineX + side * 0.6,
          summitY + 0.07,
          shrineZ,
          10
        )
      }
      kit.box(root, 1.5, 0.11, 0.1, vermilion, shrineX, summitY + 1.16, shrineZ)
      kit.box(root, 1.74, 0.13, 0.15, vermilion, shrineX, summitY + 1.46, shrineZ)
      kit.box(root, 1.86, 0.085, 0.2, charcoal, shrineX, summitY + 1.57, shrineZ)
      kit.box(root, 0.2, 0.22, 0.04, charcoal, shrineX, summitY + 1.31, shrineZ + 0.06)

      // 赛钱箱：石座、木箱、深色投入口、五根金色格栅
      const boxX = -27.3
      const boxZ = -28.6
      kit.box(root, 1.7, 0.3, 1.4, tint('#9ca5a0', 0.2), boxX, summitY + 0.15, boxZ)
      kit.box(root, 1.1, 0.85, 0.85, tint('#b98a5e', 0.25, 0.05), boxX, summitY + 0.72, boxZ)
      kit.box(root, 0.5, 0.6, 0.04, tint('#6b4a36'), boxX, summitY + 0.66, boxZ + 0.44)
      for (let barIndex = -2; barIndex <= 2; barIndex++) {
        kit.box(
          root,
          0.025,
          0.58,
          0.02,
          tint('#d8b488', 0.2, 0.15),
          boxX + barIndex * 0.09,
          summitY + 0.66,
          boxZ + 0.47
        )
      }

      // 双坡铜绿小屋顶与屋脊，下方半圆铜饰
      for (const side of [-1, 1]) {
        const roof = kit.group(root, boxX, summitY + 1.34, boxZ + side * 0.3)
        roof.rotation.x = side * 0.55
        kit.box(roof, 1.52, 0.08, 0.74, tint('#4f7d74', 0.5), 0, 0, 0)
        for (let px = -0.72; px <= 0.73; px += 0.16) {
          kit.box(roof, 0.05, 0.035, 0.75, tint('#64958a', 0.5), px, 0.05, 0)
        }
      }
      kit.box(root, 1.6, 0.11, 0.12, charcoal, boxX, summitY + 1.56, boxZ)
      const crescent = kit.torus(
        root,
        0.36,
        0.045,
        tint('#d9c792', 0.2),
        boxX,
        summitY + 1.16,
        boxZ + 0.47,
        6,
        16,
        Math.PI
      )
      crescent.rotation.z = Math.PI

      // 两盏石灯笼（原版 w）与山顶另一次停栖点登记
      /**
       * 日式石灯笼（原版 w）
       *
       * @param x 灯柱中心 x
       * @param baseY 所在台地高度
       * @param z 灯柱中心 z
       */
      function addStoneLantern(x: number, baseY: number, z: number): void {
        const stone = tint('#a9b0a8', 0.2)
        const stoneShade = tint('#8f9891', 0.2)
        kit.cyl(root, 0.24, 0.3, 0.14, stoneShade, x, baseY + 0.07, z, 6)
        kit.cyl(root, 0.09, 0.12, 0.55, stone, x, baseY + 0.42, z, 8)
        kit.cyl(root, 0.24, 0.16, 0.1, stoneShade, x, baseY + 0.74, z, 6)
        kit.box(root, 0.26, 0.24, 0.26, stone, x, baseY + 0.91, z)
        kit.box(
          root,
          0.13,
          0.13,
          0.28,
          materials.paint('#ffd98a', { emissive: 0.7 }),
          x,
          baseY + 0.91,
          z
        )
        kit.cyl(root, 0.06, 0.33, 0.18, stoneShade, x, baseY + 1.12, z, 6)
        kit.sphere(root, 0.065, stone, x, baseY + 1.25, z, 8)
      }

      addStoneLantern(-25, HARBOR_LANDSCAPE_LEVELS[4], -28.4)
      addStoneLantern(-19.45, HARBOR_LANDSCAPE_LEVELS[1], -15.2)
      // 山顶朱红木架上的海鸥停栖点
      ctx.addPerch(root, shrineX + 0.3, summitY + 1.62, shrineZ, 'roof')
    }

    // ── 山腰石台上带红箍的陶罐/小地藏（原版 624–670 行） ──
    {
      const baseY = HARBOR_LANDSCAPE_LEVELS[1]
      kit.box(root, 0.55, 0.14, 0.5, tint('#8f9891', 0.2), -16.45, baseY + 0.07, -16.2)
      kit.cyl(root, 0.13, 0.19, 0.42, tint('#b4bab2', 0.2), -16.45, baseY + 0.35, -16.2, 10)
      kit.sphere(root, 0.14, tint('#bfc4bc', 0.2), -16.45, baseY + 0.68, -16.2, 12)
      kit.cyl(
        root,
        0.135,
        0.19,
        0.17,
        tint(HARBOR_PALETTE.red, 0.2, 0.08),
        -16.45,
        baseY + 0.48,
        -16.2 + 0.012,
        10
      )
      kit.cyl(
        root,
        0.06,
        0.05,
        0.11,
        tint('#f3ead2', 0.5),
        -16.45 + 0.28,
        baseY + 0.19,
        -16.2 + 0.12,
        8
      )
      kit.sphere(root, 0.06, tint('#8aa6dc', 0.2, 0.1), -16.45 + 0.28, baseY + 0.3, -16.2 + 0.12, 6)
    }

    // ── 津波避難路告示牌（原版 671–702 行） ─────────
    {
      // 原版 e.canvasTexture(256,160,cb) 在创建时同步执行 40 次“纸面污渍”循环，
      // 每次用主随机源抽 4 个数（矩形 x/y/宽/高），共 160 次。现改用预烘焙 PNG、不绘 Canvas，
      // 但仍在同一时点消耗完全相同的 160 次抽取，保证其后所有植被位置/颜色不偏移。
      for (let stain = 0; stain < 40; stain++) {
        rng()
        rng()
        rng()
        rng()
      }
      const sign = kit.group(root, -19.75, HARBOR_LANDSCAPE_LEVELS[0], -13.72, 0.18)
      for (const side of [-1, 1]) {
        kit.cyl(sign, 0.04, 0.04, 1.25, tint(HARBOR_PALETTE.woodDark, 0.3), side * 0.42, 0.62, 0, 8)
      }
      kit.box(sign, 1.04, 0.66, 0.06, tint(HARBOR_PALETTE.woodDark, 0.3), 0, 1.06, 0.01)
      // 仅在真正创建牌面时取用带贴图的 toon 材质；贴图由组件加载/释放，材质由材质库持有
      const signBoardGeometry = own(new PlaneGeometry(0.96, 0.6))
      kit.mesh(
        sign,
        signBoardGeometry,
        materials.textured(textures.evacuationSign, { emissive: 0.15 }),
        0,
        1.06,
        0.045
      )
    }

    // ── 树冠叶团基础几何、配色与植物构件 ────────────
    /** 较密的叶团几何（4 种相位，原版 D / b 中的 D，对应 Gd(seed,2,0.16)） */
    const denseLeafGeometries = [0, 1, 2, 3].map((index) =>
      own(createFoliageClusterGeometry(index * 2.7 + 1, 2, 0.16))
    )
    /** 低模叶团几何（4 种相位，原版 b，也用于山脚灰色小石团与灌木） */
    const lowLeafGeometries = [0, 1, 2, 3].map((index) =>
      own(createFoliageClusterGeometry(index * 3.9 + 5, 1, 0.2))
    )
    /** 每棵乔木/灌木的三层叶色（深、中、亮） */
    const foliagePalette: readonly (readonly [string, string, string])[] = [
      ['#417a58', '#62a366', '#9ac97a'],
      ['#356b60', '#4f9379', '#86c098'],
      ['#4d8049', '#7bae59', '#bad67e'],
      ['#3d6f55', '#579363', '#83b874']
    ]
    /** 花丛的八面体花瓣基础几何（原版 bs = OctahedronGeometry(1,0)） */
    const petalGeometry = own(new OctahedronGeometry(1, 0))

    /**
     * 添加一团缩放并随机转向的叶团（原版 _）
     *
     * @param x 中心 x
     * @param y 中心 y
     * @param z 中心 z
     * @param scaleX x 向缩放（原版 F）
     * @param scaleY y 向缩放（原版 O）
     * @param scaleZ z 向缩放（原版 W）
     * @param color 叶色
     * @param dense 是否取高密度叶团几何（默认 true）
     * @param visible 是否写入网格（默认 true；false 时仍抽取叶团选择与朝向随机数）
     */
    function addLeafCluster(
      x: number,
      y: number,
      z: number,
      scaleX: number,
      scaleY: number,
      scaleZ: number,
      color: string,
      dense = true,
      visible = true
    ): void {
      // 先按原版顺序消耗随机数（叶团选择、朝向），再决定是否写入网格
      const geometry = rng.pick(dense ? denseLeafGeometries : lowLeafGeometries)
      const yaw = rng.range(0, 6.28)
      if (!visible) return
      const leaf = kit.mesh(root, geometry, tint(color, 0.12, 0.02), x, y, z)
      leaf.scale.set(scaleX, scaleY, scaleZ)
      leaf.rotation.y = yaw
    }

    /**
     * 在球形树冠表面撒一圈风摆小叶片（原版 R）
     *
     * 减量：实际写入数量为 `count` 的约 65%（四舍五入、下限 4 片）；仍按原版 `count` 次
     * 完整抽取随机数，仅跳过多余叶片的三角形写入，因此后续植被布局不变。
     *
     * @param x 球心 x
     * @param y 球心 y
     * @param z 球心 z
     * @param radius 球半径
     * @param color 叶片颜色
     * @param count 原版三角形数量（仅作为抽取次数，实际写入量按比例收缩）
     */
    function addFoliageLicks(
      x: number,
      y: number,
      z: number,
      radius: number,
      color: string,
      count: number
    ): void {
      const visibleCount = Math.min(
        count,
        Math.max(MIN_FOLIAGE_LICKS, Math.round(count * FOLIAGE_LICK_RATIO))
      )
      for (let index = 0; index < count; index++) {
        const ny = rng.range(-0.35, 1)
        const angle = rng.range(0, 6.28)
        const ringRadius = Math.sqrt(1 - ny * ny)
        const nx = ringRadius * Math.cos(angle)
        const nz = ringRadius * Math.sin(angle)
        const distance = radius * rng.range(0.93, 1.07)
        const leafX = x + nx * distance
        const leafY = y + ny * distance * 0.82
        const leafZ = z + nz * distance
        const halfSize = rng.range(0.13, 0.23)
        if (index >= visibleCount) continue
        swayTriangles.tri(
          color,
          { amp: 0.055, speed: 1.9, emissive: 0.04 },
          [leafX - nz * halfSize * 0.6, leafY, leafZ + nx * halfSize * 0.6],
          [leafX + nx * halfSize, leafY - halfSize * 0.45, leafZ + nz * halfSize],
          [leafX + nz * halfSize * 0.6, leafY + halfSize * 0.35, leafZ - nx * halfSize * 0.6],
          [nx * 0.6, 0.6 + ny * 0.4, nz * 0.6],
          0.6,
          1,
          0.6
        )
      }
    }

    /**
     * 添加一棵分层团簇阔叶树（原版 T）
     *
     * @param x 树干根部 x
     * @param y 树干根部 y
     * @param z 树干根部 z
     * @param scale 整树缩放
     */
    function addBroadleafTree(x: number, y: number, z: number, scale: number): void {
      const palette = rng.pick(foliagePalette)
      const trunkH = 0.75 * scale
      const bark = tint(rng.pick(['#7a5b45', '#6c5242']), 0.15)
      kit.cyl(
        root,
        0.09 * scale,
        0.16 * scale,
        trunkH + 0.4 * scale,
        bark,
        x,
        y + (trunkH + 0.4 * scale) / 2,
        z,
        7
      )
      kit.bar(
        root,
        [x, y + trunkH * 0.6, z],
        [x + 0.45 * scale, y + trunkH + 0.45 * scale, z + 0.15 * scale],
        0.05 * scale,
        bark,
        5
      )
      const crownBase = y + trunkH + 0.72 * scale
      addLeafCluster(
        x,
        crownBase - 0.12 * scale,
        z,
        0.86 * scale,
        0.74 * scale,
        0.86 * scale,
        palette[0]
      )
      addLeafCluster(
        x + 0.06 * scale,
        crownBase + 0.2 * scale,
        z + 0.08 * scale,
        0.82 * scale,
        0.68 * scale,
        0.82 * scale,
        palette[1]
      )
      const fanStart = rng.range(0, 6.28)
      for (let lobe = 0; lobe < 4; lobe++) {
        const angle = fanStart + lobe * 1.6 + rng.range(-0.3, 0.3)
        // 先求位置，再抽三轴缩放（与原版实参从左到右的抽取顺序一致）
        const lobeY = crownBase + rng.range(-0.22, 0.14) * scale
        const sx = rng.range(0.42, 0.56) * scale
        const sy = rng.range(0.34, 0.46) * scale
        const sz = rng.range(0.42, 0.56) * scale
        addLeafCluster(
          x + Math.cos(angle) * 0.66 * scale,
          lobeY,
          z + Math.sin(angle) * 0.66 * scale,
          sx,
          sy,
          sz,
          lobe % 2 ? palette[1] : palette[0],
          false
        )
      }
      for (let top = 0; top < 4; top++) {
        // 位置三轴依次抽取，再抽三轴缩放
        const topX = x + rng.range(-0.1, 0.62) * scale
        const topY = crownBase + rng.range(0.42, 0.72) * scale
        const topZ = z + rng.range(-0.15, 0.55) * scale
        const sx = rng.range(0.24, 0.42) * scale
        const sy = rng.range(0.18, 0.3) * scale
        const sz = rng.range(0.24, 0.42) * scale
        addLeafCluster(topX, topY, topZ, sx, sy, sz, palette[2], false)
      }
      addFoliageLicks(x, crownBase + 0.05 * scale, z, 0.98 * scale, palette[1], 20)
      addFoliageLicks(
        x + 0.15 * scale,
        crownBase + 0.3 * scale,
        z + 0.15 * scale,
        0.8 * scale,
        palette[2],
        16
      )
    }

    /**
     * 添加一株弯曲树干的青绿色观叶树（原版 P）
     *
     * @param x 根部 x
     * @param y 根部 y
     * @param z 根部 z
     * @param scale 整株缩放
     */
    function addCurvedFoliageTree(x: number, y: number, z: number, scale: number): void {
      const bendRadius = rng.range(0.25, 0.5) * scale
      const bendAngle = rng.range(-0.3, 1.6)
      const bendX = Math.cos(bendAngle) * bendRadius
      const bendZ = Math.sin(bendAngle) * bendRadius
      kit.tube(
        root,
        [
          [x, y, z],
          [x + bendX * 0.9, y + 0.9 * scale, z + bendZ * 0.9],
          [x + bendX * 0.3, y + 1.75 * scale, z + bendZ * 0.3],
          [x + bendX * 0.7, y + 2.55 * scale, z + bendZ * 0.7]
        ],
        0.1 * scale,
        tint('#6e5648', 0.15),
        14,
        6
      )

      /**
       * 在某个树冠层叠放三团叶簇并撒一圈细叶（原版 P 内的 lt）
       *
       * @param cx 叶簇中心 x
       * @param cy 叶簇中心 y
       * @param cz 叶簇中心 z
       * @param size 叶簇基准尺寸
       */
      const addLobes = (cx: number, cy: number, cz: number, size: number): void => {
        addLeafCluster(cx, cy, cz, size, size * 0.34, size * 0.92, '#2f5e52')
        addLeafCluster(
          cx + size * 0.1,
          cy + size * 0.17,
          cz + size * 0.06,
          size * 0.74,
          size * 0.24,
          size * 0.7,
          '#46807a',
          false
        )
        addLeafCluster(
          cx + size * 0.18,
          cy + size * 0.29,
          cz + size * 0.12,
          size * 0.42,
          size * 0.15,
          size * 0.4,
          '#6aa592',
          false
        )
        addFoliageLicks(cx, cy, cz, size * 0.93, '#46807a', 12)
      }

      addLobes(
        x + bendX * 0.8 - 0.65 * scale,
        y + 1.2 * scale,
        z + bendZ * 0.8 + 0.2 * scale,
        0.66 * scale
      )
      addLobes(
        x + bendX * 0.4 + 0.6 * scale,
        y + 1.75 * scale,
        z + bendZ * 0.4 - 0.15 * scale,
        0.72 * scale
      )
      addLobes(x + bendX * 0.6 - 0.25 * scale, y + 2.25 * scale, z + bendZ * 0.6, 0.62 * scale)
      addLobes(x + bendX * 0.7, y + 2.78 * scale, z + bendZ * 0.7, 0.52 * scale)
    }

    /**
     * 添加三团低矮灌木（原版 B）
     *
     * @param x 灌木中心 x
     * @param y 根部 y
     * @param z 灌木中心 z
     * @param scale 整丛缩放
     * @param visible 是否写入网格（默认 true；false 时仍抽取色板与叶团随机数）
     */
    function addShrub(x: number, y: number, z: number, scale: number, visible = true): void {
      const palette = rng.pick(foliagePalette)
      addLeafCluster(
        x,
        y + 0.2 * scale,
        z,
        0.42 * scale,
        0.32 * scale,
        0.42 * scale,
        palette[0],
        false,
        visible
      )
      addLeafCluster(
        x + 0.28 * scale,
        y + 0.16 * scale,
        z + 0.14 * scale,
        0.3 * scale,
        0.24 * scale,
        0.3 * scale,
        palette[1],
        false,
        visible
      )
      addLeafCluster(
        x - 0.06 * scale,
        y + 0.38 * scale,
        z + 0.06 * scale,
        0.26 * scale,
        0.18 * scale,
        0.26 * scale,
        palette[2],
        false,
        visible
      )
    }

    /**
     * 添加一丛绣球/小花：深绿叶垫 + 五簇各九片八面体花瓣（原版 C）
     *
     * @param x 花丛中心 x
     * @param y 根部 y
     * @param z 花丛中心 z
     * @param scale 整丛缩放
     * @param visible 是否写入网格（默认 true；false 时仍完整抽取全部随机数以保持后续布局）
     */
    function addFlowerClump(x: number, y: number, z: number, scale: number, visible = true): void {
      addLeafCluster(
        x,
        y + 0.2 * scale,
        z,
        0.4 * scale,
        0.3 * scale,
        0.4 * scale,
        '#3f7a58',
        false,
        visible
      )
      for (let flower = 0; flower < 5; flower++) {
        const angle = flower * 1.35 + rng()
        const offset = flower ? 0.28 * scale : 0
        const centerX = x + Math.cos(angle) * offset
        const centerZ = z + Math.sin(angle) * offset
        const centerY = y + (flower ? 0.4 : 0.52) * scale
        const color = rng.pick(['#7f9fe0', '#9db8ee', '#b59ad8', '#e7a6c4', '#8cc4e8'])
        for (let petal = 0; petal < 9; petal++) {
          const latitude = rng.range(0.1, 1)
          const theta = rng.range(0, 6.28)
          if (!visible) continue
          const ring = Math.sqrt(1 - latitude * latitude)
          const petalMesh = kit.mesh(
            root,
            petalGeometry,
            tint(color, 0.35, 0.12),
            centerX + ring * Math.cos(theta) * 0.13 * scale,
            centerY + latitude * 0.09 * scale,
            centerZ + ring * Math.sin(theta) * 0.13 * scale
          )
          petalMesh.scale.set(0.062 * scale, 0.035 * scale, 0.062 * scale)
          petalMesh.rotation.y = theta
        }
      }
    }

    // ── 植被散布：避让矩形、已放置记录与抽样（原版 905–975 行） ──
    /** 禁植/避让矩形 [minX, maxX, minZ, maxZ, 台地索引]；索引 -1 表示对任一台地生效 */
    const exclusionRects: [number, number, number, number, number][] = []
    for (const house of HARBOR_HOUSES) {
      const rotated = Math.abs(Math.sin(house.ry)) > 0.5
      const halfX = (rotated ? house.d : house.w) / 2 + 0.35
      const halfZ = (rotated ? house.w : house.d) / 2 + 0.35
      const levelIndex = HARBOR_LANDSCAPE_LEVELS.indexOf(house.y)
      exclusionRects.push([
        house.x - halfX,
        house.x + halfX,
        house.z - halfZ,
        house.z + halfZ,
        levelIndex
      ])
      exclusionRects.push(
        rotated
          ? [house.x + halfX, house.x + halfX + 1.6, house.z - halfZ, house.z + halfZ, levelIndex]
          : [house.x - halfX, house.x + halfX, house.z + halfZ, house.z + halfZ + 1.4, levelIndex]
      )
    }
    for (const stair of HARBOR_STAIRS) {
      exclusionRects.push([
        stair.x - stair.w / 2 - 0.25,
        stair.x + stair.w / 2 + 0.25,
        stair.z1 - 0.3,
        stair.z0 + 0.4,
        -1
      ])
    }
    exclusionRects.push([-28.6, -25.2, -29.6, -26, 4])

    /**
     * 检查点是否避开民家/石阶保留区与所有栏杆折线（原版 X）
     *
     * @param px 点 x
     * @param pz 点 z
     * @param padding 额外净空
     * @param levelIndex 台地索引（-1 区域对任意台地生效）
     */
    function isClearOfStructures(
      px: number,
      pz: number,
      padding: number,
      levelIndex: number
    ): boolean {
      for (const [minX, maxX, minZ, maxZ, zoneLevel] of exclusionRects) {
        if (
          (zoneLevel === -1 || zoneLevel === levelIndex) &&
          px > minX - padding &&
          px < maxX + padding &&
          pz > minZ - padding &&
          pz < maxZ + padding
        ) {
          return false
        }
      }
      for (const line of HARBOR_RAILING_LINES) {
        for (let segment = 0; segment < line.length - 1; segment++) {
          const [startX, startZ] = line[segment]
          const [endX, endZ] = line[segment + 1]
          const dx = endX - startX
          const dz = endZ - startZ
          const t = Math.max(
            0,
            Math.min(1, ((px - startX) * dx + (pz - startZ) * dz) / (dx * dx + dz * dz))
          )
          if (Math.hypot(px - startX - dx * t, pz - startZ - dz * t) < padding + 0.3) return false
        }
      }
      return true
    }

    /** 已成功放置的植被 [x, z, 台地索引]，用于同层最小间距检查 */
    const placedPlants: [number, number, number][] = []

    /**
     * 同层间距检查（原版 H）
     *
     * @param px 候选点 x
     * @param pz 候选点 z
     * @param levelIndex 台地索引
     * @param minGap 同层最小中心距
     */
    function hasPlantSpacing(px: number, pz: number, levelIndex: number, minGap: number): boolean {
      return placedPlants.every(
        ([otherX, otherZ, otherLevel]) =>
          otherLevel !== levelIndex || Math.hypot(px - otherX, pz - otherZ) > minGap
      )
    }

    /**
     * 候选点是否位于某层台地的有效种植带（原版 M）
     *
     * 需落在该层多边形内；除非贴近左/后图的裁切边，否则离该层边缘至少 margin；
     * 同时不得落入更高一层台地内部或其边缘 margin*0.8 范围。
     *
     * @param px 候选点 x
     * @param pz 候选点 z
     * @param levelIndex 目标台地索引（1–4）
     * @param margin 边缘留白
     */
    function isInsidePlantingBand(
      px: number,
      pz: number,
      levelIndex: number,
      margin: number
    ): boolean {
      const polygon = HARBOR_TERRACE_POLYGONS[levelIndex - 1]
      if (!isPointInPolygon(polygon, px, pz)) return false
      const clippedX = px < -29.2
      const clippedZ = pz < -29.2
      if (!clippedX && !clippedZ && distanceToPolyline(polygon, px, pz) < margin) return false
      const upperPolygon = HARBOR_TERRACE_POLYGONS[levelIndex]
      return (
        !upperPolygon ||
        (!isPointInPolygon(upperPolygon, px, pz) &&
          distanceToPolyline(upperPolygon, px, pz) > margin * 0.8)
      )
    }

    /**
     * 在指定台地按拒绝采样散布植被（原版 N）
     *
     * 每次尝试依次抽取 x、z，再依次判断种植带、结构净空、同层间距；
     * 任一失败即进入下一次（已消耗的两个主随机数不回退）。
     *
     * @param targetCount 目标成功数量
     * @param levelIndex 台地索引
     * @param padding 结构避让净空（原版 G）
     * @param margin 台地边缘留白（原版 F）
     * @param spacing 同层最小中心距（原版 O）
     * @param add 成功放置回调，参数为 x、台地高度、z、成功序号（从 0 递增）
     * @param maxAttempts 最大尝试次数（原版 j，默认 1800）
     */
    function scatterPlants(
      targetCount: number,
      levelIndex: number,
      padding: number,
      margin: number,
      spacing: number,
      add: (x: number, y: number, z: number, ordinal: number) => void,
      maxAttempts = 1800
    ): void {
      let placedCount = 0
      for (let attempt = 0; attempt < maxAttempts && placedCount < targetCount; attempt++) {
        const px = rng.range(-29.5, -15.2)
        const pz = rng.range(-29.5, -14.4)
        if (!isInsidePlantingBand(px, pz, levelIndex, margin)) continue
        if (!isClearOfStructures(px, pz, padding, levelIndex)) continue
        if (!hasPlantSpacing(px, pz, levelIndex, spacing)) continue
        placedPlants.push([px, pz, levelIndex])
        // 原版 nt++：传入当前成功序号后再递增
        add(px, HARBOR_LANDSCAPE_LEVELS[levelIndex], pz, placedCount++)
      }
    }

    /**
     * 在固定点直接种植并登记占用（原版 $）
     *
     * @param x 固定点 x
     * @param z 固定点 z
     * @param levelIndex 台地索引
     * @param add 建构回调，参数为 x、台地高度、z
     */
    function plantAt(
      x: number,
      z: number,
      levelIndex: number,
      add: (x: number, y: number, z: number) => void
    ): void {
      placedPlants.push([x, z, levelIndex])
      add(x, HARBOR_LANDSCAPE_LEVELS[levelIndex], z)
    }

    // ── 固定主景树/观叶树（原版 976–984 行） ────────
    plantAt(-28.9, -29, 4, (x, y, z) => addCurvedFoliageTree(x, y, z, 1.15))
    plantAt(-24.6, -29.1, 4, (x, y, z) => addBroadleafTree(x, y, z, 1.25))
    plantAt(-29, -26.9, 4, (x, y, z) => addBroadleafTree(x, y, z, 1.1))
    plantAt(-21.3, -28.6, 3, (x, y, z) => addCurvedFoliageTree(x, y, z, 1))
    plantAt(-16.4, -29, 1, (x, y, z) => addCurvedFoliageTree(x, y, z, 1.1))
    plantAt(-16.6, -20.6, 1, (x, y, z) => addCurvedFoliageTree(x, y, z, 0.9))
    plantAt(-29.1, -15.4, 1, (x, y, z) => addBroadleafTree(x, y, z, 1.15))
    plantAt(-23.1, -15.9, 1, (x, y, z) => addBroadleafTree(x, y, z, 0.85))
    plantAt(-29, -20.2, 2, (x, y, z) => addBroadleafTree(x, y, z, 1.2))

    // ── 拒绝采样散布：乔木 → 灌木/花丛/草 → 山脚草丛/灰石团（原版 985–1038 行） ──
    // 原版元组写作 [台地索引, 目标株数]：第四层 8 株、第三层 14 株、第二层 16 株、第一层 20 株
    for (const [levelIndex, count] of [
      [4, 8],
      [3, 14],
      [2, 16],
      [1, 20]
    ] as const) {
      scatterPlants(
        count,
        levelIndex,
        0.55,
        0.55,
        1.35,
        (x, y, z) => addBroadleafTree(x, y, z, rng.range(0.7, 1.08)),
        2600
      )
    }
    for (let levelIndex = 1; levelIndex <= 4; levelIndex++) {
      // 目标株数仍按原版（16/5/70）采样并占位，仅按序号均匀跳过约 25% 写入，
      // 缩放与植物内部随机数照常抽取，因此后续植被布局与随机流不变
      scatterPlants(16, levelIndex, 0.3, 0.3, 0.75, (x, y, z, ordinal) => {
        const scale = rng.range(0.7, 1.15)
        addShrub(x, y, z, scale, emitPlant(ordinal))
      })
      scatterPlants(5, levelIndex, 0.3, 0.3, 0.6, (x, y, z, ordinal) => {
        const scale = rng.range(0.8, 1.1)
        addFlowerClump(x, y, z, scale, emitPlant(ordinal))
      })
      scatterPlants(
        70,
        levelIndex,
        0.08,
        0.1,
        0.28,
        (x, y, z, ordinal) => {
          const scale = rng.range(0.7, 1.2)
          addGrassClump(x, y, z, scale, emitPlant(ordinal))
        },
        2500
      )
    }
    // 山脚固定花丛
    for (const [x, z] of [
      [-14.75, -29],
      [-14.6, -24.4],
      [-14.75, -23.3],
      [-14.9, -16.2],
      [-24.6, -13.75],
      [-28.4, -13.7]
    ] as const) {
      addFlowerClump(x, HARBOR_LANDSCAPE_LEVELS[0], z, rng.range(0.85, 1.1))
    }
    // 山脚 70 丛草：前 40 丛沿 z≈-14 横向排布，后 30 丛沿 x≈-15 纵向排布；
    // x≈-20.9 的招牌通道前后留空（命中留空时连缩放随机数也不抽，保持原版短路）。
    // 减量：仍按原版 70 次抽取与留空判断，实际写入时每 4 丛跳过 1 丛（约减 25%）；
    // 缩放随机数在跳过时也照常抽取，保持后续贴地苔藓的随机流不变。
    let footGrassOrdinal = 0
    for (let index = 0; index < 70; index++) {
      const alongFront = index < 40
      const x = alongFront ? rng.range(-29.5, -16) : rng.range(-15.1, -14.6)
      const z = alongFront ? rng.range(-14, -13.75) : rng.range(-29.6, -15.5)
      if (Math.abs(x + 20.9) < 0.9) continue
      const scale = rng.range(0.6, 1.05)
      addGrassClump(x, HARBOR_LANDSCAPE_LEVELS[0], z, scale, emitPlant(footGrassOrdinal++))
      if (index % 5 === 0) {
        const greyTuft = kit.mesh(
          root,
          lowLeafGeometries[index % 4],
          tint('#a3aaa4', 0.3),
          x + 0.25,
          HARBOR_LANDSCAPE_LEVELS[0] + 0.07,
          z + 0.06
        )
        greyTuft.scale.set(0.2, 0.13, 0.17)
      }
    }

    // ── 山坡外缘贴地苔藓/细草（原版 tt 与 1062–1076 行） ──
    /**
     * 沿山坡外缘铺风摆细草/苔藓（原版 tt，原版每段 60 片）
     *
     * 减量：每 10 片只写入前 7 片（每段 42 片，约减 30%）；随机数仍按原版 60 片逐片抽取，
     * 仅跳过多余叶片写入，后续布局不受影响。
     *
     * @param startX 边缘起点 x
     * @param baseY 根部高度
     * @param startZ 边缘起点 z
     * @param leanX 外飘方向 x 分量（原版 F，-1 或 0）
     * @param leanZ 外飘方向 z 分量（原版 O，0 或 -1）
     * @param width 带宽/叶片长度基准（原版 W）
     */
    function addEdgeMoss(
      startX: number,
      baseY: number,
      startZ: number,
      leanX: number,
      leanZ: number,
      width: number
    ): void {
      const palette = ['#4f8a5a', '#6aa563', '#3f7656', '#86b86a']
      for (let blade = 0; blade < 60; blade++) {
        const lengthBias = rng() ** 1.3
        const spread = (1 - lengthBias * 0.7) * 0.75
        const lateral = rng.range(-spread, spread)
        // 外层 x 抖动、z 抖动、根部高度抖动、叶宽、颜色依次抽取，与原版实参求值顺序一致
        const bx = startX + lateral * Math.abs(leanZ) + leanX * rng.range(0.14, 0.2)
        const bz = startZ + lateral * Math.abs(leanX) + leanZ * rng.range(0.14, 0.2)
        const by = baseY - width * lengthBias + rng.range(-0.1, 0.1)
        const halfWidth = rng.range(0.09, 0.17)
        const color = rng.pick(palette)
        if (!emitMoss(blade)) continue
        swayTriangles.tri(
          color,
          { amp: 0.025, speed: 1.7 },
          [
            bx - halfWidth * Math.abs(leanZ),
            by + halfWidth * 0.4,
            bz - halfWidth * Math.abs(leanX)
          ],
          [bx, by - halfWidth, bz],
          [
            bx + halfWidth * Math.abs(leanZ),
            by + halfWidth * 0.4,
            bz + halfWidth * Math.abs(leanX)
          ],
          [leanX * 0.5, 0.8, leanZ * 0.5],
          0.5,
          1,
          0.5
        )
      }
    }

    // 左侧 x=-30 边缘（沿 z 方向排列，外飘向 -x）
    for (const [z, baseY, width] of [
      [-28.6, HARBOR_LANDSCAPE_LEVELS[4], 2.8],
      [-26.9, HARBOR_LANDSCAPE_LEVELS[4], 1.5],
      [-23.6, HARBOR_LANDSCAPE_LEVELS[3], 2],
      [-19.6, HARBOR_LANDSCAPE_LEVELS[2], 1.4],
      [-15.6, HARBOR_LANDSCAPE_LEVELS[1], 0.9]
    ] as const) {
      addEdgeMoss(-30, baseY, z, -1, 0, width)
    }
    // 后侧 z=-30 边缘（沿 x 方向排列，外飘向 -z）
    for (const [x, baseY, width] of [
      [-28.4, HARBOR_LANDSCAPE_LEVELS[4], 2],
      [-25, HARBOR_LANDSCAPE_LEVELS[4], 3.2],
      [-21.8, HARBOR_LANDSCAPE_LEVELS[3], 1.8],
      [-17, HARBOR_LANDSCAPE_LEVELS[1], 1]
    ] as const) {
      addEdgeMoss(x, baseY, -30, 0, -1, width)
    }

    // ── 外露排水管头（原版 1077–1088 行） ───────────
    const pipeMaterial = tint('#4f5e62', 0.3)
    for (const [pipeZ, pipeY] of [
      [-27.6, 3],
      [-21, 2.7],
      [-25, 5.4]
    ] as const) {
      kit.cyl(root, 0.11, 0.11, 0.24, pipeMaterial, -30.1, pipeY, pipeZ, 10).rotation.z =
        Math.PI / 2
    }
    for (const [pipeX, pipeY] of [
      [-27, 3],
      [-22.4, 4.6]
    ] as const) {
      kit.cyl(root, 0.11, 0.11, 0.24, pipeMaterial, pipeX, pipeY, -30.1, 10).rotation.x =
        Math.PI / 2
    }

    // ── 风摆网格按颜色/选项插入顺序落盘（原版 1089 行） ──
    swayTriangles.build(root, materials, own)

    // 原版 Jg 末尾的山顶暖光泛光
    const summitGlow = ctx.fx.glow(
      root,
      -26.4 - 4.2 * 0.2,
      HARBOR_LANDSCAPE_LEVELS[1] + 0.9,
      -16.25 + 1.5,
      '#ffd98a',
      1.2,
      0.28
    )
    // fx.glow 每次新建 SpriteMaterial（不在材质库/kit 中），随根组统一释放
    ownMaterial(summitGlow.material)

    // 原版 Jg 之后紧接 jg（独立 rng(207)）：防波堤、远堤、航标、四脚消波块等
    buildShoreDetails(ctx, root, { ownGeometry: own, ownMaterial })

    return root
  } catch (error) {
    // 构建半途失败：清掉本模块登记的专用几何与非共享材质；kit 几何由调用方负责 dispose
    for (const geometry of extras.geometries) geometry.dispose()
    for (const material of extras.materials) material.dispose()
    extras.geometries.clear()
    extras.materials.clear()
    landscapeExtras.delete(root)
    throw error
  }
}
