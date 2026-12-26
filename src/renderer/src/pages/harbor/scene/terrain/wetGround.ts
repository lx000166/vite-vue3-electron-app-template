/**
 * 港景地形 — 湿地面材质工厂（原版 yc）
 *
 * 对应原版 app-foundation 的 `yc(s, opts)`：
 * - 按颜色 hex 缓存材质（同一构建周期内 Dg/Tw/Ew 共用）
 * - 使用共享 gradientMap 新建 MeshToonMaterial，并经 mats.patchToon 注入 'wetground' 着色器
 * - uniforms：uGRefl（地面反射 RT 纹理）、uGMat（世界坐标→反射纹理矩阵）、uPud（水洼椭圆）
 * - onBeforeRender：当正在渲染的目标就是地面反射 RT 时，uGRefl 改采样 1×1 空白纹理，
 *   避免反射渲染读取自身造成 WebGL 反馈环；正常渲染时切回地面反射纹理
 * - 材质与 1×1 空白 DataTexture 由本模块创建并登记到 owned，卸载时释放
 *
 * 原版的模块级缓存 Od/lu 在单次应用生命周期里常驻；这里改为每次地形构建创建一份工厂，
 * 构建内部缓存语义不变，卸载后不残留引用已释放共享资源的旧材质。
 */
import type { DataTexture, MeshToonMaterial, Texture } from 'three'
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
 * @param ctx 港景构建上下文（取 THREE、mats、reflect.ground、L.PUDDLES、PAL）
 * @param owned 自有资源登记表（材质与空白纹理在卸载时释放）
 * @returns 湿地面材质工厂
 */
export function createWetGround(
  ctx: HarborBuildContext,
  owned: HarborTerrainOwnership
): HarborWetGroundFactory {
  const { THREE, mats, reflect, L, PAL } = ctx
  /** 原版 Od：颜色 hex → 湿地面材质 */
  const cache = new Map<string, MeshToonMaterial>()
  /** 原版 lu：1×1 空白回退纹理（地面反射 RT 避让用），惰性创建 */
  let blank: DataTexture | null = null
  /** 地面反射路（纹理与投影矩阵） */
  const groundReflection = reflect.ground
  /** 水洼数量：决定 uPud 数组长度 */
  const puddleCount = L.PUDDLES.length
  /** fragmentPars 只与数量有关，构造一次复用 */
  const fragmentPars = createWetGroundFragmentPars(puddleCount)
  /** fragColor 只与水洼循环上界有关，构造一次复用 */
  const fragColor = createWetGroundFragColor(puddleCount)

  /** 取得（必要时创建）1×1 空白回退纹理 */
  function ensureBlankTexture(): DataTexture {
    if (!blank) {
      blank = new THREE.DataTexture(new Uint8Array([180, 220, 220, 255]), 1, 1)
      blank.needsUpdate = true
      owned.texture(blank)
    }
    return blank
  }

  /** 取得（或创建并缓存）指定底色的湿地面材质 */
  function material(options: HarborWetGroundOptions = {}): MeshToonMaterial {
    const color = options.color ?? PAL.concrete
    const key = new THREE.Color(color).getHexString()
    const cached = cache.get(key)
    if (cached) return cached

    const fallbackTexture = ensureBlankTexture()
    const uGRefl: { value: Texture } = { value: groundReflection.texture }
    const uGMat = { value: groundReflection.matrix }
    const uPud = {
      value: L.PUDDLES.map((puddle) => new THREE.Vector4(puddle.x, puddle.z, puddle.rx, puddle.rz))
    }
    const wetMaterial = owned.material(
      new THREE.MeshToonMaterial({ color: new THREE.Color(color), gradientMap: mats.gradientMap })
    )
    wetMaterial.userData.fxUniform = { value: new THREE.Vector2(0, 0) }
    mats.patchToon(wetMaterial, {
      key: 'wetground',
      uniforms: { uGRefl, uGMat, uPud },
      fragmentPars,
      fragColor,
      fragment: WET_GROUND_FRAGMENT
    })
    // 原版 onBeforeRender(h)：正在渲染地面反射 RT 时改用空白纹理，避免采样自身
    wetMaterial.onBeforeRender = (renderer) => {
      const target = renderer.getRenderTarget()
      uGRefl.value =
        target && target.texture === groundReflection.texture
          ? fallbackTexture
          : groundReflection.texture
    }
    cache.set(key, wetMaterial)
    return wetMaterial
  }

  return { material }
}
