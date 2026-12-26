/**
 * 港景 water — 水面本体（原版 Kx + Jx）
 *
 * 两块程序化细分的平面（主港池 + 下水平台延伸段），共用一只平面反射水面 ShaderMaterial：
 * - 顶点：世界坐标 + 同源波浪波高，反射矩阵计算投影采样坐标
 * - 片元：色块水面、反射破碎/分级、雨滴涟漪、白沫/船舷泡沫、消波块翻涌、
 *   云影阳光、十字星粼光、船与岸墙投影
 * - 两块网格 renderOrder = 1、关闭视锥裁剪
 */
import type { Color, Group, Mesh, ShaderMaterial, Vector2, Vector4 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborPalette } from '../data/palette'
import type { WaterResourceTracker } from './ownership'
import { createWaterSurfaceFragmentShader, createWaterSurfaceVertexShader } from './shaders'

/** 原版 Jx 返回的水色 uniform 组（每只材质独立持有一份 Color） */
export interface WaterColorUniforms {
  cLight: { value: Color }
  cWater: { value: Color }
  cMid: { value: Color }
  cDeep: { value: Color }
  cNavy: { value: Color }
  cFoam: { value: Color }
  cGold: { value: Color }
  cSky: { value: Color }
}

/**
 * 创建水面/剖面的水色 uniforms（原版 Jx）
 *
 * @param THREE 上下文原生 three 命名空间
 * @param palette 港景配色表
 * @returns 8 只新 Color 的 uniform 对象
 */
export function createWaterColorUniforms(
  THREE: HarborBuildContext['THREE'],
  palette: HarborPalette
): WaterColorUniforms {
  const color = (value: string): { value: Color } => ({ value: new THREE.Color(value) })
  return {
    cLight: color(palette.waterLight),
    cWater: color(palette.water),
    cMid: color(palette.waterMid),
    cDeep: color(palette.waterDeep),
    cNavy: color(palette.waterNavy),
    cFoam: color(palette.foam),
    cGold: color('#ffe6a6'),
    cSky: color('#c4efe9')
  }
}

/**
 * 构建水面本体（对应原版 Kx）
 *
 * 先创建并配置唯一的反射水面材质，再按原版顺序添加主港池与滑道延伸段两块水面。
 * 材质与两块平面几何均为本次构建自有资源，登记后随根组卸载释放。
 *
 * @param ctx 港景构建上下文
 * @param parent water 根组
 * @param tracker 自有资源登记表
 * @returns 创建的水面 ShaderMaterial
 */
export function buildWaterSurface(
  ctx: HarborBuildContext,
  parent: Group,
  tracker: WaterResourceTracker
): ShaderMaterial {
  const { THREE: T, L, PAL, reflect, WAVE_GLSL, NOISE_GLSL } = ctx

  // ── 船体轮廓与消波块区 uniform 数据（顺序与布局表一致） ──
  /** 每艘船的 x/z/len/beam（对应原版 he → Vector4） */
  const boats: Vector4[] = L.BOATS.map((spec) => new T.Vector4(spec.x, spec.z, spec.len, spec.beam))
  /** 每艘船的朝向向量 (cos ry, -sin ry)（对应原版 Rt → Vector2） */
  const boatDirections: Vector2[] = L.BOATS.map(
    (spec) => new T.Vector2(Math.cos(spec.ry), -Math.sin(spec.ry))
  )
  /** 每个消波块堆区的 x/z/r（对应原版 K → Vector3） */
  const zones = L.TETRAPOD_ZONES.map((zone) => new T.Vector3(zone.x, zone.z, zone.r))

  const vertexShader = createWaterSurfaceVertexShader(WAVE_GLSL)
  const fragmentShader = createWaterSurfaceFragmentShader({
    waveGlsl: WAVE_GLSL,
    noiseGlsl: NOISE_GLSL,
    boatCount: boats.length,
    zoneCount: zones.length,
    leftQuayX1: L.LEFT_QUAY.x1,
    slipwayX0: L.SLIPWAY.x0,
    slipwayX1: L.SLIPWAY.x1,
    landingX0: L.LANDING.x0,
    landingZ0: L.LANDING.z0,
    stepsX1: L.STEPS.x1,
    breakwaterX0: L.BREAKWATER.x0,
    breakwaterZ0: L.BREAKWATER.z0,
    breakwaterX1: L.BREAKWATER.x1,
    breakwaterZ1: L.BREAKWATER.z1,
    farBreakwaterX0: L.FAR_BREAKWATER.x0,
    farBreakwaterX1: L.FAR_BREAKWATER.x1,
    farBreakwaterZ: L.FAR_BREAKWATER.z,
    farBreakwaterWidth: L.FAR_BREAKWATER.width
  })

  // ── 水面材质：共享全局时间/天气/反射，独立水色 uniform ──
  const material = tracker.material(
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: true,
      uniforms: {
        uTime: ctx.U.uTime,
        uSun: ctx.U.uSun,
        uRain: ctx.U.uRain,
        uSunDir: ctx.U.uSunDir,
        uRefl: { value: reflect.water.texture },
        uReflMat: { value: reflect.water.matrix },
        uBoats: { value: boats },
        uBoatDir: { value: boatDirections },
        uZones: { value: zones },
        ...createWaterColorUniforms(T, PAL)
      },
      vertexShader,
      fragmentShader
    })
  )

  /**
   * 添加一块细分的波面（对应原版 Kx 内的 f）
   *
   * 平面先转到 XZ 水平面并移到湾池中心；世界坐标波高在顶点着色器中叠加。
   *
   * @param m 区域最小 x
   * @param p 区域最大 x
   * @param y 区域最小 z
   * @param x 区域最大 z
   * @param d 细分步长（分段数向上取整）
   * @returns 新加入根组的水面网格
   */
  const addSurface = (m: number, p: number, y: number, x: number, d: number): Mesh => {
    const geometry = tracker.geometry(
      new T.PlaneGeometry(p - m, x - y, Math.ceil((p - m) / d), Math.ceil((x - y) / d))
    )
    geometry.rotateX(-Math.PI / 2)
    geometry.translate((m + p) / 2, 0, (y + x) / 2)
    const mesh = new T.Mesh(geometry, material)
    mesh.renderOrder = 1
    mesh.frustumCulled = false
    parent.add(mesh)
    return mesh
  }

  // ── 主港池水面 + 下水斜坡前方延伸水面（原版调用顺序与参数） ──
  addSurface(L.LEFT_QUAY.x1, L.BASE.half, -L.BASE.half, L.FRONT_QUAY.z0, 0.4)
  addSurface(L.SLIPWAY.x0, L.SLIPWAY.x1, L.FRONT_QUAY.z0, 12.2, 0.4)

  return material
}
