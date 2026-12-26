/**
 * 港景 FX · 彩虹（原版 o2）
 *
 * 半圆环渐变色带（紫→蓝→绿→黄→橙→红，透明度按半径与弧段淡出），
 * 放在港池远端上空；仅由天气状态 ctx.weather.rainbow 驱动显隐与强度，
 * 每帧绕 Y 轴转向当前相机（只做方位对齐，不倾斜）。
 */
import { DoubleSide, Mesh, RingGeometry, ShaderMaterial } from 'three'
import type { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborFxRegistry } from './registry'

/** 彩虹控制器：每帧刷新显隐、强度与朝向 */
export interface HarborRainbowController {
  /** 彩虹圆环 Mesh */
  mesh: Mesh
  /** 每帧更新（对应原版返回对象的 update()） */
  update(): void
}

/**
 * 创建彩虹并挂到 fx 根组（对应原版 o2(s, t)）。
 *
 * @param ctx 港景构建上下文（天气状态、相机只读引用、LAYER_NOREFLECT）
 * @param parent fx 根组
 * @param registry 自建资源登记器（彩虹着色器材质与环几何登记于此）
 * @returns 彩虹控制器
 */
export function createRainbow(
  ctx: HarborBuildContext,
  parent: Group,
  registry: HarborFxRegistry
): HarborRainbowController {
  const radius = 14
  const bandWidth = 1.5
  const material = registry.track(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: {
        uOpacity: { value: 0 },
        uR: { value: radius },
        uW: { value: bandWidth }
      },
      vertexShader:
        'varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: `
      uniform float uOpacity, uR, uW; varying vec2 vP;
      void main() {
        float k = (length(vP) - (uR - uW)) / (2.0 * uW);   // 0 内侧(紫) -> 1 外侧(红)
        vec3 c = vec3(0.45, 0.30, 0.95);
        c = mix(c, vec3(0.10, 0.55, 0.95), smoothstep(0.14, 0.30, k));
        c = mix(c, vec3(0.20, 0.85, 0.50), smoothstep(0.32, 0.46, k));
        c = mix(c, vec3(1.00, 0.88, 0.22), smoothstep(0.50, 0.62, k));
        c = mix(c, vec3(1.00, 0.50, 0.14), smoothstep(0.66, 0.76, k));
        c = mix(c, vec3(1.00, 0.22, 0.24), smoothstep(0.80, 0.90, k));
        float a = smoothstep(0.0, 0.25, k) * (1.0 - smoothstep(0.75, 1.0, k));
        float ang = atan(vP.y, vP.x);
        a *= smoothstep(0.02, 0.55, ang) * (1.0 - smoothstep(2.6, 3.12, ang));
        gl_FragColor = vec4(c, a * uOpacity * 0.26);
      }`
    })
  )
  const geometry = registry.track(
    new RingGeometry(radius - bandWidth, radius + bandWidth, 128, 4, 0, Math.PI)
  )
  const mesh = new Mesh(geometry, material)
  mesh.position.set(10, -0.3, -23)
  mesh.renderOrder = 30
  mesh.layers.set(ctx.LAYER_NOREFLECT)
  mesh.visible = false
  mesh.userData.dynamic = true
  mesh.userData.noMerge = true
  parent.add(mesh)

  return {
    mesh,
    update(): void {
      const strength = ctx.weather.rainbow
      mesh.visible = strength > 0.002
      material.uniforms.uOpacity.value = strength
      // 原版直接读 s.camera.position；运行时挂载前相机可能为空，这里缺省时只跳过朝向对齐
      const camera = ctx.camera
      if (!camera) return
      mesh.rotation.y = Math.atan2(
        camera.position.x - mesh.position.x,
        camera.position.z - mesh.position.z
      )
    }
  }
}
