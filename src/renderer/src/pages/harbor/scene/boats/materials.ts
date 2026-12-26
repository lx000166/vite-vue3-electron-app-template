/**
 * boats 专属着色器材质 — 原版 zx 的仪表屏幕 / 雷达 / 声呐屏 ShaderMaterial
 *
 * 屏幕 UV 的左半区绘制圆形雷达扫描（距离环、回波、岸线与船影），
 * 右半区绘制滚动声呐瀑布（海底回波、鱼群弧线、气泡）。
 * 该材质直接 new，不进入 ctx.mats，随根组资源表在卸载时释放。
 */
import type { ShaderMaterial } from 'three'
import type { HarborBuildContext } from '../core/buildContext'

/**
 * 创建仪表屏幕 ShaderMaterial（原版 zx(s)）
 *
 * @param ctx 港景构建上下文（取 U.uTime 与 NOISE_GLSL）
 * @returns 新的 ShaderMaterial，由调用方登记并释放
 */
export function createBoatScreenMaterial(ctx: HarborBuildContext): ShaderMaterial {
  const { THREE, U } = ctx
  return new THREE.ShaderMaterial({
    uniforms: { uTime: U.uTime },
    vertexShader:
      'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform float uTime; varying vec2 vUv;
      ${ctx.NOISE_GLSL}
      void main() {
        vec3 col;
        if (vUv.x < 1.0) {
          vec2 p = vUv - 0.5; float r = length(p) * 2.0;
          float a = atan(p.y, p.x);
          float sweep = -uTime * 1.7;
          float trail = fract((a - sweep) / 6.28318);
          col = vec3(0.004, 0.05, 0.06);
          float inside = step(r, 0.94);
          col += inside * vec3(0.03, 0.34, 0.2) * pow(1.0 - trail, 3.0);
          float rings = smoothstep(0.035, 0.0, abs(fract(r * 3.2 + 0.5) - 0.5) - 0.0) * inside;
          col += rings * vec3(0.02, 0.22, 0.15);
          col += inside * vec3(0.02, 0.2, 0.14) * (step(abs(p.x), 0.006) + step(abs(p.y), 0.006));
          // 岸线与船影回波
          float land = step(0.52, vnoise(p * 7.0 + 3.0)) * step(0.45, r) * step(p.x, 0.02) * inside;
          col += land * vec3(0.25, 0.55, 0.12) * (0.35 + 0.65 * pow(1.0 - trail, 2.0));
          vec2 g = floor(p * 11.0);
          float blip = step(0.95, hash12(g + 2.0)) * step(length(fract(p * 11.0) - 0.5), 0.28) * inside;
          col += blip * vec3(1.0, 0.75, 0.2) * pow(1.0 - trail, 1.5);
          col = mix(col, vec3(0.25, 0.7, 0.55), step(abs(r - 0.96), 0.025));
          col += vec3(0.3, 1.0, 0.6) * step(trail, 0.012) * inside * 0.7;
        } else {
          vec2 p = vec2(vUv.x - 1.0, vUv.y);
          float sx = p.x + uTime * 0.09;
          float floorY = 0.24 + 0.16 * vnoise(vec2(sx * 4.0, 0.5)) + 0.04 * vnoise(vec2(sx * 17.0, 2.0));
          col = mix(vec3(0.005, 0.04, 0.16), vec3(0.01, 0.12, 0.3), p.y);
          if (p.y < floorY) col = p.y > floorY - 0.035 ? vec3(0.95, 0.12, 0.03) : (p.y > floorY - 0.09 ? vec3(0.9, 0.55, 0.02) : vec3(0.05, 0.25, 0.1));
          vec2 q = vec2(sx * 7.0, p.y * 7.0); vec2 id = floor(q); vec2 f = fract(q) - 0.5;
          float arc = step(abs(f.y - 0.15 + f.x * f.x * 1.4), 0.07) * step(abs(f.x), 0.34);
          col += arc * step(0.78, hash12(id + 11.0)) * step(floorY + 0.06, p.y) * step(p.y, 0.86) * vec3(1.0, 0.8, 0.1);
          col += step(0.9, p.y) * vec3(0.02, 0.2, 0.25) * step(0.35, vnoise(vec2(p.x * 40.0, p.y * 30.0)));
          col += step(abs(p.x - 0.97), 0.008) * vec3(0.4, 0.8, 0.8);
        }
        col *= 0.92 + 0.08 * sin(vUv.y * 190.0);
        gl_FragColor = vec4(col * 1.15, 1.0);
      }`
  })
}
