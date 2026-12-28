/**
 * 港景地形 — 湿地面材质工厂（原版 yc）
 *
 * 对应原版 app-foundation 的 `yc(s, opts)`，并按性能优化 5.1 第一梯队改造为无平面反射版本：
 * - 按颜色 hex 缓存材质（同一构建周期内 Dg/Tw/Ew 共用）
 * - 使用共享 gradientMap 新建 MeshToonMaterial，并经 mats.patchToon 注入 'wetground' 着色器
 * - uniforms 只保留 uPud（水洼椭圆）；不再持有地面反射 RT / 投影矩阵，也不再挂 onBeforeRender
 * - 湿面天光与水洼倒影改由着色器内的浅青天空色 + 菲涅尔近似（水洼 mask、涟漪、高光与闪光点保留），
 *   省掉每帧一次地面平面反射 pass 与 5 次反射纹理采样
 * - 材质由本模块创建并登记到 owned，卸载时释放
 *
 * 原版的模块级缓存 Od/lu 在单次应用生命周期里常驻；这里改为每次地形构建创建一份工厂，
 * 构建内部缓存语义不变，卸载后不残留引用已释放共享资源的旧材质。
 */
import type { MeshToonMaterial } from 'three'
import type { ColorRepresentation } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborTerrainOwnership } from './ownership'
import {
  createWetGroundFragColor,
  createWetGroundFragmentPars,
  WET_GROUND_FRAGMENT
} from './wetGroundShaders'

/** 湿地面材质选项（原版 yc 的第二个参数） */
export interface HarborWetGroundOptions {
  /** 底色（默认 PAL.concrete） */
  color?: ColorRepresentation
}

/** 湿地面材质工厂：同色复用，空白回退纹理惰性创建 */
export interface HarborWetGroundFactory {
  /** 取得指定底色的湿地面材质（同一底色返回同一材质实例） */
  material(options?: HarborWetGroundOptions): MeshToonMaterial
}

/**
 * 创建一次地形构建使用的湿地面材质工厂（原版 yc / Od / lu）
 *
 * @param ctx 港景构建上下文（取 THREE、mats、L.PUDDLES、PAL）
 * @param owned 自有资源登记表（材质在卸载时释放）
 * @returns 湿地面材质工厂
 */
export function createWetGround(
  ctx: HarborBuildContext,
  owned: HarborTerrainOwnership
): HarborWetGroundFactory {
  const { THREE, mats, L, PAL } = ctx
  /** 原版 Od：颜色 hex → 湿地面材质 */
  const cache = new Map<string, MeshToonMaterial>()
  /** 水洼数量：决定 uPud 数组长度 */
  const puddleCount = L.PUDDLES.length
  /** fragmentPars 只与数量有关，构造一次复用 */
  const fragmentPars = createWetGroundFragmentPars(puddleCount)
  /** fragColor 只与水洼循环上界有关，构造一次复用 */
  const fragColor = createWetGroundFragColor(puddleCount)

  /** 取得（或创建并缓存）指定底色的湿地面材质 */
  function material(options: HarborWetGroundOptions = {}): MeshToonMaterial {
    const color = options.color ?? PAL.concrete
    const key = new THREE.Color(color).getHexString()
    const cached = cache.get(key)
    if (cached) return cached

    const uPud = {
      value: L.PUDDLES.map((puddle) => new THREE.Vector4(puddle.x, puddle.z, puddle.rx, puddle.rz))
    }
    const wetMaterial = owned.material(
      new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: mats.gradientMap })
    )
    wetMaterial.userData.fxUniform = { value: new THREE.Vector2(0, 0) }
    mats.patchToon(wetMaterial, {
      key: 'wetground',
      uniforms: { uPud },
      fragmentPars,
      fragColor,
      fragment: WET_GROUND_FRAGMENT
    })
    cache.set(key, wetMaterial)
    return wetMaterial
  }

  return { material }
}
