/**
 * 港景 FX 模块入口（原版 p2）— 雨幕/天空/彩虹/雾气/海鸥/水花/滴水/光柱
 *
 * 对应原版 fx 模块的全部内容：
 * - r2 天空穹顶（渐变色、水彩云丝、动画云块、云隙光）
 * - o2 彩虹（天气事件驱动，绕 Y 对齐相机）
 * - a2 四片低空雨雾
 * - c2 雨丝/地面涟漪/水花/闪光/滴水
 * - f2 海鸥群（盘旋、俯冲掠水、停栖、理羽、起飞）
 * - p2 末尾三束 lightShaft 光柱与统一 onUpdate 注册
 *
 * 返回的根组不加入场景（由 HarborFx.vue 通过 primitive 挂载）；根组
 * name='fx'、userData.batchRoot=true。所有直接 new 的非共享几何/材质
 * 以及 lightShaft 返回网格的几何/材质都登记在本次构建的 registry 中，
 * 由 disposeHarborFx(root) 在组件卸载时统一释放。共享材质库与 ctx.geo
 * 的资源不在此释放，仍归 HarborRuntime 所有。
 */
import { Group, Vector3 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { createGulls } from './gulls'
import { createMist } from './mist'
import { createRain } from './rain'
import { createRainbow } from './rainbow'
import { createHarborFxRegistry, type HarborFxRegistry } from './registry'
import { createSkyDome } from './sky'

/** 根组 → 本次构建的 FX 资源登记器（WeakMap 不阻止根组被回收） */
const fxRegistries = new WeakMap<Group, HarborFxRegistry>()

/**
 * 构建港景 fx 根组（对应原版 p2(s)）。
 *
 * 调用顺序与原版一致：天空 → 彩虹 → 雾气 → 雨幕/水花/滴水 → 海鸥 → 三束光柱 →
 * 注册每帧更新（雨幕 → 海鸥 → 彩虹）。ctx.perches / ctx.drips 在构建时只被
 * 捕获，实际读取发生在首次 update；ctx.camera 在彩虹 update 内按需读取。
 *
 * @param ctx 港景共享构建上下文
 * @returns 名为 fx 的根 Group（未加入场景）
 */
export function buildHarborFx(ctx: HarborBuildContext): Group {
  const root = new Group()
  root.name = 'fx'
  root.userData.batchRoot = true

  // 本次构建的自建资源登记；任何子步骤抛错都会先释放已登记资源
  const registry = createHarborFxRegistry()
  fxRegistries.set(root, registry)

  try {
    // ── 原版 p2：r2(s,t) / o2(s,t) / a2(s,t) / c2(s,t) / f2(s,t,o.splash) ──
    createSkyDome(ctx, root, registry)
    const rainbow = createRainbow(ctx, root, registry)
    createMist(ctx, root, registry)
    const rain = createRain(ctx, root, registry)
    const gulls = createGulls(ctx, root, rain.splash, registry)

    // ── 原版 p2 内联 c(h,u,f,m,p,y)：三束斜射光柱 ──────────────────
    const sunDir = ctx.U.uSunDir.value
    /**
     * 原版 c：从目标点沿太阳方向反向 27 米处射出锥形光柱到目标点。
     *
     * @param x 目标点世界 x
     * @param y 目标点世界 y
     * @param z 目标点世界 z
     * @param radiusFrom 太阳端半径
     * @param radiusTo 目标端半径
     * @param strength 光束强度
     */
    const addLightShaft = (
      x: number,
      y: number,
      z: number,
      radiusFrom: number,
      radiusTo: number,
      strength: number
    ): void => {
      const target = new Vector3(x, y, z)
      const from = target.clone().addScaledVector(sunDir, 27)
      const mesh = ctx.fx.lightShaft(root, from, target, radiusFrom, radiusTo, {
        strength,
        streaks: 0.5,
        color: '#ffe6ac'
      })
      // lightShaft 每次调用都直接 new 圆柱几何与着色器材质（非共享），随本模块卸载释放
      registry.track(mesh.geometry)
      const material = mesh.material
      if (Array.isArray(material)) {
        for (const entry of material) registry.track(entry)
      } else {
        registry.track(material)
      }
    }
    addLightShaft(-4, ctx.L.QUAY_Y, 17, 0.9, 3.2, 0.075)
    addLightShaft(9, ctx.L.WATER_Y, -8, 1.2, 4, 0.065)
    addLightShaft(19, ctx.L.QUAY_Y, 24, 0.5, 1.8, 0.055)

    // ── 原版 p2：s.onUpdate((h,u) => (o.update(h,u), a.update(h,u), r.update())) ──
    ctx.onUpdate((time, delta) => {
      // 卸载后到运行时 reset 之间可能还有一帧，不再驱动已释放的资源
      if (registry.disposed) return
      rain.update(time, delta)
      gulls.update(time, delta)
      rainbow.update()
    })
  } catch (error) {
    // 构建中断：释放本次已创建的资源并解除登记，再原样抛出
    fxRegistries.delete(root)
    registry.dispose()
    throw error
  }

  return root
}

/**
 * 释放 FX 模块自建的非共享资源（共享材质库与几何缓存由 HarborRuntime 统一释放）。
 *
 * 组件卸载时在解除根组引用前调用；重复调用无副作用。
 *
 * @param root buildHarborFx 返回的根组
 */
export function disposeHarborFx(root: Group): void {
  const registry = fxRegistries.get(root)
  if (!registry) return
  fxRegistries.delete(root)
  registry.dispose()
}
