/**
 * 港景 water — 自建资源归属登记
 *
 * ctx.mats / ctx.geo / ctx.reflect 的共享资源由 HarborRuntime 释放；
 * water 内直接 new 的 ShaderMaterial、toon/basic 材质、几何与合并/非索引派生几何
 * 登记到本次构建的根组上，由 disposeHarborWater(root) 在组件卸载时统一释放。
 */
import type { BufferGeometry, Group, InstancedMesh, Material } from 'three'

/** 一次 water 构建的自有资源登记表 */
export interface WaterResourceTracker {
  /** 登记直接创建的几何（含 clone / toNonIndexed / mergeGeometries 的结果） */
  geometry<T extends BufferGeometry>(geometry: T): T
  /** 登记直接创建的材质（不含 ctx.mats 共享材质） */
  material<T extends Material>(material: T): T
  /** 登记实例化网格（释放其 instanceMatrix / instanceColor GPU 缓冲） */
  instancedMesh<T extends InstancedMesh>(mesh: T): T
  /** 释放并清空全部登记资源；可重复调用 */
  dispose(): void
}

/** 根组 → 自有资源表（WeakMap 不阻止根组被回收） */
const waterResources = new WeakMap<Group, WaterResourceTracker>()

/**
 * 为根组创建并登记自有资源表
 *
 * @param root 本次 buildHarborWater 创建的根组
 * @returns 资源登记表（各类 disposer 均只调用一次）
 */
export function createWaterResourceTracker(root: Group): WaterResourceTracker {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const instancedMeshes = new Set<InstancedMesh>()
  let disposed = false
  const tracker: WaterResourceTracker = {
    geometry(geometry) {
      if (!disposed) geometries.add(geometry)
      return geometry
    },
    material(material) {
      if (!disposed) materials.add(material)
      return material
    },
    instancedMesh(mesh) {
      if (!disposed) instancedMeshes.add(mesh)
      return mesh
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const mesh of instancedMeshes) mesh.dispose()
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) material.dispose()
      instancedMeshes.clear()
      geometries.clear()
      materials.clear()
    }
  }
  waterResources.set(root, tracker)
  return tracker
}

/**
 * 释放一次 water 构建直接创建的几何/材质并解除根组关联
 *
 * 不触碰 ctx.mats / ctx.geo / ctx.reflect 的共享资源；重复调用无副作用。
 *
 * @param root buildHarborWater 返回的根组
 */
export function disposeHarborWater(root: Group): void {
  const tracker = waterResources.get(root)
  if (!tracker) return
  tracker.dispose()
  waterResources.delete(root)
}
