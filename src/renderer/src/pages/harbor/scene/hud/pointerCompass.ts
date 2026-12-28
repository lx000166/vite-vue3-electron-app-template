/**
 * 港景 HUD · 做旧黄铜六向风玫瑰指针罗盘（pointerCompass）
 *
 * 造型来源与取舍：
 * - 用户选定的「六向风玫瑰」继续作为唯一主体：±X（东 / 西）、±Y（上 / 下）、±Z（南 / 北）
 *   六根最长、最宽的主指针从中心放射；**没有任何外圈圆环、表盘、刻度、文字或背景**。
 * - 在六向主针之间叠出三层做旧黄铜星芒（共 18 根叶片）：
 *   1) 主层：六向主指针（最长最宽；水平四针位于 XZ 平面，竖直两针叶面朝 +Z，仍为 Y 轴指示），
 *      暖旧黄铜——蜂蜜赭金底、浅旧金磨亮，保留暖金高光但不再明亮发光。
 *   2) 中层：水平面 45° / 135° / 225° / 315° 四根斜向副针，更短更窄，整体暗古铜略哑光；
 *      45° / 225° 一对抬高 +1.3px 并上翘 +6°，135° / 315° 一对压低 −1.0px 并下俯 −5°。
 *   3) 小刺层：位于主针与副针正中间的 8 根细短刺（22.5° 起步每 45°，长 13.0–14.6px）；
 *      4 根上翘 +1.7px / +13° 的亮旧铜与 4 根下俯 −1.1px / −11° 的氧化暗铜交错，
 *      形成花蕊般 4+4 上下两层，在 1x 下也能读出第三层的冷暖与高低差。
 * - 中心轴心不再是珍珠，而是一座车削的做旧黄铜 / 古铜多层小轴座：宽底法兰、束腰轴颈、
 *  鼓肩、圆顶铆钉帽与顶端小凸钮；底座斜肩上再铆一圈 6 颗亮暗交错的旧铜小钉。
 *
 * 材质与做旧工艺（3 渲 2 手绘，不是写实 PBR）：
 * - 叶片与轴座共用一张自建的 1024² CanvasTexture 做旧金属图集（32 个 256×128 tile，使用 19 个）。
 *   每个 tile 是一根叶片（或轴座）的「轴向 × 截面展开周长」：Canvas 下半部对应叶片顶面，
 *   上半部对应背面与底棱；横向着色在顶面偏亮黄铜、背面偏暗古铜，轴向从根部暗褐积垢渐变到
 *   尖端磨亮，与真实暖主光、冷补光一起形成亮面黄铜高光与暗面古铜的对比。
 * - 每个 tile 用确定性伪随机画成大尺度、局部集中的手绘做旧色块，而不是会被降采样抹平的细噪点：
 *   近轴座根部的深褐 / 青黑氧化晕、2–4 处大块青绿铜绿（带粉状结壳、深色蚀孔与沿轴向流痕）、
 *   1–2 处带裸铜月牙亮边的黑褐掉漆缺口、暖锈小簇、少量长擦亮条与分段棱线磨白，余下约六成
 *   保留为干净的旧金属底，不铺满、不重黑边。
 * - 叶片采用共享 `materials.textured` 的四组色调乘子材质（主针旧黄铜 / 副针暗古铜 / 上翘小刺亮旧铜 /
 *   下俯小刺氧化暗铜，每组三阶用于迎光面、另一面与背面收帽），全部 emissive=0、gloss 0.20–0.46，
 *   只借 HUD 原有的半球光、暖主光与冷补光出暖金高光与深古铜暗面，不加深色描边壳。
 *   轴座复用单独一枚较深的旧黄铜带图材质；6 颗小铆钉用两枚共享 `paint` 金属色。
 * - 所有材质来自 `ctx.materials` 共享库（本模型不释放）；唯一自建贴图是上述做旧图集，
 *   所有几何均为本模型直接创建，dispose 时统一释放。无外部 HDR / PBR 环境 / 贴图 / 网络资源。
 *
 * 坐标与朝向：
 * - 局部单位 = CSS px；+X 东、+Y 上、+Z 南（−Z 北）；root 原点在模型中心，自身不旋转、不移动。
 * - 所有指针、小刺、轴座和铆钉都挂在内部 worldGroup 下；update 每帧只把 inverseCameraQuaternion
 *   复制给 worldGroup，让整枚风玫瑰对齐世界方位；不再有固定在屏幕上的外环。
 */
import {
  BufferGeometry,
  CanvasTexture,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  LatheGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  Quaternion,
  SRGBColorSpace,
  Vector2,
  type BufferAttribute,
  type Material
} from 'three'
import type { HarborPalette } from '../data/palette'
import type { HarborCompassModel, HarborCompassModelContext } from './types'

// ── 名义尺寸 ──────────────────────────────────────────────────────────

/**
 * 名义占位宽度（CSS px）：主体水平最大跨度为南北主针 34.4 + 32.4 = 66.8px，
 * 任意外接半径 34.4px 的投影上界为 68.8px；名义取 76 留出约 3–4px / 侧的呼吸边。
 */
const MODEL_WIDTH = 76
/** 名义占位高度（CSS px）：竖直主针 30.4 + 26.8 = 57.2px（俯视时南北主针投影约 66.8px），取 70 容纳全部姿态 */
const MODEL_HEIGHT = 70

const TAU = Math.PI * 2
const DEG = Math.PI / 180

// ── 做旧金属图集布局（1024²，4 列 × 8 行，每 tile 256 × 128） ─────────

/** 图集边长（纹素，2 的幂以支持三线性 mipmap） */
const ATLAS_SIZE = 1024
/** 每行 tile 数（沿叶片轴向铺开） */
const ATLAS_COLUMNS = 4
/** 图集行数（沿每根叶片的环绕周长铺开） */
const ATLAS_ROWS = 8
/** 单个 tile 宽（纹素）：对应叶片从根到尖的轴向长度 */
const TILE_WIDTH = ATLAS_SIZE / ATLAS_COLUMNS
/** 单个 tile 高（纹素）：对应菱形截面一整圈的展开周长 */
const TILE_HEIGHT = ATLAS_SIZE / ATLAS_ROWS
/** tile 四周的 UV 安全边距（纹素）：底色铺满整块 tile，做旧图案限制在内侧以防 mipmap 串色 */
const TILE_PADDING = 6
/** 轴座专用做旧 tile 的索引（0–17 为 18 根叶片的专属 tile） */
const HUB_TILE_INDEX = 18

// ── 叶片剖面（与上一轮相同的柳叶 / 矛尖曲线） ─────────────────────────

/** 叶片根尖离中心的距离（px；藏在轴座内部，被轴座实体遮住） */
const BLADE_START_RADIUS = 1.45
/** 最宽 / 最厚处所在的轴向比例（自根尖 0 到叶尖 1） */
const BLADE_PEAK_RATIO = 0.25
/** 根段（根尖收细到最宽处）的宽度剖面指数 */
const BLADE_ROOT_WIDTH_EXPONENT = 1.5
/** 根段厚度剖面指数（略小于宽度指数，根部更有体积） */
const BLADE_ROOT_THICKNESS_EXPONENT = 1.1
/** 尖段（最宽处一路收尖）的宽度剖面指数 */
const BLADE_TIP_WIDTH_EXPONENT = 1.38
/** 尖段厚度剖面指数（比宽度更迟收薄，侧面仍有饱满叶身） */
const BLADE_TIP_THICKNESS_EXPONENT = 0.98
/** 根段站位（相对最宽处的比例；末项 1 即最宽处，共 5 个非退化环） */
const BLADE_ROOT_SAMPLES: readonly number[] = [0.2, 0.4, 0.62, 0.83, 1]
/** 尖段站位（自最宽处到叶尖的比例；末项 0.94 后直接收到针尖点，共 8 个非退化环） */
const BLADE_TIP_SAMPLES: readonly number[] = [0.1, 0.22, 0.35, 0.49, 0.63, 0.76, 0.87, 0.94]

/**
 * 每根叶片面数（注释留档，不参与运行）：
 * 13 个非退化截面环 → 根尖收帽 4 面 + 环间 12 段 × 8 面 + 叶尖收帽 4 面 = 104 三角；
 * 18 根叶片合计 1872 三角。连同轴座车削约 1008、6 颗铆钉 120，整件合计约 3000 三角。
 */

// ── 中心多层小轴座与铆钉（局部坐标：Y 向上，轴座绕 Y 轴旋转） ─────────

/**
 * 轴座车削剖面（自下而上的 [半径, 高度]，单位 px）
 *
 * 层次：宽底法兰（底座）→ 倒角外沿 → 斜肩平台（铆钉落座处）→ 内收颈根 → 细束腰轴颈 →
 * 鼓出肩 → 圆顶铆钉帽肩 → 帽顶圆顶 → 顶端小凸钮（竖直上主针从钮心穿出）。
 */
const HUB_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0, -1.35],
  [4.9, -1.35],
  [5.35, -1.18],
  [5.72, -0.82],
  [5.82, -0.34],
  [5.82, 0.08],
  [5.62, 0.34],
  [5.05, 0.5],
  [4.2, 0.56],
  [3.62, 0.56],
  [3.3, 0.72],
  [2.94, 0.98],
  [2.74, 1.24],
  [2.8, 1.48],
  [3.1, 1.66],
  [3.56, 1.82],
  [3.82, 2.02],
  [3.86, 2.22],
  [3.66, 2.42],
  [3.22, 2.62],
  [2.62, 2.8],
  [1.92, 2.95],
  [1.24, 3.04],
  [0.86, 3.08],
  [0.98, 3.22],
  [0.92, 3.36],
  [0.64, 3.48],
  [0.34, 3.54],
  [0.0, 3.56]
]
/** 轴座车削径向分段（十二面以上保留车削圆润感，18 段在 HUD 尺寸下已足够平滑） */
const HUB_RADIAL_SEGMENTS = 18

/** 小铆钉半径（px；二十面体低多边形小球，像手工锤打的铜钉帽） */
const RIVET_RADIUS = 0.62
/** 铆钉中心到轴线的水平距离（px；落在底座法兰斜肩上、圆顶帽外） */
const RIVET_RING_RADIUS = 4.7
/** 铆钉中心高度（px；下半球约一半嵌入底座台面） */
const RIVET_HEIGHT = 0.66
/** 六颗铆钉的周向方位角（度；避开主轴与副针的正交点，交错亮暗铜色） */
const RIVET_ANGLES_DEG: readonly number[] = [15, 75, 135, 195, 255, 315]

// ── 类型定义 ──────────────────────────────────────────────────────────

/** 三维向量三元组（只读） */
type Vec3Tuple = readonly [number, number, number]
/** 局部坐标系中的点（只读） */
type Point3 = readonly [number, number, number]
/** 迎光半面位于局部 +v 侧（0）还是 −v 侧（1） */
type LightBand = 0 | 1

/** 单根叶片的完整造型参数（含 UV 图集归属、基点高度与分层倾角） */
interface PointerProfile {
  /** 英文标识（调试与离线校验辨识用） */
  readonly id: string
  /** 做旧图集中的专属 tile 索引（0–17） */
  readonly tileIndex: number
  /** 指针轴向单位向量 u：自中心指向尖端 */
  readonly uDir: Vec3Tuple
  /** 叶片横向单位向量 v：亮 / 中半面分界方向，也是环绕 UV 的起点方向 */
  readonly vDir: Vec3Tuple
  /** 叶片法向单位向量 w：+w 为主视面（水平层朝上，竖直两针朝屏幕 +Z） */
  readonly wDir: Vec3Tuple
  /** 叶片基点的世界 Y 偏移（px；副针 / 小刺据此分层叠放在主轴上下） */
  readonly originY: number
  /** 中心到叶尖的长度（px） */
  readonly length: number
  /** 最宽处半宽（px） */
  readonly halfWidth: number
  /** 最厚处半厚（px） */
  readonly halfThick: number
  /** 亮面位于 +v 侧（0）还是 −v 侧（1），与港景暖主光方向对应 */
  readonly lightBand: LightBand
}

/** 水平层（XZ 平面或略作俯仰）叶片的声明式配置 */
interface HorizontalBladeConfig {
  readonly id: string
  readonly tileIndex: number
  /** 水平方位角（度；0° = +X 东，90° = +Z 南，180° = −X 西，270° = −Z 北） */
  readonly angleDeg: number
  /** 仰角（度；正为上翘、负为下俯，0 为纯水平） */
  readonly elevationDeg: number
  /** 叶片基点的世界 Y 偏移（px） */
  readonly originY: number
  readonly length: number
  readonly halfWidth: number
  readonly halfThick: number
  readonly lightBand: LightBand
}

/** 一个叶片截面的位置与尺寸（附轴向归一化比例以供 UV 使用） */
interface BladeStation {
  /** 轴向归一化比例（根尖 0 → 叶尖 1） */
  readonly ratio: number
  /** 截面到中心的轴向距离（px） */
  readonly radial: number
  /** 截面菱形在 v 方向的半宽（px） */
  readonly halfWidth: number
  /** 截面菱形在 w 方向的半厚（px） */
  readonly halfThickness: number
}

/**
 * 一个非退化截面环：四个角点与各自 UV（顺序：+v、+w、−v、−w）
 *
 * uvs 额外带第 5 项：同一环 +v 角点在环绕终点 s=1 的 UV。因为菱形截面绕一圈闭合，
 * 带 3（−w → +v）的第二个角点必须采样 s=1 而不是回到 s=0，否则该折面的 UV 会反向跨越整张 tile。
 */
interface BladeRing {
  readonly points: readonly [Point3, Point3, Point3, Point3]
  readonly uvs: readonly [UvPoint, UvPoint, UvPoint, UvPoint, UvPoint]
}

/** tile 在 UV 空间中的可用矩形（已扣除安全边距） */
interface UvRect {
  readonly u0: number
  readonly u1: number
  readonly v0: number
  readonly v1: number
}

/** 单个顶点的 UV 坐标 */
interface UvPoint {
  readonly u: number
  readonly v: number
}

/** 把同一材质色阶的顶点坐标与 UV 成对收集 */
interface AttributeBucket {
  readonly positions: number[]
  readonly uvs: number[]
}

/** 三层叶片共用的三色阶收集桶 */
interface BladeGeometryBuckets {
  readonly light: AttributeBucket
  readonly mid: AttributeBucket
  readonly shade: AttributeBucket
}

/** 做旧图集的金属色阶种类：旧黄铜主针 / 暗古铜副针 / 亮旧铜小刺 / 氧化暗铜小刺 / 轴座 */
type MetalTileKind = 'brass' | 'brightCopper' | 'bronze' | 'oxidized' | 'hub'

/** 一套金属色阶的基色、亮磨色与暗氧化色 */
interface MetalTierColors {
  /** 金属本色（大面积中段基调） */
  readonly base: string
  /** 受光或擦亮后的高光色 */
  readonly lit: string
  /** 阴影 / 氧化 / 积垢暗色 */
  readonly deep: string
}

/** 做旧图集使用的全部派生色（全部来自港景配色表 PAL） */
interface MetalAtlasColors {
  readonly tiers: Readonly<Record<MetalTileKind, MetalTierColors>>
  readonly stain: string
  readonly stainDeep: string
  readonly patina: string
  readonly patinaLight: string
  readonly patinaDeep: string
  readonly rust: string
  readonly rustDeep: string
  readonly chip: string
  readonly chipRim: string
  readonly wearPale: string
  readonly wearWarm: string
  /** 掉漆缺口边缘露出的裸铜亮色（比磨白更暖、更偏铜金） */
  readonly copper: string
  readonly backdrop: string
}

/** 单个图集 tile 的做旧配方：各字段为该 tile 上「处数 / 条数」，按 1x 可读性逐根分配 */
interface MetalTileSpec {
  readonly kind: MetalTileKind
  /** 大块暗褐 / 青黑污渍晕的处数（每根针另恒定有一处近轴座根部氧化晕） */
  readonly stains: number
  /** 顶面大尺度青绿铜绿斑簇的处数（主针 2–4 处） */
  readonly patinaSpots: number
  /** 依附铜绿 / 根部的暖锈小簇处数（0–2 处） */
  readonly rustSpots: number
  /** 顶面黑褐掉漆缺口处数（主针 1–2 处） */
  readonly chipSpots: number
  /** 顶面长擦亮条数（另有细划痕与棱线磨白） */
  readonly scuffs: number
}

/** RGB 三通道（0–255） */
interface RgbChannels {
  readonly r: number
  readonly g: number
  readonly b: number
}

// ── 叶片方向展开 ──────────────────────────────────────────────────────

/**
 * 把水平层叶片的方位角 / 仰角 / 基点高度展开成一组右手正交基 (v, w, u)
 *
 * 约定：v 恒为水平切向 (sinφ, 0, −cosφ)；u = (cosφ·cosε, sinε, sinφ·cosε)；
 * w 为 +Y 在垂直于 u 的平面内的投影（叶面法线）：ε=0 时 w=+Y（宽面朝上），
 * ε>0 时叶面上仰、其法线向中心方向倾斜，ε<0 时下俯。始终满足 v × w = u。
 *
 * @param config 水平层叶片的声明式配置
 * @returns 包含方向基、基点高度与 UV tile 归属的完整叶片参数
 */
function expandHorizontalBlade(config: HorizontalBladeConfig): PointerProfile {
  const phi = config.angleDeg * DEG
  const epsilon = config.elevationDeg * DEG
  const cosPhi = Math.cos(phi)
  const sinPhi = Math.sin(phi)
  const cosEps = Math.cos(epsilon)
  const sinEps = Math.sin(epsilon)
  return {
    id: config.id,
    tileIndex: config.tileIndex,
    uDir: [cosPhi * cosEps, sinEps, sinPhi * cosEps],
    vDir: [sinPhi, 0, -cosPhi],
    wDir: [-cosPhi * sinEps, cosEps, -sinPhi * sinEps],
    originY: config.originY,
    length: config.length,
    halfWidth: config.halfWidth,
    halfThick: config.halfThick,
    lightBand: config.lightBand
  }
}

// ── 三层指针规格表与 tile 分配 ────────────────────────────────────────

/**
 * 第一层 · 六向主指针（tile 0–5）
 *
 * 主针最长最宽：水平四针 32.0–34.4px（全宽 7.6–8.1px、全厚 3.4–3.64px），
 * 竖直两针 26.8–30.4px（全宽 5.8–6.0px、全厚 3.1–3.2px）。竖直针叶面在 XY 平面朝 +Z，
 * 上针从轴座顶钮穿出、下针从底座底部穿出；水平针严格位于 y=0 的 XZ 平面。
 */
const PRIMARY_PROFILES: readonly PointerProfile[] = [
  expandHorizontalBlade({
    id: 'east',
    tileIndex: 0,
    angleDeg: 0,
    elevationDeg: 0,
    originY: 0,
    length: 33.6,
    halfWidth: 3.9,
    halfThick: 1.75,
    lightBand: 1
  }),
  expandHorizontalBlade({
    id: 'south',
    tileIndex: 1,
    angleDeg: 90,
    elevationDeg: 0,
    originY: 0,
    length: 34.4,
    halfWidth: 4.05,
    halfThick: 1.82,
    lightBand: 1
  }),
  expandHorizontalBlade({
    id: 'west',
    tileIndex: 2,
    angleDeg: 180,
    elevationDeg: 0,
    originY: 0,
    length: 32.0,
    halfWidth: 3.8,
    halfThick: 1.7,
    lightBand: 0
  }),
  expandHorizontalBlade({
    id: 'north',
    tileIndex: 3,
    angleDeg: 270,
    elevationDeg: 0,
    originY: 0,
    length: 32.4,
    halfWidth: 3.95,
    halfThick: 1.78,
    lightBand: 0
  }),
  {
    id: 'up',
    tileIndex: 4,
    uDir: [0, 1, 0],
    vDir: [-1, 0, 0],
    wDir: [0, 0, 1],
    originY: 0,
    length: 30.4,
    halfWidth: 3.0,
    halfThick: 1.6,
    lightBand: 0
  },
  {
    id: 'down',
    tileIndex: 5,
    uDir: [0, -1, 0],
    vDir: [1, 0, 0],
    wDir: [0, 0, 1],
    originY: 0,
    length: 26.8,
    halfWidth: 2.9,
    halfThick: 1.55,
    lightBand: 1
  }
]

/**
 * 第二层 · 四根斜向古铜副针（tile 6–9）
 *
 * 方位 45° / 135° / 225° / 315°：45° 与 225° 这一对抬高 originY=+1.3px 并上翘 +6°，
 * 135° 与 315° 另一对压低 originY=−1.0px 并下俯 −5°；长度 18.8–20.4px（约主针的 56%–60%），
 * 全宽 4.9–5.3px、全厚 2.5–2.7px，是清晰可见、但比主针纤细一圈的第二层古铜星翼。
 */
const SECONDARY_PROFILES: readonly PointerProfile[] = [
  expandHorizontalBlade({
    id: 'south-east ray',
    tileIndex: 6,
    angleDeg: 45,
    elevationDeg: 6,
    originY: 1.3,
    length: 20.4,
    halfWidth: 2.65,
    halfThick: 1.35,
    lightBand: 1
  }),
  expandHorizontalBlade({
    id: 'south-west ray',
    tileIndex: 7,
    angleDeg: 135,
    elevationDeg: -5,
    originY: -1.0,
    length: 19.2,
    halfWidth: 2.5,
    halfThick: 1.28,
    lightBand: 0
  }),
  expandHorizontalBlade({
    id: 'north-west ray',
    tileIndex: 8,
    angleDeg: 225,
    elevationDeg: 6,
    originY: 1.3,
    length: 19.8,
    halfWidth: 2.55,
    halfThick: 1.32,
    lightBand: 0
  }),
  expandHorizontalBlade({
    id: 'north-east ray',
    tileIndex: 9,
    angleDeg: 315,
    elevationDeg: -5,
    originY: -1.0,
    length: 18.8,
    halfWidth: 2.45,
    halfThick: 1.25,
    lightBand: 1
  })
]

/**
 * 第三层 A · 四根上翘的亮旧铜小刺（tile 10、12、14、16）
 *
 * 位于每对主轴与副针的正中间（方位角 22.5°、112.5°、202.5°、292.5°）。整组抬高
 * originY=+1.7px、仰角 +13° 朝上外侧翘起，像从轴座腰肩探出的花蕊；长度 13.8–14.6px、
 * 半宽 2.10–2.15px（全宽 4.2–4.3px）、半厚 1.04–1.06px（全厚 2.08–2.12px），从轴座外缘
 * （最大半径 5.82px）露出约 8–8.8px，仍明显短于副针与主针。材质组为亮旧铜（偏暖红的铜金），
 * 贴图带少量铜绿与一处掉漆，在 8 根小刺中与深色氧化组明暗交替。
 */
const SPLINTER_BRIGHT_PROFILES: readonly PointerProfile[] = [
  expandHorizontalBlade({
    id: 'splinter 22.5',
    tileIndex: 10,
    angleDeg: 22.5,
    elevationDeg: 13,
    originY: 1.7,
    length: 13.8,
    halfWidth: 2.1,
    halfThick: 1.04,
    lightBand: 1
  }),
  expandHorizontalBlade({
    id: 'splinter 112.5',
    tileIndex: 12,
    angleDeg: 112.5,
    elevationDeg: 13,
    originY: 1.7,
    length: 14.4,
    halfWidth: 2.15,
    halfThick: 1.06,
    lightBand: 1
  }),
  expandHorizontalBlade({
    id: 'splinter 202.5',
    tileIndex: 14,
    angleDeg: 202.5,
    elevationDeg: 13,
    originY: 1.7,
    length: 14.0,
    halfWidth: 2.1,
    halfThick: 1.04,
    lightBand: 0
  }),
  expandHorizontalBlade({
    id: 'splinter 292.5',
    tileIndex: 16,
    angleDeg: 292.5,
    elevationDeg: 13,
    originY: 1.7,
    length: 14.6,
    halfWidth: 2.15,
    halfThick: 1.06,
    lightBand: 0
  })
]

/**
 * 第三层 B · 四根下俯的氧化暗铜小刺（tile 11、13、15、17）
 *
 * 位于方位角 67.5°、157.5°、247.5°、337.5°，与亮旧铜小刺交错成 8 根一圈。整组压低
 * originY=−1.1px、俯角 −11° 朝下外侧垂出；长度 13.0–13.8px、半宽 2.05–2.10px
 * （全宽 4.1–4.2px）、半厚 1.0–1.02px（全厚 2.0–2.04px）。材质组为氧化暗铜（偏冷灰的古铜），
 * 贴图以深褐绿氧化底、大块铜绿、锈斑与暗褐掉漆为主，只留少量暖铜磨亮边；与上翘亮铜组
 * 一明一暗、一上一下，在 1x 下也能读出第三层的存在。
 */
const SPLINTER_OXIDIZED_PROFILES: readonly PointerProfile[] = [
  expandHorizontalBlade({
    id: 'splinter 67.5',
    tileIndex: 11,
    angleDeg: 67.5,
    elevationDeg: -11,
    originY: -1.1,
    length: 13.0,
    halfWidth: 2.05,
    halfThick: 1.0,
    lightBand: 1
  }),
  expandHorizontalBlade({
    id: 'splinter 157.5',
    tileIndex: 13,
    angleDeg: 157.5,
    elevationDeg: -11,
    originY: -1.1,
    length: 13.6,
    halfWidth: 2.1,
    halfThick: 1.02,
    lightBand: 0
  }),
  expandHorizontalBlade({
    id: 'splinter 247.5',
    tileIndex: 15,
    angleDeg: 247.5,
    elevationDeg: -11,
    originY: -1.1,
    length: 13.2,
    halfWidth: 2.05,
    halfThick: 1.0,
    lightBand: 0
  }),
  expandHorizontalBlade({
    id: 'splinter 337.5',
    tileIndex: 17,
    angleDeg: 337.5,
    elevationDeg: -11,
    originY: -1.1,
    length: 13.8,
    halfWidth: 2.1,
    halfThick: 1.02,
    lightBand: 1
  })
]

// ── 颜色派生辅助 ──────────────────────────────────────────────────────

/**
 * 解析六位十六进制颜色为 RGB 通道（仅用于本文件输出的 #rrggbb 与港景 PAL 色值）
 *
 * @param hex `#rrggbb` 颜色串
 * @returns 0–255 的 RGB 通道
 */
function rgbChannels(hex: string): RgbChannels {
  const value = Number.parseInt(hex.replace('#', ''), 16)
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 }
}

/**
 * 把通道值夹紧到 0–255 并写回两位十六进制
 *
 * @param value 通道值
 * @returns 两位小写十六进制串
 */
function channelHex(value: number): string {
  return Math.round(Math.max(0, Math.min(255, value)))
    .toString(16)
    .padStart(2, '0')
}

/**
 * 在 sRGB 空间按比例混合两色，从港景配色表调出做旧金属的层次色
 *
 * @param from 起始色（#rrggbb）
 * @param to 目标色（#rrggbb）
 * @param amount 目标色占比（0 为起始色、1 为目标色）
 * @returns 混合后的 #rrggbb 颜色串
 */
function mixHex(from: string, to: string, amount: number): string {
  const ratio = Math.max(0, Math.min(1, amount))
  const a = rgbChannels(from)
  const b = rgbChannels(to)
  const mix = (x: number, y: number): number => x + (y - x) * ratio
  return `#${channelHex(mix(a.r, b.r))}${channelHex(mix(a.g, b.g))}${channelHex(mix(a.b, b.b))}`
}

/**
 * 给十六进制颜色附加透明度，生成 Canvas 可用的 rgba 色串
 *
 * @param hex 基色（#rrggbb）
 * @param alpha 不透明度 0–1
 * @returns CSS rgba 串
 */
function withAlpha(hex: string, alpha: number): string {
  const { r, g, b } = rgbChannels(hex)
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha)).toFixed(3)})`
}

/**
 * 由港景配色表派生做旧黄铜 / 暗古铜 / 亮旧铜 / 氧化暗铜 / 轴座的整套颜色
 *
 * 主针「旧黄铜」：蜂蜜赭金底 + 浅旧金磨亮色 + 深古铜褐（不用黑），比上一轮更暗、更少饱和；
 * 副针「暗古铜」：暖褐铜底 + 哑光老铜亮边 + 深褐；小刺亮组用偏暖红的旧铜，暗组用带青灰的氧化铜；
 * 污渍、铜绿、锈斑、掉漆黑斑与磨白均限制在港景既有色系内，与奶油、海青、木褐协调。
 *
 * @param palette 港景配色表
 * @returns 五套金属色阶与污渍、铜绿、锈、掉漆、磨白等辅助色
 */
function deriveMetalColors(palette: HarborPalette): MetalAtlasColors {
  return {
    tiers: {
      brass: {
        base: mixHex(palette.brass, palette.gold, 0.34),
        lit: mixHex(palette.gold, palette.cream, 0.34),
        deep: mixHex(palette.brass, palette.rustDark, 0.64)
      },
      bronze: {
        base: mixHex(palette.rustDark, palette.brass, 0.26),
        lit: mixHex(palette.brass, palette.rust, 0.3),
        deep: mixHex(palette.rustDark, palette.ink, 0.42)
      },
      brightCopper: {
        base: mixHex(palette.rust, palette.brass, 0.42),
        lit: mixHex(palette.orange, palette.cream, 0.45),
        deep: mixHex(palette.rustDark, palette.woodDark, 0.45)
      },
      oxidized: {
        base: mixHex(palette.rustDark, palette.hullTeal, 0.42),
        lit: mixHex(palette.brass, palette.rust, 0.4),
        deep: mixHex(palette.ink, palette.waterDeep, 0.35)
      },
      hub: {
        base: mixHex(palette.brass, palette.gold, 0.2),
        lit: mixHex(palette.gold, palette.cream, 0.3),
        deep: mixHex(palette.brass, palette.rustDark, 0.72)
      }
    },
    stain: mixHex(palette.woodDark, palette.rustDark, 0.4),
    stainDeep: mixHex(palette.ink, palette.rustDark, 0.45),
    patina: mixHex(palette.hullTeal, palette.waterDeep, 0.28),
    patinaLight: mixHex(palette.waterLight, palette.cream, 0.25),
    patinaDeep: mixHex(palette.hullTeal, palette.waterDeep, 0.52),
    rust: mixHex(palette.rust, palette.orange, 0.2),
    rustDeep: mixHex(palette.rustDark, palette.ink, 0.22),
    chip: mixHex(palette.black, palette.rustDark, 0.32),
    chipRim: mixHex(palette.rustDark, palette.woodDark, 0.4),
    wearPale: mixHex(palette.gold, palette.cream, 0.35),
    wearWarm: mixHex(palette.brass, palette.cream, 0.55),
    copper: mixHex(palette.gold, palette.brass, 0.52),
    backdrop: mixHex(palette.rustDark, palette.ink, 0.5)
  }
}

// ── 做旧图集配方表（下标 = tile 索引，对应三层叶片与轴座） ────────────

/**
 * 19 个 tile 的做旧配方（各字段为「处数」而非密度系数，方便按 1x 可读性逐根手工分配）
 *
 * - stains：大块暗褐 / 青黑污渍晕；每根针恒定在近轴座根部有一处，其余优先落在背面或刃缘。
 * - patinaSpots：大尺度青绿铜绿斑（带粉状结晶、深色核心与轴向流痕）；主针 2–4 处，集中在
 *   顶面可见的露出段，保留约六成干净旧黄铜底。
 * - chipSpots：顶面黑褐掉漆缺口（带裸铜亮边与氧化晕）；主针 1–2 处、副针 1–2 处、小刺 1 处。
 * - rustSpots：依附铜绿 / 掉漆附近的暖锈小簇（0–2 处）。
 * - scuffs：顶面长擦亮条数（贴图还会叠加棱线磨白、细划与反面补充做旧，见 paintScuffs）。
 */
const METAL_TILE_SPECS: readonly MetalTileSpec[] = [
  // 0 东：主针 · 旧黄铜（较干净，作主层基准）
  { kind: 'brass', stains: 2, patinaSpots: 3, rustSpots: 1, chipSpots: 1, scuffs: 4 },
  // 1 南：主针 · 做旧更重（3 处铜绿 + 2 处掉漆）
  { kind: 'brass', stains: 2, patinaSpots: 3, rustSpots: 1, chipSpots: 2, scuffs: 4 },
  // 2 西：主针 · 暗部与根部污渍略重
  { kind: 'brass', stains: 3, patinaSpots: 3, rustSpots: 2, chipSpots: 2, scuffs: 3 },
  // 3 北：主针 · 铜绿与锈最明显
  { kind: 'brass', stains: 2, patinaSpots: 3, rustSpots: 2, chipSpots: 2, scuffs: 3 },
  // 4 上：主针 · 擦亮较多、铜绿克制，作为顶层较亮的旧黄铜
  { kind: 'brass', stains: 1, patinaSpots: 2, rustSpots: 0, chipSpots: 1, scuffs: 5 },
  // 5 下：主针 · 底部潮湿氧化更重
  { kind: 'brass', stains: 3, patinaSpots: 3, rustSpots: 2, chipSpots: 2, scuffs: 3 },
  // 6–9 副针 · 暗古铜（45° / 225° 上层略亮，135° / 315° 下层更暗更哑）
  { kind: 'bronze', stains: 3, patinaSpots: 3, rustSpots: 1, chipSpots: 1, scuffs: 3 },
  { kind: 'bronze', stains: 3, patinaSpots: 3, rustSpots: 2, chipSpots: 2, scuffs: 2 },
  { kind: 'bronze', stains: 2, patinaSpots: 2, rustSpots: 1, chipSpots: 1, scuffs: 3 },
  { kind: 'bronze', stains: 3, patinaSpots: 3, rustSpots: 2, chipSpots: 2, scuffs: 2 },
  // 10–17 小刺（角度升序）：偶数 = 上翘亮旧铜，奇数 = 下俯氧化暗铜
  { kind: 'brightCopper', stains: 1, patinaSpots: 1, rustSpots: 0, chipSpots: 1, scuffs: 2 },
  { kind: 'oxidized', stains: 3, patinaSpots: 3, rustSpots: 2, chipSpots: 1, scuffs: 1 },
  { kind: 'brightCopper', stains: 1, patinaSpots: 2, rustSpots: 1, chipSpots: 1, scuffs: 2 },
  { kind: 'oxidized', stains: 3, patinaSpots: 3, rustSpots: 1, chipSpots: 2, scuffs: 1 },
  { kind: 'brightCopper', stains: 2, patinaSpots: 1, rustSpots: 0, chipSpots: 1, scuffs: 2 },
  { kind: 'oxidized', stains: 3, patinaSpots: 3, rustSpots: 2, chipSpots: 2, scuffs: 1 },
  { kind: 'brightCopper', stains: 1, patinaSpots: 2, rustSpots: 1, chipSpots: 1, scuffs: 2 },
  { kind: 'oxidized', stains: 3, patinaSpots: 3, rustSpots: 1, chipSpots: 1, scuffs: 1 },
  // 18 轴座 · 深古铜底座到旧黄铜帽顶的专用 tile（由 paintHubTile 独绘）
  { kind: 'hub', stains: 0, patinaSpots: 4, rustSpots: 2, chipSpots: 3, scuffs: 3 }
]

// ── 做旧纹理绘制工具 ──────────────────────────────────────────────────

/**
 * 取 [-1, 1) 内的有符号随机数（用于随机歪斜方向与小角度旋转）
 *
 * @param rng 随机源
 * @returns −1（含）到 1（不含）之间的随机数
 */
function randomSigned(rng: () => number): number {
  return rng() * 2 - 1
}

/**
 * 确定性伪随机（mulberry32 变体）：同一 seed 每次重绘出完全一致的做旧图案
 *
 * @param seed 32 位种子
 * @returns 每次调用返回 [0, 1) 的随机数
 */
function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0
  return (): number => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), 1 | state)
    value ^= value + Math.imul(value ^ (value >>> 7), 61 | value)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * 为每个 tile 派生固定且互不相同的种子
 *
 * @param tileIndex tile 索引
 * @returns 32 位无符号种子
 */
function tileSeed(tileIndex: number): number {
  return (Math.imul(tileIndex + 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0
}

/**
 * 在给定区间内取随机值
 *
 * @param rng 随机源
 * @param min 最小值
 * @param max 最大值
 * @returns [min, max) 内的随机数
 */
function randomRange(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng()
}

/**
 * 把数值夹紧到指定区间
 *
 * @param value 原值
 * @param min 下界
 * @param max 上界
 * @returns 夹紧后的值
 */
function clampNumber(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

/**
 * 判断是否为第三层小刺的做旧配方（亮旧铜 / 氧化暗铜）
 *
 * @param kind 金属色阶种类
 * @returns 是否小刺
 */
function isSplinterKind(kind: MetalTileKind): boolean {
  return kind === 'brightCopper' || kind === 'oxidized'
}

/**
 * 画一团边缘完全消散的软晕（污渍、氧化晕、锈晕、反光带的柔化底）
 *
 * @param ctx 2D 上下文（当前已平移到 tile 原点）
 * @param x 晕中心 x（tile 像素）
 * @param y 晕中心 y（tile 像素）
 * @param radiusX 长半轴（像素）
 * @param radiusY 短半轴（像素）
 * @param rotation 旋转弧度
 * @param color 基色（#rrggbb）
 * @param alpha 中心不透明度（0–1）
 */
function paintSoftBlob(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  rotation: number,
  color: string,
  alpha: number
): void {
  const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, radiusX)
  gradient.addColorStop(0, withAlpha(color, alpha))
  gradient.addColorStop(0.55, withAlpha(color, alpha * 0.6))
  gradient.addColorStop(1, withAlpha(color, 0))
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(rotation)
  ctx.scale(1, radiusY / radiusX)
  ctx.fillStyle = gradient
  ctx.beginPath()
  ctx.arc(0, 0, radiusX, 0, TAU)
  ctx.fill()
  ctx.restore()
}

/**
 * 画一块边缘清晰的不规则有机斑块（铜绿主斑、掉漆核、锈粒与剥落碎屑共用）
 *
 * 以 9–11 个随机半径的角点围成不规则椭圆，再以与填充同色的粗描边把尖角磨圆，
 * 形成在 4× 降采样后仍具有实心轮廓的大色块，而不是散点噪声。
 *
 * @param ctx 2D 上下文
 * @param cx 斑中心 x（tile 像素）
 * @param cy 斑中心 y（tile 像素）
 * @param radiusX 长半轴（像素）
 * @param radiusY 短半轴（像素）
 * @param rotation 旋转弧度
 * @param color 基色（#rrggbb）
 * @param alpha 不透明度（0–1）
 * @param rng 随机源（决定边缘起伏）
 */
function paintOrganicBlob(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radiusX: number,
  radiusY: number,
  rotation: number,
  color: string,
  alpha: number,
  rng: () => number
): void {
  const corners = 9 + Math.floor(rng() * 3)
  ctx.save()
  ctx.translate(cx, cy)
  ctx.rotate(rotation)
  ctx.scale(1, radiusY / radiusX)
  ctx.beginPath()
  for (let corner = 0; corner < corners; corner++) {
    const angle = (corner / corners) * TAU + randomSigned(rng) * 0.12
    const reach = radiusX * (0.72 + rng() * 0.46)
    const px = Math.cos(angle) * reach
    const py = Math.sin(angle) * reach
    if (corner === 0) ctx.moveTo(px, py)
    else ctx.lineTo(px, py)
  }
  ctx.closePath()
  ctx.fillStyle = withAlpha(color, Math.min(1, alpha))
  ctx.strokeStyle = withAlpha(color, Math.min(1, alpha))
  ctx.lineWidth = 2.4
  ctx.fill()
  ctx.stroke()
  ctx.restore()
}

/**
 * 画一条带氧化流痕感的铜绿水痕：沿轴向向尖端拖出一串渐细的柔和印记与末端小滴
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param color 流痕颜色（铜青）
 * @param startX 起点 x
 * @param startY 起点 y
 * @param length 沿 +x 拖出的长度（tile 像素）
 * @param width 起始宽度（tile 像素）
 * @param alpha 起点不透明度
 */
function paintAxialDrip(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  color: string,
  startX: number,
  startY: number,
  length: number,
  width: number,
  alpha: number
): void {
  const stamps = 8
  const bend = randomSigned(rng) * 4.5
  for (let stamp = 0; stamp < stamps; stamp++) {
    const t = stamp / (stamps - 1)
    const x = startX + length * t
    const y = startY + bend * t * t
    const half = Math.max(1.1, width * 0.5 * (1 - t * 0.86))
    paintSoftBlob(ctx, x, y, half * 1.9, half, 0, color, alpha * (1 - t * 0.42))
  }
  paintSoftBlob(
    ctx,
    startX + length,
    startY + bend,
    width * 0.34,
    width * 0.3,
    0,
    color,
    alpha * 0.82
  )
}

/**
 * 画一处大尺度铜绿斑簇：深色氧化晕 + 深青绿底层 + 两块叠出的铜青主斑 + 浅色粉状铜绿 +
 * 深色蚀坑 + 周围粉粒。各层为实心或高不透明度有机块，保证在 1x 下仍能读出冷色斑。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 做旧金属派生色
 * @param cx 斑中心 x（tile 像素）
 * @param cy 斑中心 y（tile 像素）
 * @param radiusX 长半轴（tile 像素）
 * @param radiusY 短半轴（tile 像素）
 * @param rotation 旋转弧度
 * @param strength 不透明度总强度系数（约 0.7–1.0）
 */
function paintVerdigrisCluster(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  cx: number,
  cy: number,
  radiusX: number,
  radiusY: number,
  rotation: number,
  strength: number
): void {
  const scale = Math.min(1, strength)
  // 湿润的深色氧化晕，把周围黄铜压出旧斑
  paintSoftBlob(
    ctx,
    cx,
    cy,
    radiusX * 2.1,
    radiusY * 2.05,
    rotation,
    colors.stainDeep,
    0.38 * scale
  )
  paintSoftBlob(
    ctx,
    cx + radiusX * 0.12,
    cy + radiusY * 0.08,
    radiusX * 1.58,
    radiusY * 1.52,
    rotation + 0.2,
    colors.patinaDeep,
    0.46 * scale
  )
  // 深青绿氧化底层
  paintOrganicBlob(
    ctx,
    cx,
    cy,
    radiusX * 1.12,
    radiusY * 1.1,
    rotation,
    colors.patinaDeep,
    0.84 * scale,
    rng
  )
  // 铜青主斑（两块错落叠出有机轮廓）
  paintOrganicBlob(
    ctx,
    cx - radiusX * 0.1,
    cy - radiusY * 0.04,
    radiusX * 0.9,
    radiusY * 0.86,
    rotation - 0.15,
    colors.patina,
    0.94 * scale,
    rng
  )
  paintOrganicBlob(
    ctx,
    cx + radiusX * 0.36,
    cy + radiusY * 0.18,
    radiusX * 0.52,
    radiusY * 0.56,
    rotation + 0.5,
    colors.patina,
    0.88 * scale,
    rng
  )
  // 浅色粉状铜绿结壳（偏左上受光）与深色蚀孔
  paintOrganicBlob(
    ctx,
    cx - radiusX * 0.24,
    cy - radiusY * 0.2,
    radiusX * 0.34,
    radiusY * 0.3,
    rotation + 0.25,
    colors.patinaLight,
    0.68 * scale,
    rng
  )
  paintOrganicBlob(
    ctx,
    cx + radiusX * 0.12,
    cy - radiusY * 0.38,
    radiusX * 0.17,
    radiusY * 0.17,
    rotation + 0.1,
    colors.patinaLight,
    0.58 * scale,
    rng
  )
  paintOrganicBlob(
    ctx,
    cx + radiusX * 0.14,
    cy + radiusY * 0.12,
    radiusX * 0.26,
    radiusY * 0.24,
    rotation + 0.3,
    colors.patinaDeep,
    0.8 * scale,
    rng
  )
  // 周围少量粉状铜绿结晶
  const dust = 2 + Math.floor(rng() * 2)
  for (let speck = 0; speck < dust; speck++) {
    const angle = rng() * TAU
    const reach = radiusX * randomRange(rng, 0.96, 1.5)
    const dx = cx + Math.cos(angle) * reach
    const dy = cy + Math.sin(angle) * radiusY * randomRange(rng, 0.96, 1.5)
    ctx.fillStyle = withAlpha(
      rng() < 0.3 ? colors.patinaLight : colors.patina,
      Math.min(1, randomRange(rng, 0.42, 0.7) * scale)
    )
    ctx.beginPath()
    ctx.arc(dx, dy, randomRange(rng, 1.1, 2.3), 0, TAU)
    ctx.fill()
  }
}

/**
 * 画一处掉漆 / 氧化缺口：外晕 → 暗铜外圈 → 裸铜亮边 → 偏移深褐黑核 → 高光粒与碎屑
 *
 * 裸铜亮边先以偏左上的较大亮铜斑画出，再用向右下偏移的深色核覆盖，只露出左上月牙形
 * 的一线裸铜；在浅色旧黄铜上读作「掉漆露出底铜」的深色缺口，而不是纯黑脏点。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 做旧金属派生色
 * @param x 缺口中心 x（tile 像素）
 * @param y 缺口中心 y（tile 像素）
 * @param radiusX 核长半轴（tile 像素）
 * @param radiusY 核短半轴（tile 像素）
 * @param rotation 旋转弧度
 */
function paintPaintChip(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  rotation: number
): void {
  // 深褐氧化外晕（比核大一圈，柔和过渡）
  paintSoftBlob(ctx, x, y, radiusX * 2.15, radiusY * 2.1, rotation, colors.chipRim, 0.48)
  paintSoftBlob(
    ctx,
    x + radiusX * 0.1,
    y + radiusY * 0.1,
    radiusX * 1.55,
    radiusY * 1.62,
    rotation,
    colors.stainDeep,
    0.4
  )
  // 暗铜外唇
  paintOrganicBlob(
    ctx,
    x + radiusX * 0.05,
    y + radiusY * 0.04,
    radiusX * 1.08,
    radiusY * 1.06,
    rotation + 0.08,
    colors.chipRim,
    0.92,
    rng
  )
  // 裸铜亮边（左上）——随后被偏右下的深色核部分覆盖，露出月牙
  paintOrganicBlob(
    ctx,
    x - radiusX * 0.17,
    y - radiusY * 0.17,
    radiusX * 1.0,
    radiusY * 0.98,
    rotation,
    colors.copper,
    0.94,
    rng
  )
  // 深褐近黑核（两层叠加更沉，但不是纯黑）
  paintOrganicBlob(
    ctx,
    x + radiusX * 0.08,
    y + radiusY * 0.08,
    radiusX * 0.92,
    radiusY * 0.9,
    rotation + 0.1,
    colors.chip,
    0.97,
    rng
  )
  paintOrganicBlob(
    ctx,
    x + radiusX * 0.16,
    y + radiusY * 0.14,
    radiusX * 0.68,
    radiusY * 0.66,
    rotation + 0.22,
    colors.chip,
    0.96,
    rng
  )
  // 裸铜边上的一点高光粒
  paintOrganicBlob(
    ctx,
    x - radiusX * 0.64,
    y - radiusY * 0.5,
    radiusX * 0.17,
    radiusY * 0.15,
    rotation - 0.1,
    colors.wearPale,
    0.85,
    rng
  )
  // 一小粒剥落碎屑
  const flakes = 1 + Math.floor(rng() * 2)
  for (let flake = 0; flake < flakes; flake++) {
    const dx = x + randomSigned(rng) * radiusX * 1.5
    const dy = y + randomSigned(rng) * radiusY * 1.5
    paintOrganicBlob(
      ctx,
      dx,
      dy,
      randomRange(rng, 1.5, 3.1),
      randomRange(rng, 1.1, 2.2),
      rng() * TAU,
      rng() < 0.5 ? colors.chip : colors.chipRim,
      0.82,
      rng
    )
  }
}

/**
 * 画一条沿轴向略弯的磨亮擦痕（宽柔光底 + 亮芯线 + 细高光丝）
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param color 亮线颜色（暖磨白 / 旧金）
 * @param x0 起点 x
 * @param y0 起点 y
 * @param length 沿 +x 长度
 * @param rise 终点相对起点的 y 偏移
 * @param width 亮芯线宽
 * @param alpha 亮芯线不透明度
 */
function paintLongScuff(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  color: string,
  x0: number,
  y0: number,
  length: number,
  rise: number,
  width: number,
  alpha: number
): void {
  const bend = randomSigned(rng) * 2.4
  // 宽柔光底：被擦亮的金属微微泛光
  ctx.strokeStyle = withAlpha(color, Math.min(1, alpha * 0.3))
  ctx.lineWidth = width * 2.4
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.quadraticCurveTo(x0 + length * 0.52, y0 + rise * 0.4 + bend, x0 + length, y0 + rise)
  ctx.stroke()
  // 亮芯
  ctx.strokeStyle = withAlpha(color, Math.min(1, alpha))
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x0 + length * 0.04, y0 + rise * 0.02)
  ctx.quadraticCurveTo(
    x0 + length * 0.52,
    y0 + rise * 0.42 + bend,
    x0 + length * 0.97,
    y0 + rise * 0.97
  )
  ctx.stroke()
  // 细高光丝（偏上一点）
  ctx.strokeStyle = withAlpha(color, Math.min(1, alpha * 0.6))
  ctx.lineWidth = Math.max(0.7, width * 0.32)
  ctx.beginPath()
  ctx.moveTo(x0 + length * 0.18, y0 + rise * 0.1 - width * 0.3)
  ctx.quadraticCurveTo(
    x0 + length * 0.56,
    y0 + rise * 0.42 + bend - width * 0.3,
    x0 + length * 0.86,
    y0 + rise * 0.82 - width * 0.22
  )
  ctx.stroke()
}

// ── 叶片做旧各层（按 1x 可读性重新设计：大块、局部、少而准） ─────────

/**
 * 铺旧金属底色与轴向 / 横向明暗（做旧第 1 层）
 *
 * - 轴向：根尖深古铜暗 → 中段旧金属本色 → 尖端磨亮浅一阶；所有颜色直接以实色插值，
 *   不再用大面积半透明提亮，避免在强 HUD 光下被洗成纯金。
 * - 横向：canvas 上半（背面、底棱与背光半面）压成深古铜 / 深褐，下半（顶面主视面）保持
 *   金属本色并在 W+ 脊线附近稍亮，顶 / 底 V+ 接缝略压暗作积垢边。常亮顶面保留为干净底。
 *
 * @param ctx 2D 上下文
 * @param spec 当前 tile 的做旧配方
 * @param colors 图集派生色
 * @param tier 当前金属色阶
 */
function paintMetalBase(
  ctx: CanvasRenderingContext2D,
  spec: MetalTileSpec,
  colors: MetalAtlasColors,
  tier: MetalTierColors
): void {
  const width = TILE_WIDTH
  const height = TILE_HEIGHT
  const splinter = isSplinterKind(spec.kind)

  ctx.fillStyle = tier.base
  ctx.fillRect(0, 0, width, height)

  // ── 轴向：实色渐变（根部古铜积垢 → 金属本色 → 尖端磨亮） ──
  const rootDark = mixHex(tier.deep, colors.chip, splinter ? 0.16 : 0.26)
  const along = ctx.createLinearGradient(0, 0, width, 0)
  along.addColorStop(0, rootDark)
  along.addColorStop(0.1, mixHex(tier.deep, colors.chip, 0.1))
  along.addColorStop(0.23, tier.deep)
  along.addColorStop(0.4, mixHex(tier.deep, tier.base, 0.68))
  along.addColorStop(0.56, tier.base)
  along.addColorStop(0.8, mixHex(tier.base, tier.lit, 0.5))
  along.addColorStop(1, mixHex(tier.base, tier.lit, 0.82))
  ctx.fillStyle = along
  ctx.fillRect(0, 0, width, height)

  // ── 横向：背面 / 底棱压成深古铜；顶面留亮并在 W+ 脊线（canvas y≈0.82 高度）附近微亮 ──
  const face = ctx.createLinearGradient(0, 0, 0, height)
  face.addColorStop(0, withAlpha(tier.deep, 0.55))
  face.addColorStop(0.07, withAlpha(tier.deep, 0.2))
  face.addColorStop(0.3, withAlpha(tier.deep, 0.36))
  face.addColorStop(0.47, withAlpha(tier.deep, 0.34))
  face.addColorStop(0.52, withAlpha(tier.base, 0.05))
  face.addColorStop(0.64, withAlpha(tier.lit, 0.1))
  face.addColorStop(0.82, withAlpha(tier.lit, 0.18))
  face.addColorStop(0.93, withAlpha(tier.lit, 0.11))
  face.addColorStop(1, withAlpha(tier.deep, 0.44))
  ctx.fillStyle = face
  ctx.fillRect(0, 0, width, height)
}

/**
 * 大尺度旧污渍与氧化晕（做旧第 2 层）
 *
 * 每根针恒定在近轴座 / 根部有一大团深褐或青黑软晕（在 1x 下紧贴轴座边缘可读）；
 * 其余 stains 数轮流落在背面（给侧视 / 仰视加深旧感）与顶面的刃缘一侧（局部窄带状），
 * 留出大片干净的旧金属顶面。不做满屏细噪点。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 图集派生色
 * @param spec 当前 tile 的做旧配方
 */
function paintStains(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  spec: MetalTileSpec
): void {
  const splinter = isSplinterKind(spec.kind)
  const ray = spec.kind === 'bronze'
  // ── 近轴座根部的深色氧化晕（一定存在；落在顶面可见区的根部一侧） ──
  const rootXMin = splinter ? 84 : ray ? 50 : 48
  const rootXMax = splinter ? 108 : ray ? 78 : 74
  const rootX = randomRange(rng, rootXMin, rootXMax)
  const rootY = rng() < 0.56 ? randomRange(rng, 68, 82) : randomRange(rng, 102, 118)
  const rootRx = splinter ? randomRange(rng, 22, 32) : randomRange(rng, 34, 48)
  const rootRy = splinter ? randomRange(rng, 10, 15) : randomRange(rng, 14, 21)
  paintSoftBlob(
    ctx,
    rootX,
    rootY,
    rootRx,
    rootRy,
    randomSigned(rng) * 0.24,
    rng() < 0.55 ? colors.stainDeep : colors.stain,
    randomRange(rng, 0.42, 0.56)
  )
  // 硬一点的暗褐积垢核，避免纯柔雾看不清
  paintOrganicBlob(
    ctx,
    rootX + randomSigned(rng) * 6,
    rootY + randomSigned(rng) * 4,
    rootRx * randomRange(rng, 0.22, 0.3),
    rootRy * randomRange(rng, 0.26, 0.34),
    randomSigned(rng) * 0.5,
    rng() < 0.5 ? colors.stain : colors.stainDeep,
    0.44,
    rng
  )

  // ── 其余污渍晕：背面大团旧晕 / 顶面刃缘窄带交替 ──
  for (let index = 1; index < spec.stains; index++) {
    if (index % 2 === 1) {
      // 背面（canvas 上半）：大片旧色软晕，仿佛潮气长期积在背光面
      paintSoftBlob(
        ctx,
        randomRange(rng, 78, 200),
        randomRange(rng, 22, 46),
        randomRange(rng, 36, 60),
        randomRange(rng, 13, 21),
        randomSigned(rng) * 0.25,
        rng() < 0.6 ? colors.stainDeep : colors.stain,
        randomRange(rng, 0.38, 0.52)
      )
    } else {
      // 顶面一侧刃缘的窄带旧渍（不盖住中央干净底面）
      const edgeY = rng() < 0.5 ? randomRange(rng, 68, 79) : randomRange(rng, 105, 116)
      paintSoftBlob(
        ctx,
        randomRange(rng, 106, 204),
        edgeY,
        randomRange(rng, 20, 34),
        randomRange(rng, 6, 10),
        randomSigned(rng) * 0.16,
        colors.stainDeep,
        randomRange(rng, 0.28, 0.4)
      )
    }
  }
}

/**
 * 锤打 / 拉丝反光带（做旧第 2 层之后的金属光泽）
 *
 * 在顶面干净旧金属底上叠 2–3 条宽而柔的暖金反光带与细亮芯，背面叠 1 条暗反光带，
 * 强化「有分量的旧黄铜」而不是发光贴纸：亮带用本色浅一阶（tier.lit / wearWarm），
 * 不用白色，且低不透明度。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param tier 当前金属色阶
 * @param colors 图集派生色
 * @param spec 当前 tile 的做旧配方
 */
function paintRolledSheen(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  tier: MetalTierColors,
  colors: MetalAtlasColors,
  spec: MetalTileSpec
): void {
  const width = TILE_WIDTH
  const pad = TILE_PADDING
  const splinter = isSplinterKind(spec.kind)
  const ray = spec.kind === 'bronze'
  const bands = splinter ? 2 : ray ? 2 : 3
  for (let index = 0; index < bands; index++) {
    const x0 = randomRange(rng, splinter ? 106 : 74, splinter ? 150 : 122)
    const length = Math.min(
      randomRange(rng, splinter ? 48 : 70, splinter ? 92 : 128),
      width - pad - 2 - x0
    )
    const y0 = randomRange(rng, 86, 108)
    const bend = randomSigned(rng) * 3.5
    const tilt = randomSigned(rng) * 2.2
    ctx.strokeStyle = withAlpha(tier.lit, randomRange(rng, 0.14, 0.24))
    ctx.lineWidth = randomRange(rng, 6, 11)
    ctx.beginPath()
    ctx.moveTo(x0, y0)
    ctx.quadraticCurveTo(x0 + length * 0.5, y0 + bend, x0 + length, y0 + tilt)
    ctx.stroke()
    ctx.strokeStyle = withAlpha(colors.wearWarm, randomRange(rng, 0.22, 0.36))
    ctx.lineWidth = randomRange(rng, 1.4, 2.6)
    ctx.beginPath()
    ctx.moveTo(x0 + length * 0.14, y0 - 0.4)
    ctx.quadraticCurveTo(x0 + length * 0.52, y0 + bend - 0.3, x0 + length * 0.9, y0 + tilt - 0.2)
    ctx.stroke()
  }
  // 背面一条暗反光带（与浅色顶面形成金属折面）
  ctx.strokeStyle = withAlpha(tier.deep, 0.24)
  ctx.lineWidth = randomRange(rng, 5, 9)
  ctx.beginPath()
  ctx.moveTo(randomRange(rng, 84, 132), randomRange(rng, 26, 38))
  ctx.quadraticCurveTo(
    randomRange(rng, 128, 168),
    randomRange(rng, 20, 38),
    randomRange(rng, 168, 204),
    randomRange(rng, 26, 42)
  )
  ctx.stroke()
}

/** 一处大铜绿斑在 tile 中的位置与尺度（供掉漆 / 锈斑避让与依附） */
interface PatinaCenter {
  readonly x: number
  readonly y: number
  readonly rx: number
  readonly ry: number
}

/**
 * 在顶面可见区布置并绘制大尺度铜绿斑簇（做旧第 3 层）
 *
 * 按 patinaSpots 处数沿露出段均匀分槽再抖动，避免挤成一团；每处选在靠 V+ 刃缘、
 * 跨 W+ 脊线或靠 V− 底棱的一侧，保证在 1x 下是一枚清晰的冷色点。每处的尺度：
 * 主针长半轴约 16–23px、副针约 14–21px、氧化小刺约 15–22px、亮铜小刺约 10–16px
 * （tile 像素；约合几何轴向 2–3px、横向 1.5–2.5px）。此外在背面（canvas 上半）另画一大块
 * 暗处铜绿，供侧视 / 背面时读出旧铜的深层氧化。最后 72% 的斑簇朝尖端拖出短流痕。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 图集派生色
 * @param spec 当前 tile 的做旧配方
 * @returns 顶面各铜绿斑簇的中心与尺度（供后续掉漆、锈斑避让）
 */
function paintVerdigrisClusters(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  spec: MetalTileSpec
): PatinaCenter[] {
  const splinter = isSplinterKind(spec.kind)
  const ray = spec.kind === 'bronze'
  const centers: PatinaCenter[] = []
  const xMin = splinter ? 104 : ray ? 82 : 78
  const xMax = 232
  const baseRx = spec.kind === 'brass' ? 17.6 : ray ? 16.2 : spec.kind === 'oxidized' ? 17.6 : 12.4
  const count = Math.max(1, spec.patinaSpots)

  for (let index = 0; index < count; index++) {
    const spread = (index + 0.5) / count
    const x = clampNumber(
      xMin + (xMax - xMin) * spread + randomSigned(rng) * (splinter ? 11 : 15),
      xMin - 8,
      xMax + 4
    )
    const rx = Math.max(10, baseRx + randomSigned(rng) * 3.5)
    const ry = rx * randomRange(rng, 0.5, 0.68)
    const roll = rng()
    const rawY =
      roll < 0.34
        ? randomRange(rng, 101, 112)
        : roll < 0.68
          ? randomRange(rng, 86, 98)
          : randomRange(rng, 72, 86)
    const y = clampNumber(rawY, 68 + ry * 0.35, 119 - ry * 0.45)
    const strength =
      spec.kind === 'brightCopper'
        ? randomRange(rng, 0.72, 0.86)
        : spec.kind === 'oxidized'
          ? randomRange(rng, 0.9, 1)
          : randomRange(rng, 0.86, 0.98)
    paintVerdigrisCluster(ctx, rng, colors, x, y, rx, ry, randomSigned(rng) * 0.5, strength)
    if (rng() < 0.72) {
      paintAxialDrip(
        ctx,
        rng,
        colors.patina,
        x + rx * 0.22,
        y + ry * 0.2,
        randomRange(rng, 22, splinter ? 34 : 48),
        randomRange(rng, 4.5, 7.5),
        0.56 * strength
      )
    }
    centers.push({ x, y, rx, ry })
  }

  // 背面的大块旧铜绿：不占顶面留白，只在翻转或侧视时增加旧铜的层次
  paintVerdigrisCluster(
    ctx,
    rng,
    colors,
    randomRange(rng, 92, 198),
    randomRange(rng, 20, 46),
    randomRange(rng, 16, 26),
    randomRange(rng, 9, 13),
    randomSigned(rng) * 0.5,
    0.8
  )
  return centers
}

/**
 * 在顶面布置并绘制黑褐掉漆缺口（做旧第 4 层）
 *
 * 每处是一个大核（主针长半轴约 11–15px tile）而不是小点：先找与已有铜绿、掉漆都隔开的位置，
 * 画出带氧化外晕、暗铜外唇、裸铜月牙亮边、深褐黑核与碎屑的缺口；背面另补 1 处较大的
 * 剥落斑供侧视时读旧。顶面大多为 1–2 处，留出干净旧金属底。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 图集派生色
 * @param spec 当前 tile 的做旧配方
 * @param patinaCenters 已布置的顶面铜绿斑中心（用于避让）
 */
function paintPaintChips(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  spec: MetalTileSpec,
  patinaCenters: readonly PatinaCenter[]
): void {
  const splinter = isSplinterKind(spec.kind)
  const ray = spec.kind === 'bronze'
  const xMin = splinter ? 112 : ray ? 92 : 86
  const xMax = splinter ? 226 : 228
  const placed: { x: number; y: number }[] = []
  const count = Math.max(0, spec.chipSpots)

  for (let index = 0; index < count; index++) {
    let px = randomRange(rng, xMin, xMax)
    let py = randomRange(rng, 74, 113)
    for (let attempt = 0; attempt < 24; attempt++) {
      px = randomRange(rng, xMin, xMax)
      py = randomRange(rng, 74, 113)
      const awayFromPatina = patinaCenters.every(
        (center) => Math.abs(center.x - px) > 46 || Math.abs(center.y - py) > 22
      )
      const awayFromChips = placed.every(
        (other) => Math.abs(other.x - px) > 42 || Math.abs(other.y - py) > 18
      )
      if (awayFromPatina && awayFromChips) break
    }
    placed.push({ x: px, y: py })
    const rx =
      spec.kind === 'oxidized'
        ? randomRange(rng, 10.5, 13.5)
        : spec.kind === 'brightCopper'
          ? randomRange(rng, 8, 10.5)
          : ray
            ? randomRange(rng, 10, 13.5)
            : randomRange(rng, 11.5, 15)
    const ry = rx * randomRange(rng, 0.64, 0.78)
    paintPaintChip(ctx, rng, colors, px, py, rx, ry, randomSigned(rng) * 0.28)
  }

  // 背面剥落斑：更大、更旧，侧视时与顶面缺口共同形成金属的厚度感
  paintPaintChip(
    ctx,
    rng,
    colors,
    randomRange(rng, 96, 190),
    randomRange(rng, 24, 44),
    splinter ? randomRange(rng, 8, 11) : randomRange(rng, 10, 15),
    splinter ? randomRange(rng, 5.5, 7.5) : randomRange(rng, 7, 10),
    randomSigned(rng) * 0.35
  )
}

/**
 * 暖锈斑小簇：靠近铜绿边缘或根部氧化区的橙褐锈点（做旧第 5 层）
 *
 * 每簇先铺锈褐软晕，再点 4–6 粒较大锈粒（2–4.6px tile，已做有机变形），在暖黄铜上
 * 读成零星的橙褐锈点；数量克制，不铺满。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 图集派生色
 * @param spec 当前 tile 的做旧配方
 * @param patinaCenters 顶面铜绿斑中心（锈斑优先依附其边缘，符合铜锈共生的手绘逻辑）
 */
function paintRustSpots(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  spec: MetalTileSpec,
  patinaCenters: readonly PatinaCenter[]
): void {
  const count = Math.max(0, spec.rustSpots)
  for (let index = 0; index < count; index++) {
    let cx = randomRange(rng, 100, 222)
    let cy = randomRange(rng, 74, 113)
    if (patinaCenters.length > 0 && rng() < 0.78) {
      const anchor = patinaCenters[Math.floor(rng() * patinaCenters.length)]
      cx = anchor.x + randomSigned(rng) * anchor.rx * 1.08
      cy = anchor.y + randomSigned(rng) * anchor.ry * 1.12
    }
    cx = clampNumber(cx, 78, 236)
    cy = clampNumber(cy, 68, 118)
    paintSoftBlob(
      ctx,
      cx,
      cy,
      randomRange(rng, 12, 18),
      randomRange(rng, 7, 11),
      randomSigned(rng) * 0.3,
      colors.rustDeep,
      0.46
    )
    const dots = 4 + Math.floor(rng() * 3)
    for (let dot = 0; dot < dots; dot++) {
      const dx = cx + randomSigned(rng) * 9
      const dy = cy + randomSigned(rng) * 5.5
      const radius = randomRange(rng, 2.0, 4.6)
      paintOrganicBlob(
        ctx,
        dx,
        dy,
        radius,
        radius * randomRange(rng, 0.55, 0.86),
        rng() * TAU,
        rng() < 0.42 ? colors.rust : colors.rustDeep,
        randomRange(rng, 0.72, 0.9),
        rng
      )
    }
    ctx.fillStyle = withAlpha(colors.rust, 0.86)
    ctx.beginPath()
    ctx.arc(cx + randomSigned(rng) * 3, cy + randomSigned(rng) * 2, 1.5, 0, TAU)
    ctx.fill()
  }
}

/**
 * 少量长擦痕、细划痕、暗发丝划痕与棱线磨白（做旧第 6 层）
 *
 * - 长擦亮条：数量由 spec.scuffs 决定，亮芯线宽 2–3.8px tile、长 55–118px（主针），
 *   带一层宽柔光底与偏上的细高光丝，落在顶面干净旧金属上，缩小后仍是一条暖金磨亮痕；
 * - 细划痕 3 条、暗发丝划痕 2 条，只作少量点缀；
 * - 棱线磨白：V+ 刃缘（canvas 底边内侧）2–3 段、W+ 顶脊 1–2 段、背面刃缘与 V− 底脊各
 *   1 段较淡的磨亮线。线段加宽到 1.2–3.1px 且提高芯线对比，在 1x 下读作金属棱线的旧磨光，
 *   不做连续白边或厚黑边。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 图集派生色
 * @param spec 当前 tile 的做旧配方
 */
function paintScuffs(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  spec: MetalTileSpec
): void {
  const width = TILE_WIDTH
  const height = TILE_HEIGHT
  const pad = TILE_PADDING
  const splinter = isSplinterKind(spec.kind)
  const ray = spec.kind === 'bronze'
  const xMin = splinter ? 98 : ray ? 76 : 68

  // ── 长擦亮条（顶面可见区） ──
  for (let index = 0; index < spec.scuffs; index++) {
    const y = randomRange(rng, 76, 113)
    const x0 = randomRange(rng, xMin, xMin + 48)
    const length = Math.min(
      randomRange(rng, splinter ? 36 : 55, splinter ? 72 : 118),
      width - pad - 2 - x0
    )
    const rise = randomSigned(rng) * 3.2
    const lineWidth = randomRange(rng, splinter ? 1.8 : 2.2, splinter ? 2.8 : 3.8)
    const alpha =
      spec.kind === 'oxidized'
        ? randomRange(rng, 0.34, 0.5)
        : ray
          ? randomRange(rng, 0.44, 0.62)
          : randomRange(rng, 0.52, 0.74)
    paintLongScuff(
      ctx,
      rng,
      rng() < 0.4 ? colors.wearWarm : colors.wearPale,
      x0,
      y,
      length,
      rise,
      lineWidth,
      alpha
    )
  }

  // ── 少数细擦亮线 ──
  for (let index = 0; index < 3; index++) {
    const x0 = randomRange(rng, xMin, width - pad - 40)
    paintLongScuff(
      ctx,
      rng,
      colors.wearWarm,
      x0,
      randomRange(rng, 73, 114),
      randomRange(rng, 12, 34),
      randomSigned(rng) * 4,
      randomRange(rng, 0.8, 1.3),
      randomRange(rng, 0.32, 0.48)
    )
  }

  // ── 两条深褐发丝划痕：像划开氧化层露出的暗缝 ──
  for (let index = 0; index < 2; index++) {
    const x0 = randomRange(rng, xMin + 8, width - pad - 30)
    const y = randomRange(rng, 72, 114)
    ctx.strokeStyle = withAlpha(colors.chip, randomRange(rng, 0.42, 0.58))
    ctx.lineWidth = randomRange(rng, 1.0, 1.6)
    ctx.beginPath()
    ctx.moveTo(x0, y)
    ctx.lineTo(x0 + randomRange(rng, 8, 24), y + randomSigned(rng) * 5)
    ctx.stroke()
  }

  // ── 棱线磨白（分段，不是连续亮边） ──
  const usable = height - pad * 2
  interface WearRidge {
    readonly y: number
    readonly segments: number
    readonly minLength: number
    readonly maxLength: number
    readonly minWidth: number
    readonly maxWidth: number
    readonly alphaMin: number
    readonly alphaMax: number
    readonly color: string
  }
  const ridges: readonly WearRidge[] = [
    // V+ 顶面刃缘（canvas 底边内侧）
    {
      y: height - pad - 1.8,
      segments: splinter ? 2 : 3,
      minLength: splinter ? 22 : 30,
      maxLength: splinter ? 48 : 74,
      minWidth: 2.0,
      maxWidth: 3.1,
      alphaMin: 0.5,
      alphaMax: 0.7,
      color: colors.wearPale
    },
    // W+ 顶脊（canvas 约 0.75 高度）
    {
      y: height - pad - 0.25 * usable,
      segments: splinter ? 1 : 2,
      minLength: 18,
      maxLength: splinter ? 38 : 58,
      minWidth: 1.6,
      maxWidth: 2.6,
      alphaMin: 0.38,
      alphaMax: 0.55,
      color: colors.wearWarm
    },
    // 背面 V+ 刃缘（canvas 顶边内侧，较淡）
    {
      y: pad + 1.9,
      segments: 1,
      minLength: 20,
      maxLength: 50,
      minWidth: 1.4,
      maxWidth: 2.1,
      alphaMin: 0.26,
      alphaMax: 0.38,
      color: colors.wearWarm
    },
    // V− 底脊（canvas 中线附近，更淡）
    {
      y: height - pad - 0.5 * usable,
      segments: 1,
      minLength: 16,
      maxLength: 36,
      minWidth: 1.2,
      maxWidth: 1.8,
      alphaMin: 0.2,
      alphaMax: 0.3,
      color: colors.wearWarm
    }
  ]
  for (const ridge of ridges) {
    for (let segment = 0; segment < ridge.segments; segment++) {
      const length = randomRange(rng, ridge.minLength, ridge.maxLength)
      const x0 = randomRange(rng, xMin, Math.max(xMin + 6, width - pad - 2 - length))
      const lineWidth = randomRange(rng, ridge.minWidth, ridge.maxWidth)
      const alpha =
        randomRange(rng, ridge.alphaMin, ridge.alphaMax) * (spec.kind === 'oxidized' ? 0.78 : 1)
      const y = ridge.y + randomSigned(rng) * 0.7
      ctx.strokeStyle = withAlpha(ridge.color, alpha * 0.3)
      ctx.lineWidth = lineWidth * 2.5
      ctx.beginPath()
      ctx.moveTo(x0, y)
      ctx.lineTo(x0 + length, y + randomSigned(rng) * 0.8)
      ctx.stroke()
      ctx.strokeStyle = withAlpha(ridge.color, alpha)
      ctx.lineWidth = lineWidth
      ctx.beginPath()
      ctx.moveTo(x0 + length * 0.04, y)
      ctx.lineTo(x0 + length * 0.97, y + randomSigned(rng) * 0.8)
      ctx.stroke()
    }
  }
}

/**
 * 金属细砂眼、少量金粉亮点与两点氧化雀斑（做旧第 7 层，收束用）
 *
 * 只保留少量细小麻点与亮点作手绘金属的“呼吸”，不做密集噪点堆叠。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 图集派生色
 * @param tier 当前金属色阶
 * @param spec 当前 tile 的做旧配方
 */
function paintFineSurface(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  tier: MetalTierColors,
  spec: MetalTileSpec
): void {
  const width = TILE_WIDTH
  const height = TILE_HEIGHT
  const pad = TILE_PADDING
  const splinter = isSplinterKind(spec.kind)

  // 少量铸造砂眼 / 氧化小坑
  const pits = splinter ? 6 : 12
  for (let index = 0; index < pits; index++) {
    ctx.fillStyle = withAlpha(rng() < 0.5 ? tier.deep : colors.chip, randomRange(rng, 0.34, 0.54))
    ctx.beginPath()
    ctx.arc(
      randomRange(rng, pad + 4, width - pad - 4),
      randomRange(rng, pad + 4, height - pad - 4),
      randomRange(rng, 0.8, 2.0),
      0,
      TAU
    )
    ctx.fill()
  }
  // 少量金粉亮点（顶面偏多）
  const glints = splinter ? 4 : 7
  for (let index = 0; index < glints; index++) {
    ctx.fillStyle = withAlpha(
      rng() < 0.55 ? tier.lit : colors.wearPale,
      randomRange(rng, 0.38, 0.58)
    )
    ctx.beginPath()
    ctx.arc(
      randomRange(rng, 75, width - pad - 5),
      randomRange(rng, height * 0.53, height - pad - 4),
      randomRange(rng, 0.9, 1.8),
      0,
      TAU
    )
    ctx.fill()
  }
  // 两点很小的氧化雀斑，打破过于均匀的底色
  for (let index = 0; index < 2; index++) {
    paintOrganicBlob(
      ctx,
      randomRange(rng, 96, 220),
      randomRange(rng, 74, 114),
      randomRange(rng, 2.0, 3.4),
      randomRange(rng, 1.3, 2.2),
      rng() * TAU,
      rng() < 0.5 ? colors.patinaDeep : colors.chipRim,
      0.4,
      rng
    )
  }
}

/**
 * 单独绘制中心轴座专属 tile（tile 18）：深古铜底座 → 旧黄铜腰颈 → 圆顶旧黄铜帽
 *
 * canvas 顶部（UV v=1）对应帽顶与顶钮：只保留一圈中等亮度的旧金磨亮（不是亮金珠）；
 * 帽侧为中旧黄铜，帽底凹槽、束腰颈根与底座法兰压成深古铜褐；周向叠加一层掠光并在首尾
 * 压暗以贴合车削接缝。做旧落点：帽底与颈根两团铜绿、底座两侧两团铜绿与锈点、帽侧一小块
 * 铜绿；底座两处与帽肩一处掉漆缺口（带裸铜月牙边）；帽顶与束紧颈的局部磨亮弧线。
 *
 * @param ctx 2D 上下文
 * @param rng 随机源
 * @param colors 图集派生色
 * @param tier 轴座金属色阶
 */
function paintHubTile(
  ctx: CanvasRenderingContext2D,
  rng: () => number,
  colors: MetalAtlasColors,
  tier: MetalTierColors
): void {
  const width = TILE_WIDTH
  const height = TILE_HEIGHT
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, width, height)
  ctx.clip()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  // ── 纵向车削色带：顶部（帽顶 / 顶钮）→ 帽底暗槽 → 腰颈反光 → 底座深古铜 ──
  ctx.fillStyle = tier.deep
  ctx.fillRect(0, 0, width, height)
  const body = ctx.createLinearGradient(0, 0, 0, height)
  body.addColorStop(0, mixHex(tier.lit, colors.wearWarm, 0.25))
  body.addColorStop(0.06, mixHex(tier.lit, tier.base, 0.22))
  body.addColorStop(0.15, tier.base)
  body.addColorStop(0.29, mixHex(tier.base, tier.deep, 0.38))
  body.addColorStop(0.39, mixHex(tier.base, tier.deep, 0.7))
  body.addColorStop(0.47, mixHex(tier.deep, colors.chip, 0.25))
  body.addColorStop(0.515, tier.deep)
  body.addColorStop(0.565, mixHex(tier.deep, tier.base, 0.35))
  body.addColorStop(0.61, tier.deep)
  body.addColorStop(0.67, mixHex(tier.deep, colors.stainDeep, 0.28))
  body.addColorStop(0.8, mixHex(tier.deep, colors.stainDeep, 0.42))
  body.addColorStop(1, mixHex(tier.deep, colors.chip, 0.55))
  ctx.fillStyle = body
  ctx.fillRect(0, 0, width, height)

  // ── 周向掠光（首尾压暗，与 Lathe 周向接缝闭合） ──
  const around = ctx.createLinearGradient(0, 0, width, 0)
  around.addColorStop(0, withAlpha(tier.deep, 0.44))
  around.addColorStop(0.12, withAlpha(tier.lit, 0.04))
  around.addColorStop(0.32, withAlpha(tier.lit, 0.09))
  around.addColorStop(0.5, withAlpha(tier.deep, 0.08))
  around.addColorStop(0.72, withAlpha(tier.lit, 0.06))
  around.addColorStop(0.9, withAlpha(tier.deep, 0.16))
  around.addColorStop(1, withAlpha(tier.deep, 0.44))
  ctx.fillStyle = around
  ctx.fillRect(0, 0, width, height)

  // ── 帽顶与束腰颈的局部磨亮弧（分段、有亮芯与柔光底，而非贯通白线） ──
  const crownSegments: readonly (readonly [number, number, number, number, number, string])[] = [
    [len(rng), 9.5, 66, 3.4, 0.46, colors.wearWarm],
    [len(rng), 12.2, 82, 2.2, 0.36, colors.wearPale],
    [len(rng), 15.8, 50, 2.2, 0.26, colors.wearWarm]
  ]
  for (const [x0, y0, span, lineWidth, alpha, color] of crownSegments) {
    paintLongScuff(ctx, rng, color, x0, y0, span, randomSigned(rng) * 0.6, lineWidth, alpha)
  }
  paintLongScuff(ctx, rng, colors.wearWarm, len(rng), height * 0.555, 58, 0.8, 2.2, 0.4)
  paintLongScuff(ctx, rng, colors.wearPale, len(rng), height * 0.575, 38, -0.6, 1.5, 0.34)

  // ── 帽底暗槽、束腰颈亮环与底座暗槽 ──
  ctx.fillStyle = withAlpha(tier.deep, 0.46)
  ctx.fillRect(0, height * 0.468, width, 2.6)
  ctx.fillStyle = withAlpha(colors.wearWarm, 0.34)
  ctx.fillRect(0, height * 0.56, width, 1.8)
  ctx.fillStyle = withAlpha(colors.chipRim, 0.32)
  ctx.fillRect(0, height * 0.775, width, 3.0)

  // ── 铜绿：帽底两团、底座两侧两团、帽侧一小团 ──
  const spots: readonly (readonly [number, number, number, number, number, number])[] = [
    [
      randomRange(rng, 56, 104),
      randomRange(rng, height * 0.44, height * 0.56),
      randomRange(rng, 22, 32),
      randomRange(rng, 10, 15),
      randomSigned(rng) * 0.3,
      randomRange(rng, 0.82, 0.96)
    ],
    [
      randomRange(rng, 100, 150),
      randomRange(rng, height * 0.46, height * 0.58),
      randomRange(rng, 20, 30),
      randomRange(rng, 9, 14),
      randomSigned(rng) * 0.3,
      randomRange(rng, 0.8, 0.95)
    ],
    [
      randomRange(rng, 166, 218),
      randomRange(rng, height * 0.83, height * 0.93),
      randomRange(rng, 22, 36),
      randomRange(rng, 8, 12),
      randomSigned(rng) * 0.2,
      randomRange(rng, 0.78, 0.92)
    ],
    [
      randomRange(rng, 40, 98),
      randomRange(rng, height * 0.83, height * 0.94),
      randomRange(rng, 18, 30),
      randomRange(rng, 7, 11),
      randomSigned(rng) * 0.2,
      randomRange(rng, 0.72, 0.88)
    ],
    [
      randomRange(rng, 88, 168),
      randomRange(rng, height * 0.25, height * 0.35),
      randomRange(rng, 11, 17),
      randomRange(rng, 7, 10),
      randomSigned(rng) * 0.4,
      randomRange(rng, 0.55, 0.72)
    ]
  ]
  for (const [x, y, rx, ry, rotation, strength] of spots) {
    paintVerdigrisCluster(ctx, rng, colors, x, y, rx, ry, rotation, strength)
  }

  // ── 掉漆缺口：底座两处（大小错落）、帽肩一处 ──
  paintPaintChip(
    ctx,
    rng,
    colors,
    randomRange(rng, 64, 112),
    randomRange(rng, height * 0.84, height * 0.93),
    randomRange(rng, 10, 14),
    randomRange(rng, 5.5, 8),
    randomSigned(rng) * 0.3
  )
  paintPaintChip(
    ctx,
    rng,
    colors,
    randomRange(rng, 152, 204),
    randomRange(rng, height * 0.84, height * 0.93),
    randomRange(rng, 9, 13),
    randomRange(rng, 5, 7.5),
    randomSigned(rng) * 0.3
  )
  paintPaintChip(
    ctx,
    rng,
    colors,
    randomRange(rng, 96, 156),
    randomRange(rng, height * 0.26, height * 0.36),
    randomRange(rng, 7, 10),
    randomRange(rng, 4.5, 6.5),
    randomSigned(rng) * 0.3
  )

  // ── 锈点：颈根与底座各一小簇暖锈 ──
  for (let cluster = 0; cluster < 2; cluster++) {
    const cx = randomRange(rng, 72, 200)
    const cy = randomRange(rng, height * 0.59, height * 0.93)
    paintSoftBlob(
      ctx,
      cx,
      cy,
      randomRange(rng, 10, 15),
      randomRange(rng, 5, 8),
      0,
      colors.rustDeep,
      0.42
    )
    for (let dot = 0; dot < 4; dot++) {
      const radius = randomRange(rng, 2, 4.2)
      paintOrganicBlob(
        ctx,
        cx + randomSigned(rng) * 8,
        cy + randomSigned(rng) * 4,
        radius,
        radius * 0.7,
        rng() * TAU,
        dot % 2 === 0 ? colors.rust : colors.rustDeep,
        randomRange(rng, 0.7, 0.88),
        rng
      )
    }
  }

  // ── 帽侧与腰颈的细磨痕、砂眼与少量金粉 ──
  paintLongScuff(
    ctx,
    rng,
    colors.wearWarm,
    randomRange(rng, 48, 86),
    randomRange(rng, height * 0.17, height * 0.28),
    randomRange(rng, 30, 52),
    randomSigned(rng) * 2.4,
    randomRange(rng, 1.4, 2.0),
    randomRange(rng, 0.3, 0.42)
  )
  for (let index = 0; index < 14; index++) {
    ctx.fillStyle = withAlpha(index % 2 === 0 ? colors.chip : tier.deep, randomRange(rng, 0.3, 0.5))
    ctx.beginPath()
    ctx.arc(
      randomRange(rng, 10, width - 10),
      randomRange(rng, 10, height - 10),
      randomRange(rng, 0.9, 2.0),
      0,
      TAU
    )
    ctx.fill()
  }
  for (let index = 0; index < 4; index++) {
    ctx.fillStyle = withAlpha(
      index % 2 === 0 ? tier.lit : colors.wearPale,
      randomRange(rng, 0.35, 0.55)
    )
    ctx.beginPath()
    ctx.arc(
      randomRange(rng, 14, width - 14),
      randomRange(rng, height * 0.06, height * 0.34),
      randomRange(rng, 1.0, 1.9),
      0,
      TAU
    )
    ctx.fill()
  }
  ctx.restore()
}

/**
 * 在指定区间内取随机横向起点的小工具（供轴座环向磨亮弧使用）
 *
 * @param rng 随机源
 * @returns [16, 120) 内的随机 x
 */
function len(rng: () => number): number {
  return randomRange(rng, 16, 118)
}

/**
 * 绘制单个做旧金属 tile
 *
 * 叶片 tile 的绘制顺序（八层减为七层，以实心大色块为主、少量细节为辅）：
 * 金属底色与明暗 → 大块污渍 / 氧化晕 → 锤打反光带 → 大尺度铜绿斑（含流痕）→ 掉漆缺口 →
 * 锈斑 → 擦亮 / 棱线磨白 → 少量砂眼与金粉。每个 tile 用独立 clip 限制在本格内，
 * 随机量全部由 tile 索引派生的确定性种子决定；轴座 tile 走独立的 paintHubTile。
 *
 * @param ctx 2D 上下文（已平移到当前 tile 左上角）
 * @param spec 当前 tile 的做旧配方
 * @param colors 图集派生色
 * @param tileIndex tile 索引（决定随机种子）
 */
function paintMetalTile(
  ctx: CanvasRenderingContext2D,
  spec: MetalTileSpec,
  colors: MetalAtlasColors,
  tileIndex: number
): void {
  const rng = createSeededRandom(tileSeed(tileIndex))
  const tier = colors.tiers[spec.kind]
  if (spec.kind === 'hub') {
    paintHubTile(ctx, rng, colors, tier)
    return
  }
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, TILE_WIDTH, TILE_HEIGHT)
  ctx.clip()
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  paintMetalBase(ctx, spec, colors, tier)
  paintStains(ctx, rng, colors, spec)
  paintRolledSheen(ctx, rng, tier, colors, spec)
  const patinaCenters = paintVerdigrisClusters(ctx, rng, colors, spec)
  paintPaintChips(ctx, rng, colors, spec, patinaCenters)
  paintRustSpots(ctx, rng, colors, spec, patinaCenters)
  paintScuffs(ctx, rng, colors, spec)
  paintFineSurface(ctx, rng, colors, tier, spec)
  ctx.restore()
}

/**
 * 创建做旧金属图集 CanvasTexture（整个模型只建一次、只绘制一次）
 *
 * 1024×1024 画布先铺深古铜底色（避免 mipmap 在未用 tile 区域渗入透明黑），再按 4 列 × 8 行
 * 逐 tile 平移并绘制 METAL_TILE_SPECS 中的 19 个做旧配方。返回的纹理开启 mipmap 与三线性
 * 过滤、sRGB 色彩空间与 flipY（UV v=0 对齐 canvas 底部），由调用方登记并在 dispose 释放。
 *
 * @param palette 港景配色表
 * @returns 自建的做旧金属图集纹理
 */
function createAgedBrassAtlas(palette: HarborPalette): CanvasTexture {
  const colors = deriveMetalColors(palette)
  const canvas = document.createElement('canvas')
  canvas.width = ATLAS_SIZE
  canvas.height = ATLAS_SIZE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Harbor pointer compass: Canvas 2D context is unavailable')
  context.fillStyle = colors.backdrop
  context.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE)

  for (let index = 0; index < METAL_TILE_SPECS.length; index++) {
    const column = index % ATLAS_COLUMNS
    const row = Math.floor(index / ATLAS_COLUMNS)
    context.save()
    context.translate(column * TILE_WIDTH, row * TILE_HEIGHT)
    paintMetalTile(context, METAL_TILE_SPECS[index], colors, index)
    context.restore()
  }

  const texture = new CanvasTexture(canvas)
  texture.name = 'pointer-compass:aged-brass-atlas'
  texture.colorSpace = SRGBColorSpace
  texture.flipY = true
  texture.anisotropy = 4
  texture.generateMipmaps = true
  texture.minFilter = LinearMipmapLinearFilter
  texture.magFilter = LinearFilter
  return texture
}

// ── UV 映射辅助 ───────────────────────────────────────────────────────

/**
 * 计算指定 tile 在图集中的 UV 可用矩形（已扣除四周安全边距）
 *
 * 图集按「x 向右、y 向下」的 canvas 像素布局；CanvasTexture.flipY=true 时 UV 的 v=0 对齐
 * canvas 底部。因此 tile 的 UV 下界 v0 取自 canvas 下方内边距，上界 v1 取自上方内边距。
 *
 * @param tileIndex tile 索引（0–31，本模型使用 0–18）
 * @returns tile 内可用区域的 UV 矩形
 */
function getTileUvRect(tileIndex: number): UvRect {
  const column = tileIndex % ATLAS_COLUMNS
  const row = Math.floor(tileIndex / ATLAS_COLUMNS)
  const left = column * TILE_WIDTH + TILE_PADDING
  const right = (column + 1) * TILE_WIDTH - TILE_PADDING
  const top = row * TILE_HEIGHT + TILE_PADDING
  const bottom = (row + 1) * TILE_HEIGHT - TILE_PADDING
  return {
    u0: left / ATLAS_SIZE,
    u1: right / ATLAS_SIZE,
    v0: 1 - bottom / ATLAS_SIZE,
    v1: 1 - top / ATLAS_SIZE
  }
}

/**
 * 叶片表面一点的 UV：沿轴向（根 0 → 尖 1）与沿截面菱形环绕周长（0–1）线性映射进 tile
 *
 * @param tile 该叶片的 tile UV 可用矩形
 * @param ratio 轴向归一化位置（0 = 根尖，1 = 叶尖）
 * @param around 菱形截面的环绕比例（0 = +v，0.25 = +w，0.5 = −v，0.75 = −w，1 = 回到 +v）
 * @returns 图集 UV 坐标
 */
function bladeUv(tile: UvRect, ratio: number, around: number): UvPoint {
  return {
    u: tile.u0 + (tile.u1 - tile.u0) * ratio,
    v: tile.v0 + (tile.v1 - tile.v0) * around
  }
}

// ── 叶片剖面采样 ──────────────────────────────────────────────────────

/**
 * 叶片宽度 / 厚度沿轴向的归一化剖面（根尖 0、最宽 / 最厚处 1、叶尖 0）
 *
 * 根段用 `sin(π/2 · u)^p` 从 0 圆滑鼓起到峰值，u=1 处导数为 0 与尖段平顺衔接；
 * 尖段用 `cos(π/2 · s)^p` 从峰值饱满出发，越过中段后加速收细，在叶尖精确收成一点。
 * 宽度与厚度分别用不同指数：宽度后段更早收细（尖更锋利），厚度更晚收薄（侧面仍有体积）。
 *
 * @param t 轴向比例（0 = 根尖，1 = 叶尖）
 * @param rootExponent 根段幂指数
 * @param tipExponent 尖段幂指数
 * @returns 0–1 的剖面缩放因子
 */
function bladeProfileScale(t: number, rootExponent: number, tipExponent: number): number {
  if (t <= 0 || t >= 1) return 0
  if (t <= BLADE_PEAK_RATIO) {
    const rise = t / BLADE_PEAK_RATIO
    return Math.pow(Math.sin((Math.PI / 2) * rise), rootExponent)
  }
  const fall = (t - BLADE_PEAK_RATIO) / (1 - BLADE_PEAK_RATIO)
  return Math.pow(Math.cos((Math.PI / 2) * fall), tipExponent)
}

/**
 * 为单根指针采样一串非退化截面环（根尖与叶尖作为单独的两个收束点，不在此列）
 *
 * 根段 5 个采样 + 尖段 8 个采样（均含最宽处一次，尖段末项 0.94 后直接收至叶尖），
 * 共 13 个环；每个站位同时记录轴向比例供 UV 使用。
 *
 * @param profile 叶片造型参数
 * @returns 自根部到尖端排列的截面站位（13 个）
 */
function collectBladeStations(profile: PointerProfile): BladeStation[] {
  const span = profile.length - BLADE_START_RADIUS
  const ratios: number[] = []
  for (const sample of BLADE_ROOT_SAMPLES) ratios.push(sample * BLADE_PEAK_RATIO)
  for (const sample of BLADE_TIP_SAMPLES) {
    ratios.push(BLADE_PEAK_RATIO + sample * (1 - BLADE_PEAK_RATIO))
  }
  return ratios.map((ratio) => ({
    ratio,
    radial: BLADE_START_RADIUS + span * ratio,
    halfWidth:
      profile.halfWidth *
      bladeProfileScale(ratio, BLADE_ROOT_WIDTH_EXPONENT, BLADE_TIP_WIDTH_EXPONENT),
    halfThickness:
      profile.halfThick *
      bladeProfileScale(ratio, BLADE_ROOT_THICKNESS_EXPONENT, BLADE_TIP_THICKNESS_EXPONENT)
  }))
}

/**
 * 把轴向距离、横向偏移与法向偏移映射到叶片所在的世界局部坐标
 *
 * 原点额外叠加 profile.originY：副针与小刺靠它在 Y 方向分层叠放（抬高 / 压低），
 * 并且由于 uDir / wDir 携带仰角，离中心越远其高度越是上翘或下俯。
 *
 * @param profile 叶片造型参数（提供右手正交基 v / w / u 与基点高度）
 * @param radial 沿指针轴向到中心的距离（px）
 * @param lateral 沿 v 方向的横向偏移（px）
 * @param lift 沿 w 方向的法向偏移（px）
 * @returns 根组局部坐标系中的点
 */
function bladePoint(
  profile: PointerProfile,
  radial: number,
  lateral: number,
  lift: number
): Point3 {
  const { uDir, vDir, wDir, originY } = profile
  return [
    uDir[0] * radial + vDir[0] * lateral + wDir[0] * lift,
    originY + uDir[1] * radial + vDir[1] * lateral + wDir[1] * lift,
    uDir[2] * radial + vDir[2] * lateral + wDir[2] * lift
  ]
}

/**
 * 生成一个叶片截面的四个菱形顶点及其 UV
 *
 * 顶点按截面逆时针排列：[+v（横脊）, +w（上脊）, −v（横脊）, −w（下脊）]；
 * 相邻两环按同一顺序相连即得朝外的四个折面：+v→+w 与 +w→−v 为主视面（顶面），
 * −v→−w 与 −w→+v 为背面。UV 的环绕坐标 s 依次为 0、0.25、0.5、0.75，另存 s=1 的
 * 闭合 +v 副本给带 3 的末端角点使用。
 *
 * @param profile 叶片造型参数
 * @param station 截面站位（含轴向比例与半宽 / 半厚）
 * @param tile 该叶片的 tile UV 可用矩形
 * @returns 四个顶点与五个环绕 UV（第四项之后多一个 s=1 的闭合 UV）
 */
function createBladeRing(profile: PointerProfile, station: BladeStation, tile: UvRect): BladeRing {
  const { radial, halfWidth, halfThickness, ratio } = station
  return {
    points: [
      bladePoint(profile, radial, halfWidth, 0),
      bladePoint(profile, radial, 0, halfThickness),
      bladePoint(profile, radial, -halfWidth, 0),
      bladePoint(profile, radial, 0, -halfThickness)
    ],
    uvs: [
      bladeUv(tile, ratio, 0),
      bladeUv(tile, ratio, 0.25),
      bladeUv(tile, ratio, 0.5),
      bladeUv(tile, ratio, 0.75),
      bladeUv(tile, ratio, 1)
    ]
  }
}

/**
 * 把一个三角面的三个顶点坐标与对应 UV 成对追加到同一材质色阶桶
 *
 * @param bucket 目标色阶桶（坐标与 UV 同步增长）
 * @param a 顶点 A 的位置
 * @param uvA 顶点 A 的 UV
 * @param b 顶点 B 的位置
 * @param uvB 顶点 B 的 UV
 * @param c 顶点 C 的位置
 * @param uvC 顶点 C 的 UV
 */
function pushTriangle(
  bucket: AttributeBucket,
  a: Point3,
  uvA: UvPoint,
  b: Point3,
  uvB: UvPoint,
  c: Point3,
  uvC: UvPoint
): void {
  bucket.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2])
  bucket.uvs.push(uvA.u, uvA.v, uvB.u, uvB.v, uvC.u, uvC.v)
}

/**
 * 按截面带序号选材质色阶桶：主视面两半为 light / mid，背面两半与两端收帽为 shade
 *
 * @param buckets 三色阶收集桶
 * @param band 截面带序号（0：+v→+w；1：+w→−v；2：−v→−w；3：−w→+v）
 * @param lightBand 迎光半面所在的 v 侧
 * @returns 该带对应的顶点桶
 */
function bladeBucketForBand(
  buckets: BladeGeometryBuckets,
  band: number,
  lightBand: LightBand
): AttributeBucket {
  if (band >= 2) return buckets.shade
  return band === lightBand ? buckets.light : buckets.mid
}

/**
 * 把同一层的多根菱形折面叶片合并成一个自建几何（非索引、三材质组、逐面平直法线）
 *
 * - 每根叶片各自读取自己的 tile UV 矩形与图集做旧图案；坐标仍直接生成在根组局部空间（含分层偏移）。
 * - 面法线朝外：环带三角为 (A, B, C) 与 (A, C, D)，根端收帽为 (根尖, 下一环下一角点, 下一环当前角点)，
 *   叶尖收帽为 (当前环当前角点, 当前环下一角点, 叶尖)；收帽三角使用各自材质带中心的 UV，
 *   环带按 [light, mid, shade] 分桶，UV 随顶点成对写入。
 * - 全部顶点按 light → mid → shade 顺序拼接，并写入三个材质组（materialIndex 0 / 1 / 2），
 *   使一层只需一个 Mesh 与三个材质组即可绘制所有同层叶片。
 *
 * @param profiles 同层全部叶片的造型参数
 * @returns 具有 position、uv、逐面法线与三个材质组的合并几何
 */
function createBladeLayerGeometry(profiles: readonly PointerProfile[]): BufferGeometry {
  const buckets: BladeGeometryBuckets = {
    light: { positions: [], uvs: [] },
    mid: { positions: [], uvs: [] },
    shade: { positions: [], uvs: [] }
  }

  for (const profile of profiles) {
    const tile = getTileUvRect(profile.tileIndex)
    const rings = collectBladeStations(profile).map((station) =>
      createBladeRing(profile, station, tile)
    )
    const rootTip = bladePoint(profile, BLADE_START_RADIUS, 0, 0)
    const leafTip = bladePoint(profile, profile.length, 0, 0)
    const firstRing = rings[0]
    const lastRing = rings[rings.length - 1]

    // ── 根端与叶尖的锥形收帽：每端 4 个三角，各带取带中心的 UV 以免在尖点退化 ──
    for (let band = 0; band < 4; band++) {
      const next = (band + 1) % 4
      const bucket = bladeBucketForBand(buckets, band, profile.lightBand)
      const capCenter = (band + 0.5) / 4
      pushTriangle(
        bucket,
        rootTip,
        bladeUv(tile, 0, capCenter),
        firstRing.points[next],
        firstRing.uvs[next],
        firstRing.points[band],
        firstRing.uvs[band]
      )
      pushTriangle(
        bucket,
        lastRing.points[band],
        lastRing.uvs[band],
        lastRing.points[next],
        lastRing.uvs[next],
        leafTip,
        bladeUv(tile, 1, capCenter)
      )
    }

    // ── 相邻截面环之间的四个折面：每段每带 2 个三角，UV 与位置一一对应 ──
    for (let index = 0; index < rings.length - 1; index++) {
      const current = rings[index]
      const following = rings[index + 1]
      for (let band = 0; band < 4; band++) {
        const next = (band + 1) % 4
        // 带 3 的下一角点回到 +v，用闭合 UV（s=1）而不是带 0 的 s=0
        const wrap = next === 0 ? 4 : next
        const bucket = bladeBucketForBand(buckets, band, profile.lightBand)
        const a = current.points[band]
        const b = current.points[next]
        const c = following.points[next]
        const d = following.points[band]
        const uvA = current.uvs[band]
        const uvB = current.uvs[wrap]
        const uvC = following.uvs[wrap]
        const uvD = following.uvs[band]
        pushTriangle(bucket, a, uvA, b, uvB, c, uvC)
        pushTriangle(bucket, a, uvA, c, uvC, d, uvD)
      }
    }
  }

  // ── 按 [light, mid, shade] 顺序拼接坐标与 UV，并登记三个材质组 ──
  const geometry = new BufferGeometry()
  const positions: number[] = []
  const uvs: number[] = []
  const orderedBuckets: readonly (readonly [AttributeBucket, number])[] = [
    [buckets.light, 0],
    [buckets.mid, 1],
    [buckets.shade, 2]
  ]
  for (const [bucket, materialIndex] of orderedBuckets) {
    const vertexStart = positions.length / 3
    positions.push(...bucket.positions)
    uvs.push(...bucket.uvs)
    geometry.addGroup(vertexStart, bucket.positions.length / 3, materialIndex)
  }
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(positions), 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(new Float32Array(uvs), 2))
  // 非索引几何 → computeVertexNormals 给每个三角面独立的面法线，保留菱形折面的硬朗棱线
  geometry.computeVertexNormals()
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

// ── 中心轴座几何 ──────────────────────────────────────────────────────

/**
 * 构建车削做旧黄铜多层小轴座（LatheGeometry），并把自带 UV 重映射到图集的轴座专属 tile
 *
 * LatheGeometry 的原始 UV 为「u = 绕轴一周（0–1）、v = 剖面自下而上（0–1）」，
 * 恰好展开成一张矩形做旧贴图：u 映射到 tile 的横向（周向纹理无缝闭合），
 * v 映射到 tile 的纵向（底部暗古铜底座 → 顶部亮黄铜圆帽与顶钮）。
 *
 * @returns 自建的轴座几何（自带平滑法线，供 bladeLight 做旧黄铜材质使用）
 */
function createHubGeometry(): LatheGeometry {
  const profile = HUB_PROFILE.map(([radius, height]) => new Vector2(radius, height))
  const geometry = new LatheGeometry(profile, HUB_RADIAL_SEGMENTS)
  const tile = getTileUvRect(HUB_TILE_INDEX)
  const uv = geometry.getAttribute('uv') as BufferAttribute
  for (let index = 0; index < uv.count; index++) {
    const around = uv.getX(index)
    const upwards = uv.getY(index)
    uv.setXY(index, tile.u0 + (tile.u1 - tile.u0) * around, tile.v0 + (tile.v1 - tile.v0) * upwards)
  }
  uv.needsUpdate = true
  geometry.computeBoundingBox()
  geometry.computeBoundingSphere()
  return geometry
}

/**
 * 把网格以给定几何与材质挂到父组，并设置名称
 *
 * @param parent 目标组
 * @param geometry 已登记的自建几何
 * @param material 共享材质或共享材质数组（顺序须与几何材质组一致）
 * @param name 场景树网格名称
 * @returns 新建的 Mesh
 */
function attachMesh(
  parent: Group,
  geometry: BufferGeometry,
  material: Material | Material[],
  name: string
): Mesh {
  const mesh = new Mesh(geometry, material)
  mesh.name = name
  parent.add(mesh)
  return mesh
}

/**
 * 创建一枚做旧黄铜六向风玫瑰指针罗盘（三层星芒 + 多层铆钉轴座，无外圈圆环 / 无表盘）
 *
 * 返回的 root 原点在模型中心、自身不旋转也不移动；内部 worldGroup 每帧对齐主相机逆四元数，
 * 六向主针、斜向副针、上下小刺、轴座与六颗铆钉全部随世界方位转动。整件仅使用一张自建
 * 做旧金属图集（仅构建时绘制一次）；材质全部借用 ctx.materials 共享库（四组叶片 ×3 色阶 = 12 个
 * 带图 toon 材质，加 1 个轴座带图材质与 2 个金属铆钉 paint 材质，共 15 个）。dispose 可重复调用：
 * 只释放本模型自建的 6 个几何（4 组叶片 + 轴座 + 共享铆钉几何）与 1 张图集纹理，不触碰任何共享材质。
 *
 * @param ctx HUD 模型上下文（共享材质库与港景配色表）
 * @returns 实现 HarborCompassModel 契约的可独立释放模型
 */
export function createPointerCompass(ctx: HarborCompassModelContext): HarborCompassModel {
  const { materials, palette } = ctx

  // ── 自建资源登记（几何 + 做旧图集纹理；材质均为共享借用，不登记、不释放） ──
  /** 本模型自建的几何集合（3 层叶片 + 轴座 + 铆钉共享几何），dispose 时逐个释放 */
  const ownedGeometries = new Set<BufferGeometry>()
  /** 本模型自建的贴图集合（仅一张 1024² 做旧金属图集），dispose 时释放 */
  const ownedTextures = new Set<CanvasTexture>()
  /** 是否已释放：保证 dispose 幂等并阻止释放后的 update 继续改姿态 */
  let disposed = false
  /** 登记并原样返回自建几何 */
  const own = <T extends BufferGeometry>(geometry: T): T => {
    ownedGeometries.add(geometry)
    return geometry
  }

  // ── 1. 自建做旧金属图集：构建时绘制一次，无逐帧重绘 / 无字体依赖 ──
  const atlasTexture = createAgedBrassAtlas(palette)
  ownedTextures.add(atlasTexture)

  // ── 2. 借用共享材质（不释放；四组带图 toon 材质全部共用同一张自建做旧图集） ──
  // 所有叶片材质 emissive 均为 0：去掉上一轮的自发光，只靠贴图明暗、gloss 与 HUD 暖主光 /
  // 冷补光 / 半球光表现旧金属；gloss 整体保持克制（主针亮面 0.5），高光收窄变暖，
  // 不再出现大面积的近白奶油亮金。四组乘子负责把同色阶的贴图底色拉成四层不同的金属；
  // 主针乘子经实机截图后从偏暗棕铜提亮为暖黄铜，避免在 1x 尺寸下读成暗红铜或纯金：
  /**
   * 旧黄铜主针：暖米赭乘子，亮面保留蜂蜜金高光，中面压成暖古铜，暗面为深古铜褐（不是黑）
   */
  const primaryMaterials: Material[] = [
    materials.textured(atlasTexture, { color: '#f5e1b8', gloss: 0.5, emissive: 0 }),
    materials.textured(atlasTexture, { color: '#d6b98a', gloss: 0.4, emissive: 0 }),
    materials.textured(atlasTexture, { color: '#8c6e52', gloss: 0.28, emissive: 0 })
  ]
  /** 暗古铜副针：更暗更灰的暖褐铜乘子、整体略哑光，明度与色相都明显低于主针 */
  const secondaryMaterials: Material[] = [
    materials.textured(atlasTexture, { color: '#96795d', gloss: 0.3, emissive: 0 }),
    materials.textured(atlasTexture, { color: '#735c48', gloss: 0.24, emissive: 0 }),
    materials.textured(atlasTexture, { color: '#4e3f35', gloss: 0.2, emissive: 0 })
  ]
  /** 上翘小刺（亮旧铜）：偏暖红铜的乘子，仍比主针暗一档，只留少量暖铜边缘磨亮 */
  const brightSplinterMaterials: Material[] = [
    materials.textured(atlasTexture, { color: '#efc29b', gloss: 0.46, emissive: 0 }),
    materials.textured(atlasTexture, { color: '#c49770', gloss: 0.34, emissive: 0 }),
    materials.textured(atlasTexture, { color: '#7a5b44', gloss: 0.26, emissive: 0 })
  ]
  /** 下俯小刺（氧化暗铜）：偏冷灰绿的乘子把贴图压成深褐绿 / 深古铜，铜绿斑与锈斑仍然可读 */
  const oxidizedSplinterMaterials: Material[] = [
    materials.textured(atlasTexture, { color: '#9b9a84', gloss: 0.27, emissive: 0 }),
    materials.textured(atlasTexture, { color: '#7d7b68', gloss: 0.23, emissive: 0 }),
    materials.textured(atlasTexture, { color: '#545246', gloss: 0.2, emissive: 0 })
  ]
  /** 轴座：较深的旧黄铜乘子，保留磨亮帽顶与束腰颈环带；不是亮金珠 */
  const hubMaterial = materials.textured(atlasTexture, {
    color: '#cbb18a',
    gloss: 0.42,
    emissive: 0
  })
  /** 铆钉亮色：磨亮的旧黄铜小圆头（比旧版略暗、去自发光） */
  const rivetBright = materials.paint(mixHex(palette.gold, palette.brass, 0.55), {
    gloss: 0.56,
    emissive: 0
  })
  /** 铆钉氧化色：深灰青铜绿结节，与亮钉交错形成清楚的小点点缀 */
  const rivetOxide = materials.paint(mixHex(palette.hullTeal, palette.iron, 0.42), {
    gloss: 0.3,
    emissive: 0
  })

  // ── 3. 根组与内部世界朝向组（本模型没有任何屏幕固定外环 / 表盘 / 薄盘） ──
  const root = new Group()
  root.name = 'harbor-pointer-compass'
  const worldGroup = new Group()
  worldGroup.name = 'worldGroup'
  root.add(worldGroup)

  // ── 4. 四组叶片几何：主针 / 副针 / 亮铜小刺 / 氧化暗铜小刺，各自一组材质 ──
  // 每组仍把同组多根叶片合并为一个几何 + 三个材质组（[亮, 中, 暗]），共 4 个叶片 Mesh；
  // 主针与副针、亮铜与暗铜小刺因此可以拥有各自独立的光泽与明暗乘子，三层四类一眼可分。
  const primaryGeometry = own(createBladeLayerGeometry(PRIMARY_PROFILES))
  attachMesh(worldGroup, primaryGeometry, primaryMaterials, 'pointer-compass:primary-blades')
  const secondaryGeometry = own(createBladeLayerGeometry(SECONDARY_PROFILES))
  attachMesh(
    worldGroup,
    secondaryGeometry,
    secondaryMaterials,
    'pointer-compass:secondary-ray-blades'
  )
  const brightSplinterGeometry = own(createBladeLayerGeometry(SPLINTER_BRIGHT_PROFILES))
  attachMesh(
    worldGroup,
    brightSplinterGeometry,
    brightSplinterMaterials,
    'pointer-compass:splinter-bright-blades'
  )
  const oxidizedSplinterGeometry = own(createBladeLayerGeometry(SPLINTER_OXIDIZED_PROFILES))
  attachMesh(
    worldGroup,
    oxidizedSplinterGeometry,
    oxidizedSplinterMaterials,
    'pointer-compass:splinter-oxidized-blades'
  )

  // ── 5. 中心多层轴座：深古铜底座 → 旧黄铜帽顶的专用 tile 18，乘较深的旧黄铜材质 ──
  const hubGeometry = own(createHubGeometry())
  attachMesh(worldGroup, hubGeometry, hubMaterial, 'pointer-compass:aged-hub')

  // ── 6. 底座六颗铆钉：同一低面数二十面体，磨亮旧黄铜与深灰青氧化铜绿交错 ──
  const rivetGeometry = own(new IcosahedronGeometry(RIVET_RADIUS, 0))
  RIVET_ANGLES_DEG.forEach((angleDeg, index) => {
    const angle = angleDeg * DEG
    const rivet = attachMesh(
      worldGroup,
      rivetGeometry,
      index % 2 === 0 ? rivetBright : rivetOxide,
      `pointer-compass:rivet-${index + 1}`
    )
    rivet.position.set(
      Math.cos(angle) * RIVET_RING_RADIUS,
      RIVET_HEIGHT,
      Math.sin(angle) * RIVET_RING_RADIUS
    )
    // 每颗小钉的低多边形朝向略微打乱，让高光落在不同棱面上，像手工逐个锤入
    rivet.rotation.set(angle * 0.37, angle * 0.61, angle * 0.19)
  })

  // ── 对外接口 ──────────────────────────────────────────────────────
  /**
   * 每帧把内部 worldGroup 的世界朝向对齐到主相机逆四元数
   *
   * 整枚风玫瑰（六向主针、斜向副针、上下小刺、轴座、铆钉）作为主体随世界方位转动；
   * root 自身永不旋转也不移动。本模型不做自转、呼吸或漂浮（HUD 展示层已在锚点上做极轻悬浮），
   * 因此忽略 time。每帧仅做一次四元数 copy，不分配新对象。
   *
   * @param inverseCameraQuaternion 港景主相机世界四元数的逆
   * @param time HUD 连续时间（秒；本模型有意忽略）
   */
  const update = (inverseCameraQuaternion: Quaternion, time: number): void => {
    void time
    if (disposed) return
    worldGroup.quaternion.copy(inverseCameraQuaternion)
  }

  /**
   * 释放本模型自建的全部几何与做旧图集纹理（幂等）
   *
   * 只释放登记在 ownedGeometries / ownedTextures 中的自建资源并清空节点；所有 paint / textured
   * 材质均来自 ctx.materials 共享库，由港景运行时统一释放，本模型不释放、不销毁任何共享材质。
   */
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    for (const geometry of ownedGeometries) geometry.dispose()
    ownedGeometries.clear()
    for (const texture of ownedTextures) texture.dispose()
    ownedTextures.clear()
    worldGroup.clear()
    root.clear()
  }

  return {
    root,
    width: MODEL_WIDTH,
    height: MODEL_HEIGHT,
    update,
    dispose
  }
}
