/**
 * 港景 water — 水体沿港池边缘的剖面水幕（原版 jx）
 *
 * 沿右侧与前/后侧水边（BASE.half → LEFT_QUAY.x1 的折线）生成两条竖直曲面：
 * 底边贴程序化海床高度，顶边随 waveHeight 实时起伏；半透明片元叠加水深分段色带、
 * 倾斜光带、焦散网纹、悬浮微粒、泡沫顶边/次泡沫线、玻璃斜反光与贴底浅描边。
 */
import type { Group, ShaderMaterial } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { WaterResourceTracker } from './ownership'
import { createWaterCutawayFragmentShader, createWaterCutawayVertexShader } from './shaders'
import type { HarborSeabedHeight } from './types'
import { createWaterColorUniforms } from './waterSurface'

/**
 * 构建两条水体剖面水幕（对应原版 jx）
 *
 * @param ctx 港景构建上下文
 * @param parent water 根组
 * @param height 海床高度场（原版 n2 的 r）
 * @param tracker 自有资源登记表
 * @returns 剖面共用的 ShaderMaterial
 */
export function buildWaterCutaway(
  ctx: HarborBuildContext,
  parent: Group,
  height: HarborSeabedHeight,
  tracker: WaterResourceTracker
): ShaderMaterial {
  const { THREE: T, L, PAL, U, WAVE_GLSL, NOISE_GLSL } = ctx

  // ── 剖面材质：透明不写深度，共享 uTime/uSun，水色独立 ──
  const material = tracker.material(
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: U.uTime,
        uSun: U.uSun,
        ...createWaterColorUniforms(T, PAL)
      },
      vertexShader: createWaterCutawayVertexShader(WAVE_GLSL),
      fragmentShader: createWaterCutawayFragmentShader(NOISE_GLSL)
    })
  )

  /**
   * 沿一条平面水边构造竖直剖面（对应原版 jx 内的 c）
   *
   * 每 0.35m 取一列、每列 10 段从海床到水面；
   * aU 为沿边累计弧长，aLen 为该条剖面总长。
   *
   * @param from 起点 [x, z]
   * @param to 终点 [x, z]
   */
  const addCurtain = (from: readonly [number, number], to: readonly [number, number]): void => {
    const distance = Math.hypot(to[0] - from[0], to[1] - from[1])
    const columns = Math.ceil(distance / 0.35)
    const rows = 10
    const positions: number[] = []
    const rowWeights: number[] = []
    const bottoms: number[] = []
    const along: number[] = []
    const lengths: number[] = []
    const indices: number[] = []

    // 顶点：沿边等距采样，每列从底到顶插入 11 个顶点（原版先 x 后 z 推入）
    for (let i = 0; i <= columns; i++) {
      const progress = i / columns
      const x = from[0] + (to[0] - from[0]) * progress
      const z = from[1] + (to[1] - from[1]) * progress
      for (let row = 0; row <= rows; row++) {
        positions.push(x, 0, z)
        rowWeights.push(row / rows)
        bottoms.push(height(x, z))
        along.push(progress * distance)
        lengths.push(distance)
      }
    }

    // 索引：相邻两列、相邻两行组成四边形，拆成两个三角形
    for (let i = 0; i < columns; i++) {
      for (let row = 0; row < rows; row++) {
        const a = i * (rows + 1) + row
        const b = a + rows + 1
        indices.push(a, b, a + 1, b, b + 1, a + 1)
      }
    }

    const geometry = tracker.geometry(new T.BufferGeometry())
    geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
    geometry.setAttribute('aRow', new T.Float32BufferAttribute(rowWeights, 1))
    geometry.setAttribute('aBottom', new T.Float32BufferAttribute(bottoms, 1))
    geometry.setAttribute('aU', new T.Float32BufferAttribute(along, 1))
    geometry.setAttribute('aLen', new T.Float32BufferAttribute(lengths, 1))
    geometry.setIndex(indices)
    const mesh = new T.Mesh(geometry, material)
    mesh.renderOrder = 3
    mesh.frustumCulled = false
    parent.add(mesh)
  }

  // ── 两条剖面：右缘从前码头到后缘，再沿后缘向左码头（原版调用顺序） ──
  const half = L.BASE.half
  addCurtain([half, L.FRONT_QUAY.z0], [half, -half])
  addCurtain([half, -half], [L.LEFT_QUAY.x1, -half])

  return material
}
