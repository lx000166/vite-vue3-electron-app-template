/**
 * 港景岸线专用辅助 — 原版 Xg / Yg / fu / Qg / zw 的 TypeScript 移植
 *
 * - createTidalVertexColorMaterial：潮痕/苔藓/海雾顶点色 toon 材质（Xg）
 * - createVertexColorMergeBuilder：按矩阵累积顶点色几何并在最后合并（Yg）
 * - composeTransform：平移 + Euler 旋转 + 缩放合成矩阵（fu）
 * - createTetrahedronVertices：正四面体四个方向（Qg）
 * - createTetrapodGeometry：由四根旋转车削锥体合并的四脚消波块（zw）
 *
 * 专用材质、几何与临时缓存的释放由调用方（landscape 根组登记表）负责，
 * 本文件不设模块级可变缓存，也不修改共享材质库。
 */
import {
  BufferGeometry,
  Color,
  Euler,
  Float32BufferAttribute,
  LatheGeometry,
  Matrix4,
  Mesh,
  Quaternion,
  Vector2,
  Vector3,
  type ColorRepresentation,
  type Material,
  type MeshToonMaterial,
  type Object3D
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { HarborBuildContext } from '../core/buildContext'

/** 顶点色合并器的颜色入参：共享 Color 或任意 three 可识别色值 */
export type HarborVertexColor = ColorRepresentation | Color

/** 顶点色合并几何累加器（原版 Yg 的返回值） */
export interface HarborVertexColorMergeBuilder {
  /**
   * 把几何转成非索引副本、写入单色顶点色并应用变换矩阵（原版 Yg.add）
   *
   * @param source 源几何（不会被修改）
   * @param color 该块统一颜色（线性 Color 或可转 Color 的色值）
   * @param matrix 目标变换矩阵
   */
  add(source: BufferGeometry, color: HarborVertexColor, matrix: Matrix4): void
  /**
   * 按加入顺序合并全部块，生成投射/接收阴影的单个 Mesh 并挂到父节点（原版 Yg.build）
   *
   * @param parent 挂载父节点
   * @param material 材质（jg 使用潮痕顶点色 toon 材质）
   * @returns 合并后的网格
   */
  build(parent: Object3D, material: Material): Mesh
}

/**
 * 创建潮痕顶点色 toon 材质（原版 Xg）
 *
 * 与原版一致：MeshToonMaterial 开启 vertexColors，使用共享 8 阶 gradientMap，
 * 写入顶层 uFx=(0.14,0.03)，再通过共享 patchToon 注入竖向水痕、浪蚀/苔藓高度带、
 * 藤壶斑点与外海远堤空气透视（key = landscape-tidal）。
 * 该材质不在共享材质库缓存内，由调用方登记并在卸载时释放。
 *
 * @param ctx 运行时构建上下文（取 THREE 命名空间、材质库与 patchToon）
 * @returns 已修补的专用 MeshToonMaterial
 */
export function createTidalVertexColorMaterial(ctx: HarborBuildContext): MeshToonMaterial {
  const THREE = ctx.THREE
  const material = new THREE.MeshToonMaterial({
    vertexColors: true,
    gradientMap: ctx.mats.gradientMap
  })
  material.userData.fxUniform = { value: new Vector2(0.14, 0.03) }

  /** 把颜色转为线性空间四位小数 GLSL vec3 字面量 */
  const glslVec3 = (hex: string): string => {
    const color = new THREE.Color(hex)
    return `vec3(${color.r.toFixed(4)}, ${color.g.toFixed(4)}, ${color.b.toFixed(4)})`
  }

  ctx.mats.patchToon(material, {
    key: 'landscape-tidal',
    fragColor: `
    {
      float n1 = vnoise(vec2(vWPos.x + vWPos.z, vWPos.y) * 1.9);
      float n2 = vnoise(vec2(vWPos.x - vWPos.z, vWPos.y * 1.6) * 4.3);
      float h = vWPos.y + (n1 - 0.5) * 0.32 + (n2 - 0.5) * 0.12;
      diffuseColor.rgb *= 0.94 + 0.1 * vnoise(vWPos.xz * 2.6 + vWPos.y * 1.7);
      // 雨水淌下的竖向水痕
      float streak = step(0.72, vnoise(vec2((vWPos.x + vWPos.z) * 3.4, vWPos.y * 0.45))) * step(0.5, h);
      diffuseColor.rgb *= 1.0 - 0.09 * streak;
      diffuseColor.rgb *= mix(1.0, 0.86, 1.0 - smoothstep(0.82, 0.9, h));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.36, 0.52, 0.52), 1.0 - smoothstep(0.40, 0.46, h));
      diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVec3('#4d7a5c')}, (1.0 - smoothstep(-0.02, 0.05, h + (n2 - 0.5) * 0.45)) * 0.62);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVec3('#24505a')}, smoothstep(-0.8, -4.0, h) * 0.5);
      vec2 cell = vec2(vWPos.x + vWPos.z, vWPos.y) * 8.0;
      float sp = step(0.80, hash12(floor(cell))) * step(length(fract(cell) - 0.5), 0.36) * step(0.02, h) * step(h, 0.42);
      diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVec3('#dcd9c6')}, sp * 0.85);
      // 外海远堤：空气透视
      diffuseColor.rgb = mix(diffuseColor.rgb, ${glslVec3('#c4e6e5')}, (1.0 - smoothstep(-26.6, -25.9, vWPos.z)) * 0.42);
    }`
  })
  return material
}

/**
 * 创建顶点色合并几何累加器（原版 Yg）
 *
 * 每次 add 生成一个非索引副本（删除 uv、应用矩阵、写入统一顶点色）；
 * build 用 three 的 mergeGeometries 合并且不分组，设置 castShadow / receiveShadow 后挂载。
 * 中间副本在合并完成后立即释放；最终合并几何通过 onGeometry 交给调用方登记释放。
 *
 * @param onGeometry 可选回调：交出最终合并几何的所有权
 * @returns 顶点色合并器
 */
export function createVertexColorMergeBuilder(
  onGeometry?: (geometry: BufferGeometry) => void
): HarborVertexColorMergeBuilder {
  const parts: BufferGeometry[] = []

  return {
    add(source, color, matrix) {
      const part = source.index ? source.toNonIndexed() : source.clone()
      part.deleteAttribute('uv')
      part.applyMatrix4(matrix)
      const count = part.attributes.position.count
      const colors = new Float32Array(count * 3)
      const resolved = (color as Color).isColor
        ? (color as Color)
        : new Color(color as ColorRepresentation)
      for (let index = 0; index < count; index++) {
        const offset = index * 3
        colors[offset] = resolved.r
        colors[offset + 1] = resolved.g
        colors[offset + 2] = resolved.b
      }
      part.setAttribute('color', new Float32BufferAttribute(colors, 3))
      parts.push(part)
    },
    build(parent, material) {
      const merged = mergeGeometries(parts, false)
      if (!merged) {
        for (const part of parts) part.dispose()
        parts.length = 0
        throw new Error('Harbor shore: failed to merge vertex-colored tidal geometry')
      }
      // 合并结果已拷贝顶点数据，立即释放临时非索引副本；最终几何由根组登记释放
      for (const part of parts) part.dispose()
      parts.length = 0
      onGeometry?.(merged)
      merged.computeBoundingSphere()
      const mesh = new Mesh(merged, material)
      mesh.castShadow = true
      mesh.receiveShadow = true
      parent.add(mesh)
      return mesh
    }
  }
}

/**
 * 合成平移 + Euler(XYZ) 旋转 + 三轴缩放矩阵（原版 fu）
 *
 * @param x 位置 x
 * @param y 位置 y
 * @param z 位置 z
 * @param scaleX x 向缩放（默认 1）
 * @param scaleY y 向缩放（默认 1）
 * @param scaleZ z 向缩放（默认 1）
 * @param rotationX 绕 x 轴旋转（默认 0）
 * @param rotationY 绕 y 轴旋转（默认 0）
 * @param rotationZ 绕 z 轴旋转（默认 0）
 * @returns 新 Matrix4
 */
export function composeTransform(
  x: number,
  y: number,
  z: number,
  scaleX = 1,
  scaleY = 1,
  scaleZ = 1,
  rotationX = 0,
  rotationY = 0,
  rotationZ = 0
): Matrix4 {
  return new Matrix4().compose(
    new Vector3(x, y, z),
    new Quaternion().setFromEuler(new Euler(rotationX, rotationY, rotationZ)),
    new Vector3(scaleX, scaleY, scaleZ)
  )
}

/**
 * 生成正四面体的四个顶点方向（原版 Qg）
 *
 * @returns 四个单位方向 Vector3（新数组、新向量）
 */
export function createTetrahedronVertices(): Vector3[] {
  const s = Math.sqrt(8) / 3
  return [
    new Vector3(0, 1, 0),
    new Vector3(s, -1 / 3, 0),
    new Vector3(-s / 2, -1 / 3, (s * Math.sqrt(3)) / 2),
    new Vector3(-s / 2, -1 / 3, (-s * Math.sqrt(3)) / 2)
  ]
}

/**
 * 创建四脚消波块合并几何（原版 zw）
 *
 * 轮廓为 9 个 [半径, 高度] 控制点，沿 y 轴车削 14 段后分别旋向正四面体的四个方向，
 * 再合并为一个 BufferGeometry。四个临时车削体在合并后释放，最终几何由调用方登记。
 *
 * @returns 合并后的四脚消波块几何（带索引与 position/normal/uv）
 */
export function createTetrapodGeometry(): BufferGeometry {
  const profile = [
    [0, -0.12],
    [0.6, 0.02],
    [0.49, 0.25],
    [0.39, 0.52],
    [0.33, 0.85],
    [0.275, 1.18],
    [0.265, 1.24],
    [0.215, 1.3],
    [0, 1.315]
  ].map(([radius, y]) => new Vector2(radius, y))
  const up = new Vector3(0, 1, 0)
  const lobes = createTetrahedronVertices().map((direction) => {
    const lobe = new LatheGeometry(profile, 14)
    lobe.applyQuaternion(new Quaternion().setFromUnitVectors(up, direction))
    return lobe
  })
  const merged = mergeGeometries(lobes)
  for (const lobe of lobes) lobe.dispose()
  if (!merged) throw new Error('Harbor shore: failed to merge tetrapod lobes')
  return merged
}
