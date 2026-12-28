<script setup lang="ts">
/**
 * LogisticsParkBaseLayer — 物流园区基础背景图层（线稿底图 + 带高度的多边形白模）
 *
 * 设计概念：把卢浮宫参考的柔和日光场景，变成一座“印在浅色总图上的建筑体块模型”。
 * - 底图：一张程序化绘制的场地总图贴图，沿用图二的浅色线稿地图语言——暖灰纸面、
 *   细灰描边、虚线车道、斜向轨道/地铁走廊、淡绿公园与浅青水体；道路标注低对比、不抢主体。
 * - 建筑：所有楼体均为带高度的白模多边形（ExtrudeGeometry 挤出），只有体量与明暗，
 *   不做窗格/招牌等立面细节；核心建筑（仓库与临路办公楼）用偏亮白瓷色，周边配景略偏暖灰，
 *   再用统一的细灰棱线勾边，形成建筑模型/纸上总图的统一气质。
 *
 * 场地布局（虚拟总图坐标 1000×700，换算为 380m×266m 的世界平面，原点居中）：
 * - 四里河路（沿主路方向，带 S1 高架轨道的绿化走廊）从画布左上斜向右下；
 * - 朝阳路与四里河路平行，位于场地下侧；清源路自四里河路向西南穿过场地东侧；
 * - 核心：两座国力物流仓库长轴垂直于四里河路（正面朝向主路），中间留出园区主通道；
 *   仓库前方、贴近主路的第 1 排为 4 栋错落高度的办公楼；
 * - 配景：西侧两栋长条低仓与绿带、主路北侧 3 栋小体量建筑、东侧 7 栋厂房、
 *   西南带状公园与池塘、东侧大水塘与公园、东北角绿地；周边建筑只做低矮配景，突出核心。
 *
 * 参考图：用户提供的三张参考图（国力图卫星总览、浅色总图、国力图局部卫星），
 * 以及 D:\DSH_workspace_default\arenaofbias-louvre-scene\index.html 的日光/雾气氛围。
 * 所有内容都是程序化绘制，不依赖外部图片资源。
 *
 * 资源归属：底图贴图、底图平面、白模与棱线几何、以及本组件创建的材质均在卸载时
 * 由本组件自行 dispose；场景灯光/地面/相机由页面与其他场景组件管理。
 */
import { onMounted, onUnmounted } from 'vue'
import { useTres } from '@tresjs/core'
import {
  CanvasTexture,
  EdgesGeometry,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  Shape,
  ShapeUtils,
  SRGBColorSpace,
  Vector2,
  type BufferGeometry,
  type WebGLRenderer
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// ═══════════════════════════════════════════════════════════════════════
// 一、场地几何：虚拟总图坐标（1000×700，x 右 / y 下）→ 世界坐标（x 右 / z 朝画面下方）
// ═══════════════════════════════════════════════════════════════════════

/** 二维点（虚拟总图坐标或局部 (b,a) 坐标，均为设计单位） */
type Vec2 = readonly [number, number]

/** 虚拟总图宽 / 高（设计单位；画布按此比例映射到世界平面） */
const DESIGN_WIDTH = 1000
const DESIGN_HEIGHT = 700
/** 世界比例：1 设计单位 = 0.38m → 底图实际覆盖 380m × 266m */
const PLAN_SCALE = 0.38
/** 底图平面在世界中的宽 / 深（米） */
const PLAN_WORLD_WIDTH = DESIGN_WIDTH * PLAN_SCALE
const PLAN_WORLD_DEPTH = DESIGN_HEIGHT * PLAN_SCALE
/** 底图平面离基础地面的高度（米；与地面同色，边缘无缝融入大地面，轻微抬高避免 z-fighting） */
const MAP_Y = 0.06
/** 底图贴图分辨率（像素；约为设计单位的 2.4 倍，保证斜视时道路标注与细线清晰） */
const TEXTURE_WIDTH = 2400
const TEXTURE_HEIGHT = 1680

/** 核心场地原点（虚拟总图坐标） */
const SITE_ORIGIN: Vec2 = [480, 420]
/** 沿四里河路方向（向画面右下，+30°） */
const ROAD_U: Vec2 = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]
/** 垂直主路、指向四里河路一侧（向画面右上） */
const ROAD_N: Vec2 = [Math.sin(Math.PI / 6), -Math.cos(Math.PI / 6)]

/**
 * 局部场地坐标 → 虚拟总图坐标。
 * 局部坐标 (b, a)：b 沿四里河路方向（右下为正），a 垂直主路指向四里河路（右上为正）。
 */
function sitePoint(b: number, a: number): [number, number] {
  return [
    SITE_ORIGIN[0] + ROAD_U[0] * b + ROAD_N[0] * a,
    SITE_ORIGIN[1] + ROAD_U[1] * b + ROAD_N[1] * a
  ]
}

/** 虚拟总图坐标 → 世界地面坐标 [x, z]（总图中心对应世界原点） */
function designToWorld(dx: number, dy: number): [number, number] {
  return [(dx - DESIGN_WIDTH / 2) * PLAN_SCALE, (dy - DESIGN_HEIGHT / 2) * PLAN_SCALE]
}

/** 局部场地坐标 → 世界地面坐标 [x, z] */
function localToWorld(b: number, a: number): [number, number] {
  const [dx, dy] = sitePoint(b, a)
  return designToWorld(dx, dy)
}

/** 局部坐标系里以 (b,a) 为中心的轴对齐矩形（沿主路方向为 b 边、垂直主路方向为 a 边） */
function rectLocal(b: number, a: number, halfB: number, halfA: number): Vec2[] {
  return [
    [b - halfB, a - halfA],
    [b + halfB, a - halfA],
    [b + halfB, a + halfA],
    [b - halfB, a + halfA]
  ]
}

// ═══════════════════════════════════════════════════════════════════════
// 二、底图绘制工具（全部在虚拟总图坐标里绘制，由 Canvas 缩放统一放大）
// ═══════════════════════════════════════════════════════════════════════

/** 底图配色：与提亮后的浅冷灰绿地面、清透天光协调的浅色系（去掉原卡其土黄底色） */
const MAP_COLORS = {
  /** 纸面底色：与物流园区大地面完全同色，底图矩形边缘融入周围地面，不见接缝 */
  paper: '#c6cec8',
  /** 地块底色（略亮于纸面的街区） */
  block: '#cdd5cf',
  /** 主路/支路路面、道路边线、车道虚线 */
  road: '#e3e9e4',
  roadEdge: '#8d9b95',
  laneMark: '#aab8b2',
  /** 停车场/办公楼前场铺装 */
  plaza: '#dae1db',
  /** 园区内部通道 */
  lane: '#dde4de',
  /** 绿地：主绿、亮绿、树点 */
  green: '#a4cba8',
  greenLight: '#c0ddba',
  tree: 'rgba(92, 141, 108, 0.46)',
  /** 水体：浅青、内圈亮水、岸线 */
  water: '#a3d2dc',
  waterLight: '#c8e7ec',
  waterEdge: '#82b7c2',
  /** 文字与标注 */
  label: '#5c6a64',
  shieldFill: '#f5f8f5',
  shieldEdge: '#9ba8a2',
  s1Fill: '#dd976a',
  s1Text: '#ffffff'
} as const

/** 路名中文字体栈（Windows Electron 下为微软雅黑，其余平台回退系统黑体） */
const LABEL_FONT = '"Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif'

/** 带种子的确定性伪随机数（用于绿地树点，每次挂载布局一致） */
function createRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 普通多边形填充 */
function fillPolygon(ctx: CanvasRenderingContext2D, points: readonly Vec2[], fill: string): void {
  if (!points.length) return
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

/** 直线描边（两端点） */
function strokeSegment(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  stroke: string,
  width: number
): void {
  ctx.beginPath()
  ctx.moveTo(ax, ay)
  ctx.lineTo(bx, by)
  ctx.strokeStyle = stroke
  ctx.lineWidth = width
  ctx.lineCap = 'butt'
  ctx.lineJoin = 'round'
  ctx.stroke()
}

/**
 * 闭合 Catmull-Rom 样条采样（把少量控制点变成柔和有机轮廓）。
 *
 * @param points 控制点（虚拟总图坐标）
 * @param samplesPerSegment 每段采样数（越大边缘越圆滑）
 * @returns 采样后的多边形顶点
 */
function closedSpline(points: readonly Vec2[], samplesPerSegment = 14): Vec2[] {
  const out: Vec2[] = []
  const count = points.length
  for (let i = 0; i < count; i++) {
    const p0 = points[(i - 1 + count) % count]
    const p1 = points[i]
    const p2 = points[(i + 1) % count]
    const p3 = points[(i + 2) % count]
    for (let j = 0; j < samplesPerSegment; j++) {
      const t = j / samplesPerSegment
      const t2 = t * t
      const t3 = t2 * t
      const x =
        0.5 *
        (2 * p1[0] +
          (-p0[0] + p2[0]) * t +
          (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
          (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3)
      const y =
        0.5 *
        (2 * p1[1] +
          (-p0[1] + p2[1]) * t +
          (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
          (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      out.push([x, y])
    }
  }
  return out
}

/** 绘制一块有机轮廓绿地/草地（控制点 → 平滑闭合填充） */
function fillBlob(ctx: CanvasRenderingContext2D, controls: readonly Vec2[], fill: string): void {
  fillPolygon(ctx, closedSpline(controls), fill)
}

/**
 * 画一条直路：深一档的细边线 + 路面 + 白色虚线中线。
 *
 * @param ctx 2D 上下文（已缩放到虚拟总图坐标）
 * @param start 道路中心线起点（超出画布亦可）
 * @param end 道路中心线终点
 * @param halfWidth 道路半宽（设计单位）
 * @param dashed 是否画虚线中线
 */
function drawRoadSegment(
  ctx: CanvasRenderingContext2D,
  start: Vec2,
  end: Vec2,
  halfWidth: number,
  dashed = true
): void {
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const length = Math.hypot(dx, dy)
  if (length < 1e-3) return
  const ux = dx / length
  const uy = dy / length

  // 路缘（宽一档）→ 路面
  strokeSegment(ctx, start[0], start[1], end[0], end[1], MAP_COLORS.roadEdge, halfWidth * 2 + 2.8)
  strokeSegment(ctx, start[0], start[1], end[0], end[1], MAP_COLORS.road, halfWidth * 2)

  // 中心虚线
  if (dashed) {
    const dash = 10.5
    const gap = 8.5
    for (let t = 0; t < length; t += dash + gap) {
      const t1 = Math.min(length, t + dash)
      strokeSegment(
        ctx,
        start[0] + ux * t,
        start[1] + uy * t,
        start[0] + ux * t1,
        start[1] + uy * t1,
        MAP_COLORS.laneMark,
        0.9
      )
    }
  }
}

/** 圆角矩形路径（药丸标/高速编号盾牌用） */
function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.lineTo(x + width - r, y)
  ctx.arcTo(x + width, y, x + width, y + r, r)
  ctx.lineTo(x + width, y + height - r)
  ctx.arcTo(x + width, y + height, x + width - r, y + height, r)
  ctx.lineTo(x + r, y + height)
  ctx.arcTo(x, y + height, x, y + height - r, r)
  ctx.lineTo(x, y + r)
  ctx.arcTo(x, y, x + r, y, r)
  ctx.closePath()
}

/**
 * 沿道路方向绘制带字距的中文/英文标注。
 *
 * @param ctx 2D 上下文
 * @param text 文本
 * @param x 文本中心 x（虚拟总图坐标）
 * @param y 文本中心 y
 * @param angleRad 基线旋转角（画布顺时针为正）
 * @param fontSize 字号（设计单位）
 * @param tracking 字距（设计单位）
 */
function drawRotatedLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  angleRad: number,
  fontSize: number,
  tracking: number
): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angleRad)
  ctx.font = `600 ${fontSize}px ${LABEL_FONT}`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = MAP_COLORS.label
  ctx.globalAlpha = 0.72
  const chars = [...text]
  const widths = chars.map((ch) => ctx.measureText(ch).width)
  const total = widths.reduce((sum, w) => sum + w, 0) + tracking * Math.max(0, chars.length - 1)
  let cursor = -total / 2
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], cursor, 0.4)
    cursor += widths[i] + tracking
  }
  ctx.restore()
}

/** 在中心 (x,y) 画一枚小药丸标签（S1线用） */
function drawS1Badge(ctx: CanvasRenderingContext2D, x: number, y: number, angleRad: number): void {
  const width = 56
  const height = 22
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angleRad)
  roundedRectPath(ctx, -width / 2, -height / 2, width, height, height / 2)
  ctx.fillStyle = MAP_COLORS.s1Fill
  ctx.fill()
  ctx.font = `700 12.5px ${LABEL_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = MAP_COLORS.s1Text
  ctx.fillText('S1线', 0, 0.8)
  ctx.restore()
}

/** 在指定中心画一枚水平的高速编号盾牌（AHS） */
function drawRoadShield(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  width: number,
  height: number
): void {
  roundedRectPath(ctx, x - width / 2, y - height / 2, width, height, height * 0.36)
  ctx.fillStyle = MAP_COLORS.shieldFill
  ctx.fill()
  ctx.strokeStyle = MAP_COLORS.shieldEdge
  ctx.lineWidth = 1.1
  ctx.stroke()
  ctx.font = `700 12px ${LABEL_FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = MAP_COLORS.label
  ctx.fillText(text, x, y + 0.8)
}

/**
 * 画一个自然的池塘（带轻微不规则轮廓、岸线与内圈亮水）。
 *
 * @param ctx 2D 上下文
 * @param cx 中心 x（虚拟总图坐标）
 * @param cy 中心 y
 * @param rx 半长轴（设计单位）
 * @param ry 半短轴
 * @param angleRad 长轴旋转角
 */
function drawPond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angleRad: number
): void {
  /** 生成带谐波扰动的池塘轮廓 */
  function outline(scaleX: number, scaleY: number): Vec2[] {
    const pts: Vec2[] = []
    const cosA = Math.cos(angleRad)
    const sinA = Math.sin(angleRad)
    for (let i = 0; i < 48; i++) {
      const theta = (i / 48) * Math.PI * 2
      const r = 1.0 + 0.13 * Math.sin(3 * theta + 0.7) + 0.07 * Math.cos(5 * theta + 0.2)
      const x = Math.cos(theta) * rx * scaleX * r
      const y = Math.sin(theta) * ry * scaleY * r
      pts.push([cx + x * cosA - y * sinA, cy + x * sinA + y * cosA])
    }
    return pts
  }
  // 岸线 + 水面
  const outer = outline(1, 1)
  fillPolygon(ctx, outer, MAP_COLORS.waterEdge)
  const inner = outer.map(([x, y]) => [cx + (x - cx) * 0.975, cy + (y - cy) * 0.955] as Vec2)
  fillPolygon(ctx, inner, MAP_COLORS.water)
  // 内圈亮水（偏左上/中部，留出岸带）
  const highlight = outline(0.58, 0.5).map(
    ([x, y]) => [cx + (x - cx) * 1.0 - rx * 0.1, cy + (y - cy) * 1.0 + ry * 0.03] as Vec2
  )
  fillPolygon(ctx, highlight, MAP_COLORS.waterLight)
}

/** 在一处绿地里撒下确定性的小树点（不绘制树影，只作为总图上的景观符号） */
function drawTrees(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  count: number,
  seed: number
): void {
  const rand = createRandom(seed)
  ctx.fillStyle = MAP_COLORS.tree
  for (let i = 0; i < count; i++) {
    const angle = rand() * Math.PI * 2
    const dist = Math.sqrt(rand()) * radius
    const x = cx + Math.cos(angle) * dist
    const y = cy + Math.sin(angle) * dist * 0.75
    const r = 2 + rand() * 1.6
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

/**
 * 绘制整张基础底图（道路、绿地、水体、铺装与标注）。
 *
 * 所有坐标均为虚拟总图坐标；调用前 ctx 已按贴图分辨率缩放。
 * 注意：建筑本体不画在底图上，由下方 3D 白模覆盖出高度与阴影。
 */
function drawBaseMap(ctx: CanvasRenderingContext2D): void {
  // ── 0. 纸面：与大地面同色，保证底图边缘彻底融入环境 ──
  ctx.fillStyle = MAP_COLORS.paper
  ctx.fillRect(0, 0, DESIGN_WIDTH, DESIGN_HEIGHT)

  // ── 1. 街区底色（核心地块 / 东侧工业地块 / 西侧地块，略亮于纸面） ──
  const blocks: readonly [number, number, number, number][] = [
    [-132, 128, -150, 150],
    [140, 332, -138, 128],
    [-372, -148, -128, 126]
  ]
  for (const [b0, b1, a0, a1] of blocks) {
    // 由局部四角转换到总图坐标
    const corners: Vec2[] = [
      sitePoint(b0, a0),
      sitePoint(b1, a0),
      sitePoint(b1, a1),
      sitePoint(b0, a1)
    ]
    fillPolygon(ctx, corners, MAP_COLORS.block)
  }

  // ── 2. 绿地：西南带状公园、仓库后侧绿带、西侧绿带、东北大公园、东侧公园 ──
  // 西南带状公园（朝阳路外侧）
  fillBlob(
    ctx,
    [
      sitePoint(-470, -182),
      sitePoint(-300, -180),
      sitePoint(-160, -178),
      sitePoint(-20, -180),
      sitePoint(120, -181),
      sitePoint(260, -178),
      sitePoint(250, -212),
      sitePoint(160, -226),
      sitePoint(20, -236),
      sitePoint(-130, -250),
      sitePoint(-300, -252),
      sitePoint(-450, -238)
    ],
    MAP_COLORS.green
  )
  fillBlob(
    ctx,
    [
      sitePoint(-330, -196),
      sitePoint(-220, -196),
      sitePoint(-120, -195),
      sitePoint(-30, -194),
      sitePoint(-40, -214),
      sitePoint(-150, -224),
      sitePoint(-270, -222),
      sitePoint(-360, -212)
    ],
    MAP_COLORS.greenLight
  )
  // 仓库后侧绿带（仓库与朝阳路之间）
  fillBlob(
    ctx,
    [
      sitePoint(-126, -100),
      sitePoint(-40, -102),
      sitePoint(40, -102),
      sitePoint(126, -100),
      sitePoint(124, -134),
      sitePoint(60, -142),
      sitePoint(-20, -144),
      sitePoint(-96, -138),
      sitePoint(-128, -132)
    ],
    '#aacfae'
  )
  // 西侧长条绿带（低仓东北侧）
  fillBlob(
    ctx,
    [
      sitePoint(-362, 40),
      sitePoint(-270, 38),
      sitePoint(-176, 36),
      sitePoint(-160, 44),
      sitePoint(-162, 76),
      sitePoint(-260, 82),
      sitePoint(-354, 82),
      sitePoint(-372, 66)
    ],
    '#afd2b1'
  )
  // 东北侧大公园（主路与 S1 轨道外侧）
  fillBlob(
    ctx,
    [
      sitePoint(238, 206),
      sitePoint(336, 203),
      sitePoint(430, 216),
      sitePoint(520, 252),
      sitePoint(560, 318),
      sitePoint(540, 392),
      sitePoint(462, 404),
      sitePoint(392, 372),
      sitePoint(318, 336),
      sitePoint(252, 286)
    ],
    MAP_COLORS.green
  )
  fillBlob(
    ctx,
    [
      sitePoint(300, 238),
      sitePoint(380, 238),
      sitePoint(450, 270),
      sitePoint(498, 318),
      sitePoint(468, 344),
      sitePoint(392, 318),
      sitePoint(318, 292)
    ],
    MAP_COLORS.greenLight
  )
  // 东侧水塘公园
  fillBlob(
    ctx,
    [
      sitePoint(342, 72),
      sitePoint(392, 58),
      sitePoint(460, 64),
      sitePoint(520, 44),
      sitePoint(566, 92),
      sitePoint(558, 158),
      sitePoint(500, 186),
      sitePoint(430, 170),
      sitePoint(368, 176),
      sitePoint(340, 130)
    ],
    MAP_COLORS.green
  )
  fillBlob(
    ctx,
    [
      sitePoint(356, 80),
      sitePoint(410, 68),
      sitePoint(456, 82),
      sitePoint(420, 126),
      sitePoint(366, 124)
    ],
    MAP_COLORS.greenLight
  )

  // ── 3. 铺装：办公楼前场/临路广场（在道路之前画，让道路压在铺装之上） ──
  const plaza = [sitePoint(-150, 92), sitePoint(126, 92), sitePoint(126, 153), sitePoint(-150, 153)]
  fillPolygon(ctx, plaza, MAP_COLORS.plaza)

  // ── 4. 道路：四里河路（含 S1 绿化走廊+轨道）、朝阳路、清源路 ──
  const mainCenter = sitePoint(0, 165)
  const chaoyangCenter = sitePoint(0, -165)
  const far = 900
  // 四里河路两侧的 S1 轨道绿化缓冲带
  const railCenter = sitePoint(0, 165 + 21)
  strokeSegment(
    ctx,
    railCenter[0] - ROAD_U[0] * far,
    railCenter[1] - ROAD_U[1] * far,
    railCenter[0] + ROAD_U[0] * far,
    railCenter[1] + ROAD_U[1] * far,
    '#bcd9b9',
    11
  )
  drawRoadSegment(
    ctx,
    [mainCenter[0] - ROAD_U[0] * far, mainCenter[1] - ROAD_U[1] * far],
    [mainCenter[0] + ROAD_U[0] * far, mainCenter[1] + ROAD_U[1] * far],
    12
  )
  drawRoadSegment(
    ctx,
    [chaoyangCenter[0] - ROAD_U[0] * far, chaoyangCenter[1] - ROAD_U[1] * far],
    [chaoyangCenter[0] + ROAD_U[0] * far, chaoyangCenter[1] + ROAD_U[1] * far],
    8
  )
  // 清源路：自四里河路路口向西南方向（-n）穿过场地东侧，连接朝阳路并延出画面
  const qingyuanStart = sitePoint(124, 165)
  const qx = -ROAD_N[0]
  const qy = -ROAD_N[1]
  drawRoadSegment(
    ctx,
    [qingyuanStart[0] - qx * 70, qingyuanStart[1] - qy * 70],
    [qingyuanStart[0] + qx * 540, qingyuanStart[1] + qy * 540],
    6
  )
  // S1 轨道双线 + 轨枕（细线，呼应图二的铁路/轨道线稿）
  for (const offset of [18.2, 23.8]) {
    const c = sitePoint(0, 165 + offset)
    strokeSegment(
      ctx,
      c[0] - ROAD_U[0] * far,
      c[1] - ROAD_U[1] * far,
      c[0] + ROAD_U[0] * far,
      c[1] + ROAD_U[1] * far,
      '#7f958f',
      0.75
    )
  }
  for (let t = -far; t < far; t += 6.2) {
    const c = sitePoint(t, 186)
    strokeSegment(
      ctx,
      c[0] - ROAD_N[0] * 4.4,
      c[1] - ROAD_N[1] * 4.4,
      c[0] + ROAD_N[0] * 4.4,
      c[1] + ROAD_N[1] * 4.4,
      '#8ba19b',
      0.55
    )
  }

  // ── 5. 园区内部通道：入口主通道（b=0，沿 n）+ 仓库前横向通道（a=88，沿 u） ──
  const spineStart = sitePoint(0, -160)
  const spineEnd = sitePoint(0, 165)
  strokeSegment(ctx, spineStart[0], spineStart[1], spineEnd[0], spineEnd[1], MAP_COLORS.lane, 8)
  const frontLaneStart = sitePoint(-150, 88)
  const frontLaneEnd = sitePoint(142, 88)
  strokeSegment(
    ctx,
    frontLaneStart[0],
    frontLaneStart[1],
    frontLaneEnd[0],
    frontLaneEnd[1],
    MAP_COLORS.lane,
    8
  )

  // ── 6. 水体：西南公园小塘、东侧大水塘、东北公园小塘 ──
  const swPond = sitePoint(-190, -214)
  drawPond(ctx, swPond[0], swPond[1], 56, 25, Math.PI / 6)
  const eastPond = sitePoint(424, -36)
  drawPond(ctx, eastPond[0], eastPond[1], 78, 39, Math.PI / 6)
  const nePond = sitePoint(388, 292)
  drawPond(ctx, nePond[0], nePond[1], 38, 19, (78 * Math.PI) / 180)

  // ── 7. 树点：公园与绿带里的小树（低对比，点到为止） ──
  const treeZones: readonly [number, number, number, number, number][] = [
    [-260, -212, 44, 10, 1],
    [-80, -212, 42, 9, 2],
    [60, -214, 30, 6, 3],
    [330, -210, 30, 5, 4],
    [420, -95, 40, 9, 5],
    [-270, 58, 30, 8, 6],
    [80, -120, 40, 8, 7],
    [-20, -121, 36, 7, 8],
    [370, 110, 24, 5, 9],
    [470, 300, 44, 10, 10]
  ]
  for (const [b, a, radius, count, seed] of treeZones) {
    const [cx, cy] = sitePoint(b, a)
    drawTrees(ctx, cx, cy, radius, count, seed)
  }

  // ── 8. 道路标注（沿道路方向，低对比灰；字号按 3D 透视可读性放大） ──
  const mainLabelPositions: readonly number[] = [-330, 255]
  for (const t of mainLabelPositions) {
    const [x, y] = sitePoint(t, 165 + 3.5)
    drawRotatedLabel(ctx, '四里河路', x, y, Math.PI / 6, 18, 4)
  }
  for (const t of [-300, 80]) {
    const [x, y] = sitePoint(t, -165 + 1.5)
    drawRotatedLabel(ctx, '朝阳路', x, y, Math.PI / 6, 18, 4)
  }
  {
    // 清源路：文字沿轨道垂直方向（由左下向右上），与道路走向一致
    const start = sitePoint(124, 165)
    const t = 210
    const labelX = start[0] + -ROAD_N[0] * t
    const labelY = start[1] + -ROAD_N[1] * t
    // 文字向右上倾斜：沿道路反方向（n）的角度为 -60°
    drawRotatedLabel(ctx, '清源路', labelX, labelY, -Math.PI / 3, 18, 4)
  }
  // 高速编号盾牌（左上角四里河路旁）
  {
    const [x, y] = sitePoint(-482, 165)
    drawRoadShield(ctx, x, y, 'AHS', 52, 21)
  }
  // S1 线药丸标（四里河路 S1 轨道上）
  {
    const [x, y] = sitePoint(72, 165 + 21)
    drawS1Badge(ctx, x, y, Math.PI / 6)
  }
}

/**
 * 创建场地总图 CanvasTexture（一次性绘制；由组件卸载时释放）。
 *
 * @returns 2400×1680、sRGB、带 mipmap 与各向异性过滤的底图贴图
 */
function createBaseMapTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = TEXTURE_WIDTH
  canvas.height = TEXTURE_HEIGHT
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.save()
    ctx.scale(TEXTURE_WIDTH / DESIGN_WIDTH, TEXTURE_HEIGHT / DESIGN_HEIGHT)
    ctx.lineJoin = 'round'
    drawBaseMap(ctx)
    ctx.restore()
  }
  const texture = new CanvasTexture(canvas)
  texture.name = 'logistics-park-base-map'
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

// ═══════════════════════════════════════════════════════════════════════
// 三、白模建筑数据（局部场地坐标，单位：设计单位；高度：米）
// ═══════════════════════════════════════════════════════════════════════

/** 屋顶设备核（办公楼的楼梯间/机房，给天际线一点变化） */
interface RooftopBlock {
  /** 局部中心 b / a 与半宽/半深（设计单位） */
  b: number
  a: number
  halfB: number
  halfA: number
  /** 屋顶之上的高度（米） */
  height: number
}

/** 一栋白模建筑 */
interface BuildingSpec {
  /** 建筑名称（调试/场景树辨识） */
  id: string
  /** core：国力物流核心（白瓷白，亮）；context：周边配景（略暖灰，低矮） */
  tier: 'core' | 'context'
  /** 局部多边形轮廓（b 沿主路方向，a 指向主路；单位：设计单位） */
  footprint: readonly Vec2[]
  /** 主体高度（米） */
  height: number
  /** 仓库跃出的屋面板（出挑/厚度，米；不设则平屋顶） */
  roofCap?: { overhang: number; thickness: number }
  /** 屋顶设备核（可选） */
  rooftop?: readonly RooftopBlock[]
}

/**
 * 建筑清单（全部白模体块；位置与朝向对应总图布局）：
 * - 两座国力物流仓库（核心主体）
 * - 临主路的 4 栋办公楼（核心前排）
 * - 西侧 2 栋长条低仓、主路北侧 3 栋小楼、东侧 7 栋厂房（周边配景）
 */
const BUILDINGS: readonly BuildingSpec[] = [
  // ── 国力物流：两座仓库（长轴垂直于四里河路，正面朝向主路） ──
  {
    id: 'guoli-warehouse-a',
    tier: 'core',
    footprint: rectLocal(-54, -2, 30, 68),
    height: 12.5,
    roofCap: { overhang: 1.0, thickness: 0.4 }
  },
  {
    id: 'guoli-warehouse-b',
    tier: 'core',
    footprint: rectLocal(58, -4, 33, 76),
    height: 14.0,
    roofCap: { overhang: 1.0, thickness: 0.45 }
  },
  // ── 国力物流：仓库前方、贴近四里河路的 4 栋办公楼（高度错落） ──
  {
    id: 'guoli-office-west',
    tier: 'core',
    footprint: rectLocal(-106, 123, 18, 18),
    height: 20.0
  },
  {
    id: 'guoli-office-tower',
    tier: 'core',
    footprint: rectLocal(-57, 124, 16, 15),
    height: 29.0,
    rooftop: [{ b: -57, a: 124, halfB: 5, halfA: 4, height: 2.4 }]
  },
  {
    id: 'guoli-office-east',
    tier: 'core',
    footprint: rectLocal(49, 124, 18, 17),
    height: 25.0,
    rooftop: [{ b: 53, a: 125, halfB: 4.5, halfA: 3.5, height: 1.8 }]
  },
  {
    id: 'guoli-office-gateway',
    tier: 'core',
    footprint: rectLocal(97, 120, 14, 17),
    height: 17.0
  },
  // ── 西侧配景：两栋长条低仓（与总图西侧厂房呼应） ──
  {
    id: 'context-west-shed-a',
    tier: 'context',
    footprint: rectLocal(-252, 8, 78, 14),
    height: 7.5,
    roofCap: { overhang: 0.6, thickness: 0.28 }
  },
  {
    id: 'context-west-shed-b',
    tier: 'context',
    footprint: rectLocal(-256, -33, 74, 12),
    height: 6.5,
    roofCap: { overhang: 0.6, thickness: 0.28 }
  },
  // ── 主路北侧（S1 轨道外侧）3 栋小体量配景 ──
  { id: 'context-north-a', tier: 'context', footprint: rectLocal(-206, 222, 22, 15), height: 10.0 },
  { id: 'context-north-b', tier: 'context', footprint: rectLocal(-152, 230, 18, 17), height: 15.0 },
  { id: 'context-north-c', tier: 'context', footprint: rectLocal(-100, 226, 24, 13), height: 8.5 },
  // ── 东侧配景：7 栋低层厂房/仓储，松散网格排布 ──
  { id: 'context-east-a', tier: 'context', footprint: rectLocal(174, 28, 18, 30), height: 10.0 },
  { id: 'context-east-b', tier: 'context', footprint: rectLocal(224, 30, 26, 36), height: 14.0 },
  { id: 'context-east-c', tier: 'context', footprint: rectLocal(174, -54, 18, 24), height: 8.0 },
  { id: 'context-east-d', tier: 'context', footprint: rectLocal(226, -50, 24, 26), height: 11.0 },
  { id: 'context-east-e', tier: 'context', footprint: rectLocal(282, -6, 22, 44), height: 12.5 },
  { id: 'context-east-f', tier: 'context', footprint: rectLocal(180, -106, 28, 18), height: 7.5 },
  { id: 'context-east-g', tier: 'context', footprint: rectLocal(254, -100, 24, 22), height: 9.5 }
]

// ═══════════════════════════════════════════════════════════════════════
// 四、白模几何：多边形挤出 → 世界坐标合并（少量 draw call）＋细灰棱线
// ═══════════════════════════════════════════════════════════════════════

/**
 * 把一栋楼的局部轮廓挤出成竖直棱柱（世界坐标，底面位于 baseY）。
 *
 * 做法：局部 (b,a) → 世界 (x,z) → 形状坐标 (x,-z)；绕 X 轴 -90° 旋转把挤出方向变为 +Y。
 *
 * @param footprint 局部多边形（设计单位）
 * @param baseY 底面世界高度（米）
 * @param height 挤出高度（米）
 * @returns 已就位的 ExtrudeGeometry
 */
function createPrismGeometry(
  footprint: readonly Vec2[],
  baseY: number,
  height: number
): ExtrudeGeometry {
  const shapePoints: Vector2[] = footprint.map(([b, a]) => {
    const [x, z] = localToWorld(b, a)
    return new Vector2(x, -z)
  })
  // ExtrudeGeometry 需要逆时针轮廓才能得到朝外的侧面/顶面法线
  if (ShapeUtils.isClockWise(shapePoints)) shapePoints.reverse()
  const shape = new Shape(shapePoints)
  const geometry = new ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    steps: 1,
    curveSegments: 1
  })
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, baseY, 0)
  return geometry
}

/**
 * 把轮廓沿包围盒各方向外扩（仅用于矩形屋面板的出挑）。
 *
 * @param footprint 局部多边形（设计单位）
 * @param overhangMeters 出挑宽度（米）
 * @returns 外扩后的局部矩形
 */
function expandFootprint(footprint: readonly Vec2[], overhangMeters: number): Vec2[] {
  const pad = overhangMeters / PLAN_SCALE
  const bs = footprint.map((p) => p[0])
  const as = footprint.map((p) => p[1])
  const minB = Math.min(...bs)
  const maxB = Math.max(...bs)
  const minA = Math.min(...as)
  const maxA = Math.max(...as)
  return rectLocal(
    (minB + maxB) / 2,
    (minA + maxA) / 2,
    (maxB - minB) / 2 + pad,
    (maxA - minA) / 2 + pad
  )
}

/**
 * 合并同一材质的多块几何，并在合并后释放分块几何。
 *
 * @param parts 待合并几何列表
 * @param name 合并结果的场景名（用于错误信息）
 * @returns 合并后的 BufferGeometry
 */
function mergeParts(parts: readonly BufferGeometry[], name: string): BufferGeometry {
  const merged = mergeGeometries(parts as BufferGeometry[], false)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error(`[logistics-park] 无法合并白模几何: ${name}`)
  merged.computeBoundingSphere()
  return merged
}

/** 一组白模与棱线的构建结果及释放方法 */
interface BaseLayerHandle {
  /** 挂到场景的根组（底图平面 + 白模 + 棱线） */
  root: Group
  /** 释放本组件创建的全部几何、材质与贴图（幂等） */
  dispose: () => void
}

/**
 * 组装基础背景图层：
 * 1. 场地总图平面（CanvasTexture，sRGB；receiveShadow）
 * 2. 白模几何：核心体块（墙/屋面两种白）、周边配景（暖灰白）各自合并
 * 3. 统一细灰棱线（EdgesGeometry 合并为一条 LineSegments）
 *
 * @returns 根组与 dispose（不释放场景共享的灯光/地面）
 */
function buildBaseLayer(): BaseLayerHandle {
  const texture = createBaseMapTexture()

  // ── 材质（每类一份共享材质） ──
  const mapMaterial = new MeshStandardMaterial({
    map: texture,
    roughness: 1,
    metalness: 0,
    // 与下方大地面有 6cm 高差，再加一点深度偏移，斜视/拉远都稳定不闪
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  })
  /** 核心体块墙面：明亮暖白，在日光下更干净通透，同时保留白模层次 */
  const coreWallMaterial = new MeshStandardMaterial({
    color: '#f1f2ed',
    roughness: 0.92,
    metalness: 0
  })
  /** 核心屋面/出挑屋面板：比墙面再亮半档，帮助读出屋顶轮廓 */
  const coreRoofMaterial = new MeshStandardMaterial({
    color: '#fbfbf8',
    roughness: 0.95,
    metalness: 0
  })
  /** 周边配景：略灰一档的冷白，让核心仓库与办公楼保持在第一层级 */
  const contextMaterial = new MeshStandardMaterial({
    color: '#dfe4de',
    roughness: 0.95,
    metalness: 0
  })
  /** 白模细棱线：浅灰、半透明，像建筑模型/总图的勾线 */
  const edgeMaterial = new LineBasicMaterial({
    color: '#7f8b86',
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  })

  // ── 几何：按层级/材质分桶 ──
  const coreWallParts: BufferGeometry[] = []
  const coreRoofParts: BufferGeometry[] = []
  const contextParts: BufferGeometry[] = []

  for (const spec of BUILDINGS) {
    const isCore = spec.tier === 'core'
    const target = isCore ? coreWallParts : contextParts
    // 主体
    target.push(createPrismGeometry(spec.footprint, MAP_Y, spec.height))
    // 屋面出挑板（核心仓库 + 低仓）
    if (spec.roofCap) {
      const capFootprint = expandFootprint(spec.footprint, spec.roofCap.overhang)
      const cap = createPrismGeometry(capFootprint, MAP_Y + spec.height, spec.roofCap.thickness)
      if (isCore) coreRoofParts.push(cap)
      else contextParts.push(cap)
    }
    // 屋顶设备核（办公楼的楼梯间/机房）
    if (spec.rooftop) {
      for (const top of spec.rooftop) {
        const footprint = rectLocal(top.b, top.a, top.halfB, top.halfA)
        target.push(createPrismGeometry(footprint, MAP_Y + spec.height, top.height))
      }
    }
  }

  const coreWallGeometry = mergeParts(coreWallParts, 'core-walls')
  const coreRoofGeometry = mergeParts(coreRoofParts, 'core-roofs')
  const contextGeometry = mergeParts(contextParts, 'context')

  // ── 棱线：由合并后的白模提取锐边（阈值 18°），合并为单条 LineSegments ──
  const edgeSources: readonly BufferGeometry[] = [
    coreWallGeometry,
    coreRoofGeometry,
    contextGeometry
  ]
  const edgeParts = edgeSources.map((geo) => new EdgesGeometry(geo, 18))
  const edgeGeometry = mergeParts(edgeParts, 'massing-edges')

  // ── 底图平面：PlaneGeometry 旋转 -90° 平铺，贴图正上方对应场景 -Z 方向 ──
  const mapGeometry = new PlaneGeometry(PLAN_WORLD_WIDTH, PLAN_WORLD_DEPTH)
  mapGeometry.rotateX(-Math.PI / 2)

  const root = new Group()
  root.name = 'logistics-park-base-layer'

  const mapMesh = new Mesh(mapGeometry, mapMaterial)
  mapMesh.name = 'logistics-park-base-map'
  mapMesh.position.y = MAP_Y
  mapMesh.receiveShadow = true
  root.add(mapMesh)

  const addMassingMesh = (
    geometry: BufferGeometry,
    material: MeshStandardMaterial,
    name: string
  ): void => {
    const mesh = new Mesh(geometry, material)
    mesh.name = name
    mesh.castShadow = true
    mesh.receiveShadow = true
    root.add(mesh)
  }
  addMassingMesh(coreWallGeometry, coreWallMaterial, 'logistics-park-core-walls')
  addMassingMesh(coreRoofGeometry, coreRoofMaterial, 'logistics-park-core-roofs')
  addMassingMesh(contextGeometry, contextMaterial, 'logistics-park-context-massing')

  const edges = new LineSegments(edgeGeometry, edgeMaterial)
  edges.name = 'logistics-park-massing-edges'
  root.add(edges)

  let disposed = false
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    root.clear()
    for (const geometry of [
      mapGeometry,
      coreWallGeometry,
      coreRoofGeometry,
      contextGeometry,
      edgeGeometry
    ]) {
      geometry.dispose()
    }
    for (const material of [
      mapMaterial,
      coreWallMaterial,
      coreRoofMaterial,
      contextMaterial,
      edgeMaterial
    ]) {
      material.dispose()
    }
    texture.dispose()
  }

  return { root, dispose }
}

// ═══════════════════════════════════════════════════════════════════════
// 五、挂载：创建图层、刷新静态阴影、卸载时释放
// ═══════════════════════════════════════════════════════════════════════

const layer = buildBaseLayer()
const { renderer } = useTres()

onMounted(() => {
  // 场景阴影为静态更新（autoUpdate=false）；本图层挂载后刷新一次，让白模的投影立即生效
  const threeRenderer = renderer as unknown as WebGLRenderer
  if (!threeRenderer.shadowMap.autoUpdate) threeRenderer.shadowMap.needsUpdate = true
})

onUnmounted(() => {
  layer.dispose()
})
</script>

<!--
  LogisticsParkBaseLayer — 物流园区基础背景图层

  Props：无
  Emits：无

  单个组件内同时完成：
  - 图二风格的线稿总图底图（道路/轨道/绿地/水体/铺装/树点/路名）
  - 国力物流两座仓库与临路办公楼、以及周边配景的带高度白模多边形（加细灰棱线）
  底图是一张 380m×266m 的贴图平面（与大地面同底色，边缘无缝），白模覆盖在其上。
-->
<template>
  <primitive :object="layer.root" />
</template>
