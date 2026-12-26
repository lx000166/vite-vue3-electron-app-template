/**
 * 港景 FX 基础图元 — 从原版 Nd 命名空间移植
 *
 * - lightShaft：光束（加法混合圆柱壳 + 雨丝/云影着色器）
 * - caustics：水面焦散投影平面（加法混合 + 动态网纹）
 * - glow：柔和光晕 Sprite（径向渐变 CanvasTexture，模块级缓存）
 *
 * 这些函数只创建并挂载对象；需要每帧驱动的雨/鸟/水滴等由 fx 模块与运行时负责。
 */
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  CylinderGeometry,
  CustomBlending,
  DoubleSide,
  Mesh,
  OneFactor,
  PlaneGeometry,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  type ColorRepresentation,
  type Object3D
} from 'three'
import { HARBOR_LAYER_NOREFLECT } from '../core/layers'
import { HARBOR_CLOUD_SHADE_GLSL, HARBOR_NOISE_GLSL } from '../materials/shaders'
import { HARBOR_UNIFORMS } from '../materials/uniforms'
import type { HarborVectorInput } from '../utils/geometry'

/** 加法混合材质公共参数（原版 Mg） */
const ADDITIVE_MATERIAL_PARAMS = {
  transparent: true,
  depthWrite: false,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: OneFactor
} as const

/** lightShaft 选项 */
export interface HarborLightShaftOptions {
  color?: ColorRepresentation
  strength?: number
  streaks?: number
  /** 在光束局部 X 轴上的压扁比例（原版 squash） */
  squash?: number
}

/** caustics 选项 */
export interface HarborCausticsOptions {
  color?: ColorRepresentation
  strength?: number
  scale?: number
}

/** 把坐标输入统一成 Vector3 */
function toVec3(value: HarborVectorInput): Vector3 {
  return value instanceof Vector3 ? value : new Vector3(value[0], value[1], value[2])
}

/**
 * 创建一束斜射光（对应原版 uw / fx.lightShaft）。
 *
 * @param parent 挂载父节点
 * @param from 光束起点（世界坐标，较窄的一端）
 * @param to 光束终点（世界坐标）
 * @param radiusFrom 起点端半径
 * @param radiusTo 终点端半径
 * @param options 颜色/强度/雨丝/压扁
 * @returns 创建的圆柱壳 Mesh（layer 1，不参与反射）
 */
export function lightShaft(
  parent: Object3D,
  from: HarborVectorInput,
  to: HarborVectorInput,
  radiusFrom: number,
  radiusTo: number,
  options: HarborLightShaftOptions = {}
): Mesh {
  const start = toVec3(from)
  const end = toVec3(to)
  const delta = new Vector3().subVectors(end, start)
  const length = delta.length()
  const geometry = new CylinderGeometry(radiusFrom, radiusTo, length, 28, 1, true)
  const material = new ShaderMaterial({
    ...ADDITIVE_MATERIAL_PARAMS,
    uniforms: {
      uColor: { value: new Color(options.color || '#ffe2a0') },
      uStrength: { value: options.strength ?? 0.28 },
      uStreaks: { value: options.streaks ?? 1 },
      uLen: { value: length },
      uTime: HARBOR_UNIFORMS.uTime,
      uSun: HARBOR_UNIFORMS.uSun,
      uRain: HARBOR_UNIFORMS.uRain
    },
    vertexShader: `
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: `
      uniform vec3 uColor; uniform float uStrength, uStreaks, uTime, uSun, uRain, uLen;
      varying vec3 vW; varying vec3 vN; varying vec2 vUv;
      ${HARBOR_NOISE_GLSL}
      ${HARBOR_CLOUD_SHADE_GLSL}
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        float edge = pow(abs(dot(V, normalize(vN))), 1.8);
        float t = 1.0 - vUv.y; // 0 = 起点
        float fade = smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.55, 1.0, t));
        float beams = 0.72 + 0.28 * vnoise(vec2(vUv.x * 14.0, uTime * 0.18));
        float cs = cloudShade(vW, uTime);
        float a = uStrength * edge * fade * beams * mix(0.5, 1.0, smoothstep(0.72, 1.08, cs)) * uSun;
        // 光柱里斜斜划过的雨丝
        vec2 q = vec2(vUv.x * 46.0 + t * uLen * 0.5, t * uLen * 0.55 - uTime * 4.2);
        vec2 id = floor(q); vec2 f = fract(q);
        float s = step(0.86, hash12(id)) * smoothstep(0.09, 0.0, abs(f.x - 0.5)) * smoothstep(0.0, 0.2, f.y) * (1.0 - smoothstep(0.5, 0.8, f.y));
        a += s * uStreaks * uRain * fade * edge * 0.5 * uSun;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`
  })
  const mesh = new Mesh(geometry, material)
  mesh.position.copy(start).addScaledVector(delta, 0.5)
  mesh.quaternion.setFromUnitVectors(new Vector3(0, -1, 0), delta.normalize())
  mesh.scale.x = options.squash ?? 1
  mesh.layers.set(HARBOR_LAYER_NOREFLECT)
  mesh.renderOrder = 20
  mesh.userData.noMerge = true
  parent.add(mesh)
  return mesh
}

/**
 * 创建水面焦散投影（对应原版 fw / fx.caustics）。
 *
 * @param parent 挂载父节点
 * @param width 平面宽度
 * @param height 平面深度（旋转前高度）
 * @param x 世界坐标 x
 * @param y 世界坐标 y
 * @param z 世界坐标 z
 * @param options 颜色/强度/尺度
 */
export function caustics(
  parent: Object3D,
  width: number,
  height: number,
  x: number,
  y: number,
  z: number,
  options: HarborCausticsOptions = {}
): Mesh {
  const material = new ShaderMaterial({
    ...ADDITIVE_MATERIAL_PARAMS,
    side: DoubleSide,
    uniforms: {
      uTime: HARBOR_UNIFORMS.uTime,
      uSun: HARBOR_UNIFORMS.uSun,
      uColor: { value: new Color(options.color || '#d9fff2') },
      uStrength: { value: options.strength ?? 0.55 },
      uScale: { value: options.scale ?? 1.3 }
    },
    vertexShader:
      'varying vec3 vW; varying vec2 vUv; void main(){ vUv = uv; vec4 wp = modelMatrix*vec4(position,1.0); vW = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }',
    fragmentShader: `
      uniform float uTime, uSun, uStrength, uScale; uniform vec3 uColor; varying vec3 vW; varying vec2 vUv;
      ${HARBOR_NOISE_GLSL}
      float net(vec2 p, float t) {
        p += vec2(sin(p.y * 1.7 + t), cos(p.x * 1.5 - t * 0.8)) * 0.45;
        vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(x, y); vec2 o = 0.5 + 0.4 * sin(t * 0.9 + 6.28 * hash22(i + g));
          float dd = length(g + o - f);
          if (dd < d1) { d2 = d1; d1 = dd; } else if (dd < d2) d2 = dd;
        }
        return 1.0 - smoothstep(0.03, 0.13, d2 - d1);
      }
      void main() {
        float c = net(vW.xz * uScale, uTime) * (0.4 + 0.6 * vnoise(vW.xz * 0.8 + uTime * 0.4));
        vec2 e = smoothstep(vec2(0.0), vec2(0.2), vUv) * smoothstep(vec2(0.0), vec2(0.2), 1.0 - vUv);
        gl_FragColor = vec4(uColor * c * e.x * e.y * uStrength * uSun, 1.0);
      }`
  })
  const mesh = new Mesh(new PlaneGeometry(width, height), material)
  mesh.rotation.x = Math.PI / 2
  mesh.position.set(x, y, z)
  mesh.layers.set(HARBOR_LAYER_NOREFLECT)
  mesh.renderOrder = 10
  mesh.userData.noMerge = true
  parent.add(mesh)
  return mesh
}

/** 模块级光晕渐变纹理（与原版 Dd 相同，仅创建一次） */
let glowTexture: CanvasTexture | null = null

/** 取得（必要时绘制）光晕径向渐变纹理 */
function getGlowTexture(): CanvasTexture {
  if (glowTexture) return glowTexture
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Harbor FX: Canvas 2D context is unavailable')
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 64, 64)
  glowTexture = new CanvasTexture(canvas)
  return glowTexture
}

/**
 * 创建柔和光晕 Sprite（对应原版 dw / fx.glow）。
 *
 * @param parent 挂载父节点
 * @param x 世界坐标 x
 * @param y 世界坐标 y
 * @param z 世界坐标 z
 * @param color 光晕颜色
 * @param scale 缩放（世界尺度）
 * @param opacity 不透明度
 */
export function glow(
  parent: Object3D,
  x: number,
  y: number,
  z: number,
  color: ColorRepresentation = '#ffd98a',
  scale = 1.2,
  opacity = 0.7
): Sprite {
  const material = new SpriteMaterial({
    map: getGlowTexture(),
    color,
    opacity,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending
  })
  const sprite = new Sprite(material)
  sprite.position.set(x, y, z)
  sprite.scale.setScalar(scale)
  sprite.layers.set(HARBOR_LAYER_NOREFLECT)
  sprite.renderOrder = 25
  parent.add(sprite)
  return sprite
}

/** 原版 fx 命名空间的最小等价导出（供 builder 通过上下文取用） */
export const harborFxPrimitives = {
  lightShaft,
  caustics,
  glow,
  LAYER_NOREFLECT: HARBOR_LAYER_NOREFLECT
}
