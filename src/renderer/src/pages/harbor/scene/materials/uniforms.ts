/**
 * 港景材质共享 uniforms — 原版全局 uTime / uSun / uRain / uSunDir / uWind
 *
 * 所有经 patchToon 修补过的材质共用这些 uniform 对象；由 HarborRuntime 每帧推进 uTime。
 * 后续天气（日照强度 / 雨量）与水面管线也读写同一组值。
 */
import { Vector2, Vector3 } from 'three'
import { HARBOR_LAYOUT } from '../data/layout'

/** 港景全局材质 uniforms（与原版 Mn 对应） */
export const HARBOR_UNIFORMS = {
  /** 累计时间（秒），由 Tres 渲染循环在 onBeforeRender 中推进 */
  uTime: { value: 0 },
  /** 日照强度，0 关闭、1 正常 */
  uSun: { value: 1 },
  /** 雨量，0 无雨、1 正常 */
  uRain: { value: 1 },
  /** 指向太阳的单位向量（着色器高光使用） */
  uSunDir: { value: new Vector3(...HARBOR_LAYOUT.SUN_DIR).normalize() },
  /** 风向与风力（x/z 平面）：原版为西南风 */
  uWind: { value: new Vector2(-0.85, 0.3) }
}

/** 港景全局材质 uniforms 的类型 */
export type HarborUniforms = typeof HARBOR_UNIFORMS
