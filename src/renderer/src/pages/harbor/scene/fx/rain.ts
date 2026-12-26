/**
 * 港景 FX · 雨幕/水花/闪光/滴水（原版 c2，种子随机 4177）
 *
 * 一个模块内包含五套实例化/着色器特效：
 * 1. 雨丝（4200 条）：世界空间斜落雨线，落在码头/坡道/屋顶/水面上，
 *    随风成片移动并带高光闪烁；碎片化雨幕由 uRain 控制
 * 2. 地面涟漪（240 个）：只在码头面生成的扩散圆环
 * 3. 水花（240 组）：涟漪位置向上溅起的水柱（片元内 4 颗水珠 + 竖直水线）
 * 4. 溅水粒子（96 个动态槽）：滴水平面落点与海鸥掠水时触发的小水花
 * 5. 积水/系船柱/地面/空中闪光（110 个）：随 uSun 变化的星芒闪点
 * 6. 滴水（ctx.drips）：檐口/船体挂水滴渐渐变大、坠落并在落点溅起水花
 *
 * 所有对象均不参与反射、不参与静态合批（userData.noMerge），
 * 除雨丝外的位置/姿态在顶点着色器中直接使用世界坐标。
 */
import {
  Color,
  CustomBlending,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Mesh,
  Object3D,
  OneFactor,
  OneMinusSrcColorFactor,
  PlaneGeometry,
  ShaderMaterial,
  SphereGeometry,
  Vector3
} from 'three'
import type { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborDrip } from '../core/worldState'
import type { HarborFxRegistry } from './registry'

/** 雨幕/水花/闪光控制器 */
export interface HarborRainController {
  /**
   * 在指定世界坐标触发一次水花（对应原版 c2 返回的 splash/C）。
   *
   * @param x 世界 x
   * @param y 世界 y
   * @param z 世界 z
   * @param scale 水花尺寸倍率（默认 1）
   */
  splash(x: number, y: number, z: number, scale?: number): void
  /**
   * 每帧推进（对应原版 c2 返回的 update）。
   *
   * @param time 累计时间（秒）
   * @param delta 本帧步长（秒）
   */
  update(time: number, delta: number): void
}

/** 单个滴水点的动态状态（原版 $ 中 z 数组的元素） */
interface HarborDripState {
  /** 注册的滴水点（所属对象、局部坐标、间隔） */
  d: HarborDrip
  /** 下一次开始坠落的时间（累计秒） */
  next: number
  /** 当前坠落高度 */
  y: number
  /** 当前下落速度 */
  vy: number
  /** 本次坠落起点 x */
  x: number
  /** 本次坠落起点 z */
  z: number
  /** 是否正在下落 */
  falling: boolean
}

/** 矩形范围（世界坐标 xz） */
interface HarborRectBounds {
  x0: number
  x1: number
  z0: number
  z1: number
}

/**
 * 创建雨幕系统并挂到 fx 根组（对应原版 c2(s, t)）。
 *
 * 构建时只创建着色器/几何与静态随机种子；滴水状态在水滴点非空后的
 * 第一次 update 时惰性初始化（与原版 `$()` 一致）。
 *
 * @param ctx 港景构建上下文（共享 uniforms、布局、噪声 GLSL、滴水点与天气）
 * @param parent fx 根组
 * @param registry 自建资源登记器
 * @returns 雨幕控制器（splash 供海鸥掠水复用）
 */
export function createRain(
  ctx: HarborBuildContext,
  parent: Group,
  registry: HarborFxRegistry
): HarborRainController {
  const { U, L, geo, NOISE_GLSL: noise } = ctx
  const rand = geo.rng(4177)
  const { LAYER_NOREFLECT } = ctx

  /**
   * 原版 l：把共享的单位平面包装成带自定义实例属性的 InstancedBufferGeometry。
   * 直接复用底平面的 index/position/uv 缓冲，仅替换实例属性与实例数量。
   */
  const createInstancedGeometry = (
    source: PlaneGeometry,
    instanceCount: number,
    attributes: Record<string, InstancedBufferAttribute>
  ): InstancedBufferGeometry => {
    const geometry = registry.track(new InstancedBufferGeometry())
    geometry.index = source.index
    geometry.setAttribute('position', source.attributes.position)
    geometry.setAttribute('uv', source.attributes.uv)
    for (const [name, attribute] of Object.entries(attributes)) {
      geometry.setAttribute(name, attribute)
    }
    geometry.instanceCount = instanceCount
    return geometry
  }

  /** 原版 c：挂载一个不裁剪、固定渲染顺序、走 no-reflect 图层的网格 */
  const addMesh = (
    geometry: InstancedBufferGeometry,
    material: ShaderMaterial,
    order: number
  ): Mesh => {
    const mesh = new Mesh(geometry, material)
    mesh.frustumCulled = false
    mesh.renderOrder = order
    mesh.layers.set(LAYER_NOREFLECT)
    mesh.userData.noMerge = true
    parent.add(mesh)
    return mesh
  }

  /** 原版 h：按顺序消耗 count×size 个 [0,1) 随机数填充实例属性 */
  const randomSeeds = (count: number, size: number): InstancedBufferAttribute => {
    const values = new Float32Array(count * size)
    for (let i = 0; i < values.length; i++) values[i] = rand()
    return new InstancedBufferAttribute(values, size)
  }

  /** 原版单位平面（所有实例化特效共用其顶点缓冲） */
  const unitPlane = registry.track(new PlaneGeometry(1, 1))

  /** 原版 f：补齐共享 uniforms 后附加额外 uniform */
  const withBaseUniforms = (
    extra: Record<string, { value: unknown }> = {}
  ): Record<string, { value: unknown }> => ({
    uTime: U.uTime,
    uRain: U.uRain,
    uSun: U.uSun,
    uWind: U.uWind,
    ...extra
  })

  /** 原版 m：把颜色字符串包成 uniform */
  const colorUniform = (value: string): { value: Color } => ({ value: new Color(value) })

  /** 原版 p：把布局矩形格式化为 GLSL vec4(x0, x1, z0, z1) */
  const rectVec4 = (rect: HarborRectBounds): string =>
    `vec4(${rect.x0.toFixed(2)}, ${rect.x1.toFixed(2)}, ${rect.z0.toFixed(2)}, ${rect.z1.toFixed(2)})`

  // ── 布局引用（原版 y=仓库 / x=候船室 / d=坡道） ────────────────────
  const warehouse = L.WAREHOUSE
  const waitingRoom = L.WAITING_ROOM
  const slipway = L.SLIPWAY

  // ── 公共 GLSL：雨滴终止高度（码头面 / 水面 / 屋顶 / 坡道） ────────
  const groundGlsl = `
    float inRect(vec2 p, vec4 r) { return step(r.x, p.x) * step(p.x, r.y) * step(r.z, p.y) * step(p.y, r.w); }
    // 雨丝终止高度：码头面 / 水面 / 屋顶（避免雨下进室内）
    float groundH(vec2 p) {
      float land = max(step(${L.FRONT_QUAY.z0.toFixed(2)}, p.y), step(p.x, ${L.LEFT_QUAY.x1.toFixed(2)}));
      float g = land * ${L.QUAY_Y.toFixed(2)};
      if (inRect(p, ${rectVec4(slipway)}) > 0.5) g = max(0.0, mix(${slipway.yLow.toFixed(2)}, ${slipway.yHigh.toFixed(2)}, (p.y - ${slipway.z0.toFixed(2)}) / ${(slipway.z1 - slipway.z0).toFixed(2)}));
      if (inRect(p, ${rectVec4(warehouse)} + vec4(-0.7, 0.7, -0.7, 0.7)) > 0.5) g = ${(L.QUAY_Y + warehouse.wallH + 0.9).toFixed(2)};
      if (inRect(p, ${rectVec4(waitingRoom)} + vec4(-0.6, 0.6, -0.6, 0.6)) > 0.5) g = ${(L.QUAY_Y + waitingRoom.wallH + 0.8).toFixed(2)};
      return g;
    }`

  // ═══ 1. 雨丝（4200 条实例化斜线，renderOrder 40） ══════════════════
  // 先消耗随机种子，保持与原版一致的随机序列
  const streakSeeds = randomSeeds(4200, 4)
  const streakMaterial = registry.track(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: withBaseUniforms({
        uGold: colorUniform('#ffb42e'),
        uPale: colorUniform('#fffdf0')
      }),
      vertexShader: `
      uniform float uTime, uRain, uSun; uniform vec2 uWind;
      attribute vec4 aSeed;
      varying vec2 vUv; varying float vA; varying float vGlint;
      ${noise}
      ${groundGlsl}
      void main() {
        vUv = uv;
        float r1 = hash12(aSeed.xy * 91.7 + 0.13), r2 = hash12(aSeed.zw * 57.3 + 4.7);
        float speed = 17.0 + 8.0 * aSeed.w;
        float fall = fract(aSeed.z + uTime * speed / 30.0);
        float y = 28.0 - fall * 30.0;
        float slant = 0.24;
        vec2 xz = aSeed.xy * 64.0 - 32.0 + uWind * slant * (28.0 - y);
        xz = mod(xz + 32.0, 64.0) - 32.0;
        vec3 dir = normalize(vec3(uWind.x * slant, -1.0, uWind.y * slant));
        float len = 0.65 + 0.95 * r1;
        vec3 head = vec3(xz.x, y, xz.y);
        vec3 tail = head - dir * len;
        float g = groundH(xz);
        float alive = step(g, tail.y) * step(r2, uRain);
        if (head.y < g) head = tail + dir * max(0.0, (tail.y - g) / -dir.y);
        vec4 a = viewMatrix * vec4(head, 1.0), b = viewMatrix * vec4(tail, 1.0);
        vec4 mv = mix(a, b, uv.y);
        vec3 side = normalize(cross(b.xyz - a.xyz, mv.xyz));
        float width = max(0.030, -mv.z * 0.00080);
        mv.xyz += side * (uv.x - 0.5) * width * alive;
        // 疏密：雨幕随风成片移动
        float clump = vnoise(xz * 0.13 - uWind * uTime * 0.9);
        float tw = pow(max(0.0, sin(uTime * (2.0 + 3.0 * r1) + r2 * 60.0)), 18.0);
        vGlint = tw;
        vA = alive * (0.42 + 0.68 * smoothstep(0.25, 0.75, clump)) * (0.68 + 0.42 * aSeed.w) * (0.85 + 0.3 * (uSun - 1.0));
        vA *= smoothstep(28.0, 23.0, y);
        gl_Position = projectionMatrix * mv;
      }`,
      fragmentShader: `
      uniform vec3 uGold, uPale; varying vec2 vUv; varying float vA; varying float vGlint;
      void main() {
        float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
        float along = pow(1.0 - vUv.y, 0.6) * smoothstep(0.0, 0.08, vUv.y);
        float a = vA * along * smoothstep(0.0, 0.6, across) * (0.80 + vGlint);
        vec3 c = mix(uGold, uPale, clamp((1.0 - smoothstep(0.05, 0.4, vUv.y)) * 0.7 + vGlint, 0.0, 1.0));
        if (a < 0.01) discard;
        gl_FragColor = vec4(c, min(a, 0.95));
      }`
    })
  )
  addMesh(createInstancedGeometry(unitPlane, 4200, { aSeed: streakSeeds }), streakMaterial, 40)

  // ═══ 2/3. 地面涟漪 + 水花柱（共用 240 组种子） ═════════════════════
  /** 原版 S：按时间周期在码头/楼面随机位置循环生成的落点 */
  const placeGlsl = `
    attribute vec3 aSeed;
    varying vec2 vUv; varying float vAge; varying float vSeed;
    vec3 place(out float age, out float on) {
      float period = 0.42 + 0.45 * aSeed.x;
      float c = uTime / period + aSeed.y;
      float cyc = floor(c); age = fract(c);
      vec2 h = hash22(vec2(cyc * 1.37 + aSeed.z * 311.0, aSeed.y * 173.0 + cyc * 0.71));
      float pick = hash12(vec2(cyc + aSeed.x * 97.0, aSeed.z * 53.0));
      vec2 p = pick < 0.74 ? vec2(mix(-29.6, 29.6, h.x), mix(10.3, 29.7, h.y))
                           : vec2(mix(-29.6, -12.3, h.x), mix(-13.6, 10.0, h.y));
      float g = groundH(p);
      on = step(abs(g - ${L.QUAY_Y.toFixed(2)}), 0.02) * step(hash12(vec2(aSeed.z * 71.0, 2.0)), uRain);
      return vec3(p.x, g + 0.03, p.y);
    }`
  /** 原版 D：圆环 + 内圈涟漪（由 vAge 归一化生命周期驱动） */
  const rippleFragmentShader = `
    varying vec2 vUv; varying float vAge; varying float vSeed;
    void main() {
      float r = length(vUv - 0.5) * 2.0;
      float ring = smoothstep(0.16, 0.0, abs(r - 0.82)) ;
      float inner = smoothstep(0.14, 0.0, abs(r - 0.45)) * step(vAge, 0.55);
      float a = (ring + inner * 0.6) * (1.0 - vAge);
      if (a < 0.02) discard;
      gl_FragColor = vec4(mix(vec3(0.96, 1.0, 0.98), vec3(0.20, 0.38, 0.42), step(0.90, r) * 0.6), a * 0.85);
    }`
  /** 原版 b：四颗水珠抛物线与中央水柱（vSeed 决定每滴水珠的初速） */
  const splashFragmentShader = `
    varying vec2 vUv; varying float vAge; varying float vSeed;
    void main() {
      vec2 p = vUv - vec2(0.5, 0.08);
      float a = 0.0;
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        float vx = (fi - 1.5) * 0.26 + sin(vSeed * 40.0 + fi * 7.0) * 0.08;
        float vy = 1.5 + sin(vSeed * 23.0 + fi * 3.0) * 0.4;
        vec2 q = vec2(vx * vAge * 1.5, vy * vAge - 1.9 * vAge * vAge);
        a += smoothstep(0.052, 0.022, length((p - q) * vec2(1.25, 0.62)));
      }
      a += smoothstep(0.05, 0.015, abs(p.x)) * step(0.0, p.y) * step(p.y, 0.35 * (1.0 - vAge * 3.0));
      a *= 1.0 - smoothstep(0.55, 1.0, vAge);
      if (a < 0.03) discard;
      gl_FragColor = vec4(1.0, 0.97, 0.86, min(a, 1.0) * 0.9);
    }`
  const rippleSeeds = randomSeeds(240, 3)
  /** 原版 v：透明、不写深度、双面、多边形偏移的着色器材质工厂 */
  const createOverlayMaterial = (vertexShader: string, fragmentShader: string): ShaderMaterial =>
    registry.track(
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        uniforms: withBaseUniforms(),
        vertexShader,
        fragmentShader
      })
    )
  /** 原版 _：周期落点着色器的公共声明（时间/雨量 + 噪声 + 终止高度） */
  const rippleHeader = `uniform float uTime, uRain; ${noise} ${groundGlsl}`

  // 地面涟漪（renderOrder 12）
  addMesh(
    createInstancedGeometry(unitPlane, 240, { aSeed: rippleSeeds }),
    createOverlayMaterial(
      `${rippleHeader} ${placeGlsl}
    void main() {
      float age, on; vec3 p = place(age, on);
      vUv = uv; vAge = age; vSeed = aSeed.z;
      float s = (0.12 + 0.48 * age) * on;
      p.x += (uv.x - 0.5) * s; p.z += (uv.y - 0.5) * s;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
      rippleFragmentShader
    ),
    12
  )

  // 水花柱（renderOrder 13，与涟漪共用同一批 aSeed 属性）
  addMesh(
    createInstancedGeometry(unitPlane, 240, { aSeed: rippleSeeds }),
    createOverlayMaterial(
      `${rippleHeader} ${placeGlsl}
    void main() {
      float age, on; vec3 p = place(age, on);
      vUv = uv; vAge = min(1.0, age * 1.8); vSeed = aSeed.z;
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      p += right * (uv.x - 0.5) * 0.36 * on; p.y += uv.y * 0.32 * on;
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
      splashFragmentShader
    ),
    13
  )

  // ═══ 4. 动态小水花（96 槽：滴水落点 / 海鸥掠水） ═══════════════════
  /** 每个槽位 4 个分量：xyz + 触发时间（初始 -999 表示从未触发） */
  const splashPosition = new InstancedBufferAttribute(new Float32Array(384).fill(-999), 4)
  /** 每个槽位 2 个分量：尺寸倍率 + 随机种子 */
  const splashInfo = new InstancedBufferAttribute(new Float32Array(192), 2)
  splashPosition.setUsage(DynamicDrawUsage)
  splashInfo.setUsage(DynamicDrawUsage)
  /** 原版 P：动态水花着色器公共声明 */
  const splashHeader = `
    uniform float uTime; attribute vec4 aPos; attribute vec2 aInfo;
    varying vec2 vUv; varying float vAge; varying float vSeed;`

  // 扩散圆环（renderOrder 14）
  addMesh(
    createInstancedGeometry(unitPlane, 96, { aPos: splashPosition, aInfo: splashInfo }),
    createOverlayMaterial(
      `${splashHeader}
    void main() {
      float age = clamp((uTime - aPos.w) / 0.7, 0.0, 1.0);
      vUv = uv; vAge = age; vSeed = aInfo.y;
      float s = (0.2 + 0.9 * age) * aInfo.x * step(age, 0.999) * step(-900.0, aPos.w);
      vec3 p = aPos.xyz + vec3((uv.x - 0.5) * s, 0.03, (uv.y - 0.5) * s);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
      rippleFragmentShader
    ),
    14
  )

  // 溅起的水柱/水珠（renderOrder 15，面向相机的竖直公告板）
  addMesh(
    createInstancedGeometry(unitPlane, 96, { aPos: splashPosition, aInfo: splashInfo }),
    createOverlayMaterial(
      `${splashHeader}
    void main() {
      float age = clamp((uTime - aPos.w) / 0.45, 0.0, 1.0);
      vUv = uv; vAge = age; vSeed = aInfo.y;
      float s = aInfo.x * step(age, 0.999) * step(-900.0, aPos.w);
      vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
      vec3 p = aPos.xyz + right * (uv.x - 0.5) * 0.62 * s + vec3(0.0, uv.y * 0.55 * s, 0.0);
      gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
    }`,
      splashFragmentShader
    ),
    15
  )

  // ── 水花槽位写入（原版 B / A / C） ───────────────────────────────
  let splashCursor = 0
  let splashTime = 0
  /**
   * 触发一次小水花（原版 C）。
   *
   * @param x 世界 x
   * @param y 世界 y
   * @param z 世界 z
   * @param scale 尺寸倍率
   */
  const splash = (x: number, y: number, z: number, scale = 1): void => {
    const index = splashCursor++ % 96
    splashPosition.setXYZW(index, x, y, z, splashTime)
    splashInfo.setXY(index, scale, rand())
    splashPosition.needsUpdate = true
    splashInfo.needsUpdate = true
  }

  // ═══ 5. 檐下/船体滴水（InstancedMesh 水滴，renderOrder 16） ════════
  /** 原版 U：水滴的珠光着色器（边缘深青、暖色透光、锐利高光） */
  const dropMaterial = registry.track(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `
      varying vec3 vN;
      void main() {
        vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
      fragmentShader: `
      varying vec3 vN;
      void main() {
        vec3 n = normalize(vN);
        float rim = 1.0 - abs(n.z);
        vec3 c = mix(vec3(0.62, 0.90, 0.93), vec3(0.07, 0.26, 0.34), smoothstep(0.38, 0.72, rim));
        float hl = smoothstep(0.90, 0.95, dot(n, normalize(vec3(-0.45, 0.6, 0.65))));
        float warm = smoothstep(0.82, 0.93, dot(n, normalize(vec3(0.4, -0.6, 0.6))));
        c = mix(c, vec3(1.0, 0.80, 0.42), warm);
        c = mix(c, vec3(1.3), hl);
        gl_FragColor = vec4(c, 0.93);
      }`
    })
  )
  /** 滴水状态数组（原版 z，首次更新时惰性初始化） */
  let dripStates: HarborDripState[] | null = null
  /** 水滴 InstancedMesh（原版 X） */
  let dripMesh: InstancedMesh | null = null
  /** 写实例矩阵的临时对象（原版 H） */
  const dripHelper = new Object3D()
  /** 滴水点世界坐标临时向量（原版 M） */
  const dripWorld = new Vector3()

  /**
   * 原版 N：滴水落点高度 —— 码头/左码头面取 QUAY_Y，其余随波面起伏。
   */
  const dripSurfaceY = (x: number, z: number, time: number): number =>
    z >= L.FRONT_QUAY.z0 || x <= L.LEFT_QUAY.x1 ? L.QUAY_Y : ctx.waveHeight(x, z, time)

  /** 原版 $：惰性初始化滴水状态与 InstancedMesh（每次挂载只执行一次） */
  const initDrips = (): void => {
    dripStates = ctx.drips.map((drip) => ({
      d: drip,
      next: 0.3 + rand() * drip.interval * 1.5,
      y: 0,
      vy: 0,
      x: 0,
      z: 0,
      falling: false
    }))
    const dropGeometry = registry.track(new SphereGeometry(0.075, 10, 8))
    const mesh = new InstancedMesh(dropGeometry, dropMaterial, Math.max(1, dripStates.length * 2))
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.frustumCulled = false
    mesh.renderOrder = 16
    mesh.layers.set(LAYER_NOREFLECT)
    mesh.userData.noMerge = true
    parent.add(mesh)
    dripMesh = mesh
  }

  /** 原版 tt：写入一个水滴实例的变换（位置 + 三轴缩放） */
  const setDropInstance = (
    index: number,
    x: number,
    y: number,
    z: number,
    horizontalScale: number,
    verticalScale: number
  ): void => {
    dripHelper.position.set(x, y, z)
    dripHelper.scale.set(horizontalScale, horizontalScale * verticalScale, horizontalScale)
    dripHelper.updateMatrix()
    dripMesh!.setMatrixAt(index, dripHelper.matrix)
  }

  /**
   * 原版 Y：每帧更新所有滴水 —— 挂珠随下一次坠落临近逐渐变大，
   * 到点后以重力 14 m/s² 坠落，落到码头/波面时触发 0.6 倍水花。
   *
   * @param time 累计时间（秒）
   * @param delta 本帧步长（秒）
   */
  const updateDrips = (time: number, delta: number): void => {
    if (!dripStates) initDrips()
    const states = dripStates!
    const mesh = dripMesh!
    states.forEach((state, index) => {
      state.d.object.updateWorldMatrix(true, false)
      dripWorld.copy(state.d.local).applyMatrix4(state.d.object.matrixWorld)
      const untilNext = state.next - time
      const swell = 0.45 + 0.55 * Math.min(1, Math.max(0, 1 - untilNext / 1.2))
      // 挂在滴水点上的预坠落水滴（逐渐变大）
      setDropInstance(index * 2, dripWorld.x, dripWorld.y - 0.05 * swell, dripWorld.z, swell, 1.15)
      if (untilNext <= 0 && !state.falling) {
        state.falling = true
        state.x = dripWorld.x
        state.y = dripWorld.y - 0.08
        state.z = dripWorld.z
        state.vy = 0
        state.next =
          time + state.d.interval * (0.6 + 0.8 * rand()) * (ctx.weather.rain < 0.6 ? 1.8 : 1)
      }
      if (state.falling) {
        state.vy += 14 * delta
        state.y -= state.vy * delta
        const surfaceY = dripSurfaceY(state.x, state.z, time)
        if (state.y <= surfaceY) {
          state.falling = false
          splash(state.x, surfaceY, state.z, 0.6)
        }
      }
      // 正在坠落的水滴（随速度拉长）或移到不可见处
      if (state.falling) {
        setDropInstance(
          index * 2 + 1,
          state.x,
          state.y,
          state.z,
          0.95,
          1 + Math.min(1.6, state.vy * 0.2)
        )
      } else {
        setDropInstance(index * 2 + 1, 0, -50, 0, 0, 1)
      }
    })
    mesh.instanceMatrix.needsUpdate = true
  }

  // ═══ 6. 积水/地面/空中闪光（110 个加法星芒，renderOrder 42） ══════
  /** 闪光点数量（原版 E） */
  const GLINT_COUNT = 110
  /** 每个闪光点 4 个分量：xyz + 闪烁相位种子 */
  const glintPositions = new Float32Array(GLINT_COUNT * 4)
  for (let i = 0; i < GLINT_COUNT; i++) {
    let x: number
    let y: number
    let z: number
    if (i < 36) {
      // 港池水面反光
      x = rand.range(-7, 29)
      z = rand.range(-28, 5)
      y = 0.14
    } else if (i < 58) {
      // 码头积水洼
      const puddle = L.PUDDLES[i % L.PUDDLES.length]
      x = puddle.x + rand.range(-0.7, 0.7) * puddle.rx
      z = puddle.z + rand.range(-0.7, 0.7) * puddle.rz
      y = L.QUAY_Y + 0.08
    } else if (i < 68) {
      // 系船柱顶
      const bollard = L.BOLLARDS[i % L.BOLLARDS.length]
      x = bollard.x + 0.15
      z = bollard.z + 0.2
      y = L.BOLLARD_TOP + 0.05
    } else if (i < 80) {
      // 地面/护轮坎边积水
      x = rand() < 0.5 ? rand.range(-11, 28) : -12.1
      z = x === -12.1 ? rand.range(-13, 9) : 10.1
      y = L.QUAY_Y + 0.27
    } else {
      // 空中飘浮的雨雾闪光
      x = rand.range(-24, 26)
      z = rand.range(-20, 26)
      y = rand.range(4.5, 13)
    }
    glintPositions.set([x, y, z, rand()], i * 4)
  }
  const glintMaterial = registry.track(
    new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcColorFactor,
      uniforms: withBaseUniforms({ uColor: colorUniform('#ffcf66') }),
      vertexShader: `
      uniform float uTime, uSun; attribute vec4 aPos;
      varying vec2 vUv; varying float vA;
      void main() {
        vUv = uv * 2.0 - 1.0;
        float w = aPos.w;
        float tw = pow(max(0.0, sin(uTime * (0.8 + w * 1.6) + w * 77.0)), 14.0);
        vA = tw * smoothstep(0.85, 1.05, uSun);
        vec4 mv = viewMatrix * vec4(aPos.xyz, 1.0);
        mv.xyz += normalize(-mv.xyz) * 0.35;
        float size = max(0.45, -mv.z * 0.0085) * (0.6 + 0.8 * w) * (0.5 + 0.5 * tw);
        mv.xy += position.xy * size * step(0.01, vA);
        gl_Position = projectionMatrix * mv;
      }`,
      fragmentShader: `
      uniform vec3 uColor; varying vec2 vUv; varying float vA;
      void main() {
        vec2 p = abs(vUv);
        float core = pow(max(0.0, 1.0 - length(vUv) * 2.6), 2.0);
        float rays = max(0.0, 1.0 - p.x * 13.0) * pow(max(0.0, 1.0 - p.y), 2.0) + max(0.0, 1.0 - p.y * 13.0) * pow(max(0.0, 1.0 - p.x), 2.0);
        float halo = pow(max(0.0, 1.0 - length(vUv)), 3.0) * 0.35;
        vec3 c = uColor * (rays + halo) + vec3(1.0) * core;
        gl_FragColor = vec4(min(c * vA, 1.0), 1.0);
      }`
    })
  )
  addMesh(
    createInstancedGeometry(unitPlane, GLINT_COUNT, {
      aPos: new InstancedBufferAttribute(glintPositions, 4)
    }),
    glintMaterial,
    42
  )

  return {
    splash,
    update(time: number, delta: number): void {
      // 原版 A = G：记录当前时间戳，供新触发的水花计算生命周期
      splashTime = time
      if (ctx.drips.length) updateDrips(time, delta)
    }
  }
}
