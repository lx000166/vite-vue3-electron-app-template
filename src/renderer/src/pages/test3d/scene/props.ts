/**
 * test3d — 场景道具（松树、石狮、灯笼、香炉、旗幡）
 */

import { VoxelWorld } from './voxel-world'
import { C } from './palette'

/** 松树：树干 + 三层锥形树冠 */
export function addPine(w: VoxelWorld, x: number, z: number, scale = 1): void {
  const trunkH = Math.round(4 * scale)
  const crownBase = trunkH

  // 树干
  w.box(x, 0, z, x, trunkH, z, C.trunk)

  // 三层树冠，自下而上收窄
  const layers = [
    { half: 3, y: crownBase },
    { half: 2, y: crownBase + 2 },
    { half: 1, y: crownBase + 4 }
  ]
  for (const layer of layers) {
    for (let y = 0; y < 2; y++) {
      for (let dx = -layer.half; dx <= layer.half; dx++) {
        for (let dz = -layer.half; dz <= layer.half; dz++) {
          // 圆角裁剪，避免树冠过于方正
          if (Math.abs(dx) + Math.abs(dz) > layer.half + 1) continue
          const color = (dx + dz + y) % 3 === 0 ? C.leafLight : C.leaf
          w.set(x + dx, layer.y + y, z + dz, color)
        }
      }
    }
  }
  // 树顶
  w.set(x, crownBase + 6, z, C.leafDark)
}

/** 灌木：低矮的圆角体素丛 */
export function addBush(w: VoxelWorld, x: number, z: number): void {
  w.box(x - 1, 0, z - 1, x + 1, 0, z + 1, C.leafDark)
  w.box(x - 1, 1, z - 1, x + 1, 1, z + 1, C.leaf)
  w.box(x - 1, 2, z - 1, x + 1, 2, z + 1, C.leafLight)
  w.set(x, 3, z, C.leaf)
  // 四角探出的枝叶，避免过于方正
  w.set(x - 2, 1, z, C.leafDark)
  w.set(x + 2, 1, z, C.leafDark)
  w.set(x, 1, z + 2, C.leafDark)
  w.set(x, 1, z - 2, C.leafDark)
}

/** 石狮：底座 + 蹲坐身体 + 头部（朝 +z 方向） */
export function addLion(w: VoxelWorld, x: number, z: number): void {
  // 底座
  w.box(x - 2, 0, z - 2, x + 2, 1, z + 2, C.stoneDark)
  // 身体
  w.box(x - 1, 2, z - 1, x + 1, 4, z + 1, C.stone)
  // 前腿
  w.box(x - 1, 5, z + 1, x - 1, 5, z + 2, C.stoneLight)
  w.box(x + 1, 5, z + 1, x + 1, 5, z + 2, C.stoneLight)
  // 头
  w.box(x - 1, 5, z - 1, x + 1, 6, z, C.stoneLight)
  // 鬃毛 / 耳朵
  w.set(x - 2, 6, z, C.stoneDark)
  w.set(x + 2, 6, z, C.stoneDark)
  w.set(x, 7, z - 1, C.stoneDark)
}

/** 宫灯：挂杆 + 红色灯体 + 发光芯 */
export function addLantern(w: VoxelWorld, x: number, y: number, z: number): void {
  // 挂杆
  w.set(x, y + 3, z, C.woodDark)
  // 灯笼主体
  w.box(x - 1, y, z - 1, x + 1, y + 2, z + 1, C.lantern)
  // 发光内芯（正面与侧面）
  w.set(x, y + 1, z + 2, C.lanternGlow)
  w.set(x, y + 1, z - 2, C.lanternGlow)
  // 顶盖与流苏
  w.set(x, y + 3, z, C.goldDark)
  w.set(x, y - 1, z, C.goldDark)
}

/** 落地宫灯：石座 + 木柱 + 红灯笼 + 金顶 */
export function addPalaceLamp(w: VoxelWorld, x: number, z: number): void {
  // 石座
  w.box(x - 1, 0, z - 1, x + 1, 1, z + 1, C.stoneDark)
  // 木柱
  w.box(x, 2, z, x, 5, z, C.woodDark)
  // 灯笼主体
  w.box(x - 1, 6, z - 1, x + 1, 8, z + 1, C.lantern)
  // 发光窗（四面）
  w.set(x, 7, z + 2, C.lanternGlow)
  w.set(x, 7, z - 2, C.lanternGlow)
  w.set(x + 2, 7, z, C.lanternGlow)
  w.set(x - 2, 7, z, C.lanternGlow)
  // 顶盖与宝顶
  w.box(x - 1, 9, z - 1, x + 1, 9, z + 1, C.goldDark)
  w.set(x, 10, z, C.gold)
}

/** 铜香炉（鼎）：底座 + 炉身 + 双耳 + 顶盖 */
export function addCenser(w: VoxelWorld, x: number, z: number): void {
  // 石座
  w.box(x - 3, 0, z - 3, x + 3, 1, z + 3, C.stoneDark)
  // 炉身
  w.box(x - 2, 2, z - 2, x + 2, 4, z + 2, C.woodDark)
  w.box(x - 2, 3, z - 2, x + 2, 3, z + 2, C.goldDark)
  // 双耳
  w.set(x - 3, 4, z, C.goldDark)
  w.set(x + 3, 4, z, C.goldDark)
  // 顶盖与宝顶
  w.box(x - 1, 5, z - 1, x + 1, 5, z + 1, C.gold)
  w.set(x, 6, z, C.goldLight)
}

/** 幡旗：旗杆 + 旗面 */
export function addFlag(w: VoxelWorld, x: number, z: number): void {
  // 旗杆
  w.box(x, 0, z, x, 12, z, C.woodDark)
  // 旗顶
  w.set(x, 13, z, C.gold)
  // 红色旗面（沿 x 方向展开）
  w.box(x + 1, 8, z, x + 3, 11, z, C.wall)
  w.set(x + 2, 10, z, C.goldLight)
}
