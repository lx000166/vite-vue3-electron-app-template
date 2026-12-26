/**
 * boats 贴图图集 — 四艘船共用图集的 UV 区域表（原版 Yd / Cn 的移植）
 *
 * 图集已预烘焙为 1024×1024 正立的 PNG `boats-atlas.png`，由页面统一 loader 预加载；
 * 运行时经 HarborBuildContext.textures.boatsAtlas 借用（sRGB、anisotropy=8、flipY=true，
 * 与原 CanvasTexture 一致），所有权归页面 loader，boats 内不创建也不释放纹理。
 * 本模块只保留区域矩形与 UV 换算：像素 y 向下，v 按 flipY=true 翻转。
 * 区域依次承载船名/注册号、海图、潮汐表、三张渔获照片、大渔旗、仪表盘与护身符。
 */

/** 图集内一块矩形的像素范围及归一化 UV 范围 */
export interface TextureRect {
  x: number
  y: number
  w: number
  h: number
  u0: number
  u1: number
  v0: number
  v1: number
}

/** 图集内所有区域的键名 */
export type BoatAtlasKey =
  | 'name_angler'
  | 'name_fisher'
  | 'name_small'
  | 'name_skiff'
  | 'num_angler'
  | 'num_fisher'
  | 'num_small'
  | 'chart'
  | 'tide'
  | 'photo0'
  | 'photo1'
  | 'photo2'
  | 'flag'
  | 'gauges'
  | 'omamori'

/** 原版 Cn(s,t,e,n,i)：登记像素区域并推导翻转 Y 的 UV */
function makeAtlasRect(x: number, y: number, w: number, h: number): TextureRect {
  return {
    x,
    y,
    w,
    h,
    u0: x / 1024,
    u1: (x + w) / 1024,
    v0: 1 - (y + h) / 1024,
    v1: 1 - y / 1024
  }
}

/** 原版 Xe：图集区域表（布局顺序与原版 Yd 一致，与预烘焙 PNG 的像素布局一一对应） */
export const BOAT_ATLAS: Record<BoatAtlasKey, TextureRect> = {
  name_angler: makeAtlasRect(0, 0, 512, 96),
  name_fisher: makeAtlasRect(512, 0, 512, 96),
  name_small: makeAtlasRect(0, 96, 512, 96),
  name_skiff: makeAtlasRect(512, 96, 512, 96),
  num_angler: makeAtlasRect(0, 192, 384, 64),
  num_fisher: makeAtlasRect(384, 192, 384, 64),
  num_small: makeAtlasRect(0, 256, 384, 64),
  chart: makeAtlasRect(0, 320, 320, 320),
  tide: makeAtlasRect(320, 320, 256, 320),
  photo0: makeAtlasRect(576, 320, 144, 176),
  photo1: makeAtlasRect(720, 320, 144, 176),
  photo2: makeAtlasRect(864, 320, 144, 176),
  flag: makeAtlasRect(0, 640, 512, 320),
  gauges: makeAtlasRect(576, 512, 256, 96),
  omamori: makeAtlasRect(848, 512, 64, 112)
}
