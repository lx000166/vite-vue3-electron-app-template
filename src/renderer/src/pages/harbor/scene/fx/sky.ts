/**
 * 港景 FX · 天空穹顶（原版 r2）
 *
 * 以相机为中心的渐变天空球（BackSide、最远处、renderOrder 1000）：
 * - 地平线泛白、向上浅青、向下俯视渐渐加深
 * - 俯视背景里的水彩云丝与云底青影
 * - 天空中的动画云块（给水面倒影提供白色碎片）与高处丝状薄云
 * - 太阳方向的暖色光晕与云隙光（以对日点为中心的极淡光束）
 *
 * 顶点位置经 mat3(viewMatrix) 旋转，因此永远以当前相机为中心，
 * 主相机与反射相机看到的是同一片天空。
 */
import { BackSide, Color, Mesh, ShaderMaterial, SphereGeometry } from 'three'
import type { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborFxRegistry } from './registry'

/**
 * 创建天空穹顶并挂到 fx 根组（对应原版 r2(s, t)）。
 *
 * @param ctx 港景构建上下文（共享 uniforms / 配色 / 噪声 GLSL）
 * @param parent fx 根组
 * @param registry 自建资源登记器（材质与球体几何登记于此）
 * @returns 天空穹顶 Mesh
 */
export function createSkyDome(
  ctx: HarborBuildContext,
  parent: Group,
  registry: HarborFxRegistry
): Mesh {
  const { U, PAL: palette, NOISE_GLSL: noise } = ctx
  /** 原版 o：把十六进制颜色包成着色器 uniform */
  const colorUniform = (value: string): { value: Color } => ({ value: new Color(value) })
  const material = registry.track(
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: {
        uTime: U.uTime,
        uSun: U.uSun,
        uRain: U.uRain,
        uSunDir: U.uSunDir,
        uTop: colorUniform(palette.skyTop),
        uMid: colorUniform(palette.skyMid),
        uLow: colorUniform(palette.skyLow),
        uDeep: colorUniform('#bce3e8'),
        uCloud: colorUniform(palette.cloud),
        uCloudShade: colorUniform('#c9e9f0'),
        uWarm: colorUniform('#fff0c4')
      },
      vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        // 去掉平移：对主相机和反射相机都以相机为中心；z 压到最远处，避开斜裁剪面
        gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 500.0, 1.0);
        gl_Position.z = gl_Position.w * 0.999999;
      }`,
      fragmentShader: `
      uniform float uTime, uSun, uRain; uniform vec3 uSunDir;
      uniform vec3 uTop, uMid, uLow, uDeep, uCloud, uCloudShade, uWarm;
      varying vec3 vDir;
      ${noise}
      float h3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float n3(vec3 x) {
        vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float f3(vec3 p) { return 0.55 * n3(p) + 0.28 * n3(p * 2.17 + 7.1) + 0.17 * n3(p * 4.6 + 3.3); }

      void main() {
        vec3 d = normalize(vDir);
        float y = d.y;
        // 渐变：地平线泛白，向上浅青；向下（俯视时的背景）缓缓加深
        vec3 c;
        if (y >= 0.0) c = mix(mix(uLow, uMid, smoothstep(0.0, 0.22, y)), uTop, smoothstep(0.22, 0.85, y));
        else c = mix(mix(uLow, uMid, smoothstep(0.0, 0.34, -y)), uDeep, smoothstep(0.42, 0.95, -y));

        // 俯视背景里的薄云：细长的水彩云丝，边缘带少量利落线
        {
          vec3 p = vec3(d.x * 2.3, y * 11.0, d.z * 2.3) + vec3(uTime * 0.022, 0.0, uTime * 0.010);
          vec3 wp = p + vec3(n3(p * 1.9), n3(p * 1.9 + 11.0) * 0.5, n3(p * 1.9 + 23.0)) * 1.0;
          float n = f3(wp) * 0.90 + n3(wp * vec3(7.0, 3.0, 7.0)) * 0.10;
          float patchy = smoothstep(0.46, 0.68, n3(vec3(d.x * 1.6, y * 4.0, d.z * 1.6) + uTime * 0.008));
          float wash = smoothstep(0.43, 0.74, n);
          float core = smoothstep(0.590, 0.615, n) * patchy;
          float below = 1.0 - smoothstep(-0.02, 0.10, y);
          // 云底一条很浅的青影，衬出白边
          float n2 = f3(wp + vec3(0.0, 0.42, 0.0)) * 0.90 + n3((wp + vec3(0.0, 0.42, 0.0)) * vec3(7.0, 3.0, 7.0)) * 0.10;
          c = mix(c, uCloudShade, smoothstep(0.55, 0.62, n2) * (1.0 - core) * patchy * 0.30 * below);
          c = mix(c, uCloud * 0.975, clamp(wash * 0.46 + core * 0.36, 0.0, 0.78) * below);
        }
        // 天上的动画云：清晰的白色云块（主要给水面倒影提供白色碎片）
        if (y > -0.01) {
          vec2 p = d.xz / (y + 0.22);
          vec2 q = p * 1.15 + uTime * vec2(0.016, 0.007);
          q += vec2(vnoise(q * 2.3), vnoise(q * 2.3 + 9.0)) * 0.55;
          float n = fbm3(q) * 0.8 + vnoise(q * 9.0) * 0.2;
          float body = smoothstep(0.535, 0.558, n);
          float soft = smoothstep(0.42, 0.60, n);
          float lit = smoothstep(0.575, 0.60, fbm3(q + uSunDir.xz * 0.16) * 0.8 + vnoise(q * 9.0) * 0.2);
          float up = smoothstep(-0.01, 0.10, y);
          c = mix(c, uCloud, soft * 0.30 * up);
          c = mix(c, mix(uCloud, uCloudShade, lit * 0.8), body * 0.92 * up);
          // 高处的丝状薄云
          float w = vnoise(vec2(p.x * 1.3 - p.y * 0.6, p.y * 7.0 + p.x * 2.0) + uTime * 0.01);
          c = mix(c, uCloud, smoothstep(0.62, 0.86, w) * 0.34 * up);
        }

        // 太阳方向的暖色光晕
        float sd = max(dot(d, uSunDir), 0.0);
        c += uWarm * (pow(sd, 60.0) * 0.28 + pow(sd, 6.0) * 0.07) * uSun;

        // 云隙光：以对日点为汇聚中心的极淡光束（物理上的反云隙光）
        vec3 e1 = normalize(cross(uSunDir, vec3(0.0, 1.0, 0.0)));
        vec3 e2 = cross(uSunDir, e1);
        float ang = atan(dot(d, e1), dot(d, e2));
        float away = 1.0 - abs(dot(d, uSunDir));
        float ray = vnoise(vec2(ang * 17.0 + 3.0, uTime * 0.045)) * 0.65 + vnoise(vec2(ang * 39.0, uTime * 0.07)) * 0.35;
        float beam = smoothstep(0.54, 0.80, ray) * smoothstep(0.004, 0.14, away) * (1.0 - smoothstep(0.45, 0.9, away));
        c = mix(c, uWarm, beam * 0.15 * uSun);

        gl_FragColor = vec4(c, 1.0);
      }`
    })
  )
  const dome = new Mesh(registry.track(new SphereGeometry(1, 48, 32)), material)
  // 稳定标识：光照切换（晨光 EXR / 港景晴空）按名称查找并切换穹顶显隐
  dome.name = 'harbor-sky-dome'
  dome.userData.harborSkyDome = true
  dome.frustumCulled = false
  dome.renderOrder = 1e3
  dome.userData.noMerge = true
  parent.add(dome)
  return dome
}
