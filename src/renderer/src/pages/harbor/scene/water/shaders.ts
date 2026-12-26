/**
 * 港景 water — 着色器源码（从原版 water 与 app-foundation 逐字移植）
 *
 * 包含水面顶点/片元着色器、水体剖面的顶点/片元着色器、水下 toon 修补片段，
 * 以及原版水面依赖的云影（mc）与雨滴涟漪（au）GLSL。
 * 动态部分（波高/噪声、船数、消波块区数、岸线坐标）由原版模板插值生成。
 */

/** 原版 mc：缓慢漂移的云影（与共享材质库同一套公式） */
const CLOUD_SHADE_GLSL = `
float cloudShade(vec3 wp, float t) {
  float n = vnoise(wp.xz * 0.045 + t * vec2(0.028, 0.012)) * 0.7 + vnoise(wp.xz * 0.11 + t * vec2(0.05, 0.02)) * 0.3;
  return mix(0.72, 1.08, smoothstep(0.3, 0.66, n));
}
`

/** 原版 au：雨滴落入水面的环形涟漪（返回 xy 扰动方向与 z 环强度） */
const RAIN_RIPPLES_GLSL = `
vec3 rainRipples(vec2 p, float t, float cell, float seed, float amount) {
  vec2 id = floor(p / cell);
  float aa = max(length(vec2(fwidth(p.x), fwidth(p.y))) * 0.75, 0.022);
  float fadeFar = 1.0 - smoothstep(0.055, 0.14, aa);
  vec3 acc = vec3(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 c = id + vec2(x, y);
    float h = hash12(c + seed);
    float period = 0.9 + h * 1.1;
    float tt = t / period + h * 7.0;
    float ph = fract(tt), k = floor(tt);
    if (hash12(c * 1.37 + k * 0.731 + seed) > amount) continue;
    vec2 pos = (c + 0.2 + 0.6 * hash22(c + k * 13.1 + seed)) * cell;
    vec2 d = p - pos; float r = length(d);
    float R = 0.04 + ph * cell * 0.52;
    float fade = (1.0 - ph) * (1.0 - ph);
    float ring = 1.0 - smoothstep(aa * 0.5, aa * 1.6, abs(r - R));
    ring += 0.6 * (1.0 - smoothstep(aa * 0.4, aa * 1.3, abs(r - R * 0.52))) * step(0.12, ph);
    float wave = sin(clamp((r - R) * 22.0, -3.14, 3.14));
    acc.xy += d / max(r, 1e-3) * wave * fade;
    acc.z += ring * fade;
  }
  acc.z *= fadeFar;
  return acc;
}
`

/** 原版 Vw：水下 toon 材质使用的焦散网纹 */
export const CAUSTIC_NET_GLSL = `
float causticNet(vec2 p, float t) {
  p += vec2(sin(p.y * 1.7 + t * 0.8), cos(p.x * 1.5 - t * 0.6)) * 0.4;
  vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(x, y); vec2 o = 0.5 + 0.4 * sin(t * 0.8 + 6.28 * hash22(i + g));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return 1.0 - smoothstep(0.03, 0.14, d2 - d1);
}
`

/** 原版 Ww：水下 toon 材质的深度染色、透光与焦散（替换 opaque_fragment 前的 fragment 段） */
export const UNDERWATER_LIGHT_GLSL = `
{
  float dep = clamp(-vWPos.y / 5.5, 0.0, 1.0);
  outgoingLight += diffuseColor.rgb * 0.16;
  outgoingLight *= mix(vec3(1.0), vec3(0.66, 0.96, 1.05), dep * 0.75);
  float c = causticNet(vWPos.xz * 0.85 + vWPos.y * 0.3, uTime);
  outgoingLight += vec3(0.30, 0.62, 0.52) * c * (1.0 - dep * 0.45) * 0.36 * uSun;
}
`

/** 水下水草材质的风摆顶点修补（原版 m({ key: "weed" })） */
export const WEED_VERTEX_PARS_GLSL = 'attribute float aSway; attribute float aPhase;'

/** 水下水草顶点摆动：保留原版 aSway 与 aPhase 驱动的 X/Z 双频位移 */
export const WEED_VERTEX_GLSL = `
        transformed.x += (sin(uTime * 1.15 + aPhase + position.y * 1.4) * 0.30 + sin(uTime * 0.6 + position.x * 0.4) * 0.14) * aSway;
        transformed.z += cos(uTime * 0.9 + aPhase * 1.7 + position.y * 1.1) * 0.20 * aSway;
      `

/** 水下鱼群材质的摆尾顶点修补（原版 m({ key: "fish" })） */
export const FISH_VERTEX_GLSL = `
        #ifdef USE_INSTANCING
        float fph = float(gl_InstanceID) * 1.83;
        transformed.z += sin(uTime * 8.5 + fph + position.x * 5.0) * 0.14 * max(0.0, 0.32 - position.x);
        #endif
      `

/**
 * 生成水面顶点着色器（原版 Kx 的 vertexShader）
 *
 * 世界坐标叠加 GPU 波高，并用运行时水反射矩阵计算片元采样坐标。
 *
 * @param waveGlsl 上下文提供的波高/坡度 GLSL（ctx.WAVE_GLSL）
 * @returns 顶点着色器源码
 */
export function createWaterSurfaceVertexShader(waveGlsl: string): string {
  return `
      uniform float uTime; uniform mat4 uReflMat;
      varying vec3 vW; varying vec4 vRefl;
      ${waveGlsl}
      void main() {
        vec4 w = modelMatrix * vec4(position, 1.0);
        vRefl = uReflMat * vec4(w.x, 0.0, w.z, 1.0);
        w.y += waveHeight(w.xz, uTime);
        vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`
}

/** 水面片元着色器动态插值的材质参数（全部来自原版 ctx 数据） */
export interface WaterSurfaceFragmentParams {
  /** 原版 WAVE_GLSL（waveHeight / waveSlope） */
  waveGlsl: string
  /** 原版 NOISE_GLSL（hash12 / hash22 / vnoise / fbm3） */
  noiseGlsl: string
  /** 船只数量（uBoats / uBoatDir 数组长度与循环上界） */
  boatCount: number
  /** 消波块堆区数量（uZones 数组长度与循环上界） */
  zoneCount: number
  /** 左侧码头右缘 x（岸线距离起点） */
  leftQuayX1: number
  /** 下水斜坡 x 范围 */
  slipwayX0: number
  slipwayX1: number
  /** 上下船平台与台阶范围 */
  landingX0: number
  landingZ0: number
  stepsX1: number
  /** 内侧防波堤矩形 */
  breakwaterX0: number
  breakwaterZ0: number
  breakwaterX1: number
  breakwaterZ1: number
  /** 外侧防波堤矩形 */
  farBreakwaterX0: number
  farBreakwaterX1: number
  farBreakwaterZ: number
  farBreakwaterWidth: number
}

/**
 * 生成水面片元着色器（原版 Kx 的 fragmentShader）
 *
 * 完整保留动画式平涂水体底色、按亮度分级的倒影色块、云影/阳光、雨滴涟漪、
 * 消波块翻涌白沫、船体/岸线泡沫、彩色裂纹闪光、船只与岸墙投影、边缘亮线与透明度。
 * 模板插值与原版逐项对应：船/消波块循环上界、岸线坐标（toFixed 位宽与原文一致）。
 *
 * @param params 原版上下文数据派生的插值参数
 * @returns 片元着色器源码
 */
export function createWaterSurfaceFragmentShader(params: WaterSurfaceFragmentParams): string {
  const {
    waveGlsl: o,
    noiseGlsl: a,
    boatCount: lLength,
    zoneCount: hLength,
    leftQuayX1: nLeftQuayX1,
    slipwayX0: nSlipwayX0,
    slipwayX1: nSlipwayX1,
    landingX0: nLandingX0,
    landingZ0: nLandingZ0,
    stepsX1: nStepsX1,
    breakwaterX0: nBreakwaterX0,
    breakwaterZ0: nBreakwaterZ0,
    breakwaterX1: nBreakwaterX1,
    breakwaterZ1: nBreakwaterZ1,
    farBreakwaterX0: nFarBreakwaterX0,
    farBreakwaterX1: nFarBreakwaterX1,
    farBreakwaterZ: nFarBreakwaterZ,
    farBreakwaterWidth: nFarBreakwaterWidth
  } = params
  return `
      uniform float uTime, uSun, uRain; uniform vec3 uSunDir;
      uniform sampler2D uRefl;
      uniform vec4 uBoats[${lLength}]; uniform vec2 uBoatDir[${lLength}]; uniform vec3 uZones[${hLength}];
      uniform vec3 cLight, cWater, cMid, cDeep, cNavy, cFoam, cGold, cSky;
      varying vec3 vW; varying vec4 vRefl;
      ${a}
      ${CLOUD_SHADE_GLSL}
      ${o}
      ${RAIN_RIPPLES_GLSL}

      float sdBox(vec2 p, vec2 a, vec2 b) {
        vec2 c = (a + b) * 0.5, h = (b - a) * 0.5;
        vec2 d = abs(p - c) - h;
        return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
      }
      // 船体水线轮廓（与 boats 模块的线型一致：方艉、最宽处偏后、尖艏）
      float sdBoat(vec2 p, int i) {
        vec2 d = p - uBoats[i].xy; vec2 a = uBoatDir[i];
        float len = uBoats[i].z, beam = uBoats[i].w;
        float along = dot(d, a), across = abs(d.x * a.y - d.y * a.x);
        float u = clamp(along / len + 0.5, 0.0, 1.0);
        float w = u < 0.44 ? 0.84 + 0.16 * smoothstep(0.0, 0.44, u) : 1.0 - pow((u - 0.44) / 0.56, 2.3);
        vec2 q = vec2(across - w * beam * 0.452, max(-len * 0.5 - along, along - len * 0.465));
        return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
      }
      // 静态岸线距离：左岸壁、前岸壁、滑道水线、平台台阶、防波堤、远防波堤
      float shoreDist(vec2 p) {
        float d = p.x - (${nLeftQuayX1.toFixed(1)});
        float front = 10.0 - p.y;
        if (p.x > ${nSlipwayX0.toFixed(1)} && p.x < ${nSlipwayX1.toFixed(1)}) front = 11.5 - p.y;
        d = min(d, front);
        d = min(d, sdBox(p, vec2(${nLandingX0.toFixed(2)}, ${nLandingZ0.toFixed(2)}), vec2(${nStepsX1.toFixed(2)}, 10.5)));
        d = min(d, sdBox(p, vec2(${nBreakwaterX0.toFixed(2)}, ${nBreakwaterZ0.toFixed(2)}), vec2(${nBreakwaterX1.toFixed(2)}, ${nBreakwaterZ1.toFixed(2)})));
        d = min(d, sdBox(p, vec2(${nFarBreakwaterX0.toFixed(2)}, ${(nFarBreakwaterZ - nFarBreakwaterWidth / 2).toFixed(2)}), vec2(${nFarBreakwaterX1.toFixed(2)}, ${(nFarBreakwaterZ + nFarBreakwaterWidth / 2).toFixed(2)})));
        return d;
      }

      void main() {
        vec2 p = vW.xz;
        float t = uTime;
        vec3 toCam = cameraPosition - vW;
        float dist = length(toCam);
        vec3 V = toCam / dist;
        // 用相机朝向（而非逐像素方向）建立横纵坐标，俯视时也不会绕成漩涡
        vec2 right = normalize(vec2(viewMatrix[0][0], viewMatrix[2][0]));
        vec2 fwd = vec2(right.y, -right.x);
        vec2 pc = p - vec2(9.0, -10.0);
        vec2 q = vec2(dot(pc, right), dot(pc, fwd));
        float down = smoothstep(0.62, 0.95, V.y);
        float px = max(fwidth(p.x), fwidth(p.y));

        vec3 rip = rainRipples(p, t, 1.7, 1.0, 0.55 * uRain) + rainRipples(p + 17.3, t * 1.13, 1.05, 9.0, 0.22 * uRain);

        // ── 倒影采样：横向分段错位的扰动，让倒影碎成利落的色块 ──
        float n1 = vnoise(vec2(q.x * 0.5, q.y * 1.5) + vec2(t * 0.22, -t * 0.55));
        float n2 = vnoise(vec2(q.x * 1.35, q.y * 3.3) + vec2(-t * 0.5, t * 0.85));
        float n3 = vnoise(vec2(q.x * 0.22, q.y * 2.4) + vec2(t * 0.1, t * 0.4));
        vec2 slope = waveSlope(p, t);
        float persp = clamp(70.0 / dist, 0.55, 2.4);
        vec2 uv = vRefl.xy / vRefl.w;
        float jag = (floor(n3 * 5.0) / 5.0 - 0.4);
        uv.x += ((n1 - 0.5) * 0.016 + jag * 0.020 + (n2 - 0.5) * 0.006 + rip.x * 0.004) * persp;
        uv.y += ((n2 - 0.5) * 0.020 + (n1 - 0.5) * 0.012 + slope.y * 0.02 + rip.y * 0.004) * persp;
        vec3 r = texture2D(uRefl, uv).rgb;
        float lum = dot(r, vec3(0.2126, 0.7152, 0.0722));

        // ── 水体底色：动画背景式的大色块 ──
        float m = fbm3(vec2(q.x * 0.085, q.y * 0.24) + vec2(t * 0.045, -t * 0.07)) + (n2 - 0.5) * 0.09;
        float away = smoothstep(6.0, -30.0, p.y);
        m += away * 0.07;
        float am = fwidth(m) + 0.002;
        vec3 body = mix(cMid, mix(cMid, cWater, 0.62), smoothstep(0.40 - am, 0.40 + am, m));
        body = mix(body, cWater, smoothstep(0.50 - am, 0.50 + am, m));
        body = mix(body, mix(cWater, cLight, 0.7), smoothstep(0.605 - am, 0.605 + am, m));
        // 浅水处（近岸）更亮
        float sd = shoreDist(p);
        body = mix(body, mix(body, cLight, 0.45), 1.0 - step(1.7 + (n1 - 0.5) * 1.6, sd));
        // 天空倒影碎片：横向的浅色条块
        float sk = vnoise(vec2(q.x * 0.26, q.y * 1.05) + vec2(t * 0.11, -t * 0.2)) + (n2 - 0.5) * 0.28;
        float ak = fwidth(sk) + 0.002;
        vec3 sky = mix(body, cSky, smoothstep(0.73 - ak, 0.73 + ak, sk) * 0.66);
        sky = mix(sky, vec3(0.86, 0.97, 0.95), smoothstep(0.85 - ak, 0.85 + ak, sk) * 0.7);

        // ── 倒影物体按亮度分级成平涂色块 ──
        float skyish = smoothstep(0.34, 0.5, lum) * smoothstep(0.035, 0.11, r.b - r.r);
        float isSky = smoothstep(0.42, 0.58, skyish);
        float al = fwidth(lum) * 0.6 + 0.008;
        vec3 obj = cNavy;
        obj = mix(obj, mix(cDeep, r * vec3(0.55, 0.9, 1.05), 0.25), smoothstep(0.075 - al, 0.075 + al, lum));
        obj = mix(obj, mix(cMid, r * vec3(0.7, 1.0, 1.05), 0.35), smoothstep(0.19 - al, 0.19 + al, lum));
        obj = mix(obj, mix(cLight, r, 0.35), smoothstep(0.38 - al, 0.38 + al, lum));
        obj = mix(obj, mix(vec3(0.83, 0.95, 0.93), body, down * 0.65), smoothstep(0.66 - al, 0.66 + al, lum));
        float warm = smoothstep(0.10, 0.20, r.r - r.g * 0.95) + smoothstep(0.16, 0.30, min(r.r, r.g) - r.b);
        obj = mix(obj, r * vec3(0.82, 0.86, 0.9) + cMid * 0.12, clamp(warm, 0.0, 1.0));
        sky = mix(sky, body, down * 0.45);
        vec3 col = mix(obj, sky, isSky);
        // 物体倒影里被波纹切开的水色横缝
        float slit = step(0.69, vnoise(vec2(q.x * 0.42, q.y * 3.1) + vec2(-t * 0.18, t * 0.75)));
        col = mix(col, mix(body, cLight, 0.25), slit * (1.0 - isSky) * 0.72);

        // 深色波纹短划（增加水面节奏）
        float dk = vnoise(vec2(q.x * 0.75, q.y * 3.4) + vec2(t * 0.3, -t * 0.65)) * 0.7 + n3 * 0.3;
        col = mix(col, col * vec3(0.66, 0.82, 0.9), smoothstep(0.69, 0.71, dk) * 0.6 * isSky);
        // 白色细高光线
        float hl = vnoise(vec2(q.x * 0.55, q.y * 2.9) + vec2(-t * 0.25, -t * 0.5) + 31.0);
        col = mix(col, cFoam, smoothstep(0.80, 0.815, hl) * smoothstep(0.42, 0.66, vnoise(q * 0.14 + t * 0.03)) * 0.5);

        // 掠射角泛白
        float fres = pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
        col = mix(col, cSky, fres * 0.28);

        // ── 赛璐璐投影：船与岸壁向背光侧投下的蓝影 ──
        vec2 so = uSunDir.xz / uSunDir.y;
        float shade = 0.0;
        float dBoat = 100.0;
        for (int i = 0; i < ${lLength}; i++) {
          dBoat = min(dBoat, sdBoat(p, i));
          shade = max(shade, 1.0 - step(0.0, sdBoat(p + so * 1.0 + (n1 - 0.5) * 0.25, i)));
        }
        float wallShade = step(p.y, 10.0) * step(10.0 - 1.05 - (n1 - 0.5) * 0.3, p.y) * (1.0 - step(17.0, p.x) * step(p.x, 25.0));
        shade = max(shade, wallShade);
        col = mix(col, col * vec3(0.50, 0.68, 0.86), shade * 0.75);

        // ── 泡沫线 ──
        float d = sd;
        float fn = vnoise(p * 2.6 + vec2(t * 0.55, -t * 0.4));
        float aw = fwidth(d) + 0.004;
        float edge = 0.05 + 0.20 * fn * (0.8 + 0.35 * sin(t * 1.6 + p.x * 0.9 + p.y * 1.1));
        float foam = (1.0 - smoothstep(edge - aw, edge + aw, d)) * smoothstep(-0.55, -0.3, d);
        float ring = 0.52 + 0.14 * sin(t * 1.15 + p.x * 0.55 - p.y * 0.5);
        float line2 = (1.0 - smoothstep(0.028, 0.028 + aw, abs(d - ring))) * step(0.46, vnoise(p * 1.25 - vec2(t * 0.22, t * 0.1)));
        // 消波块间翻涌的白沫
        float churn = 0.0;
        for (int i = 0; i < ${hLength}; i++) {
          float dz = length(p - uZones[i].xy) - uZones[i].z;
          if (dz < 1.3) {
            float swell = 0.5 + 0.5 * sin(t * 1.5 + float(i) * 2.1 - dz * 2.2);
            float cn = vnoise(p * 1.9 + vec2(t * 0.6, -t * 0.45)) * 0.65 + vnoise(p * 4.3 - vec2(t * 0.8, t * 0.3)) * 0.35;
            float th = 0.66 - swell * 0.10 + smoothstep(-0.8, 1.2, dz) * 0.2;
            churn = max(churn, smoothstep(th - 0.012, th + 0.012, cn));
            churn = max(churn, (1.0 - smoothstep(0.04, 0.04 + aw, abs(dz - 0.25 - swell * 0.55))) * step(0.42, vnoise(p * 1.6 + t * 0.3)) * 0.8);
          }
        }
        float white = max(max(foam, line2 * 0.75), churn * 0.92);
        // 船舷边的细泡沫圈（随摇晃时断时续）
        float bw = 0.03 + 0.11 * fn;
        float boatFoam = (1.0 - smoothstep(bw - aw, bw + aw, dBoat)) * smoothstep(-0.35, -0.15, dBoat);
        float boatLine = (1.0 - smoothstep(0.022, 0.022 + aw, abs(dBoat - 0.42 - 0.12 * sin(t * 1.3 + p.x * 0.8 + p.y * 0.6)))) * step(0.55, vnoise(p * 1.4 + vec2(t * 0.2, -t * 0.15)));
        white = max(white, max(boatFoam * 0.66, boatLine * 0.45));
        col = mix(col, cFoam, white);

        // ── 雨滴涟漪 ──
        float ringLit = clamp(rip.z, 0.0, 1.0);
        col = mix(col, vec3(0.86, 0.98, 0.96), ringLit * 0.5);

        // 云影与阳光
        float cs = cloudShade(vW, t);
        col *= mix(vec3(0.84, 0.90, 0.95), vec3(1.04), smoothstep(0.72, 1.08, cs)) * (0.55 + 0.45 * uSun);

        // ── 粼光：暖金与白色的小十字星 ──
        float spark = 0.0, gold = 0.0;
        {
          float cell = 1.15;
          vec2 id = floor(p / cell);
          vec2 h = hash22(id + 41.0);
          vec2 c = (id + 0.25 + 0.5 * h) * cell;
          float sunPatch = smoothstep(0.42, 0.70, vnoise(c * 0.11 + vec2(t * 0.06, -t * 0.04)) * 0.75 + 0.25 * vnoise(c * 0.4));
          if (hash12(id + 5.0) < 0.04 + sunPatch * 0.34) {
            float tw = pow(max(0.0, sin(t * (1.5 + h.x * 2.6) + h.y * 40.0)), 5.0);
            vec2 o = p - c; float a = dot(o, right), b = dot(o, fwd);
            float s = 0.16 + 0.30 * tw;
            float w = max(0.035, px * 0.6);
            float d1 = abs(a) / s + abs(b) / (w * 1.3);
            float d2 = abs(a) / w + abs(b) / (s * 1.25);
            spark = (1.0 - smoothstep(0.7, 1.15, min(d1, d2))) * smoothstep(0.05, 0.4, tw);
            gold = step(0.45, h.y);
          }
        }
        spark *= uSun * (0.35 + 0.65 * smoothstep(0.82, 1.04, cs)) * (1.0 - shade * 0.7);
        col = mix(col, mix(vec3(1.5, 1.52, 1.45), vec3(1.75, 1.34, 0.66), gold), clamp(spark, 0.0, 1.0));

        // 剖面边缘的亮线
        float rim = max(step(29.9, p.x), step(p.y, -29.9));
        col = mix(col, cFoam, rim * 0.85);

        float alpha = mix(0.66, 0.95, smoothstep(0.02, 0.55, 1.0 - V.y));
        alpha -= (1.0 - smoothstep(0.4, 3.5, sd)) * 0.07;
        alpha = mix(alpha, 0.93, (1.0 - isSky) * 0.6);
        alpha = max(alpha, max(white, max(spark, rim)));
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 1.0));
      }`
}

/**
 * 生成水体剖面顶点着色器（原版 jx 的 vertexShader）
 *
 * 底边贴海床、顶边跟随同一 waveHeight；输出深度、沿边距离、总长与离底高度供片元使用。
 *
 * @param waveGlsl 上下文提供的波高 GLSL（ctx.WAVE_GLSL）
 * @returns 顶点着色器源码
 */
export function createWaterCutawayVertexShader(waveGlsl: string): string {
  return `
      uniform float uTime;
      attribute float aRow; attribute float aBottom; attribute float aU; attribute float aLen;
      varying vec3 vW; varying float vDepth; varying float vU; varying float vLen; varying float vH;
      ${waveGlsl}
      void main() {
        vec3 p = position;
        float wh = waveHeight(p.xz, uTime);
        p.y = mix(aBottom, wh, aRow);
        vDepth = wh - p.y; vU = aU; vLen = aLen; vH = p.y - aBottom;
        vec4 w = modelMatrix * vec4(p, 1.0); vW = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`
}

/**
 * 生成水体剖面片元着色器（原版 jx 的 fragmentShader）
 *
 * 保留浅→深的四段水色与透明度、倾斜光带、水面下焦散网纹、悬浮微粒、随波泡沫线、
 * 竖直棱边与玻璃感斜反光、贴海床的浅色描边。
 *
 * @param noiseGlsl 上下文提供的噪声 GLSL（ctx.NOISE_GLSL）
 * @returns 片元着色器源码
 */
export function createWaterCutawayFragmentShader(noiseGlsl: string): string {
  return `
      uniform float uTime, uSun;
      uniform vec3 cLight, cWater, cMid, cDeep, cNavy, cFoam, cGold, cSky;
      varying vec3 vW; varying float vDepth; varying float vU; varying float vLen; varying float vH;
      ${noiseGlsl}
      void main() {
        float t = uTime, u = vU, dep = max(vDepth, 0.0);
        float wob = 0.17 * sin(u * 0.62 + t * 0.7) + 0.08 * sin(u * 1.9 - t * 1.05);
        float d = dep + wob;
        float ad = fwidth(d) + 0.003;
        vec3 col = mix(cLight, cWater, 0.3);
        float a = 0.27;
        col = mix(col, cWater, smoothstep(0.75 - ad, 0.75 + ad, d));            a += 0.05 * smoothstep(0.75 - ad, 0.75 + ad, d);
        col = mix(col, mix(cWater, cMid, 0.65), smoothstep(1.75 - ad, 1.75 + ad, d)); a += 0.06 * smoothstep(1.75 - ad, 1.75 + ad, d);
        col = mix(col, cMid, smoothstep(2.85 - ad, 2.85 + ad, d));              a += 0.06 * smoothstep(2.85 - ad, 2.85 + ad, d);
        col = mix(col, mix(cMid, cDeep, 0.65), smoothstep(3.95 - ad, 3.95 + ad, d)); a += 0.07 * smoothstep(3.95 - ad, 3.95 + ad, d);

        // 斜向摇曳的光带
        float sl = (u + dep * 0.55 + sin(t * 0.35 + dep * 0.5) * 0.25);
        float s1 = vnoise(vec2(sl * 0.85 + t * 0.13, 1.5));
        float s2 = vnoise(vec2(sl * 2.1 - t * 0.21, 7.5));
        float shaft = smoothstep(0.60, 0.66, s1 * 0.7 + s2 * 0.3) * (1.0 - smoothstep(0.6, 4.4, dep));
        col = mix(col, vec3(0.78, 0.98, 0.90), shaft * 0.55 * uSun);
        a += shaft * 0.10;
        // 水面下方的焦散网纹
        float cz = 1.0 - smoothstep(0.15, 1.5, dep);
        float c1 = abs(vnoise(vec2(u * 2.2 + t * 0.4, dep * 3.4 - t * 0.25)) - 0.5);
        float c2 = abs(vnoise(vec2(u * 2.0 - t * 0.35, dep * 3.0 + t * 0.3) + 13.0) - 0.5);
        float net = (1.0 - smoothstep(0.02, 0.05, min(c1, c2))) * cz;
        col = mix(col, cFoam, net * 0.55);
        a += net * 0.18;
        // 悬浮微粒
        vec2 g = vec2(u * 3.0 + sin(t * 0.3 + dep) * 0.3, (vW.y - t * 0.12) * 3.0);
        vec2 id = floor(g); vec2 f = fract(g) - 0.5 - (hash22(id) - 0.5) * 0.6;
        float speck = (1.0 - smoothstep(0.05, 0.1, length(f))) * step(0.9, hash12(id + 2.0));
        col = mix(col, cFoam, speck * 0.7); a += speck * 0.25;
        // 顶边随波起伏的泡沫线
        float aw = fwidth(dep) + 0.002;
        float top = 1.0 - smoothstep(0.085 - aw, 0.085 + aw, dep);
        float sec = (1.0 - smoothstep(0.022, 0.022 + aw, abs(dep - 0.25 - 0.04 * sin(u * 2.4 + t * 1.3)))) * step(0.42, vnoise(vec2(u * 1.3 - t * 0.3, 4.0)));
        col = mix(col, cFoam, max(top, sec * 0.85));
        a = mix(a, 0.96, top); a = mix(a, 0.8, sec);
        // 竖直棱边与玻璃感斜反光
        float edge = 1.0 - smoothstep(0.05, 0.09, min(u, vLen - u));
        col = mix(col, cFoam, edge * 0.8); a = mix(a, 0.75, edge);
        float gl = fract((u - vW.y * 0.9) * 0.085 + 0.1);
        float streak = smoothstep(0.0, 0.004, gl) * (1.0 - smoothstep(0.05, 0.054, gl)) + smoothstep(0.075, 0.079, gl) * (1.0 - smoothstep(0.088, 0.092, gl));
        col = mix(col, cFoam, streak * 0.2); a += streak * 0.04;
        // 底边贴海床处的浅色描边
        float bot = 1.0 - smoothstep(0.03, 0.06, vH);
        col = mix(col, cSky, bot * 0.6); a = mix(a, 0.75, bot);
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
      }`
}
