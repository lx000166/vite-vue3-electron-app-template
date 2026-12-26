/**
 * 港景 water 构建入口 — 原版 n2(s) 的完整移植
 *
 * 按原版顺序装配：
 * 1. t2（水下世界：海床、岸壁层理、实例化石砾/贝砾/珊瑚、沉物与锚链、海草、鱼群、气泡、浪花）
 * 2. Kx（水面本体：两块细分波面 + 反射/雨滴/泡沫/粼光着色器）
 * 3. jx（沿港池边缘的两条水体剖面水幕）
 * 4. 最终遍历所有 Mesh/Points，统一设为 LAYER_NOREFLECT（layer 1）
 *
 * 返回 name='water'、userData.batchRoot=true 的根组，不加入 scene；
 * 共享资源由 HarborRuntime 释放，模块自建资源由 disposeHarborWater(root) 释放。
 */
import type { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { buildUnderwater } from './underwater'
import { createWaterResourceTracker, disposeHarborWater } from './ownership'
import type { HarborSeabedHeight } from './types'
import { buildWaterCutaway } from './waterCutaway'
import { buildWaterSurface } from './waterSurface'

/**
 * 构建完整港景水体（对应原版 n2）
 *
 * @param ctx 港景构建上下文（HarborRuntime 持有其共享材质/几何/反射/uniforms）
 * @returns 名为 water 的根 Group（含全部水面、剖面与水下网格；尚未加入 scene）
 */
export function buildHarborWater(ctx: HarborBuildContext): Group {
  // ── 根组：原版 s.root("water") → 新建独立 Group，标记静态合批根 ──
  const root = new ctx.THREE.Group()
  root.name = 'water'
  root.userData.batchRoot = true
  const tracker = createWaterResourceTracker(root)

  // ── 原版 n2 内的程序化海床高度场（r） ──────────────────────────
  /**
   * 原版 n：二维哈希（sin 取小数部分）
   *
   * @param x 第一维坐标
   * @param z 第二维坐标
   * @returns [0,1) 的伪随机值
   */
  const hash2d = (x: number, z: number): number => {
    const value = Math.sin(x * 127.1 + z * 311.7) * 43758.5453
    return value - Math.floor(value)
  }

  /**
   * 原版 i：二维 value noise + smoothstep 双线性插值
   *
   * @param x 采样 x
   * @param z 采样 z
   * @returns [0,1] 的平滑噪声值
   */
  const valueNoise2d = (x: number, z: number): number => {
    const ix = Math.floor(x)
    const iz = Math.floor(z)
    let fx = x - ix
    let fz = z - iz
    fx = fx * fx * (3 - 2 * fx)
    fz = fz * fz * (3 - 2 * fz)
    const a = hash2d(ix, iz)
    const b = hash2d(ix + 1, iz)
    const c = hash2d(ix, iz + 1)
    const d = hash2d(ix + 1, iz + 1)
    return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz
  }

  /**
   * 原版 r：海床高度场 = SEABED_Y + 大尺度起伏 0.85m + 细尺度起伏 0.25m
   *
   * @param x 世界 x
   * @param z 世界 z
   * @returns 该处海床高度 y
   */
  const seabedHeight: HarborSeabedHeight = (x, z) =>
    ctx.L.SEABED_Y +
    (valueNoise2d(x * 0.23, z * 0.23) - 0.5) * 0.85 +
    (valueNoise2d(x * 0.71 + 9, z * 0.71) - 0.5) * 0.25

  try {
    // ── 装配顺序与原版 n2 一致：水下 → 水面 → 剖面 → 图层 ──
    buildUnderwater(ctx, root, seabedHeight, tracker)
    buildWaterSurface(ctx, root, tracker)
    buildWaterCutaway(ctx, root, seabedHeight, tracker)

    // 原版 t.traverse：所有网格（含 InstancedMesh）与点云不参与平面反射
    root.traverse((object) => {
      if (object instanceof ctx.THREE.Mesh || object instanceof ctx.THREE.Points) {
        object.layers.set(ctx.LAYER_NOREFLECT)
      }
    })
  } catch (error) {
    // 构建失败时先释放本次已创建的自有资源，再原样抛出
    disposeHarborWater(root)
    throw error
  }
  return root
}
