/**
 * 港景 FX · 低空雾气/雨雾条带（原版 a2）
 *
 * 四片面向不同朝向的半透明噪声雾片：三片平铺（贴近水面/码头高度）构成
 * 远端的雾带，一片竖立在港池上空。全部使用共享 uTime 缓慢流动，
 * 只走 no-reflect 图层、不写深度、renderOrder 28。
 */
import { Color, DoubleSide, Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three'
import type { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborFxRegistry } from './registry'

/**
 * 创建四片雾气并挂到 fx 根组（对应原版 a2(s, t)）。
 *
 * @param ctx 港景构建上下文（共享 uniforms / 配色 / 噪声 GLSL / LAYER_NOREFLECT）
 * @param parent fx 根组
 * @param registry 自建资源登记器（每片雾的材质与平面几何登记于此）
 */
export function createMist(
  ctx: HarborBuildContext,
  parent: Group,
  registry: HarborFxRegistry
): void {
  const { U, PAL: palette, NOISE_GLSL: noise } = ctx
  /**
   * 原版 o：创建一片宽度 width、高度 height 的噪声雾平面并加入根组。
   * 不立即设置位置/旋转，由调用方按原版顺序补充。
   */
  const createMistPlane = (
    width: number,
    height: number,
    seed: number,
    alpha: number,
    speed: number
  ): Mesh => {
    const material = registry.track(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        uniforms: {
          uTime: U.uTime,
          uColor: { value: new Color(palette.mist) },
          uSeed: { value: seed },
          uAlpha: { value: alpha },
          uSpeed: { value: speed },
          uSize: { value: new Vector2(width, height) }
        },
        vertexShader:
          'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: `
        uniform float uTime, uSeed, uAlpha, uSpeed; uniform vec3 uColor; uniform vec2 uSize; varying vec2 vUv;
        ${noise}
        void main() {
          vec2 p = vUv * uSize * vec2(0.11, 0.22) + vec2(uTime * uSpeed + uSeed, uSeed * 3.1);
          float n = fbm3(p);
          float a = smoothstep(0.38, 0.74, n);
          a *= smoothstep(0.0, 0.22, vUv.x) * smoothstep(0.0, 0.22, 1.0 - vUv.x);
          a *= smoothstep(0.0, 0.3, vUv.y) * smoothstep(0.0, 0.45, 1.0 - vUv.y);
          gl_FragColor = vec4(uColor, a * uAlpha);
        }`
      })
    )
    const mesh = new Mesh(registry.track(new PlaneGeometry(width, height)), material)
    mesh.layers.set(ctx.LAYER_NOREFLECT)
    mesh.renderOrder = 28
    mesh.userData.noMerge = true
    parent.add(mesh)
    return mesh
  }

  // 原版 a2 的创建顺序与初始姿态（前 3 片平铺为水平雾带，最后 1 片竖立）
  const low1 = createMistPlane(46, 9, 1.7, 0.3, 0.02)
  low1.rotation.x = -Math.PI / 2
  low1.position.set(10, 0.45, -27)

  const low2 = createMistPlane(42, 7, 5.3, 0.22, -0.014)
  low2.rotation.x = -Math.PI / 2
  low2.position.set(9, 1, -28)

  const low3 = createMistPlane(34, 6, 9.1, 0.16, 0.026)
  low3.rotation.x = -Math.PI / 2
  low3.position.set(13, 1.55, -27.5)

  const upright = createMistPlane(46, 3.6, 3.9, 0.34, 0.016)
  upright.position.set(9, 1.6, -31)
}
