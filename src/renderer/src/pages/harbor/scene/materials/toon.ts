/**
 * 港景材质库 — 基础 toon 材质工厂
 *
 * 使用原版的 8 阶灰度渐变贴图与同色复用缓存，作为世界模块的基础涂装材质。
 * 后续在此叠加原版的 onBeforeCompile 修补（云影、高光、湿润等）与纹理材质工厂。
 */
import {
  Color,
  DataTexture,
  MeshToonMaterial,
  NearestFilter,
  RGBAFormat,
  type ColorRepresentation
} from 'three'

/** 原版 8 阶灰度渐变（MeshToonMaterial 的 gradientMap 采样值） */
const GRADIENT_STOPS = [66, 66, 66, 76, 140, 200, 244, 255] as const

/** 港景共享材质库 */
export interface HarborMaterials {
  /** 共享的 8×1 灰度渐变贴图 */
  gradientMap: DataTexture
  /** 取得指定颜色的 toon 材质（同色复用） */
  paint(color: ColorRepresentation): MeshToonMaterial
  /** 释放材质库创建的资源 */
  dispose(): void
}

/** 创建港景共享材质库 */
export function createHarborMaterials(): HarborMaterials {
  // ── 渐变贴图：8×1 RGBA8，最近邻采样 ──────────
  const data = new Uint8Array(GRADIENT_STOPS.length * 4)
  GRADIENT_STOPS.forEach((value, index) => {
    data.set([value, value, value, 255], index * 4)
  })
  const gradientMap = new DataTexture(data, GRADIENT_STOPS.length, 1, RGBAFormat)
  gradientMap.minFilter = NearestFilter
  gradientMap.magFilter = NearestFilter
  gradientMap.needsUpdate = true

  // ── 材质缓存：颜色十六进制值为键 ─────────────
  const cache = new Map<string, MeshToonMaterial>()

  /**
   * 取得指定颜色的 toon 材质（同色复用）。
   * 后续将在此叠加云影、高光等 onBeforeCompile 修补。
   */
  function paint(color: ColorRepresentation): MeshToonMaterial {
    const key = new Color(color).getHexString()
    const cached = cache.get(key)
    if (cached) return cached

    const material = new MeshToonMaterial({ color, gradientMap })
    cache.set(key, material)
    return material
  }

  /** 释放全部缓存材质与渐变贴图 */
  function dispose(): void {
    for (const material of cache.values()) material.dispose()
    cache.clear()
    gradientMap.dispose()
  }

  return { gradientMap, paint, dispose }
}
