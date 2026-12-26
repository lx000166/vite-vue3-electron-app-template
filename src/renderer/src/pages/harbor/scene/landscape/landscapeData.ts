/**
 * 港景山坡数据 — 台地、楼梯、栏杆折线与四栋民家的纯数据
 *
 * 数值与顺序均对应原版 landscape 前半段（Jg）末尾的 pe / _c / qg / $g / Zg，
 * 不包含任何几何或材质对象，供地形构建与植被避让共同使用。
 */

/** 二维平面点（x, z；对应原版多边形中的 [x, z]） */
export type HarborLandscapePoint = readonly [number, number]

/** 台地或折线点列 */
export type HarborLandscapePolyline = readonly HarborLandscapePoint[]

/** 闭合台地多边形（首尾不重复，按顺序连接并闭合） */
export type HarborLandscapePolygon = HarborLandscapePolyline

/** 一段嵌在台地之间的石阶（对应原版 qg 的一项） */
export interface HarborLandscapeStair {
  /** 楼梯中心 x 坐标 */
  x: number
  /** 楼梯宽度 */
  w: number
  /** 楼梯高端（靠山坡下方）的 z 坐标 */
  z0: number
  /** 楼梯低端（靠台地上方）的 z 坐标 */
  z1: number
  /** 楼梯底端高度 */
  y0: number
  /** 楼梯顶端高度 */
  y1: number
}

/** 一栋山坡民家的布置与外观参数（对应原版 Zg 的一项） */
export interface HarborLandscapeHouse {
  /** 房屋中心 x 坐标 */
  x: number
  /** 房屋中心 z 坐标 */
  z: number
  /** 台地地坪高度 */
  y: number
  /** 绕 y 轴旋转角（弧度） */
  ry: number
  /** 面宽（局部 x 方向） */
  w: number
  /** 进深（局部 z 方向） */
  d: number
  /** 墙体高度（不含勒脚） */
  wallH: number
  /** 屋顶主色 */
  roof: string
  /** 墙面主色 */
  wall: string
  /** 每栋独立的随机种子（实际使用 seed * 131） */
  seed: number
  /** 二层是否存在阳台 */
  balcony?: boolean
}

/**
 * 五条地坪标高（原版 pe）：
 * 索引 0 为山脚地面，1–4 为四层台地的顶面；pe[k + 1] 为第 k 层台地顶面。
 */
export const HARBOR_LANDSCAPE_LEVELS: readonly number[] = [2, 3.5, 5.1, 6.7, 8.2]

/** 四层山坡台地的外轮廓（原版 _c，自山脚向山顶排列，坐标顺序 [x, z]） */
export const HARBOR_TERRACE_POLYGONS: readonly HarborLandscapePolygon[] = [
  [
    [-30, -30],
    [-15.2, -30],
    [-15, -24],
    [-15.3, -19],
    [-15.6, -15.6],
    [-17.2, -14.35],
    [-20.3, -14.35],
    [-20.3, -16.2],
    [-21.5, -16.2],
    [-21.5, -14.35],
    [-24, -14.15],
    [-27, -14.45],
    [-30, -14.2]
  ],
  [
    [-30, -30],
    [-19.2, -30],
    [-18.9, -24],
    [-18.1, -20.6],
    [-19.1, -18.4],
    [-20.1, -18.1],
    [-20.1, -19.8],
    [-21.2, -19.8],
    [-21.2, -17.9],
    [-23.5, -17.7],
    [-26, -18.4],
    [-30, -18.1]
  ],
  [
    [-30, -30],
    [-20.2, -30],
    [-20.6, -26],
    [-21.5, -23.2],
    [-21.9, -22.5],
    [-21.9, -24.2],
    [-23, -24.2],
    [-23, -22.3],
    [-25, -21.75],
    [-30, -22.2]
  ],
  [
    [-30, -30],
    [-23.6, -30],
    [-24.1, -27],
    [-25.4, -26],
    [-25.4, -27.3],
    [-26.4, -27.3],
    [-26.4, -26],
    [-30, -26.1]
  ]
]

/** 四段石阶（原版 qg）：前两段带铁栏绳，后两段只有台阶 */
export const HARBOR_STAIRS: readonly HarborLandscapeStair[] = [
  { x: -20.9, w: 1.16, z0: -14, z1: -16.2, y0: 2, y1: 3.5 },
  { x: -20.65, w: 1.06, z0: -17.7, z1: -19.8, y0: 3.5, y1: 5.1 },
  { x: -22.45, w: 1.06, z0: -22.1, z1: -24.2, y0: 5.1, y1: 6.7 },
  { x: -25.9, w: 0.96, z0: -25.6, z1: -27.3, y0: 6.7, y1: 8.2 }
]

/** 台地边缘栏杆/步道折线（原版 $g，线段上布置踏石，并用于植被避让） */
export const HARBOR_RAILING_LINES: readonly HarborLandscapePolyline[] = [
  [
    [-20.9, -16.5],
    [-20.7, -17.5]
  ],
  [
    [-20.7, -17.2],
    [-18.3, -17],
    [-16.7, -18.6],
    [-16.3, -22.4],
    [-15.9, -25.6]
  ],
  [
    [-20.65, -20.2],
    [-21.3, -21.5],
    [-22.4, -21.9]
  ],
  [
    [-22.45, -24.5],
    [-23.6, -25.2],
    [-25.9, -25.4]
  ],
  [
    [-25.9, -27.6],
    [-26.9, -27.4]
  ],
  [
    [-20.9, -13.7],
    [-18, -13.3],
    [-15, -13.6]
  ]
]

/** 四栋民家（原版 Zg）：山腰两栋、山脚两栋，各自朝向与配色不同 */
export const HARBOR_HOUSES: readonly HarborLandscapeHouse[] = [
  {
    x: -26.4,
    z: -16.25,
    y: 3.5,
    ry: 0,
    w: 4.2,
    d: 2.3,
    wallH: 1.65,
    roof: '#526a80',
    wall: '#efe9da',
    seed: 3
  },
  {
    x: -25.9,
    z: -19.95,
    y: 5.1,
    ry: 0,
    w: 3.6,
    d: 2.2,
    wallH: 2.35,
    roof: '#a9604e',
    wall: '#f3eee0',
    seed: 7,
    balcony: true
  },
  {
    x: -17.35,
    z: -25.6,
    y: 3.5,
    ry: Math.PI / 2,
    w: 3.6,
    d: 2.2,
    wallH: 1.7,
    roof: '#3f7480',
    wall: '#dfe6dd',
    seed: 11
  },
  {
    x: -28.15,
    z: -23.95,
    y: 6.7,
    ry: 0,
    w: 3,
    d: 2.1,
    wallH: 1.5,
    roof: '#5a6478',
    wall: '#e9dcc4',
    seed: 17
  }
]
