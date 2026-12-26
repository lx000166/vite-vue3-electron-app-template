/**
 * 港景地形 — 本模块自建资源的归属登记
 *
 * ctx.geo 与 ctx.mats 的资源由 HarborRuntime 统一释放；terrain 内直接 `new` 出来的
 * 几何体、湿地面/砌体材质与 1×1 空白回退纹理不属于共享库，必须由本模块在卸载时释放。
 * builder 在创建处把资源登记到这里，disposeHarborTerrain 统一调用 dispose()。
 */
import type { BufferGeometry, Material, Texture } from 'three'

/** 地形模块自有资源登记表 */
export interface HarborTerrainOwnership {
  /** 登记一个直接创建的几何体（不用于 ctx.geo 的缓存/动态几何） */
  geometry<T extends BufferGeometry>(geometry: T): T
  /** 登记一个自行创建的材质（不用于 ctx.mats 共享材质） */
  material<T extends Material>(material: T): T
  /** 登记一张自行创建的纹理（不用于 ctx.geo.canvasTexture 纹理） */
  texture<T extends Texture>(texture: T): T
  /** 释放并清空全部登记资源；重复调用无副作用 */
  dispose(): void
}

/** 创建一个地形自有资源登记表 */
export function createTerrainOwnership(): HarborTerrainOwnership {
  const geometries = new Set<BufferGeometry>()
  const materials = new Set<Material>()
  const textures = new Set<Texture>()
  return {
    geometry(geometry) {
      geometries.add(geometry)
      return geometry
    },
    material(material) {
      materials.add(material)
      return material
    },
    texture(texture) {
      textures.add(texture)
      return texture
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose()
      for (const material of materials) material.dispose()
      for (const texture of textures) texture.dispose()
      geometries.clear()
      materials.clear()
      textures.clear()
    }
  }
}
