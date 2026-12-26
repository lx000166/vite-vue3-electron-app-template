/**
 * test3d — 体素场景调色板与材质分组
 *
 * 颜色统一在调色板里登记，体素世界只存颜色值；
 * 材质分组（琉璃瓦 / 金瓦 / 灯笼发光等）由 `groupOf` 查表得到，
 * 构建网格时按组分别合并，保证 draw call 数量可控。
 */

/** 体素材质分组 */
export type VoxelGroup = 'matte' | 'tile' | 'gold' | 'emitRed' | 'emitWarm'

/** 场景配色（中式古建的暮色调） */
export const C = {
  // ── 石作 ──────────────────────────────────
  stone: 0xe7e1d2,
  stoneLight: 0xf2eee2,
  stoneDark: 0xc9c1ad,
  stoneEdge: 0xb3aa96,

  // ── 墙体 ──────────────────────────────────
  wall: 0xa8302a,
  wallDark: 0x832420,
  wallLight: 0xbc3b32,

  // ── 木构 ──────────────────────────────────
  wood: 0x8a5a34,
  woodDark: 0x5b3a22,
  woodLight: 0xb17b46,

  // ── 青瓦 ──────────────────────────────────
  tile: 0x23695c,
  tileDark: 0x184a42,
  tileLight: 0x2f8a77,

  // ── 金瓦 ──────────────────────────────────
  gold: 0xf0bc52,
  goldDark: 0xdca63f,
  goldLight: 0xffe08a,

  // ── 彩画 ──────────────────────────────────
  paintBlue: 0x2e4e6b,
  paintCyan: 0x3e7c8a,
  cream: 0xefe7d5,

  // ── 植被 ──────────────────────────────────
  leaf: 0x3a6b45,
  leafDark: 0x25452f,
  leafLight: 0x4f8455,
  trunk: 0x5a3f29,

  // ── 灯火 ──────────────────────────────────
  lantern: 0xd8412f,
  lanternGlow: 0xff7a3d,
  windowGlow: 0xffc46b
} as const

/** 需要特殊材质（非普通漫反射）的颜色登记表 */
const GROUP_MAP = new Map<number, VoxelGroup>([
  [C.tile, 'tile'],
  [C.tileDark, 'tile'],
  [C.tileLight, 'tile'],
  [C.gold, 'gold'],
  [C.goldDark, 'gold'],
  [C.goldLight, 'gold'],
  [C.lanternGlow, 'emitRed'],
  [C.windowGlow, 'emitWarm']
])

/** 查询某颜色所属材质分组，默认漫反射 */
export function groupOf(color: number): VoxelGroup {
  return GROUP_MAP.get(color) ?? 'matte'
}
