/**
 * 港景 FX 资源登记 — 记录 fx 模块直接创建的非共享资源
 *
 * fx 模块中直接 new 的着色器材质、几何体（含实例化几何包装与合并后的海鸥几何）
 * 以及经 ctx.fx.lightShaft 创建的光柱几何/材质都登记在这里，由 HarborFx 组件
 * 卸载时统一释放。共享材质库（ctx.mats）与几何工具（ctx.geo）的资源不在此列，
 * 仍由 HarborRuntime 统一释放。
 */
/** 可释放资源（three 的 Material / BufferGeometry / Texture 等都实现 dispose） */
export interface HarborFxDisposable {
  /** 释放该资源占用的 GPU 资源 */
  dispose(): void
}

/** 港景 FX 自建资源登记器 */
export interface HarborFxRegistry {
  /** 是否已释放（释放后每帧更新应直接跳过） */
  readonly disposed: boolean
  /** 登记并原样返回一个自建资源（重复登记同一对象无副作用） */
  track<T extends HarborFxDisposable>(resource: T): T
  /** 释放全部登记资源（幂等） */
  dispose(): void
}

/**
 * 创建一个新的 FX 资源登记器。
 *
 * @returns 空的登记器；dispose 后 disposed 为 true 且不可再登记
 */
export function createHarborFxRegistry(): HarborFxRegistry {
  const resources = new Set<HarborFxDisposable>()
  let disposed = false
  return {
    get disposed(): boolean {
      return disposed
    },
    track<T extends HarborFxDisposable>(resource: T): T {
      if (!disposed) resources.add(resource)
      return resource
    },
    dispose(): void {
      if (disposed) return
      disposed = true
      for (const resource of resources) resource.dispose()
      resources.clear()
    }
  }
}
