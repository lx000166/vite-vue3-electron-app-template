/**
 * 港景地形 — 墙面坐标系与文字字体常量
 *
 * 原版 terrain 使用 `Xn` 把每段岸壁抽象为「起点 + 沿墙方向 + 外法线 + 长度」的局部坐标系，
 * 砌石、压顶石、藤壶、海藻等附着物都通过 frame.p(沿墙距离, 高度, 侧向偏移) 取得世界坐标。
 * 字体字符串与原版 geo.FONT / geo.FONT_SERIF 保持一致，供 CanvasTexture 绘制使用。
 */

/** 原版 geo.FONT：地面编号、铭牌小字使用的无衬线字体栈 */
export const FONT = '"Yu Gothic", "Meiryo", "Microsoft YaHei", "MS Gothic", sans-serif'

/** 原版 geo.FONT_SERIF：船名牌与铜质铭牌使用的衬线字体栈 */
export const FONT_SERIF = '"Yu Mincho", "MS Mincho", "SimSun", serif'

/** 二维坐标元组 [x, y] 或 [沿墙, 高度] */
export type HarborVec2 = [number, number]

/** 三维坐标元组 [x, y, z] */
export type HarborVec3 = [number, number, number]

/** 岸壁局部坐标系（原版 Xn 的返回值） */
export interface HarborWallFrame {
  /** 起点 x */
  readonly ox: number
  /** 起点 z */
  readonly oz: number
  /** 沿墙方向 x 分量 */
  readonly ux: number
  /** 沿墙方向 z 分量 */
  readonly uz: number
  /** 外侧法线 x 分量（= -uz） */
  readonly nx: number
  /** 外侧法线 z 分量（= ux） */
  readonly nz: number
  /** 墙段长度 */
  readonly len: number
  /**
   * 取墙面上一点的世界坐标
   *
   * @param along 沿墙方向距离（从起点起算）
   * @param y 世界高度
   * @param lateral 沿外法线方向的偏移（负值向码头内部）
   * @returns 世界坐标元组 [x, y, z]
   */
  p(along: number, y: number, lateral: number): HarborVec3
}

/** 岸壁段：墙面坐标系 + 是否为码头外轮廓（外轮廓上的海藻/藤壶更密） */
export interface HarborWallSegment {
  frame: HarborWallFrame
  outer: boolean
}

/**
 * 创建岸壁局部坐标系（原版 Xn）
 *
 * 局部 x 轴沿墙 (ux, uz)，局部 z 轴沿外法线 (-uz, ux)；
 * `p(a, y, c)` 即起点 + 沿墙 a + 法线 c，高度 y 不变。
 *
 * @param ox 起点 x
 * @param oz 起点 z
 * @param ux 沿墙方向 x 分量
 * @param uz 沿墙方向 z 分量
 * @param len 墙段长度
 * @returns 岸壁坐标系
 */
export function createWallFrame(
  ox: number,
  oz: number,
  ux: number,
  uz: number,
  len: number
): HarborWallFrame {
  const nx = -uz
  const nz = ux
  return {
    ox,
    oz,
    ux,
    uz,
    nx,
    nz,
    len,
    p: (along, y, lateral) => [ox + ux * along + nx * lateral, y, oz + uz * along + nz * lateral]
  }
}
