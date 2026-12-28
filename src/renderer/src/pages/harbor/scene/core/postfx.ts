/**
 * 港景后处理管线 — 从原版 Pg 完整移植
 *
 * 主场景 → RGBA8/sRGB 主 RT（MSAA 0×/2×，Float 深度；0× 时合成 pass 用 FXAA 平滑边缘）
 *   → 1/4 线性分辨率 Bloom 横/纵 5-tap（RGBA16F）
 *   → 全分辨率合成：可选 FXAA（低档关闭 MSAA 时启用）+ 深度二阶导屏幕空间描边 + Bloom
 *     + 高调低对比调色 + 纸纹噪点 + 暗角 + 手动 sRGB 编码
 *
 * 共 3 个全屏 pass（Bloom 横、Bloom 纵、合成），不使用 EffectComposer。
 * 由 HarborRuntime 调用 setSize / render；所有 RT、几何、材质由本管线释放。
 */
import {
  BufferGeometry,
  DepthTexture,
  Float32BufferAttribute,
  FloatType,
  HalfFloatType,
  Matrix4,
  Mesh,
  OrthographicCamera,
  SRGBColorSpace,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type WebGLRenderer
} from 'three'

/** 全屏三角形顶点着色器：直接使用 NDC 坐标，vUv 覆盖 0..2 */
const FULLSCREEN_VERTEX = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`

/** Bloom 5-tap 横向/纵向模糊片元着色器（带阈值，横纵共用，通过 uStep/uThresh 区分） */
const BLOOM_FRAGMENT = `
uniform sampler2D tSrc; uniform vec2 uStep; uniform float uThresh; varying vec2 vUv;
vec3 s(vec2 o) { return max(texture2D(tSrc, vUv + o).rgb - uThresh, 0.0); }
void main() {
  vec3 c = s(vec2(0.0)) * 0.227;
  c += (s(uStep * 1.385) + s(-uStep * 1.385)) * 0.316;
  c += (s(uStep * 3.231) + s(-uStep * 3.231)) * 0.07;
  gl_FragColor = vec4(c, 1.0);
}`

/** 合成 pass：描边 + Bloom + 调色 + 纸纹 + 暗角 + sRGB 编码 */
const COMPOSITE_FRAGMENT = `
uniform sampler2D tColor, tDepth, tBloom;
uniform vec2 uTexel; uniform mat4 uProjInv; uniform float uLine, uLineWidth, uTime, uFxaa;
varying vec2 vUv;

vec3 viewPos(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 p = uProjInv * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
// FXAA（简化版）：在感知亮度上找高对比边缘，沿垂直于边缘的方向做 5-tap 混合，平滑低档关闭 MSAA 的锯齿
float fxaaLuma(vec3 rgb) {
  // 主 RT 为 sRGB 纹理，采样已解码到线性；用平方根近似感知空间亮度
  return dot(sqrt(max(rgb, vec3(0.0))), vec3(0.299, 0.587, 0.114));
}
vec3 fxaaSample(vec2 uv) {
  return texture2D(tColor, clamp(uv, vec2(0.0), vec2(1.0))).rgb;
}
vec3 fxaa(vec2 uv) {
  vec3 rgbM = fxaaSample(uv);
  float lumaM = fxaaLuma(rgbM);
  float lumaNW = fxaaLuma(fxaaSample(uv + vec2(-1.0, -1.0) * uTexel));
  float lumaNE = fxaaLuma(fxaaSample(uv + vec2(1.0, -1.0) * uTexel));
  float lumaSW = fxaaLuma(fxaaSample(uv + vec2(-1.0, 1.0) * uTexel));
  float lumaSE = fxaaLuma(fxaaSample(uv + vec2(1.0, 1.0) * uTexel));
  float lumaMin = min(lumaM, min(min(lumaNW, lumaNE), min(lumaSW, lumaSE)));
  float lumaMax = max(lumaM, max(max(lumaNW, lumaNE), max(lumaSW, lumaSE)));
  // 低对比度区域直接返回原采样，避免整体发软
  if (lumaMax - lumaMin < max(0.0312, lumaMax * 0.125)) return rgbM;
  float dirX = -((lumaNW + lumaNE) - (lumaSW + lumaSE));
  float dirY = (lumaNW + lumaSW) - (lumaNE + lumaSE);
  float dirReduce = max((lumaNW + lumaNE + lumaSW + lumaSE) * (0.25 * 0.25), 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dirX), abs(dirY)) + dirReduce);
  vec2 dir = clamp(vec2(dirX, dirY) * rcpDirMin, vec2(-8.0), vec2(8.0)) * uTexel;
  vec3 rgbA = 0.5 * (
    fxaaSample(uv + dir * (1.0 / 3.0 - 0.5)) + fxaaSample(uv + dir * (2.0 / 3.0 - 0.5))
  );
  vec3 rgbB = rgbA * 0.5 + 0.25 * (fxaaSample(uv + dir * -0.5) + fxaaSample(uv + dir * 0.5));
  float lumaB = fxaaLuma(rgbB);
  return (lumaB < lumaMin || lumaB > lumaMax) ? rgbA : rgbB;
}
void main() {
  vec3 col = uFxaa > 0.5 ? fxaa(vUv) : texture2D(tColor, vUv).rgb;
  vec2 o = uTexel * uLineWidth;
  vec3 c = viewPos(vUv);
  vec3 l = viewPos(vUv - vec2(o.x, 0.0)), r = viewPos(vUv + vec2(o.x, 0.0));
  vec3 u = viewPos(vUv + vec2(0.0, o.y)), d = viewPos(vUv - vec2(0.0, o.y));

  // 1/z 在平面上是屏幕空间线性的：二阶差分为零；断层处很大（轮廓），折角处很小但非零（棱线）
  float wc = -1.0 / c.z;
  float lx = (-1.0 / l.z - 1.0 / r.z - 2.0 * wc) / wc;
  float ly = (-1.0 / u.z - 1.0 / d.z - 2.0 * wc) / wc;
  float sil = smoothstep(0.0018, 0.0046, max(0.0, -lx) + max(0.0, -ly));
  float pixAng = o.y * 2.0 * uProjInv[1][1];   // 一个采样步长对应的视角正切
  float bend = (abs(lx) + abs(ly)) / pixAng;
  float crease = smoothstep(0.55, 1.5, bend) * 0.55 * step(-c.z, 400.0);

  float edge = max(sil, crease) * uLine;
  edge *= 1.0 - 0.7 * smoothstep(150.0, 300.0, -c.z);
  vec3 ink = col * vec3(0.20, 0.36, 0.44) + vec3(0.004, 0.018, 0.028);
  col = mix(col, ink, edge * 0.88);

  col += texture2D(tBloom, vUv).rgb * 0.55;

  // 高调低对比：抬黑位、轻压高光、暗部偏青
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(col, col * vec3(0.93, 1.03, 1.06) + vec3(0.004, 0.016, 0.022), 1.0 - smoothstep(0.0, 0.5, lum));
  col = min(col, vec3(1.0));

  vec3 srgb = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, col));
  // 水彩纸纹与极轻暗角
  float g = fract(sin(dot(floor(gl_FragCoord.xy * 0.5), vec2(12.9898, 78.233))) * 43758.5453);
  srgb += (g - 0.5) * 0.016;
  vec2 q = vUv - 0.5;
  srgb = mix(srgb, srgb * vec3(0.90, 0.96, 0.99), smoothstep(0.35, 0.85, length(q)));
  gl_FragColor = vec4(srgb, 1.0);
}`

/** 港景后处理管线（原版 Pg 的返回接口） */
export interface HarborPostPipeline {
  /** 主场景 RT（已含深度纹理；可供调试/统计读取） */
  target: WebGLRenderTarget
  /** 主 RT 像素尺寸、像素比（仅用于描边宽度）、MSAA samples 与是否启用合成 pass FXAA */
  setSize(width: number, height: number, pixelRatio: number, samples?: number, fxaa?: boolean): void
  /** 渲染主场景 + Bloom + 合成到屏幕 */
  render(scene: Scene, camera: PerspectiveCamera): void
  /** 释放全部 RT/几何/材质/深度纹理 */
  dispose(): void
}

/**
 * 创建港景后处理管线（对应原版 Pg）。
 *
 * @param renderer TresCanvas 托管的 WebGLRenderer
 */
export function createHarborPostPipeline(renderer: WebGLRenderer): HarborPostPipeline {
  const quadScene = new Scene()
  const quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const quadGeometry = new BufferGeometry()
  quadGeometry.setAttribute(
    'position',
    new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)
  )
  quadGeometry.setAttribute('uv', new Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
  const quad = new Mesh(quadGeometry)
  quad.frustumCulled = false
  quadScene.add(quad)

  // ── 主场景 RT：RGBA8/sRGB + MSAA（samples 可调）+ Float 深度 ──
  const target = new WebGLRenderTarget(4, 4, {
    colorSpace: SRGBColorSpace,
    samples: 4,
    depthTexture: new DepthTexture(4, 4, FloatType)
  })
  // ── Bloom：1/4 线性分辨率 RGBA16F，无深度 ──
  const bloomTemp = new WebGLRenderTarget(4, 4, { type: HalfFloatType, depthBuffer: false })
  const bloomResult = bloomTemp.clone()

  // ── Bloom 模糊材质 ──
  const bloomMaterial = new ShaderMaterial({
    uniforms: {
      tSrc: { value: null },
      uStep: { value: new Vector2() },
      uThresh: { value: 0 }
    },
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: BLOOM_FRAGMENT,
    depthTest: false,
    depthWrite: false
  })

  // ── 合成材质 ──
  const compositeMaterial = new ShaderMaterial({
    uniforms: {
      tColor: { value: target.texture },
      tDepth: { value: target.depthTexture },
      tBloom: { value: bloomTemp.texture },
      uTexel: { value: new Vector2() },
      uProjInv: { value: new Matrix4() },
      uLine: { value: 1 },
      uLineWidth: { value: 1 },
      uTime: { value: 0 },
      uFxaa: { value: 0 }
    },
    vertexShader: FULLSCREEN_VERTEX,
    fragmentShader: COMPOSITE_FRAGMENT,
    depthTest: false,
    depthWrite: false
  })

  let width = 4
  let height = 4

  /** 用指定材质画全屏三角形到 renderTarget（null = 屏幕） */
  function drawFullscreen(material: ShaderMaterial, renderTarget: WebGLRenderTarget | null): void {
    quad.material = material
    renderer.setRenderTarget(renderTarget)
    renderer.render(quadScene, quadCamera)
  }

  /** 同步 RT 尺寸、MSAA samples 与合成 pass 的 FXAA 开关 */
  function setSize(w: number, h: number, pixelRatio: number, samples = 2, fxaa = false): void {
    width = w
    height = h
    if (target.samples !== samples) {
      target.dispose()
      target.samples = samples
    }
    target.setSize(w, h)
    bloomTemp.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2))
    bloomResult.setSize(bloomTemp.width, bloomTemp.height)
    compositeMaterial.uniforms.uTexel.value.set(1 / w, 1 / h)
    compositeMaterial.uniforms.uLineWidth.value = Math.max(1, pixelRatio * 0.85)
    compositeMaterial.uniforms.uFxaa.value = fxaa ? 1 : 0
  }

  /** 执行：主场景 RT → Bloom 横 → Bloom 纵 → 合成到屏幕 */
  function render(scene: Scene, camera: PerspectiveCamera): void {
    renderer.setRenderTarget(target)
    renderer.clear()
    renderer.render(scene, camera)

    // 横：阈值 0.86，步长 2px / 1/4 宽
    bloomMaterial.uniforms.tSrc.value = target.texture
    bloomMaterial.uniforms.uThresh.value = 0.86
    bloomMaterial.uniforms.uStep.value.set(2 / bloomTemp.width, 0)
    drawFullscreen(bloomMaterial, bloomResult)

    // 纵：阈值 0，步长 2px / 1/4 高
    bloomMaterial.uniforms.tSrc.value = bloomResult.texture
    bloomMaterial.uniforms.uThresh.value = 0
    bloomMaterial.uniforms.uStep.value.set(0, 2 / bloomTemp.height)
    drawFullscreen(bloomMaterial, bloomTemp)

    compositeMaterial.uniforms.uProjInv.value.copy(camera.projectionMatrixInverse)
    compositeMaterial.uniforms.tBloom.value = bloomTemp.texture
    compositeMaterial.uniforms.uLine.value = 1
    drawFullscreen(compositeMaterial, null)
  }

  /** 释放全部后处理资源 */
  function dispose(): void {
    target.depthTexture?.dispose()
    target.dispose()
    bloomTemp.dispose()
    bloomResult.dispose()
    bloomMaterial.dispose()
    compositeMaterial.dispose()
    quadGeometry.dispose()
    quadScene.clear()
  }

  // 保留 width/height 引用，避免未使用告警并便于调试；实际尺寸以 RT 为准
  void width
  void height

  return { target, setSize, render, dispose }
}
