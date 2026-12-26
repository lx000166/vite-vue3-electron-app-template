/**
 * test3d — 中式古建体素构件与建筑群
 *
 * 构件：台基 / 栏杆 / 台阶 / 殿身（墙、门窗、柱、额枋、斗拱）/ 中式屋顶（庑殿、攒尖、飞檐翘角）
 * 建筑：主殿（重檐金瓦）、东西配殿（青瓦）、山门、钟鼓楼、藏经阁（塔）、院墙
 */

import { VoxelWorld } from './voxel-world'
import { C } from './palette'

// ══════════════════════════════════════════════
// 一、通用构件
// ══════════════════════════════════════════════

export interface PlatformOptions {
  cx: number
  cz: number
  halfX: number
  halfZ: number
  height: number
  rail?: boolean
}

/** 须弥座台基：逐层内收 + 可选石栏杆（前侧留台阶开口） */
export function addPlatform(w: VoxelWorld, o: PlatformOptions): void {
  const { cx, cz, halfX, halfZ, height } = o
  const topY = height - 1

  // 底层外扩 3、中层外扩 1、顶层到设计尺寸
  w.box(cx - halfX - 3, 0, cz - halfZ - 3, cx + halfX + 3, 0, cz + halfZ + 3, C.stoneDark)
  if (topY >= 1) {
    w.box(cx - halfX - 1, 1, cz - halfZ - 1, cx + halfX + 1, 1, cz + halfZ + 1, C.stone)
  }
  if (topY >= 2) {
    w.box(cx - halfX, 2, cz - halfZ, cx + halfX, topY, cz + halfZ, C.stoneLight)
  }

  if (!o.rail) return

  // ── 石栏杆：望柱每 4 格一根，其余为栏板 ──
  const top = height
  const putRail = (x: number, z: number): void => {
    if ((x - cx) % 4 === 0) {
      w.set(x, top, z, C.stoneLight)
      w.set(x, top + 1, z, C.stoneLight)
    } else {
      w.set(x, top, z, C.stone)
    }
  }
  for (let x = cx - halfX; x <= cx + halfX; x++) {
    // 前侧（+z）中央留 6 格宽开口给台阶
    const frontOpening = Math.abs(x - cx) <= 6
    putRail(x, cz - halfZ)
    if (!frontOpening) putRail(x, cz + halfZ)
  }
  for (let z = cz - halfZ; z <= cz + halfZ; z++) {
    putRail(cx - halfX, z)
    putRail(cx + halfX, z)
  }
}

/** 台阶：从台基前沿向外逐级下降 */
export function addStairs(
  w: VoxelWorld,
  o: { cx: number; z: number; width: number; topY: number }
): void {
  const steps = o.topY + 1
  for (let i = 0; i < steps; i++) {
    const z = o.z + (steps - i)
    w.box(o.cx - o.width, i, z, o.cx + o.width, i, z, C.stoneLight)
  }
}

export interface HallBodyOptions {
  cx: number
  cz: number
  halfX: number
  halfZ: number
  /** 起始高度（台基顶面） */
  y0: number
  height: number
  wall?: number
  /** 前檐门数量，0 表示不开门 */
  doors?: number
  /** 后檐与山墙的亮窗（夜景氛围） */
  windows?: boolean
  /** 是否绘制斗拱（檐下构件） */
  dougong?: boolean
}

/** 殿身：红墙 + 前檐格扇门 + 立柱 + 额枋彩画 + 檐下斗拱 */
export function addHallBody(w: VoxelWorld, o: HallBodyOptions): void {
  const { cx, cz, halfX, halfZ, y0, height } = o
  const x0 = cx - halfX
  const x1 = cx + halfX
  const z0 = cz - halfZ
  const z1 = cz + halfZ
  const y1 = y0 + height - 1
  const wall = o.wall ?? C.wall

  // ── 四面墙体（1 格厚），顶部 2 格深红墙帽 ──
  for (let y = y0; y <= y1; y++) {
    const color = y >= y1 - 1 ? C.wallDark : wall
    for (let x = x0; x <= x1; x++) {
      w.set(x, y, z0, color)
      w.set(x, y, z1, color)
    }
    for (let z = z0; z <= z1; z++) {
      w.set(x0, y, z, color)
      w.set(x1, y, z, color)
    }
  }

  // ── 前檐格扇门 ──
  const doors = o.doors ?? 0
  const doorH = Math.min(height - 3, 6)
  if (doors > 0 && doorH > 0) {
    const doorW = 3
    const gap = Math.max(2, Math.floor((halfX * 2 - doors * doorW) / (doors + 1)))
    for (let d = 0; d < doors; d++) {
      const startX = x0 + gap + d * (doorW + gap)
      for (let x = startX; x < startX + doorW; x++) {
        for (let y = y0; y < y0 + doorH; y++) {
          w.clear(x, y, z1)
          // 门扇内退一格
          w.set(x, y, z1 - 1, y >= y0 + doorH - 2 ? C.woodDark : C.wood)
        }
        // 门钉（金）与门槛（石）
        w.set(x, y0 + doorH - 2, z1 - 1, C.goldDark)
        w.clear(x, y0, z1)
      }
      // 门框
      w.set(startX - 1, y0 + doorH, z1, C.woodDark)
      w.set(startX + doorW, y0 + doorH, z1, C.woodDark)
      w.set(startX, y0 + doorH, z1, C.woodDark)
      w.set(startX + doorW - 1, y0 + doorH, z1, C.woodDark)
    }
  }

  // ── 立柱：前檐等分开间，向外凸 1 格 ──
  const bays = Math.max(2, doors + 1)
  const bayW = (halfX * 2) / bays
  for (let i = 0; i <= bays; i++) {
    const x = Math.round(x0 + bayW * i)
    for (let y = y0; y <= y1; y++) {
      w.set(x, y, z1 + 1, C.wood)
      w.set(x, y, z0 - 1, C.wood)
    }
    // 柱础
    w.set(x, y0, z1 + 1, C.stoneDark)
    w.set(x, y0, z0 - 1, C.stoneDark)
  }
  // 山墙侧柱
  for (const x of [x0, x1]) {
    for (const z of [z0 + 2, z1 - 2]) {
      for (let y = y0; y <= y1; y++) w.set(x + (x === x0 ? -1 : 1), y, z, C.wood)
    }
  }

  // ── 额枋彩画：墙顶一圈青底 + 白色枋心 ──
  for (let x = x0; x <= x1; x++) {
    const color = (x - cx) % 4 === 0 ? C.cream : C.paintBlue
    w.set(x, y1, z1 + 1, color)
    w.set(x, y1, z0 - 1, color)
  }
  for (let z = z0; z <= z1; z++) {
    const color = (z - cz) % 4 === 0 ? C.cream : C.paintBlue
    w.set(x0 - 1, y1, z, color)
    w.set(x1 + 1, y1, z, color)
  }

  // ── 后檐与山墙亮窗（覆盖在墙面上，形成暖光窗格） ──
  if (o.windows) {
    for (let x = x0 + 3; x < x1 - 2; x += 5) {
      w.set(x, y0 + height - 3, z0, C.windowGlow)
      w.set(x + 1, y0 + height - 3, z0, C.windowGlow)
    }
    for (const x of [x0, x1]) {
      for (let z = z0 + 2; z < z1 - 2; z += 5) {
        w.set(x, y0 + height - 3, z, C.windowGlow)
        w.set(x, y0 + height - 3, z + 1, C.windowGlow)
      }
    }
  }

  // ── 斗拱：檐下一圈，凸出墙面 1 格，间隔排布 ──
  if (o.dougong) {
    const y = y1 + 1
    for (let x = x0; x <= x1; x += 3) {
      w.set(x, y, z1 + 2, C.woodLight)
      w.set(x, y + 1, z1 + 1, C.woodDark)
      w.set(x, y, z0 - 2, C.woodLight)
      w.set(x, y + 1, z0 - 1, C.woodDark)
    }
    for (let z = z0; z <= z1; z += 3) {
      w.set(x0 - 2, y, z, C.woodLight)
      w.set(x0 - 1, y + 1, z, C.woodDark)
      w.set(x1 + 2, y, z, C.woodLight)
      w.set(x1 + 1, y + 1, z, C.woodDark)
    }
  }
}

export interface RoofOptions {
  cx: number
  cz: number
  halfX: number
  halfZ: number
  /** 檐口层高度 */
  y: number
  layers: number
  tile?: number
  tileAlt?: number
  ridge?: number
  /** 正脊半长；0 = 攒尖顶，> 0 = 庑殿顶 */
  ridgeHalfX?: number
  /** 飞檐翘角 */
  upturn?: boolean
}

/**
 * 中式屋顶
 *
 * 逐层内收形成坡面，每层只填外环（内部被上层覆盖，省体素）；
 * 瓦垄沿 x 方向每 3 格换色，檐口用深色滴水，
 * 顶层收成正脊（庑殿）或宝顶点（攒尖），四角外挑形成飞檐。
 */
export function addRoof(w: VoxelWorld, o: RoofOptions): { topY: number } {
  const tile = o.tile ?? C.tile
  const tileAlt = o.tileAlt ?? C.tileDark
  const ridge = o.ridge ?? C.tileDark
  const ridgeHalfX = o.ridgeHalfX ?? 0
  const levels = Math.max(1, o.layers)

  for (let i = 0; i < levels; i++) {
    const t = levels === 1 ? 1 : i / (levels - 1)
    const hx = Math.round(o.halfX + (ridgeHalfX - o.halfX) * t)
    const hz = Math.round(o.halfZ * (1 - t))
    const y = o.y + i
    const isTop = i === levels - 1

    if (hx <= 0 && hz <= 0) {
      w.set(o.cx, y, o.cz, ridge)
      continue
    }

    // 逐层填满：只填外环会在层与层之间留下同心缝隙，俯视时会漏出内部
    for (let x = o.cx - hx; x <= o.cx + hx; x++) {
      for (let z = o.cz - hz; z <= o.cz + hz; z++) {
        const onX = Math.abs(x - o.cx) === hx
        const onZ = Math.abs(z - o.cz) === hz
        const isCorner = onX && onZ

        let color: number
        if (isTop || isCorner) {
          // 顶层与四角用脊色，形成正脊 + 四条垂脊
          color = ridge
        } else if (onX) {
          // 东西坡：瓦垄沿 z 排布
          color = (z - o.cz) % 3 === 0 ? tileAlt : tile
        } else {
          // 南北坡与内部：瓦垄沿 x 排布
          color = (x - o.cx) % 3 === 0 ? tileAlt : tile
        }
        if (i === 0 && !isCorner) color = C.tileDark
        w.set(x, y, z, color)
      }
    }
  }

  const topY = o.y + levels - 1

  // ── 飞檐翘角：四角向外逐级抬升 ──
  if (o.upturn !== false) {
    const eaveHx = o.halfX
    const eaveHz = o.halfZ
    const corners: Array<[number, number, number, number]> = [
      [o.cx - eaveHx, o.cz - eaveHz, -1, -1],
      [o.cx + eaveHx, o.cz - eaveHz, 1, -1],
      [o.cx - eaveHx, o.cz + eaveHz, -1, 1],
      [o.cx + eaveHx, o.cz + eaveHz, 1, 1]
    ]
    for (const [x, z, sx, sz] of corners) {
      for (let k = 1; k <= 2; k++) {
        const color = k === 2 ? tileAlt : tile
        w.set(x + sx * k, o.y + k - 1, z, color)
        w.set(x, o.y + k - 1, z + sz * k, color)
        if (k === 2) w.set(x + sx, o.y + 1, z + sz, color)
      }
    }
  }

  // ── 正脊鸱吻：两端上翘并加脊饰 ──
  if (ridgeHalfX > 0) {
    for (const sx of [-1, 1]) {
      const x = o.cx + sx * ridgeHalfX
      w.set(x, topY, o.cz, ridge)
      w.set(x + sx, topY + 1, o.cz, ridge)
      w.set(x, topY + 1, o.cz, C.goldDark)
      w.set(x, topY + 2, o.cz, C.goldDark)
    }
  }

  return { topY }
}

// ══════════════════════════════════════════════
// 二、建筑群
// ══════════════════════════════════════════════

/** 主殿（紫宸殿）：三层台基 + 重檐庑殿金瓦，全场最高最大 */
export function addMainHall(w: VoxelWorld): void {
  const cx = 0
  const cz = -10

  addPlatform(w, { cx, cz, halfX: 24, halfZ: 18, height: 3, rail: true })
  addStairs(w, { cx, z: cz + 18, width: 8, topY: 2 })

  // 下层殿身
  addHallBody(w, {
    cx,
    cz,
    halfX: 18,
    halfZ: 12,
    y0: 3,
    height: 10,
    doors: 3,
    windows: true,
    dougong: true
  })

  // 下檐（庑殿金瓦）
  addRoof(w, {
    cx,
    cz,
    halfX: 23,
    halfZ: 16,
    y: 14,
    layers: 4,
    ridgeHalfX: 17,
    tile: C.gold,
    tileAlt: C.goldDark,
    ridge: C.goldDark
  })

  // 重檐之间的殿身
  addHallBody(w, {
    cx,
    cz,
    halfX: 13,
    halfZ: 9,
    y0: 18,
    height: 4,
    windows: false,
    dougong: true
  })

  // 上檐（庑殿金瓦，收成正脊）
  addRoof(w, {
    cx,
    cz,
    halfX: 17,
    halfZ: 12,
    y: 22,
    layers: 8,
    ridgeHalfX: 3,
    tile: C.gold,
    tileAlt: C.goldDark,
    ridge: C.goldDark
  })
}

/** 配殿（东/西）：单檐歇山式青瓦，对称布置 */
export function addSideHall(w: VoxelWorld, side: -1 | 1): void {
  const cx = side * 38
  const cz = -8

  addPlatform(w, { cx, cz, halfX: 11, halfZ: 8, height: 2, rail: true })
  addStairs(w, { cx, z: cz + 8, width: 4, topY: 1 })

  addHallBody(w, {
    cx,
    cz,
    halfX: 8,
    halfZ: 6,
    y0: 2,
    height: 7,
    doors: 0,
    windows: true,
    dougong: true
  })

  // 正立面朝中轴：在朝内一侧开两樘格扇门
  const innerX = side === 1 ? cx - 8 : cx + 8
  const inward = side === 1 ? -1 : 1
  for (const doorZ of [cz - 4, cz + 2]) {
    for (let z = doorZ; z < doorZ + 2; z++) {
      for (let y = 2; y <= 6; y++) {
        w.clear(innerX, y, z)
        w.set(innerX - inward, y, z, y >= 5 ? C.woodDark : C.wood)
      }
      w.set(innerX, 2, z, C.stoneEdge)
    }
    // 门框柱
    for (let y = 2; y <= 6; y++) {
      w.set(innerX, y, doorZ - 1, C.wood)
      w.set(innerX, y, doorZ + 2, C.wood)
    }
  }

  addRoof(w, {
    cx,
    cz,
    halfX: 12,
    halfZ: 9,
    y: 10,
    layers: 6,
    ridgeHalfX: 7,
    tile: C.tile,
    tileAlt: C.tileDark,
    ridge: C.tileDark
  })
}

/** 山门：三开间红墙青瓦，位于院落南端入口 */
export function addGate(w: VoxelWorld): void {
  const cx = 0
  const cz = 46

  addPlatform(w, { cx, cz, halfX: 16, halfZ: 5, height: 2 })
  addStairs(w, { cx, z: cz + 5, width: 10, topY: 1 })

  addHallBody(w, {
    cx,
    cz,
    halfX: 16,
    halfZ: 4,
    y0: 2,
    height: 8,
    doors: 3,
    windows: true,
    dougong: true
  })

  addRoof(w, {
    cx,
    cz,
    halfX: 18,
    halfZ: 7,
    y: 11,
    layers: 5,
    ridgeHalfX: 11,
    tile: C.tile,
    tileAlt: C.tileDark,
    ridge: C.tileDark
  })
}

/** 钟鼓楼：底层红墙 + 木构平座 + 上层木构 + 攒尖青瓦顶 */
export function addTower(w: VoxelWorld, side: -1 | 1): void {
  const cx = side * 38
  const cz = 28

  addPlatform(w, { cx, cz, halfX: 7, halfZ: 7, height: 2 })

  // 底层砖墙
  addHallBody(w, { cx, cz, halfX: 6, halfZ: 6, y0: 2, height: 6, doors: 1 })

  // 木构平座（出挑一圈）
  for (let x = cx - 7; x <= cx + 7; x++) {
    for (let z = cz - 7; z <= cz + 7; z++) {
      if (Math.abs(x - cx) === 7 || Math.abs(z - cz) === 7) {
        w.set(x, 8, z, C.wood)
        w.set(x, 9, z, C.woodDark)
      }
    }
  }

  // 上层木构
  addHallBody(w, { cx, cz, halfX: 5, halfZ: 5, y0: 10, height: 4, doors: 1 })

  addRoof(w, {
    cx,
    cz,
    halfX: 7,
    halfZ: 7,
    y: 14,
    layers: 6,
    ridgeHalfX: 0,
    tile: C.tile,
    tileAlt: C.tileDark,
    ridge: C.tileDark
  })

  // 攒尖宝顶
  w.set(cx, 21, cz, C.goldLight)
  w.set(cx, 22, cz, C.gold)
}

/** 藏经阁（塔）：四层楼阁式塔，逐层收分，青瓦腰檐 + 攒尖顶 */
export function addPagoda(w: VoxelWorld): void {
  const cx = 30
  const cz = -38
  addPlatform(w, { cx, cz, halfX: 8, halfZ: 8, height: 2 })

  let y = 2
  let half = 5

  for (let floor = 0; floor < 4; floor++) {
    // 塔身
    addHallBody(w, { cx, cz, halfX: half, halfZ: half, y0: y, height: 3, windows: true })
    y += 3

    // 腰檐：两层环形瓦，外挑 2 格
    for (let i = 0; i < 2; i++) {
      const h = half + 2 - i
      for (let x = cx - h; x <= cx + h; x++) {
        for (let z = cz - h; z <= cz + h; z++) {
          if (Math.abs(x - cx) === h || Math.abs(z - cz) === h) {
            w.set(x, y + i, z, i === 0 ? C.tileDark : C.tile)
          }
        }
      }
    }
    y += 2
    half = Math.max(2, half - 1)
  }

  // 攒尖顶
  addRoof(w, {
    cx,
    cz,
    halfX: half + 2,
    halfZ: half + 2,
    y,
    layers: half + 3,
    ridgeHalfX: 0,
    tile: C.tile,
    tileAlt: C.tileDark,
    ridge: C.tileDark
  })

  // 宝顶
  const topY = y + half + 3
  w.set(cx, topY, cz, C.goldLight)
  w.set(cx, topY + 1, cz, C.gold)
}

/** 院墙：四周红墙 + 青瓦压顶，南侧山门处断开 */
export function addPerimeterWall(w: VoxelWorld): void {
  const WEST = -56
  const EAST = 56
  const SOUTH = 46
  const NORTH = -52
  const HEIGHT = 7

  const segment = (x0: number, z0: number, x1: number, z1: number): void => {
    const minX = Math.min(x0, x1)
    const maxX = Math.max(x0, x1)
    const minZ = Math.min(z0, z1)
    const maxZ = Math.max(z0, z1)

    for (let x = minX; x <= maxX; x++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let y = 0; y < HEIGHT; y++) {
          w.set(x, y, z, y >= HEIGHT - 2 ? C.wallDark : C.wall)
        }
      }
    }

    // 压顶青瓦：外挑 1 格，边缘用深色瓦当
    for (let x = minX - 1; x <= maxX + 1; x++) {
      for (let z = minZ - 1; z <= maxZ + 1; z++) {
        const edge = x === minX - 1 || x === maxX + 1 || z === minZ - 1 || z === maxZ + 1
        w.set(x, HEIGHT, z, edge ? C.tileDark : C.tile)
      }
    }
  }

  // 北、东、西三段 + 南段（山门两侧）
  segment(WEST, NORTH, EAST, NORTH + 1)
  segment(WEST, NORTH, WEST + 1, SOUTH)
  segment(EAST - 1, NORTH, EAST, SOUTH)
  segment(WEST, SOUTH, -17, SOUTH + 1)
  segment(17, SOUTH, EAST, SOUTH + 1)
}
