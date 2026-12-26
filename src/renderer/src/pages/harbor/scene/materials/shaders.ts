/**
 * 港景材质 GLSL 公共片段 — 从原版内联着色器移植
 *
 * - HARBOR_NOISE_GLSL：hash / value noise / fbm，供云影、玻璃雨珠与后续水面/湿地面使用
 * - HARBOR_CLOUD_SHADE_GLSL：toon 直接光上的缓慢移动云影
 */

/** 原版噪声函数（对应 Rs） */
export const HARBOR_NOISE_GLSL = `
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * .1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec2 hash22(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.xx + p3.yz) * p3.zy); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1, 0)), f.x), mix(hash12(i + vec2(0, 1)), hash12(i + vec2(1, 1)), f.x), f.y);
}
float fbm3(vec2 p) { return 0.55 * vnoise(p) + 0.3 * vnoise(p * 2.13 + 17.1) + 0.15 * vnoise(p * 4.31 + 5.3); }
`

/** 原版云影（对应 mc）：世界坐标噪声的缓慢漂移，按 0.72–1.08 调制直接光 */
export const HARBOR_CLOUD_SHADE_GLSL = `
float cloudShade(vec3 wp, float t) {
  float n = vnoise(wp.xz * 0.045 + t * vec2(0.028, 0.012)) * 0.7 + vnoise(wp.xz * 0.11 + t * vec2(0.05, 0.02)) * 0.3;
  return mix(0.72, 1.08, smoothstep(0.3, 0.66, n));
}
`

/**
 * 原版海面波分量 [方向 x, 方向 z, 空间频率, 振幅, 时间频率]
 * 对应原版 Cd；JS 波高函数与 GLSL 都由这张表生成，保证 CPU/GPU 一致。
 */
export const HARBOR_WAVE_COMPONENTS = [
  [0.82, 0.57, 0.55, 0.06, 1.25],
  [-0.35, 0.94, 0.92, 0.038, 1.7],
  [0.96, -0.28, 1.7, 0.018, 2.4],
  [-0.7, -0.71, 2.9, 0.008, 3.1]
] as const

/**
 * 原版波高函数（JS 版，mg）。
 * 用于船只/浮标随波起伏等 CPU 侧计算。
 */
export function harborWaveHeight(x: number, z: number, time: number): number {
  let height = 0
  for (const [dx, dz, spatial, amplitude, temporal] of HARBOR_WAVE_COMPONENTS) {
    height += amplitude * Math.sin(spatial * (dx * x + dz * z) + temporal * time)
  }
  return height
}

/** 原版波高/坡度 GLSL（WAVE_GLSL）；由波分量表生成，与原版格式等价 */
export const HARBOR_WAVE_GLSL = `
float waveHeight(vec2 p, float t) {
  float h = 0.0;
${HARBOR_WAVE_COMPONENTS.map(
  ([dx, dz, spatial, amplitude, temporal]) =>
    `  h += ${amplitude.toFixed(5)} * sin(${spatial.toFixed(5)} * dot(vec2(${dx.toFixed(5)}, ${dz.toFixed(5)}), p) + ${temporal.toFixed(5)} * t);`
).join('\n')}
  return h;
}
vec2 waveSlope(vec2 p, float t) {
  vec2 g = vec2(0.0);
${HARBOR_WAVE_COMPONENTS.map(([dx, dz, spatial, amplitude, temporal]) => {
  return `  g += ${(amplitude * spatial).toFixed(5)} * cos(${spatial.toFixed(5)} * dot(vec2(${dx.toFixed(5)}, ${dz.toFixed(5)}), p) + ${temporal.toFixed(5)} * t) * vec2(${dx.toFixed(5)}, ${dz.toFixed(5)});`
}).join('\n')}
  return g;
}
`
