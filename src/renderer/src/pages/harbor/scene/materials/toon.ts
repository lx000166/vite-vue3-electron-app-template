/**
 * 港景材质库 — toon 材质与 onBeforeCompile 修补
 *
 * 从原版移植材质系统：
 * - 8 阶灰度渐变贴图（NearestFilter）
 * - paint：同色/同选项缓存，gloss（高光/菲涅尔）与 emissive（自发光）写入 uniform
 * - textured：带贴图的 toon 材质（招牌等）
 * - sway：顶点风摆（树叶、草、旗幡等用 aSway 权重）
 * - patchToon：在原版替换点（common / begin_vertex / project_vertex / color_fragment /
 *   lights_fragment_end / opaque_fragment）注入云影与高光，供后续湿地面、水面继续扩展
 *
 * 所有材质共享 HARBOR_UNIFORMS；材质库由 HarborRuntime 在卸载时统一释放。
 */
import {
  Color,
  DataTexture,
  DoubleSide,
  FrontSide,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  NormalBlending,
  RGBAFormat,
  ShaderMaterial,
  Vector2,
  Vector3,
  type Blending,
  type ColorRepresentation,
  type Material,
  type Side,
  type Texture
} from 'three'
import { HARBOR_CLOUD_SHADE_GLSL, HARBOR_NOISE_GLSL } from './shaders'
import { HARBOR_UNIFORMS } from './uniforms'

/** 原版 8 阶灰度渐变（MeshToonMaterial 的 gradientMap 采样值） */
const GRADIENT_STOPS = [66, 66, 66, 76, 140, 200, 244, 255] as const

/** paint 选项（原版 Id 的第二个参数） */
export interface HarborPaintOptions {
  /** 高光/菲涅尔强度，0–1 */
  gloss?: number
  /** 自发光强度，0–1 */
  emissive?: number
  side?: Side
}

/** textured 选项（原版 X3 的第二个参数） */
export interface HarborTexturedOptions {
  color?: ColorRepresentation
  side?: Side
  transparent?: boolean
  alphaTest?: number
  gloss?: number
  emissive?: number
}

/** sway 选项（原版 q3 的第二个参数） */
export interface HarborSwayOptions {
  /** 风摆幅度（米，顶点位移） */
  amp?: number
  speed?: number
  freq?: number
  side?: Side
  gloss?: number
  emissive?: number
}

/** unlit 选项（原版 Y3 的第二个参数） */
export interface HarborUnlitOptions {
  side?: Side
  transparent?: boolean
  opacity?: number
  depthWrite?: boolean
  blending?: Blending
}

/** glass 选项（原版 $3 的参数） */
export interface HarborGlassOptions {
  /** 玻璃底色（原版默认浅青） */
  tint?: ColorRepresentation
  /** 基础不透明度（另有菲涅尔/雨珠叠加） */
  opacity?: number
  side?: Side
  /** 玻璃上斜向雨痕强度 */
  streak?: number
}

/** onBeforeCompile 修补描述（与原始替换点一一对应） */
export interface HarborToonPatch {
  /** 程序缓存键的一部分，不同修补必须使用不同 key */
  key: string
  /** 额外 uniforms（按引用合入 shader.uniforms） */
  uniforms?: Record<string, { value: unknown }>
  vertexPars?: string
  vertex?: string
  fragmentPars?: string
  fragColor?: string
  fragment?: string
}

/** 港景共享材质库 */
export interface HarborMaterials {
  /** 共享的 8×1 灰度渐变贴图 */
  gradientMap: DataTexture
  /** 取得指定颜色/选项的 toon 材质（同参数复用） */
  paint(color: ColorRepresentation, options?: HarborPaintOptions): MeshToonMaterial
  /** 取得带贴图的 toon 材质（带 emissive 的招牌等；每次调用新建） */
  textured(texture: Texture, options?: HarborTexturedOptions): MeshToonMaterial
  /** 取得顶点风摆材质（几何需包含 aSway 属性） */
  sway(color: ColorRepresentation, options?: HarborSwayOptions): MeshToonMaterial
  /**
   * 取得静态合批专用 toon 材质（原版 vg / paintBatched）：
   * 顶点色携带每块颜色，aFx 携带 gloss/emissive；同 side 复用。
   */
  paintBatched(side?: Side): MeshToonMaterial
  /** 取得不受光照的纯色/贴图材质（自发光小物、灯箱等） */
  unlit(
    colorOrTexture: ColorRepresentation | Texture,
    options?: HarborUnlitOptions
  ): MeshBasicMaterial
  /** 取得带雨珠与斜向雨痕的玻璃 ShaderMaterial（对应原版 glass） */
  glass(options?: HarborGlassOptions): ShaderMaterial
  /** 在原版替换点修补 toon 材质（云影、高光及自定义 GLSL） */
  patchToon(material: MeshToonMaterial, patch: HarborToonPatch): void
  /** 释放材质库创建的资源 */
  dispose(): void
}

/**
 * 给 MeshToonMaterial 注入港景着色器修补（对应原版 xc）
 *
 * @param material 待修补的 toon 材质
 * @param patch 修补内容与程序缓存 key
 */
export function patchHarborToon(material: MeshToonMaterial, patch: HarborToonPatch): void {
  // userData 上的 fxUniform 用对象持有，使 uniform 在每帧读写 gl 值保持同一引用
  const fxUniform = (material.userData.fxUniform as { value: Vector2 } | undefined) ?? {
    value: new Vector2(0, 0)
  }
  material.userData.fxUniform = fxUniform

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, HARBOR_UNIFORMS, { uFx: fxUniform }, patch.uniforms ?? {})

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime; uniform float uRain; uniform vec2 uWind;
varying vec3 vWPos;
#ifdef PAINT_ATTR
attribute vec2 aFx; varying vec2 vFx;
#endif
${patch.vertexPars ?? ''}`
      )
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${patch.vertex ?? ''}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
{ vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
  wp = instanceMatrix * wp;
  #endif
  vWPos = (modelMatrix * wp).xyz; }
#ifdef PAINT_ATTR
vFx = aFx;
#endif`
      )

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTime; uniform float uSun; uniform float uRain; uniform vec3 uSunDir; uniform vec2 uFx;
varying vec3 vWPos;
#ifdef PAINT_ATTR
varying vec2 vFx;
#endif
${HARBOR_NOISE_GLSL}
${HARBOR_CLOUD_SHADE_GLSL}
${patch.fragmentPars ?? ''}`
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n${patch.fragColor ?? ''}`)
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
reflectedLight.directDiffuse *= cloudShade(vWPos, uTime) * uSun;`
      )
      .replace(
        '#include <opaque_fragment>',
        `
{
  #ifdef PAINT_ATTR
  vec2 fxv = vFx;
  #else
  vec2 fxv = uFx;
  #endif
  vec3 V = normalize(vViewPosition);
  vec3 L = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
  float spec = smoothstep(0.962, 0.975, dot(normal, normalize(L + V)));
  float fres = smoothstep(0.55, 0.8, 1.0 - abs(dot(normal, V)));
  outgoingLight += fxv.x * (spec * uSun * vec3(1.0, 0.9, 0.68) * 0.6 + fres * vec3(0.5, 0.78, 0.85) * 0.22);
  outgoingLight += diffuseColor.rgb * fxv.y;
}
${patch.fragment ?? ''}
#include <opaque_fragment>`
      )
  }

  // 与 three 默认缓存键区分；同 key 的修补视为同一着色器变体
  const cacheKey = `harbor-toon|${patch.key}`
  material.customProgramCacheKey = () => cacheKey
}

/** 创建港景共享材质库 */
export function createHarborMaterials(): HarborMaterials {
  // ── 渐变贴图：8×1 RGBA8，最近邻采样 ──────────
  const data = new Uint8Array(GRADIENT_STOPS.length * 4)
  GRADIENT_STOPS.forEach((value, index) => {
    data.set([value, value, value, 255], index * 4)
  })
  const gradientMap = new DataTexture(data, GRADIENT_STOPS.length, 1, RGBAFormat)
  gradientMap.minFilter = NearestFilter
  gradientMap.magFilter = NearestFilter
  gradientMap.needsUpdate = true

  /** 本库创建的全部材质，卸载时逐个 dispose */
  const owned = new Set<Material>()
  /** paint 材质缓存：颜色|gloss|emissive|side */
  const paintCache = new Map<string, MeshToonMaterial>()
  /** 合批材质缓存（按 side 复用，与原版 xg 一致） */
  const batchedCache = new Map<Side, MeshToonMaterial>()

  /** 登记材质并返回 */
  function track<T extends Material>(material: T): T {
    owned.add(material)
    return material
  }

  /**
   * 取得指定颜色/选项的 toon 材质（同参数复用）。
   * gloss 与 emissive 通过 uFx 注入（原版 Id/xc）。
   */
  function paint(color: ColorRepresentation, options: HarborPaintOptions = {}): MeshToonMaterial {
    const { gloss = 0, emissive = 0, side = FrontSide } = options
    const resolved = new Color(color)
    const key = `${resolved.getHexString()}|${gloss}|${emissive}|${side}`
    const cached = paintCache.get(key)
    if (cached) return cached

    const material = new MeshToonMaterial({ color: resolved, gradientMap, side })
    material.userData.paint = { gloss, emissive }
    material.userData.fxUniform = { value: new Vector2(gloss, emissive) }
    patchHarborToon(material, { key: 'paint' })
    paintCache.set(key, material)
    return track(material)
  }

  /**
   * 取得带贴图的 toon 材质（对应原版 X3）。
   * 默认 emissive 0.12、gloss 0；透明贴图默认 alphaTest 0.05。
   */
  function textured(texture: Texture, options: HarborTexturedOptions = {}): MeshToonMaterial {
    const { transparent = false } = options
    const material = new MeshToonMaterial({
      color: options.color ?? 0xffffff,
      map: texture,
      gradientMap,
      side: options.side ?? FrontSide,
      transparent,
      alphaTest: options.alphaTest ?? (transparent ? 0.05 : 0)
    })
    material.userData.fxUniform = {
      value: new Vector2(options.gloss ?? 0, options.emissive ?? 0.12)
    }
    patchHarborToon(material, { key: 'textured' })
    return track(material)
  }

  /**
   * 取得顶点风摆 toon 材质（对应原版 q3）。
   * 几何必须带 aSway 属性；风摆依赖 uTime/uWind 与材质内 uSway。
   */
  function sway(color: ColorRepresentation, options: HarborSwayOptions = {}): MeshToonMaterial {
    const {
      amp = 0.15,
      speed = 2.2,
      freq = 1.3,
      side = DoubleSide,
      gloss = 0,
      emissive = 0
    } = options
    const material = new MeshToonMaterial({ color, gradientMap, side })
    material.userData.fxUniform = { value: new Vector2(gloss, emissive) }
    patchHarborToon(material, {
      key: 'sway',
      uniforms: { uSway: { value: new Vector3(amp, speed, freq) } },
      vertexPars: 'attribute float aSway; uniform vec3 uSway;',
      vertex: `{
        vec3 wq = (modelMatrix * vec4(position, 1.0)).xyz;
        float ph = uTime * uSway.y + (wq.x + wq.z + wq.y * 0.6) * uSway.z;
        vec3 off = vec3(uWind.x, 0.0, uWind.y) * (sin(ph) * 0.7 + sin(ph * 2.3 + 1.7) * 0.3 + 0.35) * uSway.x * aSway;
        off.y = sin(ph * 1.4) * uSway.x * 0.25 * aSway;
        // 把世界偏移转回物体局部
        transformed += (vec4(off, 0.0) * modelMatrix).xyz / max(1e-4, dot(modelMatrix[0].xyz, modelMatrix[0].xyz));
      }`
    })
    return track(material)
  }

  /**
   * 合批材质（对应原版 vg）：顶点色 + aFx（gloss/emissive）经 PAINT_ATTR 注入。
   * 不在合批后的 mesh 上标 userData.paint，避免被再次合批。
   */
  function paintBatched(side: Side = FrontSide): MeshToonMaterial {
    const cached = batchedCache.get(side)
    if (cached) return cached
    const material = new MeshToonMaterial({
      color: 0xffffff,
      gradientMap,
      side,
      vertexColors: true
    })
    material.defines = { PAINT_ATTR: '' }
    patchHarborToon(material, { key: 'paintBatched' })
    batchedCache.set(side, material)
    return track(material)
  }

  /**
   * 取得不受光照的纯色/贴图材质（对应原版 Y3）。
   * 颜色与贴图二选一；传入 Texture 时用白色基色。
   */
  function unlit(
    colorOrTexture: ColorRepresentation | Texture,
    options: HarborUnlitOptions = {}
  ): MeshBasicMaterial {
    const isTexture = typeof colorOrTexture === 'object' && 'isTexture' in colorOrTexture
    const material = new MeshBasicMaterial({
      color: isTexture ? 0xffffff : (colorOrTexture as ColorRepresentation),
      map: isTexture ? (colorOrTexture as Texture) : null,
      side: options.side ?? FrontSide,
      transparent: options.transparent ?? false,
      opacity: options.opacity ?? 1,
      depthWrite: options.depthWrite ?? true,
      blending: options.blending ?? NormalBlending
    })
    return track(material)
  }

  /**
   * 取得玻璃雨珠材质（对应原版 $3）。
   * 片元里用世界坐标计算斜向雨痕与随机雨珠，透明度随菲涅尔增加。
   */
  function glass(options: HarborGlassOptions = {}): ShaderMaterial {
    const { tint = '#bfeee8', opacity = 0.16, side = DoubleSide, streak = 0.55 } = options
    const material = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side,
      uniforms: {
        uTint: { value: new Color(tint) },
        uOpacity: { value: opacity },
        uStreak: { value: streak },
        uTime: HARBOR_UNIFORMS.uTime,
        uRain: HARBOR_UNIFORMS.uRain
      },
      vertexShader: `
      varying vec3 vW; varying vec3 vN;
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
      fragmentShader: `
      uniform vec3 uTint; uniform float uOpacity, uStreak, uTime, uRain;
      varying vec3 vW; varying vec3 vN;
      ${HARBOR_NOISE_GLSL}
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        float fres = pow(1.0 - abs(dot(V, vN)), 2.0);
        float d = (vW.x + vW.z) * 0.55 + vW.y * 0.9 + dot(V, vec3(1.3, 0.4, -1.1));
        float band = smoothstep(0.80, 0.82, fract(d * 0.42)) * (1.0 - smoothstep(0.93, 0.95, fract(d * 0.42)));
        float band2 = smoothstep(0.66, 0.67, fract(d * 0.42)) * (1.0 - smoothstep(0.70, 0.71, fract(d * 0.42)));
        float s = max(band, band2) * uStreak;
        // 挂在玻璃上的雨珠
        vec2 g = vec2(vW.x + vW.z, vW.y) * 7.0;
        vec2 id = floor(g); vec2 f = fract(g) - 0.5 - (hash22(id) - 0.5) * 0.6;
        float drop = step(length(f), 0.10) * step(0.80, hash12(id + 3.1));
        vec3 col = mix(uTint, vec3(1.0), clamp(s + drop, 0.0, 1.0));
        float a = clamp(uOpacity + fres * 0.3 + s * 0.45 + drop * 0.5, 0.0, 0.9);
        gl_FragColor = vec4(col, a);
      }`
    })
    return track(material)
  }

  /** 释放全部缓存材质与渐变贴图 */
  function dispose(): void {
    for (const material of owned) material.dispose()
    owned.clear()
    paintCache.clear()
    gradientMap.dispose()
  }

  return {
    gradientMap,
    paint,
    textured,
    sway,
    paintBatched,
    unlit,
    glass,
    patchToon: patchHarborToon,
    dispose
  }
}
