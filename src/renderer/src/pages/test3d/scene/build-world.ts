/**
 * test3d — 场景装配（建筑布局 + 环境道具）
 *
 * 坐标约定：+z 为南（入口/山门方向），-z 为北（主殿后方），y 向上。
 */

import { VoxelWorld } from './voxel-world'
import {
  addGate,
  addMainHall,
  addPagoda,
  addPerimeterWall,
  addSideHall,
  addTower
} from './buildings'
import { addBush, addCenser, addFlag, addLion, addPalaceLamp, addPine } from './props'

/** 松树位置：[x, z, 缩放] */
const PINES: Array<[number, number, number]> = [
  [-48, 30, 1.05],
  [48, 30, 1.05],
  [-48, -34, 1.15],
  [48, -34, 1.15],
  [-27, 40, 0.9],
  [27, 40, 0.9],
  [-46, 6, 0.85],
  [46, 6, 0.85],
  [-24, 20, 0.7],
  [24, 20, 0.7],
  [-68, 12, 1.25],
  [68, 12, 1.25],
  [-68, -38, 1.2],
  [68, -38, 1.2],
  [0, -62, 1.1]
]

/** 灌木位置：院外绿环带与院内角落 */
const BUSHES: Array<[number, number]> = [
  [-62, -50],
  [-62, -18],
  [-62, 16],
  [-62, 44],
  [62, -50],
  [62, -18],
  [62, 16],
  [62, 44],
  [-40, 54],
  [40, 54],
  [-20, -60],
  [20, -60]
]

/**
 * 装配完整场景
 *
 * 建筑：院墙 → 山门 → 主殿（重檐金瓦）→ 东西配殿 → 钟鼓楼 → 藏经阁
 * 道具：松树、石狮、宫灯、香炉、幡旗
 */
export function buildWorld(world: VoxelWorld): void {
  // ── 建筑群 ────────────────────────────────
  addPerimeterWall(world)
  addGate(world)
  addMainHall(world)
  addSideHall(world, -1)
  addSideHall(world, 1)
  addTower(world, -1)
  addTower(world, 1)
  addPagoda(world)

  // ── 植被：院外绿环上的松树与灌木 ──────────
  for (const [x, z, scale] of PINES) addPine(world, x, z, scale)
  for (const [x, z] of BUSHES) addBush(world, x, z)

  // ── 石狮：山门前一对 ──────────────────────
  addLion(world, -11, 54)
  addLion(world, 11, 54)

  // ── 宫灯：主殿台阶两侧、山门内 ────────────
  addPalaceLamp(world, -13, 9)
  addPalaceLamp(world, 13, 9)
  addPalaceLamp(world, -12, 38)
  addPalaceLamp(world, 12, 38)

  // ── 香炉：中轴庭院 ────────────────────────
  addCenser(world, 0, 24)

  // ── 幡旗：主殿前两侧 ──────────────────────
  addFlag(world, -12, 12)
  addFlag(world, 12, 12)
}
