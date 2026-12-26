/**
 * test3d — 体素世界与网格生成
 *
 * 职责：
 * - 用扁平 Uint8Array 存整块场景的体素（0 = 空，其余为调色板索引）
 * - 构建时只输出「暴露面」，并烘焙逐顶点 AO 与轻微色彩噪声
 * - 按材质分组输出 BufferGeometry，供渲染层合并成少量 draw call
 */

import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Uint32BufferAttribute
} from 'three'
import { groupOf, type VoxelGroup } from './palette'

// ── 世界尺寸（体素格） ────────────────────────
/** X 轴范围 [-96, 96) */
const SIZE_X = 192
/** Y 轴范围 [0, 80) */
const SIZE_Y = 80
/** Z 轴范围 [-96, 96) */
const SIZE_Z = 192
/** X/Z 负方向偏移 */
const OFFSET_X = 96
const OFFSET_Z = 96

/** 面定义：法线方向 + 面内 u/v 基向量（保证逆时针朝外）+ 面起点 */
interface FaceDef {
  dir: [number, number, number]
  u: [number, number, number]
  v: [number, number, number]
  origin: [number, number, number]
}

/** 六个面（绕序均已校核为外向） */
const FACES: FaceDef[] = [
  { dir: [1, 0, 0], u: [0, 1, 0], v: [0, 0, 1], origin: [1, 0, 0] },
  { dir: [-1, 0, 0], u: [0, 0, 1], v: [0, 1, 0], origin: [0, 0, 0] },
  { dir: [0, 1, 0], u: [0, 0, 1], v: [1, 0, 0], origin: [0, 1, 0] },
  { dir: [0, -1, 0], u: [1, 0, 0], v: [0, 0, 1], origin: [0, 0, 0] },
  { dir: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], origin: [0, 0, 1] },
  { dir: [0, 0, -1], u: [0, 1, 0], v: [1, 0, 0], origin: [0, 0, 0] }
]

/** AO 亮度曲线：遮挡越多越暗 */
const AO_LEVELS = [0.52, 0.7, 0.86, 1]

/** 颜色缓存（避免每顶点 new Color） */
const colorCache = new Map<number, Color>()

/** 取线性空间颜色 */
function colorOf(hex: number): Color {
  let c = colorCache.get(hex)
  if (!c) {
    c = new Color(hex)
    colorCache.set(hex, c)
  }
  return c
}

/** 稳定的坐标噪声：让同色体素表面有细微明暗，呈现「块材质」质感 */
function noiseAt(x: number, y: number, z: number): number {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0
  h = (h ^ (h >>> 13)) * 1274126177
  h = h ^ (h >>> 16)
  return 0.94 + (((h >>> 8) & 255) / 255) * 0.12
}

/** 网格缓存 */
interface GroupBuffer {
  positions: number[]
  normals: number[]
  colors: number[]
  indices: number[]
  vertexCount: number
}

/** 构建结果 */
export interface VoxelMeshData {
  geometries: Partial<Record<VoxelGroup, BufferGeometry>>
  /** 非空体素数量 */
  voxelCount: number
  /** 可见面数量 */
  faceCount: number
}

export class VoxelWorld {
  /** 体素数据：0 = 空，其他 = 调色板（颜色）索引 */
  private readonly data = new Uint8Array(SIZE_X * SIZE_Y * SIZE_Z)
  /** 颜色值 → 索引（1 起） */
  private readonly colorIndex = new Map<number, number>()
  /** 索引 → 颜色值 */
  private readonly colors: number[] = [0]
  /** 非空体素索引列表（构建时只遍历这些） */
  private readonly filled: number[] = []

  /** 坐标 → 数组下标，越界返回 -1 */
  private idx(x: number, y: number, z: number): number {
    if (x < -OFFSET_X || x >= SIZE_X - OFFSET_X) return -1
    if (y < 0 || y >= SIZE_Y) return -1
    if (z < -OFFSET_Z || z >= SIZE_Z - OFFSET_Z) return -1
    return (y * SIZE_Z + (z + OFFSET_Z)) * SIZE_X + (x + OFFSET_X)
  }

  /** 放置单个体素（重复放置以最后一次为准） */
  set(x: number, y: number, z: number, color: number): void {
    const i = this.idx(x, y, z)
    if (i < 0) return
    let ci = this.colorIndex.get(color)
    if (ci === undefined) {
      ci = this.colors.length
      this.colors.push(color)
      this.colorIndex.set(color, ci)
    }
    if (this.data[i] === 0) this.filled.push(i)
    this.data[i] = ci
  }

  /** 批量填充闭区间方盒 */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: number): void {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) this.set(x, y, z, color)
      }
    }
  }

  /** 只填外壳（空心盒），减少内部无用体素 */
  shell(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    color: number
  ): void {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) {
          const onEdge = x === x0 || x === x1 || y === y0 || y === y1 || z === z0 || z === z1
          if (onEdge) this.set(x, y, z, color)
        }
      }
    }
  }

  /** 清除单个体素（开门窗洞用） */
  clear(x: number, y: number, z: number): void {
    const i = this.idx(x, y, z)
    if (i >= 0) this.data[i] = 0
  }

  /** 清除闭区间方盒 */
  clearBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    for (let y = y0; y <= y1; y++) {
      for (let z = z0; z <= z1; z++) {
        for (let x = x0; x <= x1; x++) this.clear(x, y, z)
      }
    }
  }

  /** 该坐标是否已有体素 */
  has(x: number, y: number, z: number): boolean {
    const i = this.idx(x, y, z)
    return i >= 0 && this.data[i] !== 0
  }

  /** 采样体素颜色（用于构建阶段的相邻判断 / 局部取色） */
  colorAt(x: number, y: number, z: number): number {
    const i = this.idx(x, y, z)
    if (i < 0) return 0
    const ci = this.data[i]
    return ci === 0 ? 0 : this.colors[ci]
  }

  /**
   * 生成可见面网格
   *
   * 对每个非空体素检查六个邻居，邻居为空才生成面；
   * 顶点色 = 调色板颜色 × 坐标噪声 × 顶点 AO。
   */
  build(): VoxelMeshData {
    const buffers = new Map<VoxelGroup, GroupBuffer>()
    let faceCount = 0

    const getBuffer = (group: VoxelGroup): GroupBuffer => {
      let b = buffers.get(group)
      if (!b) {
        b = { positions: [], normals: [], colors: [], indices: [], vertexCount: 0 }
        buffers.set(group, b)
      }
      return b
    }

    // 体内查询（构建时高频调用，直接算下标）
    const solidAt = (x: number, y: number, z: number): boolean => {
      if (x < -OFFSET_X || x >= SIZE_X - OFFSET_X) return false
      if (y < 0 || y >= SIZE_Y) return false
      if (z < -OFFSET_Z || z >= SIZE_Z - OFFSET_Z) return false
      return this.data[(y * SIZE_Z + (z + OFFSET_Z)) * SIZE_X + (x + OFFSET_X)] !== 0
    }

    // clear 后重复 set 会让同一索引出现多次，构建前去重
    const unique = new Set(this.filled)
    for (const index of unique) {
      const ci = this.data[index]
      if (ci === 0) continue
      const hex = this.colors[ci]
      const group = groupOf(hex)
      const base = colorOf(hex)

      const x = (index % SIZE_X) - OFFSET_X
      const z = (Math.floor(index / SIZE_X) % SIZE_Z) - OFFSET_Z
      const y = Math.floor(index / (SIZE_X * SIZE_Z))
      const noise = noiseAt(x, y, z)

      for (const face of FACES) {
        const nx = x + face.dir[0]
        const ny = y + face.dir[1]
        const nz = z + face.dir[2]
        if (solidAt(nx, ny, nz)) continue

        const buffer = getBuffer(group)
        const baseVertex = buffer.vertexCount
        faceCount++

        // 四个角点的 AO：查面外一侧的三个邻居
        for (let corner = 0; corner < 4; corner++) {
          const du = corner === 1 || corner === 2 ? 1 : 0
          const dv = corner === 2 || corner === 3 ? 1 : 0

          // 顶点位置
          const px = x + face.origin[0] + face.u[0] * du + face.v[0] * dv
          const py = y + face.origin[1] + face.u[1] * du + face.v[1] * dv
          const pz = z + face.origin[2] + face.u[2] * du + face.v[2] * dv
          buffer.positions.push(px, py, pz)
          buffer.normals.push(face.dir[0], face.dir[1], face.dir[2])

          // AO：u/v 两侧与对角是否被遮挡
          const su = du === 1 ? 1 : -1
          const sv = dv === 1 ? 1 : -1
          const s1 = solidAt(nx + face.u[0] * su, ny + face.u[1] * su, nz + face.u[2] * su)
          const s2 = solidAt(nx + face.v[0] * sv, ny + face.v[1] * sv, nz + face.v[2] * sv)
          const sc = solidAt(
            nx + face.u[0] * su + face.v[0] * sv,
            ny + face.u[1] * su + face.v[1] * sv,
            nz + face.u[2] * su + face.v[2] * sv
          )
          const ao = s1 && s2 ? 0 : 3 - (Number(s1) + Number(s2) + Number(sc))
          const shade = AO_LEVELS[ao] * noise
          buffer.colors.push(base.r * shade, base.g * shade, base.b * shade)
        }

        buffer.indices.push(
          baseVertex,
          baseVertex + 1,
          baseVertex + 2,
          baseVertex,
          baseVertex + 2,
          baseVertex + 3
        )
        buffer.vertexCount += 4
      }
    }

    const geometries: Partial<Record<VoxelGroup, BufferGeometry>> = {}
    for (const [group, b] of buffers) {
      const geometry = new BufferGeometry()
      geometry.setAttribute('position', new Float32BufferAttribute(b.positions, 3))
      geometry.setAttribute('normal', new Float32BufferAttribute(b.normals, 3))
      geometry.setAttribute('color', new BufferAttribute(new Float32Array(b.colors), 3))
      geometry.setIndex(new Uint32BufferAttribute(b.indices, 1))
      geometry.computeBoundingSphere()
      geometry.computeBoundingBox()
      geometries[group] = geometry
    }

    return { geometries, voxelCount: unique.size, faceCount }
  }
}
