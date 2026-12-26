/**
 * 港景布局数据 — 从原版布局表移植的全部坐标与点位
 *
 * 世界坐标：y 向上，底座为 x/z ∈ [-30, 30] 的 60m 方形。
 * 码头面 QUAY_Y = 2，水面 WATER_Y = 0，海床 SEABED_Y = -4.8，底座底面 y = -7。
 * 各区域均为世界坐标，和原版场景的摆位保持一致。
 */

/** 码头侧壁朝向（梯子等贴墙物件的安装面） */
export type HarborWallFace = '+x' | '-x' | '+z' | '-z'

/** x/z 平面矩形区域 */
export interface HarborRectXZ {
  x0: number
  x1: number
  z0: number
  z1: number
}

/** x/z 平面点位 */
export interface HarborPointXZ {
  x: number
  z: number
}

/** 船只布点与尺寸（角度为弧度） */
export interface HarborBoatSpec {
  id: 'angler' | 'small' | 'fisher' | 'skiff'
  x: number
  z: number
  ry: number
  len: number
  beam: number
  type: 'cabin' | 'open' | 'skiff'
  bollards: number[]
}

/** 消波块堆区（圆心 + 半径 + 数量） */
export interface HarborTetrapodZone {
  x: number
  z: number
  r: number
  n: number
}

/** 贴墙梯子点位 */
export interface HarborLadderSpec extends HarborPointXZ {
  face: HarborWallFace
}

/** 水洼椭圆（中心 + x/z 半径） */
export interface HarborPuddleSpec extends HarborPointXZ {
  rx: number
  rz: number
}

/** 码头道具点位集合 */
export interface HarborPropPoints {
  instrumentCases: HarborPointXZ
  umbrella: HarborPointXZ
  netRack: HarborPointXZ
  winch: HarborPointXZ
  davit: HarborPointXZ
  buoys: HarborPointXZ
  harborSign: HarborPointXZ
  warnSign: HarborPointXZ
  fishBoxesA: HarborPointXZ
  fishBoxesB: HarborPointXZ
  netsAndBuckets: HarborPointXZ
  windsock: HarborPointXZ
}

/** 港景全部布局数据 */
export interface HarborLayout {
  /** 方形底座：半边长、底面高度 */
  BASE: { half: number; bottom: number }
  /** 水面高度 */
  WATER_Y: number
  /** 码头面高度 */
  QUAY_Y: number
  /** 海床高度 */
  SEABED_Y: number
  /** 前方码头（整幅宽度） */
  FRONT_QUAY: HarborRectXZ
  /** 左侧码头（后方转角） */
  LEFT_QUAY: HarborRectXZ
  /** 下水斜坡 */
  SLIPWAY: HarborRectXZ & { yLow: number; yHigh: number }
  /** 上下船平台 */
  LANDING: HarborRectXZ & { y: number }
  /** 台阶 */
  STEPS: HarborRectXZ & { yLow: number; yHigh: number }
  /** 内侧防波堤 */
  BREAKWATER: HarborRectXZ & { y: number }
  /** 灯塔（底座坐标 + 高度） */
  LIGHTHOUSE: { x: number; z: number; y: number; height: number }
  /** 外侧防波堤（沿 x 方向的窄条） */
  FAR_BREAKWATER: { x0: number; x1: number; z: number; width: number; y: number }
  /** 后方山丘 */
  HILL: HarborRectXZ & { peak: number }
  /** 渔协仓库 */
  WAREHOUSE: HarborRectXZ & { wallH: number }
  /** 候船室 */
  WAITING_ROOM: HarborRectXZ & { wallH: number }
  /** 自动贩卖机（带朝向） */
  VENDING: HarborPointXZ & { ry: number }
  /** 消波块堆区 */
  TETRAPOD_ZONES: HarborTetrapodZone[]
  /** 系船柱点位 */
  BOLLARDS: HarborPointXZ[]
  /** 系船柱顶部高度 */
  BOLLARD_TOP: number
  /** 系船柱半径 */
  BOLLARD_R: number
  /** 四艘船的布点与尺寸 */
  BOATS: HarborBoatSpec[]
  /** 护轮坎截面 */
  CURB: { w: number; h: number }
  /** 岸边铁梯 */
  LADDERS: HarborLadderSpec[]
  /** 码头灯柱点位 */
  LAMPS: HarborPointXZ[]
  /** 灯柱高度 */
  LAMP_H: number
  /** 各类道具点位 */
  PROPS: HarborPropPoints
  /** 湿地面水洼 */
  PUDDLES: HarborPuddleSpec[]
  /** 太阳方向（单位向量，改自原版 SUN_DIR） */
  SUN_DIR: [number, number, number]
}

/** 港景布局表（对应原版 Ad） */
export const HARBOR_LAYOUT: HarborLayout = {
  BASE: { half: 30, bottom: -7 },
  WATER_Y: 0,
  QUAY_Y: 2,
  SEABED_Y: -4.8,
  FRONT_QUAY: { x0: -30, x1: 30, z0: 10, z1: 30 },
  LEFT_QUAY: { x0: -30, x1: -12, z0: -30, z1: 10 },
  SLIPWAY: { x0: 17, x1: 25, z0: 8, z1: 19, yLow: -0.9, yHigh: 2 },
  LANDING: { x0: 1, x1: 8, z0: 7.2, z1: 10, y: 0.7 },
  STEPS: { x0: 8, x1: 11.6, z0: 7.2, z1: 10, yLow: 0.7, yHigh: 2 },
  BREAKWATER: { x0: -12, x1: 10, z0: -21, z1: -17.4, y: 1.7 },
  LIGHTHOUSE: { x: 8, z: -19.2, y: 1.7, height: 6.2 },
  FAR_BREAKWATER: { x0: -6, x1: 30, z: -27.6, width: 1.3, y: 0.75 },
  HILL: { x0: -30, x1: -12, z0: -30, z1: -14, peak: 8.5 },
  WAREHOUSE: { x0: -28.5, x1: -19, z0: -11, z1: 3, wallH: 5.4 },
  WAITING_ROOM: { x0: -28, x1: -20, z0: 12, z1: 20, wallH: 3.9 },
  VENDING: { x: -20.2, z: 6.2, ry: Math.PI / 2 },
  TETRAPOD_ZONES: [
    { x: 27.2, z: 6.2, r: 2.6, n: 9 },
    { x: 26, z: -20.5, r: 4.2, n: 16 },
    { x: 3, z: -23, r: 2, n: 5 },
    { x: -4, z: -23.2, r: 2, n: 5 }
  ],
  BOLLARDS: [
    { x: -12.9, z: -14 },
    { x: -12.9, z: -9 },
    { x: -12.9, z: -4 },
    { x: -12.9, z: 1 },
    { x: -12.9, z: 6 },
    { x: -9, z: 11 },
    { x: -3, z: 11 },
    { x: 14.4, z: 11 },
    { x: 28, z: 11 }
  ],
  BOLLARD_TOP: 2.78,
  BOLLARD_R: 0.22,
  BOATS: [
    {
      id: 'angler',
      x: -10.1,
      z: -1.4,
      ry: Math.PI / 2,
      len: 9.4,
      beam: 3.2,
      type: 'cabin',
      bollards: [1, 4]
    },
    {
      id: 'small',
      x: -10.45,
      z: -11.6,
      ry: Math.PI / 2,
      len: 7,
      beam: 2.5,
      type: 'open',
      bollards: [0, 2]
    },
    {
      id: 'fisher',
      x: -3.2,
      z: 8.15,
      ry: 0,
      len: 9,
      beam: 3,
      type: 'cabin',
      bollards: [5, 6]
    },
    {
      id: 'skiff',
      x: 4.6,
      z: 5.95,
      ry: Math.PI,
      len: 5.6,
      beam: 2.1,
      type: 'skiff',
      bollards: []
    }
  ],
  CURB: { w: 0.45, h: 0.22 },
  LADDERS: [
    { x: -12, z: -7.1, face: '+x' },
    { x: -10.2, z: 10, face: '-z' },
    { x: 14, z: 10, face: '-z' },
    { x: -16, z: 30, face: '+z' },
    { x: 30, z: 17, face: '+x' }
  ],
  LAMPS: [
    { x: -14.4, z: -12 },
    { x: -14.4, z: 8.4 },
    { x: -6.5, z: 14.5 },
    { x: 15, z: 13 }
  ],
  LAMP_H: 6.8,
  PROPS: {
    instrumentCases: { x: 4.6, z: 13.6 },
    umbrella: { x: 11.9, z: 10.75 },
    netRack: { x: -22.5, z: 25 },
    winch: { x: -14.6, z: 11.8 },
    davit: { x: -12.9, z: 9 },
    buoys: { x: -14, z: 24 },
    harborSign: { x: -9, z: 22 },
    warnSign: { x: 13.2, z: 12.2 },
    fishBoxesA: { x: -16.8, z: -8 },
    fishBoxesB: { x: -16, z: 14 },
    netsAndBuckets: { x: -18.5, z: -12 },
    windsock: { x: 27.5, z: 13.5 }
  },
  PUDDLES: [
    { x: -2, z: 17, rx: 4.2, rz: 2.2 },
    { x: 9, z: 21, rx: 3, rz: 1.8 },
    { x: 2.5, z: 12, rx: 2, rz: 1 },
    { x: -15, z: 0.5, rx: 1.5, rz: 3.4 },
    { x: -8, z: 26, rx: 2.4, rz: 1.6 },
    { x: 15, z: 25, rx: 3.6, rz: 2 },
    { x: -16, z: -13, rx: 1.4, rz: 2 },
    { x: 26.5, z: 22, rx: 2.2, rz: 3 },
    { x: -15.5, z: 19, rx: 1.8, rz: 1.4 }
  ],
  SUN_DIR: [0.5, 0.72, 0.36]
}
