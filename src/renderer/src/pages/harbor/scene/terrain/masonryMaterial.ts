/**
 * 港景地形 — 砌体顶点色材质（原版 Pw）
 *
 * masonry 网格使用 MeshToonMaterial + vertexColors，再经 mats.patchToon 以
 * 'terrain-masonry' 键注入盐渍/潮线/藻带/深水色带等着色；材质由本模块创建并负责释放，
 * 渐变贴图取共享材质库的 gradientMap。
 */
import type { Color, MeshToonMaterial } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborTerrainOwnership } from './ownership'

/** 原版 Pw 的 fragmentPars：九个自定义颜色 uniform */
const MASONRY_FRAGMENT_PARS =
  'uniform vec3 uSalt, uWet, uLine, uAlgae, uAlgaeDark, uCrust, uDeep, uAbyss, uStreak;'

/** 原版 Pw 的 fragColor：按世界坐标高度叠水泥颗粒、流痕、潮间带、盐线、藻类与深水色 */
const MASONRY_FRAG_COLOR = `
    {
      vec3 wn = normalize(cross(dFdx(vWPos), dFdy(vWPos)));
      float flatF = step(0.7, abs(wn.y));
      float along = vWPos.x + vWPos.z;
      float y = vWPos.y;
      vec2 p = mix(vec2(along, y), vWPos.xz, flatF);
      // 水泥颗粒与色斑
      float g = hash12(floor(p * 11.0));
      diffuseColor.rgb *= 1.0 - 0.13 * step(0.9, g) + 0.09 * step(g, 0.07);
      diffuseColor.rgb *= 0.95 + 0.1 * step(0.5, vnoise(p * 1.7 + 3.0));
      float lum = 0.72 + 0.55 * dot(diffuseColor.rgb, vec3(0.333));
      float yy = y + (vnoise(vec2(along * 0.45, 2.0)) - 0.5) * 0.36 + (vnoise(vec2(along * 2.4, y * 2.2)) - 0.5) * 0.2;
      // 雨水流痕（仅立面上部）
      float st = smoothstep(0.6, 0.68, vnoise(vec2(along * 2.3, y * 0.16))) * smoothstep(0.55, 1.5, y) * (1.0 - flatF);
      diffuseColor.rgb = mix(diffuseColor.rgb, uStreak * lum, st * 0.5);
      // 潮间带
      diffuseColor.rgb = mix(diffuseColor.rgb, uWet * lum, 1.0 - smoothstep(0.66, 0.70, yy));
      float salt = smoothstep(0.82, 0.86, yy) * (1.0 - smoothstep(0.93, 0.99, yy));
      diffuseColor.rgb = mix(diffuseColor.rgb, uSalt, salt * (0.35 + 0.5 * step(0.42, vnoise(p * 3.7))));
      float line = smoothstep(0.40, 0.43, yy) * (1.0 - smoothstep(0.52, 0.55, yy));
      diffuseColor.rgb = mix(diffuseColor.rgb, uLine, line * 0.8);
      float alg = 1.0 - smoothstep(0.14, 0.18, yy);
      diffuseColor.rgb = mix(diffuseColor.rgb, uAlgae * lum, alg * (0.38 + 0.34 * step(0.45, vnoise(p * 1.9))));
      float ad = 1.0 - smoothstep(-0.52, -0.48, yy);
      diffuseColor.rgb = mix(diffuseColor.rgb, uAlgaeDark * lum, ad * (0.55 + 0.35 * step(0.45, vnoise(p * 2.6 + 9.0))));
      float crust = smoothstep(-1.28, -1.22, yy) * (1.0 - smoothstep(-1.06, -1.0, yy));
      diffuseColor.rgb = mix(diffuseColor.rgb, uCrust * lum, crust * step(0.64, vnoise(p * 9.0)) * 0.8);
      float deep = 1.0 - smoothstep(-1.75, -1.55, yy);
      diffuseColor.rgb = mix(diffuseColor.rgb, uDeep * lum, deep * (0.62 + 0.3 * step(0.55, vnoise(p * 0.9 + 4.0))));
      float l2 = smoothstep(-2.75, -2.71, yy) * (1.0 - smoothstep(-2.62, -2.58, yy));
      diffuseColor.rgb = mix(diffuseColor.rgb, uAbyss, l2 * 0.7);
      diffuseColor.rgb = mix(diffuseColor.rgb, uAbyss * lum, (1.0 - smoothstep(-4.3, -3.9, yy)) * 0.7);
    }`

/** 原版 Pw 的 fragment：水面以下保留微弱底色 */
const MASONRY_FRAGMENT = 'outgoingLight += diffuseColor.rgb * 0.13 * (1.0 - step(0.0, vWPos.y));'

/** 原版 Pw 的九个 uniform 颜色 */
const MASONRY_COLORS = {
  uSalt: '#eef2ea',
  uWet: '#9ab6b3',
  uLine: '#557a7c',
  uAlgae: '#7cad90',
  uAlgaeDark: '#609084',
  uCrust: '#bccabd',
  uDeep: '#83a7a9',
  uAbyss: '#6a9298',
  uStreak: '#9aaaa7'
} as const

/**
 * 创建砌体顶点色材质（原版 Pw）
 *
 * @param ctx 港景构建上下文（取 THREE、mats.patchToon 与共享 gradientMap）
 * @param owned 自有材质登记表（卸载时释放）
 * @returns 已修补 terrain-masonry 着色器的 MeshToonMaterial
 */
export function createMasonryMaterial(
  ctx: HarborBuildContext,
  owned: HarborTerrainOwnership
): MeshToonMaterial {
  const { THREE, mats } = ctx
  const material = owned.material(
    new THREE.MeshToonMaterial({
      color: 16777215,
      vertexColors: true,
      gradientMap: mats.gradientMap
    })
  )
  material.userData.fxUniform = { value: new THREE.Vector2(0.12, 0) }
  const colorUniform = (hex: string): { value: Color } => ({
    value: new THREE.Color(hex)
  })
  mats.patchToon(material, {
    key: 'terrain-masonry',
    uniforms: {
      uSalt: colorUniform(MASONRY_COLORS.uSalt),
      uWet: colorUniform(MASONRY_COLORS.uWet),
      uLine: colorUniform(MASONRY_COLORS.uLine),
      uAlgae: colorUniform(MASONRY_COLORS.uAlgae),
      uAlgaeDark: colorUniform(MASONRY_COLORS.uAlgaeDark),
      uCrust: colorUniform(MASONRY_COLORS.uCrust),
      uDeep: colorUniform(MASONRY_COLORS.uDeep),
      uAbyss: colorUniform(MASONRY_COLORS.uAbyss),
      uStreak: colorUniform(MASONRY_COLORS.uStreak)
    },
    fragmentPars: MASONRY_FRAGMENT_PARS,
    fragColor: MASONRY_FRAG_COLOR,
    fragment: MASONRY_FRAGMENT
  })
  return material
}
