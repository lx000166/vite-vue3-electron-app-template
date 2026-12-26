/**
 * 港景原版灯塔 — landscape 后半段 jg 中灯塔区块（原版 1584–1824 行）的完整移植
 *
 * 在岸边堤角陈设之后、外海远堤之前构建，挂在 landscape 根组下的独立灯塔组：
 * - 八角塔基、白/朱红五段锥形条纹塔身、拱门与黄铜铭牌（CanvasTexture，明朝体竖排「汐見港灯台」）
 * - 六扇带十字窗棂的圆形舷窗、环形平台、18 根栏杆立柱/横杆与斜撑、三处海鸥停栖点与两处檐口滴水点
 * - 灯室基座、十根铜窗棂、半透明雨珠玻璃、青/暖双色灯芯、四道黄铜箍与透镜、朱红穹顶与八条经肋、顶饰
 * - 两枚 NormalBlending 光晕、自定义加法混合 ShaderMaterial 双光束、`ctx.weather.lighthouse` 驱动的开灯/旋转/闪烁
 *
 * 该区块不消耗 jg 的随机数。通过 kit 创建的图元由 ctx.geo 释放，CanvasTexture 由 ctx.geo 持有；
 * 直接 new 的穹顶/铭牌/光束几何、光束 ShaderMaterial 与两枚 glow 的 SpriteMaterial 通过 ownership 登记释放。
 */
import type { Group, Material } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborShoreOwnership } from './shoreDetails'

/** 明朝/衬线字体串（原版 geo.FONT_SERIF，逐字保留；用于塔身铭牌竖排文字） */
const FONT_SERIF = '"Yu Mincho", "MS Mincho", "SimSun", serif'

/**
 * 构建原版灯塔并挂到 landscape 根组（原版 jg 1584–1824 行）
 *
 * 所有位置均为灯塔组局部坐标：组本身位于 `ctx.L.LIGHTHOUSE` 的底座中心。
 *
 * @param ctx 运行时构建上下文（几何工具、材质库、配色、共享 uniforms、FX、世界状态与更新注册）
 * @param root landscape 根组
 * @param ownership 自建几何/材质登记接口
 * @param ironMaterial 岸线段已取得的铁色材质（原版 `P = h(r.iron, .6)`），供栏杆/光束灯室复用
 */
export function buildHarborLighthouse(
  ctx: HarborBuildContext,
  root: Group,
  ownership: HarborShoreOwnership,
  ironMaterial: Material
): void {
  const kit = ctx.geo
  const materials = ctx.mats
  const palette = ctx.PAL
  const THREE = ctx.THREE

  /** 原版 h：带高光/自发光强度的共享 toon 材质 */
  const tint = (
    color: string,
    gloss = 0.15,
    emissive = 0
  ): ReturnType<HarborBuildContext['paint']> => materials.paint(color, { gloss, emissive })

  // ── 灯塔组、基础配色与八角塔基 ────────────────────
  const lighthouse = ctx.L.LIGHTHOUSE
  const tower = kit.group(root, lighthouse.x, lighthouse.y, lighthouse.z)
  /** 暖白塔漆（带轻微自发光，保持雨天仍明亮） */
  const whitePaint = tint('#f7f6ee', 0.4, 0.05)
  /** 朱红塔漆（条纹、灯室基座、穹顶共用） */
  const redPaint = tint('#d9493f', 0.45, 0.04)
  /** 灰白石材/门套色 */
  const stonePaint = tint('#c5ccc7', 0.25)

  // 底部两级八边形基座：外圈深灰座 + 内圈灰白台阶
  kit.cyl(tower, 1.36, 1.46, 0.22, tint('#aab3b0', 0.25), 0, 0.11, 0, 8)
  kit.cyl(tower, 1.16, 1.24, 0.24, stonePaint, 0, 0.34, 0, 8)

  // ── 五段白/红相间的锥形塔身（原版 M/N/$/tt/Y/E/k） ──
  /** 塔身起始高度（塔基顶上方） */
  const shaftBaseY = 0.46
  /** 塔身总高（至栏杆平台下方） */
  const shaftHeight = 3.7
  /** 塔身底部半径 */
  const shaftBottomRadius = 0.98
  /** 塔身顶部半径 */
  const shaftTopRadius = 0.7
  /**
   * 塔身线性收分半径（原版 Y）
   *
   * @param height 相对灯塔组底座的 y 高度
   * @returns 该高度处的塔身半径
   */
  const radiusAt = (height: number): number =>
    shaftBottomRadius + (shaftTopRadius - shaftBottomRadius) * ((height - shaftBaseY) / shaftHeight)
  /** 五段条纹各自高度（白、红、白、红、白） */
  const stripeHeights = [0.95, 0.66, 0.74, 0.66, 0.69]
  let stripeCursor = shaftBaseY
  stripeHeights.forEach((height, index) => {
    kit.cyl(
      tower,
      radiusAt(stripeCursor + height),
      radiusAt(stripeCursor),
      height,
      index % 2 ? redPaint : whitePaint,
      0,
      stripeCursor + height / 2,
      0,
      28
    )
    stripeCursor += height
  })

  // ── 拱形大门、门楣与踏步（朝 +z） ────────────────
  const doorGroup = kit.group(tower, 0, shaftBaseY, radiusAt(shaftBaseY + 0.4) - 0.05)
  kit.rbox(doorGroup, 0.62, 0.9, 0.14, 0.03, stonePaint, 0, 0.45, 0)
  kit.box(doorGroup, 0.46, 0.8, 0.05, tint('#7d4038', 0.4), 0, 0.41, 0.07)
  kit.box(doorGroup, 0.015, 0.78, 0.02, tint('#5a2c28'), 0, 0.41, 0.1)
  kit.sphere(doorGroup, 0.025, tint(palette.brass, 0.9, 0.15), 0.07, 0.42, 0.11, 8)
  kit.box(doorGroup, 0.74, 0.07, 0.24, tint('#8b9693', 0.3), 0, 0.94, 0.04)
  kit.box(doorGroup, 0.7, 0.1, 0.3, stonePaint, 0, -0.07, 0.17)

  // ── 门侧黄铜铭牌：96×192 CanvasTexture 竖排「汐見港灯台」 ──
  {
    const plaqueTexture = kit.canvasTexture(96, 192, (draw, width, height) => {
      draw.fillStyle = '#c9a45a'
      draw.fillRect(0, 0, width, height)
      draw.strokeStyle = '#6b4f22'
      draw.lineWidth = 6
      draw.strokeRect(5, 5, width - 10, height - 10)
      draw.fillStyle = '#3c2c12'
      draw.textAlign = 'center'
      draw.font = `bold 30px ${FONT_SERIF}`
      ;[...'汐見港灯台'].forEach((character, index) =>
        draw.fillText(character, width / 2, 42 + index * 32)
      )
    })
    const plaqueAngle = 0.55
    const plaqueRadius = radiusAt(shaftBaseY + 0.7) + 0.02
    // 原版 new PlaneGeometry(0.19, 0.38)：直接创建的几何需登记，贴图/材质分别由 kit 与材质库释放
    const plaqueGeometry = ownership.ownGeometry(new THREE.PlaneGeometry(0.19, 0.38))
    const plaque = kit.mesh(
      tower,
      plaqueGeometry,
      materials.textured(plaqueTexture, { emissive: 0.2 }),
      Math.sin(plaqueAngle) * plaqueRadius,
      shaftBaseY + 0.68,
      Math.cos(plaqueAngle) * plaqueRadius
    )
    plaque.rotation.y = plaqueAngle
  }

  // ── 六扇圆形舷窗（原版 F，按指定角度与高度贴在锥形塔身上） ──
  /**
   * 添加一扇舷窗（原版 F）
   *
   * @param angle 绕塔身 y 轴的安装角（弧度，从 +z 起算）
   * @param height 舷窗中心 y 高度
   */
  function addPorthole(angle: number, height: number): void {
    const radius = radiusAt(height)
    const port = kit.group(tower, Math.sin(angle) * radius, height, Math.cos(angle) * radius, angle)
    kit.torus(port, 0.15, 0.038, tint(palette.iron, 0.5), 0, 0, 0.012, 8, 20)
    kit.cyl(port, 0.14, 0.14, 0.03, tint('#3f7f8c', 1, 0.25), 0, 0, 0, 18).rotation.x = Math.PI / 2
    kit.box(port, 0.28, 0.02, 0.02, tint(palette.iron), 0, 0, 0.025)
    kit.box(port, 0.02, 0.28, 0.02, tint(palette.iron), 0, 0, 0.025)
  }

  // 原版六个舷窗参数与顺序：正前两扇、右侧一扇、右后上、左侧、背面
  addPorthole(0, 2.35)
  addPorthole(Math.PI / 2, 1.55)
  addPorthole(Math.PI / 2, 3.35)
  addPorthole(0.7, 3.75)
  addPorthole(-Math.PI / 2, 2.6)
  addPorthole(Math.PI, 2)

  // ── 塔身顶部环形平台、栏杆、斜撑、停栖点与滴水点 ──
  /** 塔身顶面高度（原版 O = M + N） */
  const shaftTopY = shaftBaseY + shaftHeight
  kit.cyl(
    tower,
    shaftTopRadius + 0.1,
    shaftTopRadius - 0.02,
    0.14,
    tint('#dfe3dc', 0.3),
    0,
    shaftTopY - 0.07,
    0,
    24
  )
  kit.cyl(tower, 1.08, 1, 0.14, ironMaterial, 0, shaftTopY + 0.07, 0, 28)
  /** 栏杆底圈高度（原版 W = O + .14） */
  const railBaseY = shaftTopY + 0.14
  /** 栏杆半径（原版 j = 1） */
  const railRadius = 1
  for (let post = 0; post < 18; post++) {
    const angle = (post / 18) * Math.PI * 2
    kit.bar(
      tower,
      [Math.sin(angle) * railRadius, railBaseY, Math.cos(angle) * railRadius],
      [Math.sin(angle) * railRadius, railBaseY + 0.46, Math.cos(angle) * railRadius],
      0.021,
      ironMaterial,
      5
    )
    // 每三根立柱附一根由平台外侧斜撑到立柱脚部的支杆
    if (post % 3 === 0) {
      kit.bar(
        tower,
        [Math.sin(angle) * 0.7, shaftTopY - 0.34, Math.cos(angle) * 0.7],
        [Math.sin(angle) * railRadius, shaftTopY + 0.02, Math.cos(angle) * railRadius],
        0.026,
        ironMaterial,
        5
      )
    }
  }
  // 扶手顶圈与中圈
  for (const [height, tube] of [
    [railBaseY + 0.46, 0.03],
    [railBaseY + 0.25, 0.018]
  ]) {
    kit.torus(tower, railRadius, tube, ironMaterial, 0, height, 0, 6, 48).rotation.x = Math.PI / 2
  }
  // 栏杆三处海鸥停栖点（原版角度 0.6 / 2.2 / -0.9）
  for (const angle of [0.6, 2.2, -0.9]) {
    ctx.addPerch(
      tower,
      Math.sin(angle) * railRadius,
      railBaseY + 0.49,
      Math.cos(angle) * railRadius,
      'rail'
    )
  }
  // 平台外沿两处滴水点（间隔 2.6s / 3.7s）
  ctx.addDrip(tower, Math.sin(0.9) * 1.07, shaftTopY, Math.cos(0.9) * 1.07, 2.6)
  ctx.addDrip(tower, Math.sin(-0.4) * 1.07, shaftTopY, Math.cos(-0.4) * 1.07, 3.7)

  // ── 灯室：基座、十根铜棂、雨珠玻璃罩 ──────────────
  /** 灯室基座高度（原版 nt = W） */
  const lanternBaseY = railBaseY
  /** 灯室玻璃/窗棂高度（原版 lt = .74） */
  const lanternHeight = 0.74
  kit.cyl(tower, 0.57, 0.6, 0.12, redPaint, 0, lanternBaseY + 0.06, 0, 20)
  for (let mullion = 0; mullion < 10; mullion++) {
    const angle = (mullion / 10) * Math.PI * 2 + 0.15
    kit.bar(
      tower,
      [Math.sin(angle) * 0.53, lanternBaseY + 0.1, Math.cos(angle) * 0.53],
      [Math.sin(angle) * 0.53, lanternBaseY + lanternHeight, Math.cos(angle) * 0.53],
      0.022,
      ironMaterial,
      5
    )
  }
  const glassHeight = lanternHeight - 0.1
  const glassMesh = kit.cyl(
    tower,
    0.52,
    0.52,
    glassHeight,
    materials.glass({ opacity: 0.2 }),
    0,
    lanternBaseY + 0.1 + glassHeight / 2,
    0,
    20,
    true
  )
  glassMesh.layers.set(ctx.LAYER_NOREFLECT)
  glassMesh.userData.noMerge = true

  // ── 灯芯与黄铜箍：青蓝待机色 → 暖黄开灯色的可动画材质 ──
  /** 待机时灯芯颜色（青蓝） */
  const coreTeal = new THREE.Color('#9fd3cc')
  /** 开灯后灯芯颜色（暖黄） */
  const coreWarm = new THREE.Color('#fff2b8')
  /** 共享材质库中的 unlit MeshBasicMaterial；颜色由 onUpdate 原地 lerp，不换材质 */
  const coreMaterial = materials.unlit(coreTeal.getHex())
  const core = kit.cyl(tower, 0.22, 0.22, 0.34, coreMaterial, 0, lanternBaseY + 0.42, 0, 12)
  core.userData.noMerge = true
  for (let ring = 0; ring < 4; ring++) {
    kit.torus(
      tower,
      0.228,
      0.014,
      tint(palette.brass, 0.9, 0.25),
      0,
      lanternBaseY + 0.29 + ring * 0.09,
      0,
      5,
      20
    ).rotation.x = Math.PI / 2
  }
  kit.cyl(tower, 0.12, 0.2, 0.16, tint(palette.brass, 0.8, 0.15), 0, lanternBaseY + 0.18, 0, 12)

  // ── 朱红穹顶、八条经肋与黄铜/铁艺顶饰 ────────────
  /** 灯室顶面高度（原版 xt = nt + lt） */
  const roofBaseY = lanternBaseY + lanternHeight
  kit.cyl(tower, 0.68, 0.64, 0.09, redPaint, 0, roofBaseY + 0.045, 0, 24)
  // 原版 new SphereGeometry(.62,24,10,0,2π,0,π/2) 上半球：直接创建，登记后压扁为穹顶
  const domeGeometry = ownership.ownGeometry(
    new THREE.SphereGeometry(0.62, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2)
  )
  const dome = kit.mesh(tower, domeGeometry, redPaint, 0, roofBaseY + 0.09, 0)
  dome.scale.y = 0.72
  for (let rib = 0; rib < 8; rib++) {
    const ridge = kit.torus(
      tower,
      0.62,
      0.014,
      tint('#b83c36', 0.5),
      0,
      roofBaseY + 0.09,
      0,
      4,
      12,
      Math.PI / 2
    )
    ridge.rotation.y = (rib / 8) * Math.PI * 2
    ridge.scale.y = 0.72
  }
  kit.cyl(tower, 0.08, 0.13, 0.16, ironMaterial, 0, roofBaseY + 0.6, 0, 10)
  kit.sphere(tower, 0.09, tint(palette.brass, 1, 0.3), 0, roofBaseY + 0.74, 0, 10)
  kit.cyl(tower, 0.013, 0.018, 0.6, tint(palette.iron, 0.7), 0, roofBaseY + 1.1, 0, 6)
  kit.sphere(tower, 0.03, tint(palette.brass, 1, 0.3), 0, roofBaseY + 1.4, 0, 8)

  // ── 两枚初始隐藏的光晕：改为 NormalBlending（原版 Jn）─
  /** 灯芯中心高度（原版 st = nt + .42） */
  const glowY = lanternBaseY + 0.42
  /** 外层琥珀色大光晕（scale 3.6、初始 opacity 0，开灯时随旋转闪烁） */
  const outerGlow = ctx.fx.glow(tower, 0, glowY, 0, '#ffc94a', 3.6, 0)
  outerGlow.material.blending = THREE.NormalBlending
  outerGlow.material.needsUpdate = true
  ownership.ownMaterial(outerGlow.material)
  /** 内层暖白色小光晕（scale 1.5、初始 opacity 0，开灯时稳定提亮） */
  const innerGlow = ctx.fx.glow(tower, 0, glowY, 0, '#fff0b0', 1.5, 0)
  innerGlow.material.blending = THREE.NormalBlending
  innerGlow.material.needsUpdate = true
  ownership.ownMaterial(innerGlow.material)

  // ── 自定义加法混合光束：横向旋转的锥壳，uK 由开灯强度驱动 ──
  /** 光束强度 uniform（同时被 onUpdate 与 ShaderMaterial.uniforms.uK 引用） */
  const beamStrength = { value: 0 }
  const beamMaterial = ownership.ownMaterial(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneFactor,
      uniforms: { uK: beamStrength, uTime: ctx.U.uTime },
      vertexShader: `
      varying float vT; varying vec3 vW; varying vec3 vN;
      void main() {
        vT = uv.y;
        vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
        vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
      fragmentShader: `
      uniform float uK; varying float vT; varying vec3 vW; varying vec3 vN;
      void main() {
        float edge = pow(abs(dot(normalize(cameraPosition - vW), normalize(vN))), 1.5);
        float a = uK * 0.62 * edge * pow(vT, 1.2);
        gl_FragColor = vec4(vec3(1.0, 0.86, 0.5) * a, 1.0);
      }`
    })
  )
  /** 悬挂双光束的动态父组（绕 y 轴匀速旋转） */
  const beamGroup = kit.group(tower, 0, glowY, 0)
  beamGroup.userData.dynamic = true
  for (const side of [-1, 1]) {
    // 每侧独立新建圆锥壳几何：半径 .14→1.1、高 9、20 边、开口；先下移半长再水平转 ±90°
    const beamGeometry = ownership.ownGeometry(
      new THREE.CylinderGeometry(0.14, 1.1, 9, 20, 1, true)
    )
    beamGeometry.translate(0, -4.5, 0)
    beamGeometry.rotateZ((side * Math.PI) / 2)
    const beam = new THREE.Mesh(beamGeometry, beamMaterial)
    beam.layers.set(ctx.LAYER_NOREFLECT)
    beam.renderOrder = 22
    beam.userData.noMerge = true
    beamGroup.add(beam)
  }

  // 初始全部隐藏（原版 It.visible = ft.visible = Tt.visible = false）
  beamGroup.visible = outerGlow.visible = innerGlow.visible = false

  // ── 开灯动画：天气事件强度 → 可见性、灯芯 lerp、uK、旋转与闪烁 ──
  ctx.onUpdate((time) => {
    const level = ctx.weather.lighthouse
    const active = level > 0.001
    beamGroup.visible = outerGlow.visible = innerGlow.visible = active
    coreMaterial.color.copy(coreTeal).lerp(coreWarm, level)
    beamStrength.value = level
    if (!active) return
    beamGroup.rotation.y = time * 1.35
    const flicker = Math.pow(Math.abs(Math.sin(beamGroup.rotation.y - 0.55)), 6)
    outerGlow.material.opacity = level * (0.55 + 0.3 * flicker)
    outerGlow.scale.setScalar(3.2 + 1.4 * flicker)
    innerGlow.material.opacity = level * 0.95
  })
}
