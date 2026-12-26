/**
 * 港景道具公共辅助 — 原版 props 模块 dx / yx 的 TypeScript 移植
 *
 * - FONT / FONT_SERIF：CanvasTexture 使用的字体串（与原版 geo 命名空间一致）
 * - createPropFx：decal（平面贴花）与 weather（做旧锈斑绘制回调）
 * - buildWovenNet：多股曲线合并成带 aSway 风摆权重的网/旗布几何（原版 yx）
 * - HarborPropRegistry：道具模块自建几何/非共享资源的归属登记，卸载时统一释放
 */
import type * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BufferGeometry, Material, Mesh, Object3D, Texture, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborTexturedOptions } from '../materials/toon'

/** 无衬线字体串（原版 geo.FONT，逐字保留） */
export const FONT = '"Yu Gothic", "Meiryo", "Microsoft YaHei", "MS Gothic", sans-serif'

/** 衬线/明朝字体串（原版 geo.FONT_SERIF，逐字保留） */
export const FONT_SERIF = '"Yu Mincho", "MS Mincho", "SimSun", serif'

/** 做旧绘制选项（原版 dx.weather 的选项对象） */
export interface HarborWeatherPaintOptions {
  /** 锈斑数量（默认 14） */
  rust?: number
  /** 噪点数量（默认 500） */
  speck?: number
  /** 整体泛白/盐雾罩色透明度（默认 0.12） */
  fade?: number
}

/** 道具模块的贴花/做旧绘制辅助（原版 dx 的返回值） */
export interface HarborPropFx {
  /**
   * 在父节点上挂一块平面贴花（原版 decal）
   *
   * @param parent 父节点
   * @param width 平面宽
   * @param height 平面高
   * @param source 材质（直接使用）或 Canvas 纹理（经 mats.textured 生成材质）
   * @param x 局部 x
   * @param y 局部 y
   * @param z 局部 z
   * @param options 仅当 source 为纹理时传给 mats.textured 的选项
   * @returns 新建的贴花网格（几何登记到 registry，由卸载统一释放）
   */
  decal(
    parent: Object3D,
    width: number,
    height: number,
    source: Material | Texture,
    x: number,
    y: number,
    z: number,
    options?: HarborTexturedOptions
  ): Mesh
  /**
   * 在 Canvas 2D 上绘制噪点、流锈与盐雾罩色（原版 weather）
   *
   * @param ctx2d Canvas 2D 上下文
   * @param width 画布宽
   * @param height 画布高
   * @param seed 随机种子（默认 3）
   * @param options 锈斑/噪点数量与罩色透明度
   */
  weather(
    ctx2d: CanvasRenderingContext2D,
    width: number,
    height: number,
    seed?: number,
    options?: HarborWeatherPaintOptions
  ): void
}

/**
 * 道具模块的资源归属登记器
 *
 * 只登记不经过 ctx.mats / ctx.geo 的非共享资源：直接 new 的几何、合并出的网布几何、
 * 内部的 InstancedMesh 与 fx.glow 每次新建的 SpriteMaterial。
 * 共享材质、kit 缓存/挤出几何与 CanvasTexture 不在此登记，由运行时统一释放。
 */
export interface HarborPropRegistry {
  /** 本次构建直接创建、需在卸载时释放的几何 */
  readonly geometries: Set<BufferGeometry>
  /** 其他需释放的非共享资源（InstancedMesh、SpriteMaterial 等） */
  readonly disposables: Set<{ dispose(): void }>
  /** 登记并原样返回一个几何 */
  own<T extends BufferGeometry>(geometry: T): T
  /** 登记一个自有 disposable */
  track<T extends { dispose(): void }>(disposable: T): T
  /** 释放全部登记资源（幂等） */
  dispose(): void
}

/**
 * 创建资源归属登记器
 *
 * @returns 全新的道具资源登记器
 */
export function createPropRegistry(): HarborPropRegistry {
  const geometries = new Set<BufferGeometry>()
  const disposables = new Set<{ dispose(): void }>()
  let disposed = false
  return {
    geometries,
    disposables,
    own<T extends BufferGeometry>(geometry: T): T {
      geometries.add(geometry)
      return geometry
    },
    track<T extends { dispose(): void }>(disposable: T): T {
      disposables.add(disposable)
      return disposable
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      for (const geometry of geometries) geometry.dispose()
      for (const disposable of disposables) disposable.dispose()
      geometries.clear()
      disposables.clear()
    }
  }
}

/** 根 Group → 本次构建的资源登记器（WeakMap 不阻止根组被回收） */
const propRegistries = new WeakMap<THREE.Group, HarborPropRegistry>()

/**
 * 把登记器绑定到本次构建的根组
 *
 * @param root buildHarborProps 返回的根组
 * @param registry 本次构建创建的登记器
 */
export function bindPropRegistry(root: THREE.Group, registry: HarborPropRegistry): void {
  propRegistries.set(root, registry)
}

/**
 * 释放道具模块自建的非共享资源（共享材质与 kit 资源由运行时统一释放）
 *
 * 组件卸载时在解绑根组之前调用；重复调用无副作用。
 *
 * @param root buildHarborProps 返回的根组
 */
export function disposeHarborProps(root: THREE.Group): void {
  const registry = propRegistries.get(root)
  if (!registry) return
  propRegistries.delete(root)
  registry.dispose()
}

/**
 * 创建道具模块的贴花/做旧绘制辅助（原版 dx）
 *
 * @param ctx 港景构建上下文
 * @param registry 资源归属登记器（贴花平面几何登记于此）
 * @returns decal 与 weather 实现
 */
export function createPropFx(ctx: HarborBuildContext, registry: HarborPropRegistry): HarborPropFx {
  const { THREE, geo, mats } = ctx
  return {
    decal(parent, width, height, source, x, y, z, options = {}) {
      const material = (source as Material).isMaterial ? (source as Material) : null
      const resolved = material ?? mats.textured(source as Texture, options)
      return geo.mesh(
        parent,
        registry.own(new THREE.PlaneGeometry(width, height)),
        resolved,
        x,
        y,
        z
      )
    },
    weather(ctx2d, width, height, seed = 3, { rust = 14, speck = 500, fade = 0.12 } = {}) {
      const rng = geo.rng(seed)
      ctx2d.save()
      // ── 细噪点：亮色盐粒与灰青污点交替 ──────────────
      for (let i = 0; i < speck; i++) {
        const light = rng() < 0.55
        ctx2d.fillStyle = light
          ? `rgba(255,255,255,${rng.range(0.1, 0.4)})`
          : `rgba(80,100,100,${rng.range(0.08, 0.25)})`
        ctx2d.fillRect(rng() * width, rng() * height, rng.range(1, 3), rng.range(1, 3))
      }
      // ── 流锈：暖棕圆斑 + 向下拖曳的渐隐锈痕 ──────────
      for (let i = 0; i < rust; i++) {
        const nearEdge = rng() < 0.6
        const px = rng() * width
        let py: number
        if (nearEdge) {
          py = rng() < 0.5 ? rng.range(0, height * 0.08) : rng.range(height * 0.88, height)
        } else {
          py = rng() * height
        }
        const radius = rng.range(3, 11)
        ctx2d.fillStyle = `rgba(170,92,48,${rng.range(0.25, 0.6)})`
        ctx2d.beginPath()
        ctx2d.arc(px, py, radius, 0, Math.PI * 2)
        ctx2d.fill()
        const trail = ctx2d.createLinearGradient(0, py, 0, py + radius * 5)
        trail.addColorStop(0, 'rgba(170,92,48,0.35)')
        trail.addColorStop(1, 'rgba(170,92,48,0)')
        ctx2d.fillStyle = trail
        ctx2d.fillRect(px - radius * 0.35, py, radius * 0.7, radius * 5)
      }
      // ── 盐雾泛白罩色 ──────────────────────────────
      ctx2d.fillStyle = `rgba(235,245,242,${fade})`
      ctx2d.fillRect(0, 0, width, height)
      ctx2d.restore()
    }
  }
}

/**
 * 把参数曲线的采样点映射成空间坐标（原版 yx 的 t 回调）
 *
 * @param u 横向参数（0–1）
 * @param v 纵向参数（0–1）
 * @param target 写入目标
 * @returns 写入后的 target
 */
export type HarborNetPointMapper = (u: number, v: number, target: Vector3) => Vector3

/**
 * 由多条交织管状曲线合并出一片带风摆权重的网/布（原版 yx）
 *
 * 管截面固定 radialSegments = 3；每条曲线的 aSway 按采样环索引取 `weightAt(v)`（每环 4 个顶点）。
 * 小段管几何合并后即释放，仅返回合并结果（由 registry 登记）。
 *
 * @param three THREE 命名空间（由 ctx.THREE 传入）
 * @param mapPoint 参数网格 → 空间坐标的映射
 * @param across 横向（主方向）曲线展开的整数范围上界 e
 * @param rows 纵向（交织方向）条数范围 n
 * @param radius 管半径
 * @param weightAt 风摆权重函数，入参为映射前的 v 参数
 * @param steps 每条曲线的分段数 o（默认 10）
 * @param registry 资源归属登记器（合并结果登记于此）
 * @returns 合并后的单个 BufferGeometry
 */
export function buildWovenNet(
  three: typeof THREE,
  mapPoint: HarborNetPointMapper,
  across: number,
  rows: number,
  radius: number,
  weightAt: (v: number) => number,
  steps = 10,
  registry: HarborPropRegistry
): BufferGeometry {
  const parts: BufferGeometry[] = []
  /** 把一条由 [u,v] 采样组成的曲线转成带 aSway 的管几何 */
  const addCurve = (curve: [number, number][]): void => {
    if (curve.length < 2) return
    const path = new three.CatmullRomCurve3(
      curve.map(([u, v]) => mapPoint(u, v, new three.Vector3()))
    )
    const geometry = new three.TubeGeometry(path, curve.length - 1, radius, 3, false)
    const sway = new Float32Array(geometry.attributes.position.count)
    const verticesPerRing = 4
    for (let i = 0; i < sway.length; i++) {
      sway[i] = weightAt(curve[Math.min(curve.length - 1, Math.floor(i / verticesPerRing))][1])
    }
    geometry.setAttribute('aSway', new three.BufferAttribute(sway, 1))
    parts.push(geometry)
  }
  // ── 交织曲线：正反两个方向各一组 ────────────────────
  for (const side of [1, -1]) {
    for (let line = -rows; line <= across; line++) {
      const samples: [number, number][] = []
      for (let step = 0; step <= steps; step++) {
        const v = step / steps
        let u = (line + v * rows) / across
        if (side < 0) u = 1 - u
        if (u >= -1e-6 && u <= 1 + 1e-6) samples.push([u, v])
      }
      addCurve(samples)
    }
  }
  // ── 上下两条边线 ──────────────────────────────────
  for (const edge of [0, 1]) {
    addCurve(Array.from({ length: 25 }, (_, i) => [i / 24, edge] as [number, number]))
  }
  const merged = mergeGeometries(parts, false)
  // 中间管段只用于合并，随即释放
  for (const part of parts) part.dispose()
  if (!merged) throw new Error('HarborProps: buildWovenNet 合并几何失败')
  return registry.own(merged)
}
