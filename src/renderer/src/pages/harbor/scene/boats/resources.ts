/**
 * boats 模块自有资源登记 — 只负责本模块直接 new 出来的几何/材质
 *
 * ctx.geo / ctx.mats 管理的共享资源由 HarborRuntime 统一释放；
 * 本登记表仅收集不经过它们的资源（例如 hull 的 BufferGeometry、旗帜面片、
 * 屏幕 ShaderMaterial 与渔船的三角旗面），在组件卸载时由 disposeHarborBoats 释放。
 */
import type { BufferGeometry, Material } from 'three'

/** 一次船只构建中直接创建、需要随根组一起释放的资源 */
export interface HarborBoatResourceTracker {
  /** 本模块直接创建的几何 */
  readonly geometries: Set<BufferGeometry>
  /** 本模块直接创建的材质 */
  readonly materials: Set<Material>
  /** 登记一个直接创建的几何并返回它，便于链式书写 */
  trackGeometry<T extends BufferGeometry>(geometry: T): T
  /** 登记一个直接创建的材质并返回它 */
  trackMaterial<T extends Material>(material: T): T
  /** 释放所有已登记资源并清空登记表（幂等） */
  dispose(): void
}

/** 创建一艘/全部船只共用的自有资源登记表 */
export function createHarborBoatResourceTracker(): HarborBoatResourceTracker {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()

  /** 释放全部资源 */
  function dispose(): void {
    for (const geometry of geometries) geometry.dispose()
    for (const material of materials) material.dispose()
    geometries.clear()
    materials.clear()
  }

  return {
    geometries,
    materials,
    trackGeometry(geometry) {
      geometries.add(geometry)
      return geometry
    },
    trackMaterial(material) {
      materials.add(material)
      return material
    },
    dispose
  }
}
