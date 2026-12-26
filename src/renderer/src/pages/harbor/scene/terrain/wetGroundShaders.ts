/**
 * 港景地形 — 湿地面材质 GLSL（原版 app-foundation 的 yc / au）
 *
 * fragmentPars：反射/水洼 uniforms、gPud/gRim/gWet/gUp 中间量、雨滴涟漪与裂纹函数；
 * fragColor：替换 three 的 color_fragment，叠加板缝/雨渍/颗粒/伸缩缝/水洼色带；
 * fragment：在 opaque_fragment 之前做湿地面平面反射采样、水洼涟漪扰动与闪光点。
 * 字符串内容与原版逐字一致（仅用模板插值替换水洼数量与雨滴涟漪函数）。
 */

/** 原版 au：雨滴落入水面的环形涟漪（返回 xy 扰动方向与 z 环强度） */
export const RAIN_RIPPLES_GLSL = `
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

/**
 * 生成湿地面材质的 fragmentPars（原版 yc 的模板字符串）
 *
 * @param puddleCount 布局水洼数量（决定 uPud 数组长度与循环上界）
 * @returns GLSL 片段（在 three common 之后、color_fragment 之前注入）
 */
export function createWetGroundFragmentPars(puddleCount: number): string {
  return `
      uniform sampler2D uGRefl; uniform mat4 uGMat; uniform vec4 uPud[${puddleCount}];
      float gPud = 0.0, gRim = 0.0, gWet = 0.0, gUp = 0.0;
      ${RAIN_RIPPLES_GLSL}
      float crackLine(vec2 p) {
        vec2 i = floor(p), f = fract(p); float d1 = 8.0, d2 = 8.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(x, y); vec2 o = hash22(i + g);
          float d = length(g + o - f);
          if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
        }
        return d2 - d1;
      }
    `
}

/**
 * 生成湿地面材质的 fragColor（原版 yc 的模板字符串）
 *
 * @param puddleCount 布局水洼数量（决定水洼距离循环的上界）
 * @returns GLSL 片段（在 color_fragment 替换点修改 diffuseColor）
 */
export function createWetGroundFragColor(puddleCount: number): string {
  return `
    {
      vec2 p = vWPos.xz;
      vec3 wn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
      gUp = step(0.85, abs(wn.y));
      float px = max(fwidth(p.x), fwidth(p.y));
      float near = 1.0 - smoothstep(0.035, 0.11, px);
      // 板缝与大面积深浅
      float slab = hash12(floor(p / 6.0 + 0.5) + 4.7);
      diffuseColor.rgb *= 0.955 + 0.075 * slab;
      diffuseColor.rgb *= mix(0.92, 1.06, smoothstep(0.3, 0.7, fbm3(p * 0.42)));
      // 雨水浸深的色块（动画背景式的清晰边缘）
      float wn1 = fbm3(p * 0.17 + 3.1) + (vnoise(p * 1.9) - 0.5) * 0.07;
      gWet = smoothstep(0.49, 0.515, wn1) * gUp;
      float wet2 = smoothstep(0.60, 0.615, wn1) * gUp;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.83, 0.885, 0.915), gWet);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.90, 0.93, 0.95), wet2);
      // 颗粒与小污渍
      vec2 gc0 = floor(p * 7.0);
      float h = hash12(gc0);
      float dotm = 1.0 - smoothstep(0.14, 0.14 + px * 7.0, length(fract(p * 7.0) - 0.5 - (hash22(gc0 + 2.0) - 0.5) * 0.6));
      diffuseColor.rgb *= 1.0 - step(0.72, h) * dotm * 0.17 * near + step(h, 0.14) * dotm * 0.13 * near;
      float st = vnoise(p * 2.3 + 11.0) * 0.65 + vnoise(p * 6.0) * 0.35;
      diffuseColor.rgb *= 1.0 - smoothstep(0.75, 0.79, st) * 0.10;
      // 细裂纹（稀疏）与伸缩缝
      vec2 warp = vec2(vnoise(p * 1.3), vnoise(p * 1.3 + 9.0)) * 0.34;
      float cr = 1.0 - smoothstep(0.0, 0.016 + px * 0.35, crackLine(p * 0.3 + warp));
      cr *= smoothstep(0.56, 0.66, vnoise(p * 0.21 + 21.0));
      vec2 j = abs(fract(p / vec2(7.0, 6.4) + vec2(0.31, 0.12)) - 0.5) * vec2(7.0, 6.4);
      float jd = min(j.x, j.y);
      float joint = 1.0 - smoothstep(0.028, 0.028 + px, jd);
      float jointHi = (1.0 - smoothstep(0.05, 0.05 + px, abs(jd - 0.085))) * near;
      diffuseColor.rgb *= 1.0 - (cr * 0.28 + joint * 0.24) * gUp;
      diffuseColor.rgb *= 1.0 + jointHi * 0.07 * gUp;
      // 水洼
      float d = 10.0;
      for (int i = 0; i < ${puddleCount}; i++) {
        vec2 q = (p - uPud[i].xy) / uPud[i].zw;
        d = min(d, length(q));
      }
      d += (vnoise(p * 0.85 + 2.0) - 0.5) * 0.85 + (vnoise(p * 2.4) - 0.5) * 0.28;
      float aw = fwidth(d) + 0.004;
      gPud = (1.0 - smoothstep(0.98 - aw, 0.98 + aw, d)) * gUp;
      gRim = (smoothstep(0.938 - aw, 0.938 + aw, d) - smoothstep(0.98 - aw, 0.98 + aw, d)) * gUp;
      float halo = (1.0 - smoothstep(1.22, 1.22 + aw * 2.0, d)) * (1.0 - gPud) * gUp;
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.80, 0.86, 0.89), halo);
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.74, 0.78), gPud);
    }
    `
}

/** 原版 yc 的 fragment：在 opaque_fragment 之前注入反射混合、水洼与闪光点 */
export const WET_GROUND_FRAGMENT = `
    if (gUp > 0.5) {
      vec2 p = vWPos.xz;
      vec3 Vw = normalize(cameraPosition - vWPos);
      float fres = pow(1.0 - clamp(Vw.y, 0.0, 1.0), 2.5);
      vec4 rp = uGMat * vec4(vWPos, 1.0);
      vec2 uv = rp.xy / rp.w;
      float wob = vnoise(p * 3.2) - 0.5;
      // 湿润表面：沿竖直方向拖开的模糊倒影
      vec2 su = uv + vec2(wob * 0.006, 0.0);
      vec3 sheen = (texture2D(uGRefl, su).rgb + texture2D(uGRefl, su + vec2(0.0, 0.012 + wob * 0.008)).rgb
                  + texture2D(uGRefl, su - vec2(0.0, 0.012)).rgb + texture2D(uGRefl, su + vec2(0.004, 0.027)).rgb) * 0.25;
      float k = (0.055 + gWet * 0.15) * (0.55 + fres * 1.6);
      outgoingLight = mix(outgoingLight, sheen, clamp(k, 0.0, 0.5) * (1.0 - gPud));
      // 水洼与涟漪
      vec3 rip = rainRipples(p, uTime, 0.85, 3.0, 0.85 * uRain);
      vec2 puv = uv + rip.xy * 0.011 + vec2(vnoise(p * 1.6 + uTime * 0.25) - 0.5, vnoise(p * 1.6 - uTime * 0.2) - 0.5) * 0.004;
      vec3 r = texture2D(uGRefl, puv).rgb;
      float lum = dot(r, vec3(0.2126, 0.7152, 0.0722));
      vec3 refl = r * vec3(0.70, 0.88, 0.93) + vec3(0.002, 0.016, 0.026);
      refl = mix(refl, refl * vec3(0.50, 0.76, 0.90), 1.0 - smoothstep(0.17, 0.21, lum));
      // 天空处透出深色水泥底，倒映的物体则更实
      float solidR = 1.0 - smoothstep(0.34, 0.55, lum);
      vec3 pc = mix(outgoingLight, refl, clamp(0.50 + fres * 0.36 + solidR * 0.36, 0.0, 0.94));
      // 水洼里的浅天色色带与云块
      float band = step(0.67, vnoise(vec2((p.x - p.y) * 0.5 + uTime * 0.05, (p.x + p.y) * 1.9)));
      float blob = smoothstep(0.60, 0.615, vnoise(p * 0.75 + vec2(uTime * 0.04, 3.0)));
      pc = mix(pc, vec3(0.72, 0.91, 0.90), max(band * 0.30, blob * 0.24) * (1.0 - solidR));
      outgoingLight = mix(outgoingLight, pc, gPud);
      outgoingLight += gRim * vec3(0.20, 0.29, 0.31) * uSun;
      outgoingLight += rip.z * mix(0.07, 0.38, gPud) * vec3(0.95, 1.0, 0.98);
      // 闪光点
      vec2 gc = floor(p * 2.2); vec2 gf = fract(p * 2.2) - 0.5 - (hash22(gc) - 0.5) * 0.7;
      float tw = pow(max(0.0, sin(uTime * (1.4 + hash12(gc) * 2.0) + hash12(gc + 7.0) * 6.28)), 12.0);
      float star = max(0.0, 1.0 - (abs(gf.x) * 6.0 + abs(gf.y) * 34.0)) + max(0.0, 1.0 - (abs(gf.x) * 34.0 + abs(gf.y) * 8.0));
      outgoingLight += step(0.93, hash12(gc + 3.0)) * min(star, 1.0) * tw * vec3(1.6, 1.3, 0.8) * (0.25 + gPud + gWet * 0.5) * uSun;
    }
    `
