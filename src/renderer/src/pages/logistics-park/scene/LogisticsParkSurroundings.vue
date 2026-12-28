<script setup lang="ts">
/**
 * LogisticsParkSurroundings — 物流园区周边环境（半径 800m 的简化纹理与配景模型）
 *
 * 设计目标：把“国力物流”园区放进一片有城市边缘感的轻量场景里，同时不抢核心主体：
 * - 地表：一张 2560² 的程序化 CanvasTexture 映射到 1600m×1600m 的环形平面（园区核心所在的
 *   380m×266m 矩形留空，由 LogisticsParkBaseLayer 的精细总图覆盖）；绘制拼布农田、绿地公园、
 *   池塘、外围道路（四里河路/朝阳路/清源路延伸 + 北向乡道 + 南侧横路 + 合肥绕城高速弧线）、
 *   配景地块与道路标注。
 * - 模型：43 栋低细节体块（西侧产业园、东侧产业园、东北科创/办公组团、西北村庄、西南小村、
 *   以及 5 栋 600m 外的远景厂房）+ 3 个储罐；无窗格/无棱线，只保留“墙身 + 彩色屋面板”，
 *   按材质合并为少量 Mesh，作为核心白模的陪衬。
 * - 渐隐：按到园区中心（世界原点）的水平距离做径向淡化——
 *   580m 起叠加浅雾色，600m 起透明度平滑下降，800m 完全融入天空色；3D 配景材质通过
 *   onBeforeCompile 注入同一条径向雾化曲线（560→800m 染向 #d8e8ee），与现有 FogExp2 叠加。
 *
 * 与参考图的关系：地貌布局（农田/池塘/工业组团/绕城高速）参照卫星总览与图二的线稿地图语言，
 * 具体位置按三渲二场景做了压缩与美化，不是 1:1 测绘。
 *
 * 资源归属：本组件创建的贴图、环形底图几何、合并体块几何、材质在卸载时全部 dispose；
 * 场景灯光/雾/大地面/精细园区总图由页面与其他组件管理，不在此释放。
 */
import { onMounted, onUnmounted } from 'vue'
import { useTres } from '@tresjs/core'
import {
  BufferAttribute,
  CanvasTexture,
  Color,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Path,
  Shape,
  ShapeGeometry,
  ShapeUtils,
  SRGBColorSpace,
  Vector2,
  type BufferGeometry,
  type WebGLRenderer
} from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// ═══════════════════════════════════════════════════════════════════════
// 一、常量与径向渐隐参数（世界单位：米；中心为园区原点）
// ═══════════════════════════════════════════════════════════════════════

/** 周边地表半径（米）：800m 内绘制简化纹理与配景模型，外缘完全淡出 */
const CONTEXT_RADIUS = 800
/** 周边贴图边长（像素）：1.6 px/m，兼顾线条清晰度与显存 */
const CONTEXT_TEXTURE_SIZE = 2560
/** 每米像素数（用于把世界米换算成画布像素） */
const PIXELS_PER_METER = CONTEXT_TEXTURE_SIZE / (CONTEXT_RADIUS * 2)
/** 周边环形地表高度（米）：位于大地面（y=0）之上、精细总图（y=0.06）之下，不与总图重叠 */
const CONTEXT_Y = 0.045
/** 精细总图矩形范围（米，与 LogisticsParkBaseLayer 的 PLAN_WORLD_WIDTH/DEPTH 对应），环面在此留空 */
const CORE_PLAN_HALF_X = 190
const CORE_PLAN_HALF_Z = 133

/** 天空/雾色（与 LogisticsParkEnvironment 的 SKY_COLOR 一致；用于径向雾染色与贴图染雾） */
const SKY_COLOR = '#d8e8ee'
/** 径向渐隐：贴图透明淡出区间 600→800m；雾色开始渗入 580m；贴图最大雾量 */
const FADE_START = 600
const HAZE_START = 580
const TEXTURE_HAZE_MAX = 0.72
/** 3D 配景的径向雾化区间与强度（材质 shader 内使用） */
const MODEL_HAZE_START = 560
const MODEL_HAZE_END = 800
const MODEL_HAZE_MAX = 0.9

/** 周边底图与配景配色：与核心总图/地面同属浅冷灰绿 + 淡绿 + 浅青体系 */
const COLORS = {
  paper: '#c6cec8',
  parcel: '#cfd6d0',
  road: '#e3e9e4',
  roadEdge: '#8d9b95',
  laneMark: '#aab8b2',
  green: '#a4cba8',
  greenLight: '#c0ddba',
  tree: 'rgba(92, 141, 108, 0.46)',
  water: '#a3d2dc',
  waterLight: '#c8e7ec',
  waterEdge: '#82b7c2',
  label: '#5c6a64',
  expresswayGreen: '#b8d7b6',
  expresswayDash: '#7f908a',
  wallLight: '#e9ece7',
  wallCool: '#d9e1e2',
  roofSlate: '#a3b8c4',
  roofSilver: '#cfd8db',
  roofWarm: '#d9d2c2'
} as const

/** 农田拼布色板（低饱和浅绿/米白，避免土黄感） */
const FIELD_TONES = [
  '#c0d6bb',
  '#cedec6',
  '#d7e2d0',
  '#b7d1b6',
  '#c8d8c3',
  '#dbe3d2',
  '#c3d8bf',
  '#e1dfd2'
] as const

/** 与精细总图一致的世界道路方向：u 沿四里河路（向画面右下），n 垂直主路指向东北 */
const ROAD_U: readonly [number, number] = [Math.cos(Math.PI / 6), Math.sin(Math.PI / 6)]
const ROAD_N: readonly [number, number] = [Math.sin(Math.PI / 6), -Math.cos(Math.PI / 6)]
/** 四里河路 / S1 走廊（世界坐标中心线与尺寸，单位米；与精细总图的相连） */
const MAIN_ROAD_CENTER: readonly [number, number] = [23.75, -27.69]
const CHAOYANG_ROAD_CENTER: readonly [number, number] = [-38.95, 80.91]
const QINGYUAN_ROAD_CENTER: readonly [number, number] = [64.56, -4.14]

/** 二维点 */
type P2 = readonly [number, number]

// ═══════════════════════════════════════════════════════════════════════
// 二、底图绘制工具（全部以世界米为单位绘制，由 Canvas 变换统一缩放）
// ═══════════════════════════════════════════════════════════════════════

/** 局部场地坐标 (B,A) → 世界坐标 [x,z]（B 沿主路方向、A 指向东北；用于旋转 30° 的工业/科创组团） */
function localWorld(B: number, A: number): [number, number] {
  return [ROAD_U[0] * B + ROAD_N[0] * A, ROAD_U[1] * B + ROAD_N[1] * A]
}

/** 带种子的确定性伪随机数（周边田野/树点每次挂载布局一致） */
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

/** 多边形填充（世界坐标） */
function fillPolygon(ctx: CanvasRenderingContext2D, points: readonly P2[], fill: string): void {
  if (!points.length) return
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
  ctx.closePath()
  ctx.fillStyle = fill
  ctx.fill()
}

/** 折线描边 */
function strokePolyline(
  ctx: CanvasRenderingContext2D,
  points: readonly P2[],
  stroke: string,
  width: number,
  lineCap: CanvasLineCap = 'round'
): void {
  if (!points.length) return
  ctx.beginPath()
  ctx.moveTo(points[0][0], points[0][1])
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
  ctx.strokeStyle = stroke
  ctx.lineWidth = width
  ctx.lineJoin = 'round'
  ctx.lineCap = lineCap
  ctx.stroke()
}

/** 直线段描边 */
function strokeSegment(
  ctx: CanvasRenderingContext2D,
  a: P2,
  b: P2,
  stroke: string,
  width: number,
  lineCap: CanvasLineCap = 'round'
): void {
  strokePolyline(ctx, [a, b], stroke, width, lineCap)
}

/** Catmull-Rom 闭合样条采样（把少量控制点变成柔和有机轮廓） */
function closedSpline(points: readonly P2[], samplesPerSegment = 12): P2[] {
  const out: P2[] = []
  const n = points.length
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n]
    const p1 = points[i]
    const p2 = points[(i + 1) % n]
    const p3 = points[(i + 2) % n]
    for (let j = 0; j < samplesPerSegment; j++) {
      const t = j / samplesPerSegment
      const t2 = t * t
      const t3 = t2 * t
      out.push([
        0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      ])
    }
  }
  return out
}

/** Catmull-Rom 开放样条采样（用于绕城高速曲线） */
function openSpline(points: readonly P2[], samplesPerSegment = 16): P2[] {
  const out: P2[] = []
  const n = points.length
  for (let i = 0; i < n - 1; i++) {
    const p0 = points[Math.max(0, i - 1)]
    const p1 = points[i]
    const p2 = points[i + 1]
    const p3 = points[Math.min(n - 1, i + 2)]
    for (let j = 0; j < samplesPerSegment; j++) {
      const t = j / samplesPerSegment
      const t2 = t * t
      const t3 = t2 * t
      out.push([
        0.5 *
          (2 * p1[0] +
            (-p0[0] + p2[0]) * t +
            (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
            (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 *
          (2 * p1[1] +
            (-p0[1] + p2[1]) * t +
            (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
            (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3)
      ])
    }
  }
  out.push(points[n - 1])
  return out
}

/** 以椭圆为基础生成带扰动的有机轮廓控制点 */
function ellipseBlob(
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  angleRad: number,
  seed: number,
  jitter = 0.12,
  count = 12
): P2[] {
  const rand = createRandom(seed)
  const ca = Math.cos(angleRad)
  const sa = Math.sin(angleRad)
  const controls: P2[] = []
  for (let i = 0; i < count; i++) {
    const theta = (i / count) * Math.PI * 2
    const r = 1 + (rand() * 2 - 1) * jitter
    const x = Math.cos(theta) * rx * r
    const y = Math.sin(theta) * rz * r
    controls.push([cx + x * ca - y * sa, cz + x * sa + y * ca])
  }
  return controls
}

/** 矩形顶点（世界坐标，按中心、半宽、半深、旋转角展开） */
function orientedRect(
  cx: number,
  cz: number,
  halfW: number,
  halfD: number,
  angleRad: number
): [number, number][] {
  const ca = Math.cos(angleRad)
  const sa = Math.sin(angleRad)
  const corners: readonly P2[] = [
    [-halfW, -halfD],
    [halfW, -halfD],
    [halfW, halfD],
    [-halfW, halfD]
  ]
  return corners.map(([lx, lz]) => [cx + lx * ca - lz * sa, cz + lx * sa + lz * ca])
}

/**
 * 画一块拼布农田：在旋转后的矩形区域内按行列分割成小块，每块取低饱和种植色，
 * 并在部分地块上画几道很淡的耕作条纹。
 */
function drawFieldBlock(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cz: number,
  width: number,
  depth: number,
  angleRad: number,
  cols: number,
  rows: number,
  seed: number,
  gap = 4.0
): void {
  const rand = createRandom(seed)
  const ca = Math.cos(angleRad)
  const sa = Math.sin(angleRad)
  const cellW = (width - gap * (cols + 1)) / cols
  const cellD = (depth - gap * (rows + 1)) / rows
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lx = -width / 2 + gap + cellW / 2 + c * (cellW + gap)
      const lz = -depth / 2 + gap + cellD / 2 + r * (cellD + gap)
      const x = cx + lx * ca - lz * sa
      const z = cz + lx * sa + lz * ca
      if (rand() < 0.06) continue
      const tone = FIELD_TONES[Math.floor(rand() * FIELD_TONES.length)]
      fillPolygon(ctx, orientedRect(x, z, cellW / 2, cellD / 2, angleRad), tone)
      // 淡淡的耕作条纹（一半左右的田块有，避免每格都一样）
      if (rand() < 0.55) {
        const stripes = 3 + Math.floor(rand() * 4)
        for (let k = 0; k < stripes; k++) {
          const offset = -cellD / 2 + ((k + 0.5) * cellD) / stripes
          const ax = x - (cellW / 2) * ca - offset * sa
          const az = z - (cellW / 2) * sa + offset * ca
          const bx = x + (cellW / 2) * ca - offset * sa
          const bz = z + (cellW / 2) * sa + offset * ca
          strokePolyline(
            ctx,
            [
              [ax, az],
              [bx, bz]
            ],
            rand() < 0.5 ? 'rgba(255,255,255,0.10)' : 'rgba(100,130,100,0.09)',
            1.2,
            'butt'
          )
        }
      }
    }
  }
}

/** 画一个自然轮廓池塘（岸线 + 水面 + 内圈亮水） */
function drawPond(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  angleRad: number
): void {
  const ca = Math.cos(angleRad)
  const sa = Math.sin(angleRad)
  const ring = (sx: number, sz: number, ox = 0, oz = 0): P2[] => {
    const pts: P2[] = []
    for (let i = 0; i < 48; i++) {
      const theta = (i / 48) * Math.PI * 2
      const r = 1 + 0.12 * Math.sin(3 * theta + 0.6) + 0.06 * Math.cos(5 * theta + 0.3)
      const x = Math.cos(theta) * rx * sx * r
      const y = Math.sin(theta) * rz * sz * r
      pts.push([cx + ox + x * ca - y * sa, cz + oz + x * sa + y * ca])
    }
    return pts
  }
  fillPolygon(ctx, ring(1, 1), COLORS.waterEdge)
  fillPolygon(ctx, ring(0.965, 0.94), COLORS.water)
  fillPolygon(ctx, ring(0.55, 0.46, -rx * 0.08, rz * 0.03), COLORS.waterLight)
}

/** 在椭圆范围内撒下确定的树点 */
function drawTrees(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  angleRad: number,
  count: number,
  seed: number
): void {
  const rand = createRandom(seed)
  const ca = Math.cos(angleRad)
  const sa = Math.sin(angleRad)
  ctx.fillStyle = COLORS.tree
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2
    const rad = Math.sqrt(rand())
    const x = Math.cos(theta) * rx * rad
    const y = Math.sin(theta) * rz * rad
    const px = cx + x * ca - y * sa
    const pz = cz + x * sa + y * ca
    const r = 2.2 + rand() * 1.8
    ctx.beginPath()
    ctx.arc(px, pz, r, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** 两点间沿方向画虚线 */
function dashedStraight(
  ctx: CanvasRenderingContext2D,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  color: string,
  width: number,
  dash: number,
  gap: number
): void {
  const dx = bx - ax
  const dz = bz - az
  const length = Math.hypot(dx, dz)
  if (length < 0.01) return
  const ux = dx / length
  const uz = dz / length
  for (let t = 0; t < length; t += dash + gap) {
    const t1 = Math.min(length, t + dash)
    strokeSegment(
      ctx,
      [ax + ux * t, az + uz * t],
      [ax + ux * t1, az + uz * t1],
      color,
      width,
      'butt'
    )
  }
}

/** 沿折线按弧长画虚线（绕城高速中线） */
function dashedPolyline(
  ctx: CanvasRenderingContext2D,
  points: readonly P2[],
  color: string,
  width: number,
  dash: number,
  gap: number
): void {
  let drawing = true
  let remaining = dash
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]
    const cur = points[i]
    const segLength = Math.hypot(cur[0] - prev[0], cur[1] - prev[1])
    if (segLength < 1e-4) continue
    const ux = (cur[0] - prev[0]) / segLength
    const uz = (cur[1] - prev[1]) / segLength
    let pos = 0
    while (pos < segLength) {
      const step = Math.min(remaining, segLength - pos)
      if (drawing) {
        strokeSegment(
          ctx,
          [prev[0] + ux * pos, prev[1] + uz * pos],
          [prev[0] + ux * (pos + step), prev[1] + uz * (pos + step)],
          color,
          width,
          'butt'
        )
      }
      pos += step
      remaining -= step
      if (remaining <= 1e-5) {
        drawing = !drawing
        remaining = drawing ? dash : gap
      }
    }
  }
}

/** 画一条直路：冷灰路缘 + 浅色路面 + 灰绿虚线中线 */
function drawRoad(
  ctx: CanvasRenderingContext2D,
  a: P2,
  b: P2,
  halfWidth: number,
  border = 0.62,
  dashWidth = 0.42,
  dash = 4.0,
  gap = 3.2
): void {
  strokeSegment(ctx, a, b, COLORS.roadEdge, halfWidth * 2 + border * 2, 'butt')
  strokeSegment(ctx, a, b, COLORS.road, halfWidth * 2, 'butt')
  dashedStraight(ctx, a[0], a[1], b[0], b[1], COLORS.laneMark, dashWidth, dash, gap)
}

/** 沿道路方向绘制低对比度的带字距标注 */
function drawRotatedLabel(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  z: number,
  angleRad: number,
  fontSize: number,
  tracking: number,
  alpha: number
): void {
  ctx.save()
  ctx.translate(x, z)
  ctx.rotate(angleRad)
  ctx.font = `600 ${fontSize}px "Microsoft YaHei", "PingFang SC", "Noto Sans SC", sans-serif`
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  ctx.fillStyle = COLORS.label
  ctx.globalAlpha = alpha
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

// ── 周边图层的数据表 ──────────────────────────────────────────────

/** 农田拼布块：[中心x, 中心z, 宽, 深, 旋转度, 列数, 行数, 种子]（米/度） */
const FIELD_BLOCKS: readonly [number, number, number, number, number, number, number, number][] = [
  [-80, -470, 330, 220, -16, 6, 4, 101],
  [-650, -260, 220, 330, -10, 5, 6, 102],
  [-470, 470, 290, 210, 8, 6, 4, 103],
  [-60, 530, 360, 200, 5, 7, 4, 104],
  [660, -120, 220, 360, 12, 5, 7, 105],
  [500, 500, 280, 200, 16, 6, 4, 106],
  [250, -560, 240, 160, 6, 5, 3, 107],
  [-255, 130, 82, 112, 8, 2, 3, 108],
  [268, -105, 96, 116, -12, 3, 3, 109],
  [-15, 250, 170, 84, 0, 4, 2, 110]
]

/** 配景地块（略亮于纸面的浅灰绿，用于承托各组团；按世界中心/半宽/半深/角度铺在贴图上） */
const PARCELS: readonly { center: P2; halfW: number; halfD: number; angleRad: number }[] = [
  { center: localWorld(-390, -212), halfW: 130, halfD: 94, angleRad: Math.PI / 6 },
  { center: localWorld(448, -21), halfW: 138, halfD: 20, angleRad: Math.PI / 6 },
  { center: localWorld(462, -170), halfW: 160, halfD: 58, angleRad: Math.PI / 6 },
  { center: localWorld(65, 332), halfW: 220, halfD: 62, angleRad: Math.PI / 6 },
  { center: [-298, -300], halfW: 108, halfD: 86, angleRad: (5 * Math.PI) / 180 },
  { center: [-380, 300], halfW: 92, halfD: 58, angleRad: (5 * Math.PI) / 180 }
]

/** 公园/林地：[中心x, 中心z, 半轴x, 半轴z, 旋转度, 种子, 树点数] */
const PARKS: readonly [number, number, number, number, number, number, number][] = [
  [-545, -330, 150, 92, -18, 11, 20],
  [-350, -430, 98, 66, 20, 12, 22],
  [445, -390, 172, 112, -15, 13, 30],
  [-565, 300, 95, 62, 20, 14, 24],
  [-150, -450, 92, 52, -10, 15, 26],
  [140, -478, 78, 40, 8, 16, 18]
]

/** 池塘：[中心x, 中心z, 半轴x, 半轴z, 旋转度] */
const PONDS: readonly [number, number, number, number, number][] = [
  [-545, -330, 74, 40, -22],
  [-350, -430, 46, 26, 20],
  [400, -420, 86, 48, -20],
  [520, -330, 42, 26, -25],
  [150, -470, 28, 16, 8],
  [-565, 300, 50, 29, 20]
]

/** 额外小树丛：村庄/地块附近（中心x, 中心z, 半轴x, 半轴z, 旋转度, 数量, 种子） */
const TREE_GROVES: readonly [number, number, number, number, number, number, number][] = [
  [-298, -300, 108, 86, 5, 14, 901],
  [-380, 300, 92, 58, 5, 9, 902]
]

/** 合肥绕城高速中心线控制点（世界米；从西北绕过北侧、转向东南） */
const EXPRESSWAY_CONTROLS: readonly P2[] = [
  [-770, -260],
  [-610, -420],
  [-420, -520],
  [-200, -580],
  [40, -595],
  [280, -565],
  [470, -480],
  [625, -350],
  [720, -190],
  [760, -20]
]

/**
 * 绘制整张周边地表贴图（半径 800m；中心 380×266m 留空给精细总图）。
 * 绘制顺序：农田 → 配景地块 → 公园 → 池塘 → 树点 → 道路/轨道 → 标注 → 径向染雾 → 外缘透明渐隐。
 */
function drawContextMap(ctx: CanvasRenderingContext2D): void {
  const center = CONTEXT_TEXTURE_SIZE / 2
  const radiusPx = CONTEXT_RADIUS * PIXELS_PER_METER

  // ── 0. 建立世界米 → 画布像素的变换，并把绘制范围限制在半径 800m 的圆内 ──
  ctx.save()
  ctx.setTransform(PIXELS_PER_METER, 0, 0, PIXELS_PER_METER, center, center)
  ctx.beginPath()
  ctx.arc(0, 0, CONTEXT_RADIUS, 0, Math.PI * 2)
  ctx.clip()
  ctx.fillStyle = COLORS.paper
  ctx.fillRect(-CONTEXT_RADIUS, -CONTEXT_RADIUS, CONTEXT_RADIUS * 2, CONTEXT_RADIUS * 2)

  // ── 1. 农田拼布 ──
  for (const [cx, cz, width, depth, angleDeg, cols, rows, seed] of FIELD_BLOCKS) {
    drawFieldBlock(ctx, cx, cz, width, depth, (angleDeg * Math.PI) / 180, cols, rows, seed)
  }

  // ── 2. 配景地块 ──
  for (const parcel of PARCELS) {
    fillPolygon(
      ctx,
      orientedRect(parcel.center[0], parcel.center[1], parcel.halfW, parcel.halfD, parcel.angleRad),
      COLORS.parcel
    )
  }

  // ── 3. 公园/林地（主绿地 + 偏心亮绿） ──
  for (const [cx, cz, rx, rz, angleDeg, seed] of PARKS) {
    const angleRad = (angleDeg * Math.PI) / 180
    fillPolygon(ctx, closedSpline(ellipseBlob(cx, cz, rx, rz, angleRad, seed, 0.12)), COLORS.green)
    fillPolygon(
      ctx,
      closedSpline(
        ellipseBlob(cx - rx * 0.12, cz - rz * 0.1, rx * 0.55, rz * 0.5, angleRad, seed + 100, 0.14)
      ),
      COLORS.greenLight
    )
  }

  // ── 4. 池塘 ──
  for (const [cx, cz, rx, rz, angleDeg] of PONDS) {
    drawPond(ctx, cx, cz, rx, rz, (angleDeg * Math.PI) / 180)
  }

  // ── 5. 树点 ──
  for (const [cx, cz, rx, rz, angleDeg, seed, count] of PARKS) {
    drawTrees(ctx, cx, cz, rx * 0.8, rz * 0.7, (angleDeg * Math.PI) / 180, count, seed + 500)
  }
  for (const [cx, cz, rx, rz, angleDeg, count, seed] of TREE_GROVES) {
    drawTrees(ctx, cx, cz, rx, rz, (angleDeg * Math.PI) / 180, count, seed)
  }

  // ── 6. 外围道路 ──
  const far = 900

  // 6.1 北向乡道（从农田北侧开始，通向绕城高速方向；不穿过精细总图，避免在总图边界突然出现）
  drawRoad(ctx, [5, -185], [10, -790], 3.0)
  // 6.2 南侧横向联络路
  drawRoad(ctx, [-760, 355], [760, 475], 3.5)

  // 6.3 S1 轨道绿化走廊 + 四里河路（与精细总图道路无缝相接）
  const railCenter = localWorldAlong(0, 7.98)
  strokeSegment(
    ctx,
    [railCenter[0] - ROAD_U[0] * far, railCenter[1] - ROAD_U[1] * far],
    [railCenter[0] + ROAD_U[0] * far, railCenter[1] + ROAD_U[1] * far],
    COLORS.expresswayGreen,
    4.18,
    'butt'
  )
  drawRoad(
    ctx,
    [MAIN_ROAD_CENTER[0] - ROAD_U[0] * far, MAIN_ROAD_CENTER[1] - ROAD_U[1] * far],
    [MAIN_ROAD_CENTER[0] + ROAD_U[0] * far, MAIN_ROAD_CENTER[1] + ROAD_U[1] * far],
    4.56
  )
  for (const offset of [6.92, 9.04]) {
    const c: P2 = [
      MAIN_ROAD_CENTER[0] + ROAD_N[0] * offset,
      MAIN_ROAD_CENTER[1] + ROAD_N[1] * offset
    ]
    strokeSegment(
      ctx,
      [c[0] - ROAD_U[0] * far, c[1] - ROAD_U[1] * far],
      [c[0] + ROAD_U[0] * far, c[1] + ROAD_U[1] * far],
      '#7f958f',
      0.5,
      'butt'
    )
  }
  for (let k = -380; k <= 380; k++) {
    const t = k * 2.36
    const c: P2 = [
      MAIN_ROAD_CENTER[0] + ROAD_U[0] * t + ROAD_N[0] * 7.98,
      MAIN_ROAD_CENTER[1] + ROAD_U[1] * t + ROAD_N[1] * 7.98
    ]
    strokeSegment(
      ctx,
      [c[0] - ROAD_N[0] * 1.67, c[1] - ROAD_N[1] * 1.67],
      [c[0] + ROAD_N[0] * 1.67, c[1] + ROAD_N[1] * 1.67],
      '#8ba19b',
      0.38
    )
  }
  // 6.4 朝阳路
  drawRoad(
    ctx,
    [CHAOYANG_ROAD_CENTER[0] - ROAD_U[0] * far, CHAOYANG_ROAD_CENTER[1] - ROAD_U[1] * far],
    [CHAOYANG_ROAD_CENTER[0] + ROAD_U[0] * far, CHAOYANG_ROAD_CENTER[1] + ROAD_U[1] * far],
    3.04
  )
  // 6.5 清源路（自四里河路路口向西南 -n 方向延伸）
  drawRoad(
    ctx,
    [QINGYUAN_ROAD_CENTER[0] + ROAD_N[0] * far, QINGYUAN_ROAD_CENTER[1] + ROAD_N[1] * far],
    [QINGYUAN_ROAD_CENTER[0] - ROAD_N[0] * far, QINGYUAN_ROAD_CENTER[1] - ROAD_N[1] * far],
    2.28
  )
  // 6.6 合肥绕城高速（绿化带 + 宽路 + 虚线中分带）
  const expressway = openSpline(EXPRESSWAY_CONTROLS, 18)
  strokePolyline(ctx, expressway, COLORS.expresswayGreen, 26)
  strokePolyline(ctx, expressway, COLORS.roadEdge, 15.4)
  strokePolyline(ctx, expressway, COLORS.road, 13.0)
  dashedPolyline(ctx, expressway, COLORS.expresswayDash, 0.9, 7.0, 6.0)

  // ── 7. 低对比路名标注 ──
  for (const t of [-360, 420]) {
    const p = offsetAlong(MAIN_ROAD_CENTER, t)
    drawRotatedLabel(ctx, '四里河路', p[0], p[1], Math.PI / 6, 14, 3, 0.55)
  }
  for (const t of [-330, 330]) {
    const p = offsetAlong(CHAOYANG_ROAD_CENTER, t)
    drawRotatedLabel(ctx, '朝阳路', p[0], p[1], Math.PI / 6, 14, 3, 0.55)
  }
  {
    const i = Math.floor(expressway.length / 2)
    const p = expressway[i]
    const prev = expressway[i - 1]
    const next = expressway[i + 1]
    const angle = Math.atan2(next[1] - prev[1], next[0] - prev[0])
    drawRotatedLabel(ctx, '合肥绕城高速', p[0], p[1], angle, 18, 4, 0.5)
  }

  // ── 8. 中心向外：雾色染入（580→800m） ──
  const haze = ctx.createRadialGradient(0, 0, HAZE_START, 0, 0, CONTEXT_RADIUS)
  haze.addColorStop(0, 'rgba(216, 232, 238, 0)')
  haze.addColorStop(
    0.25,
    `rgba(216, 232, 238, ${(TEXTURE_HAZE_MAX * Math.pow(0.25, 1.25)).toFixed(3)})`
  )
  haze.addColorStop(
    0.5,
    `rgba(216, 232, 238, ${(TEXTURE_HAZE_MAX * Math.pow(0.5, 1.25)).toFixed(3)})`
  )
  haze.addColorStop(
    0.75,
    `rgba(216, 232, 238, ${(TEXTURE_HAZE_MAX * Math.pow(0.75, 1.25)).toFixed(3)})`
  )
  haze.addColorStop(1, `rgba(216, 232, 238, ${TEXTURE_HAZE_MAX})`)
  ctx.fillStyle = haze
  ctx.fillRect(-CONTEXT_RADIUS, -CONTEXT_RADIUS, CONTEXT_RADIUS * 2, CONTEXT_RADIUS * 2)
  ctx.restore()

  // ── 9. 600m 起透明淡出，800m 完全透明（露出下方大地面/天空雾色） ──
  ctx.save()
  ctx.globalCompositeOperation = 'destination-in'
  const fade = ctx.createRadialGradient(
    center,
    center,
    FADE_START * PIXELS_PER_METER,
    center,
    center,
    radiusPx
  )
  fade.addColorStop(0, 'rgba(0, 0, 0, 1)')
  fade.addColorStop(0.25, 'rgba(0, 0, 0, 0.84375)')
  fade.addColorStop(0.5, 'rgba(0, 0, 0, 0.5)')
  fade.addColorStop(0.75, 'rgba(0, 0, 0, 0.15625)')
  fade.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = fade
  ctx.fillRect(0, 0, CONTEXT_TEXTURE_SIZE, CONTEXT_TEXTURE_SIZE)
  ctx.restore()
}

/** 沿四里河路方向偏移 t 米的点（中心线） */
function offsetAlong(center: P2, t: number): P2 {
  return [center[0] + ROAD_U[0] * t, center[1] + ROAD_U[1] * t]
}

/** 沿四里河路方向、垂直于主路偏移 a 米的点（用于 S1 轨道中心） */
function localWorldAlong(t: number, a: number): P2 {
  return [
    MAIN_ROAD_CENTER[0] + ROAD_U[0] * t + ROAD_N[0] * a,
    MAIN_ROAD_CENTER[1] + ROAD_U[1] * t + ROAD_N[1] * a
  ]
}

// ═══════════════════════════════════════════════════════════════════════
// 三、周边 3D 配景：低细节建筑体块 + 储罐（按材质合并）
// ═══════════════════════════════════════════════════════════════════════

type WallTone = 'light' | 'cool'
type RoofTone = 'slate' | 'silver' | 'warm'

/** 一栋周边配景楼（世界坐标；沿局部角度摆放的矩形体块 + 出挑屋面板） */
interface ContextBuilding {
  x: number
  z: number
  halfAlong: number
  halfAcross: number
  angleRad: number
  height: number
  wall: WallTone
  roof: RoofTone
}

/** 生成沿主路方向（旋转 30°）摆放的配景楼：中心用局部 (B,A) 给出，方便成组排布不重叠 */
function alignedBuilding(
  B: number,
  A: number,
  halfAlong: number,
  halfAcross: number,
  height: number,
  roof: RoofTone,
  wall: WallTone
): ContextBuilding {
  const [x, z] = localWorld(B, A)
  return { x, z, halfAlong, halfAcross, angleRad: Math.PI / 6, height, wall, roof }
}

/** 生成世界轴对齐的配景楼（村庄民居/远景块），可任意位移不旋转 */
function axisBuilding(
  x: number,
  z: number,
  halfAlong: number,
  halfAcross: number,
  height: number,
  roof: RoofTone,
  wall: WallTone
): ContextBuilding {
  return { x, z, halfAlong, halfAcross, angleRad: 0, height, wall, roof }
}

/** 周边配景楼清单（全部位于精细总图矩形之外；已做组团内不重叠排布） */
const CONTEXT_BUILDINGS: readonly ContextBuilding[] = [
  // ── 西侧产业园（对应卫星图左侧成排长仓库；在南迁后的西南侧，处于主路与朝阳路外侧） ──
  alignedBuilding(-318, -172, 46, 18, 12, 'slate', 'light'),
  alignedBuilding(-440, -212, 52, 18, 13, 'slate', 'cool'),
  alignedBuilding(-330, -250, 34, 15, 9, 'silver', 'light'),
  alignedBuilding(-400, -268, 34, 14, 8.5, 'silver', 'cool'),
  alignedBuilding(-470, -150, 32, 14, 10, 'warm', 'light'),
  alignedBuilding(-265, -250, 22, 12, 8, 'slate', 'cool'),
  // ── 东侧产业园（朝阳路西南侧的两排厂房，前后错开） ──
  alignedBuilding(350, -20, 30, 13, 11, 'slate', 'light'),
  alignedBuilding(440, -20, 34, 15, 14, 'silver', 'cool'),
  alignedBuilding(545, -24, 34, 15, 12, 'slate', 'light'),
  alignedBuilding(340, -130, 26, 14, 8, 'silver', 'light'),
  alignedBuilding(425, -128, 30, 16, 10, 'slate', 'cool'),
  alignedBuilding(515, -132, 32, 16, 12, 'silver', 'light'),
  alignedBuilding(595, -150, 28, 16, 9, 'warm', 'cool'),
  alignedBuilding(400, -200, 34, 16, 8, 'slate', 'light'),
  alignedBuilding(505, -205, 30, 15, 10, 'silver', 'cool'),
  // ── 东北科创/办公组团（从园区背后望向西北时形成天际线，5 栋中高层 + 1 栋低层） ──
  alignedBuilding(-40, 310, 34, 16, 26, 'silver', 'light'),
  alignedBuilding(25, 335, 26, 18, 34, 'silver', 'cool'),
  alignedBuilding(88, 300, 30, 17, 22, 'silver', 'light'),
  alignedBuilding(-100, 355, 28, 15, 30, 'silver', 'cool'),
  alignedBuilding(140, 360, 26, 18, 25, 'silver', 'light'),
  alignedBuilding(200, 320, 24, 12, 16, 'warm', 'cool'),
  // ── 西北村庄（低层民居 + 1 栋板式小高层） ──
  axisBuilding(-302, -268, 12, 7, 8, 'warm', 'light'),
  axisBuilding(-270, -284, 11, 6.5, 9, 'silver', 'cool'),
  axisBuilding(-238, -270, 10, 7, 7.5, 'warm', 'light'),
  axisBuilding(-304, -300, 11, 6, 8.5, 'silver', 'light'),
  axisBuilding(-272, -320, 12, 7, 9, 'warm', 'cool'),
  axisBuilding(-236, -306, 10, 6, 7.5, 'warm', 'light'),
  axisBuilding(-338, -250, 10, 6.5, 8, 'silver', 'light'),
  axisBuilding(-336, -310, 11, 6, 10, 'silver', 'cool'),
  axisBuilding(-210, -340, 12, 6.5, 8, 'warm', 'light'),
  axisBuilding(-366, -294, 10, 6, 9, 'silver', 'light'),
  axisBuilding(-264, -356, 11, 6.5, 8, 'warm', 'cool'),
  axisBuilding(-224, -232, 9, 6, 7, 'silver', 'light'),
  axisBuilding(-410, -370, 18, 9, 22, 'silver', 'cool'),
  // ── 西南小村（4 栋低层） ──
  axisBuilding(-420, 290, 12, 8, 8, 'warm', 'light'),
  axisBuilding(-372, 312, 10, 7, 7.5, 'warm', 'cool'),
  axisBuilding(-324, 272, 12, 7, 9, 'silver', 'light'),
  axisBuilding(-438, 338, 10, 7, 8, 'warm', 'light'),
  // ── 600m 外的远景厂房（由材质径向雾化淡入天际） ──
  alignedBuilding(-80, -690, 34, 15, 18, 'slate', 'cool'),
  alignedBuilding(300, -620, 30, 14, 15, 'silver', 'light'),
  alignedBuilding(-690, 20, 28, 13, 12, 'slate', 'light'),
  {
    x: -560,
    z: 470,
    halfAlong: 32,
    halfAcross: 14,
    angleRad: 0,
    height: 10,
    wall: 'cool',
    roof: 'silver'
  },
  alignedBuilding(650, 240, 30, 15, 13, 'warm', 'light')
]

/** 配景储罐（局部坐标 B,A；圆柱半径与高度，米） */
const CONTEXT_TANKS: readonly {
  B: number
  A: number
  radius: number
  height: number
  wall: WallTone
}[] = [
  { B: -455, A: -252, radius: 6, height: 12, wall: 'light' },
  { B: -470, A: -255, radius: 6, height: 12, wall: 'cool' },
  { B: 465, A: -172, radius: 6, height: 12, wall: 'light' }
]

/** 配景材质共用的径向雾色（线性空间；在 tone mapping 之前混入白模输出） */
const hazeColor = new Color(SKY_COLOR)

/**
 * 给配景 Standard 材质注入“按园区中心距离染雾”的着色器补丁：
 * 顶点阶段传出世界坐标；片元阶段在 opaque_fragment 之后（线性空间）按 560→800m 的
 * smoothstep 将颜色混向天空雾色，再交给后续 tonemapping / fog 处理。
 *
 * @param material 待注入的 MeshStandardMaterial（每个配景材质各创建一份）
 */
function applyRadialHaze(material: MeshStandardMaterial): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLogisticsParkHazeColor = { value: hazeColor }
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLogisticsContextWorldPos;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n  vLogisticsContextWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;'
      )
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec3 vLogisticsContextWorldPos;\nuniform vec3 uLogisticsParkHazeColor;'
      )
      .replace(
        '#include <opaque_fragment>',
        [
          '#include <opaque_fragment>',
          'float lpHazeDistance = length(vLogisticsContextWorldPos.xz);',
          `float lpHaze = smoothstep(${MODEL_HAZE_START.toFixed(1)}, ${MODEL_HAZE_END.toFixed(1)}, lpHazeDistance) * ${MODEL_HAZE_MAX.toFixed(2)};`,
          'gl_FragColor.rgb = mix(gl_FragColor.rgb, uLogisticsParkHazeColor, lpHaze);'
        ].join('\n')
      )
  }
  material.customProgramCacheKey = () => 'logistics-park-context-haze-v1'
}

/** 创建一份注入径向雾化的配景材质 */
function createHazedMaterial(color: string): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 })
  applyRadialHaze(material)
  return material
}

/**
 * 世界 XZ 多边形 → 竖直挤出棱柱几何（底面在 baseY；形状坐标取 (x,-z)，旋转后 +Y 为挤出方向）。
 *
 * @param polygon 世界坐标 [x,z] 顶点（顺序任意）
 * @param height 高度（米）
 * @param baseY 底面高度（米）
 */
function createPrismGeometry(
  polygon: readonly P2[],
  height: number,
  baseY: number
): ExtrudeGeometry {
  const shapePoints = polygon.map(([x, z]) => new Vector2(x, -z))
  if (ShapeUtils.isClockWise(shapePoints)) shapePoints.reverse()
  const geometry = new ExtrudeGeometry(new Shape(shapePoints), {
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
 * 创建带矩形开孔的环形地表几何（外框 ±800m；中心 ±190×±133m 留给精细总图）。
 * UV 按完整 1600m 方形映射到周边贴图，使贴图内容与世界坐标严格对应。
 */
function createContextRingGeometry(): BufferGeometry {
  const shape = new Shape()
  shape.moveTo(-CONTEXT_RADIUS, -CONTEXT_RADIUS)
  shape.lineTo(CONTEXT_RADIUS, -CONTEXT_RADIUS)
  shape.lineTo(CONTEXT_RADIUS, CONTEXT_RADIUS)
  shape.lineTo(-CONTEXT_RADIUS, CONTEXT_RADIUS)
  shape.closePath()
  const hole = new Path()
  hole.moveTo(-CORE_PLAN_HALF_X, -CORE_PLAN_HALF_Z)
  hole.lineTo(-CORE_PLAN_HALF_X, CORE_PLAN_HALF_Z)
  hole.lineTo(CORE_PLAN_HALF_X, CORE_PLAN_HALF_Z)
  hole.lineTo(CORE_PLAN_HALF_X, -CORE_PLAN_HALF_Z)
  hole.closePath()
  shape.holes.push(hole)

  const geometry = new ShapeGeometry(shape)
  geometry.rotateX(-Math.PI / 2)
  const position = geometry.getAttribute('position')
  const uvs = new Float32Array(position.count * 2)
  const span = CONTEXT_RADIUS * 2
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i)
    const z = position.getZ(i)
    uvs[i * 2] = (x + CONTEXT_RADIUS) / span
    uvs[i * 2 + 1] = (CONTEXT_RADIUS - z) / span
  }
  geometry.setAttribute('uv', new BufferAttribute(uvs, 2))
  geometry.computeVertexNormals()
  return geometry
}

/** 合并同一材质的几何分块，并释放原分块几何 */
function mergePartGeometries(parts: readonly BufferGeometry[], label: string): BufferGeometry {
  const merged = mergeGeometries(parts as BufferGeometry[], false)
  for (const part of parts) part.dispose()
  if (!merged) throw new Error(`[logistics-park] 无法合并周边配景几何: ${label}`)
  merged.computeBoundingSphere()
  return merged
}

/** 创建周边地表贴图（透明边缘 + sRGB + 各向异性过滤） */
function createContextTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = CONTEXT_TEXTURE_SIZE
  canvas.height = CONTEXT_TEXTURE_SIZE
  const ctx = canvas.getContext('2d')
  if (ctx) drawContextMap(ctx)
  const texture = new CanvasTexture(canvas)
  texture.name = 'logistics-park-surroundings'
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  texture.needsUpdate = true
  return texture
}

/** 周边图层构建结果与释放方法 */
interface SurroundingsHandle {
  /** 场景根组（环形地表 + 配景白模） */
  root: Group
  /** 释放本组件创建的全部资源（幂等） */
  dispose: () => void
}

/**
 * 组装周边环境图层：
 * 1. 带矩形开孔的 1600m 环形地表（程序化贴图，透明边缘）
 * 2. 43 栋配景建筑 + 3 个储罐，按 8 种材质（2 墙色 + 3 屋顶色 + 3 储罐材质复用墙色）合并
 * 3. 配景材质注入径向雾化 shader；阴影静态刷新由 onMounted 触发
 */
function buildSurroundings(): SurroundingsHandle {
  const texture = createContextTexture()

  // ── 地表材质：透明边缘、不做深度写入；轻微 polygonOffset 稳定与大地面之间的深度 ──
  const mapMaterial = new MeshStandardMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    roughness: 1,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  })
  const ringGeometry = createContextRingGeometry()

  // ── 配景材质（各自一份，注入径向雾化） ──
  const materials: Record<string, MeshStandardMaterial> = {
    wallLight: createHazedMaterial(COLORS.wallLight),
    wallCool: createHazedMaterial(COLORS.wallCool),
    roofSlate: createHazedMaterial(COLORS.roofSlate),
    roofSilver: createHazedMaterial(COLORS.roofSilver),
    roofWarm: createHazedMaterial(COLORS.roofWarm)
  }
  const buckets: Record<string, BufferGeometry[]> = {
    wallLight: [],
    wallCool: [],
    roofSlate: [],
    roofSilver: [],
    roofWarm: []
  }

  // ── 体块：墙身挤出 + 出挑屋面板（低层小体量出挑小一些） ──
  for (const b of CONTEXT_BUILDINGS) {
    const body = orientedRect(b.x, b.z, b.halfAlong, b.halfAcross, b.angleRad)
    buckets[b.wall === 'light' ? 'wallLight' : 'wallCool'].push(
      createPrismGeometry(body, b.height, CONTEXT_Y)
    )
    const overhang = b.height < 12 ? 0.45 : 0.7
    const thickness = b.height < 12 ? 0.35 : 0.55
    const cap = orientedRect(b.x, b.z, b.halfAlong + overhang, b.halfAcross + overhang, b.angleRad)
    const roofKey =
      b.roof === 'slate' ? 'roofSlate' : b.roof === 'silver' ? 'roofSilver' : 'roofWarm'
    buckets[roofKey].push(createPrismGeometry(cap, thickness, CONTEXT_Y + b.height))
  }
  // ── 储罐（圆柱转非索引后与挤出几何合并） ──
  for (const tank of CONTEXT_TANKS) {
    const [x, z] = localWorld(tank.B, tank.A)
    const cylinder = new CylinderGeometry(tank.radius, tank.radius, tank.height, 12, 1, false)
    const nonIndexed = cylinder.toNonIndexed()
    cylinder.dispose()
    nonIndexed.translate(x, CONTEXT_Y + tank.height / 2, z)
    buckets[tank.wall === 'light' ? 'wallLight' : 'wallCool'].push(nonIndexed)
  }

  const merged: Record<string, BufferGeometry> = {}
  for (const key of Object.keys(buckets)) {
    merged[key] = mergePartGeometries(buckets[key], key)
  }

  const root = new Group()
  root.name = 'logistics-park-surroundings'

  const mapMesh = new Mesh(ringGeometry, mapMaterial)
  mapMesh.name = 'logistics-park-surroundings-map'
  mapMesh.position.y = CONTEXT_Y
  mapMesh.receiveShadow = true
  root.add(mapMesh)

  const meshNames: Record<string, string> = {
    wallLight: 'context-walls-light',
    wallCool: 'context-walls-cool',
    roofSlate: 'context-roofs-slate',
    roofSilver: 'context-roofs-silver',
    roofWarm: 'context-roofs-warm'
  }
  for (const key of Object.keys(merged)) {
    const mesh = new Mesh(merged[key], materials[key])
    mesh.name = `logistics-park-${meshNames[key]}`
    mesh.castShadow = true
    mesh.receiveShadow = true
    root.add(mesh)
  }

  let disposed = false
  const dispose = (): void => {
    if (disposed) return
    disposed = true
    root.clear()
    ringGeometry.dispose()
    for (const geometry of Object.values(merged)) geometry.dispose()
    for (const material of Object.values(materials)) material.dispose()
    mapMaterial.dispose()
    texture.dispose()
  }

  return { root, dispose }
}

// ═══════════════════════════════════════════════════════════════════════
// 四、挂载：创建图层、刷新静态阴影、卸载时释放
// ═══════════════════════════════════════════════════════════════════════

const surroundings = buildSurroundings()
const { renderer } = useTres()

onMounted(() => {
  // 阴影为静态更新（autoUpdate=false）；周边配景加入后刷新一次，让 450m 内的配景投影生效
  const threeRenderer = renderer as unknown as WebGLRenderer
  if (!threeRenderer.shadowMap.autoUpdate) threeRenderer.shadowMap.needsUpdate = true
})

onUnmounted(() => {
  surroundings.dispose()
})
</script>

<!--
  LogisticsParkSurroundings — 物流园区周边环境图层

  Props：无
  Emits：无

  单组件内同时完成：
  - 半径 800m 的简化地表贴图（农田、公园、池塘、外围道路、村庄/工业地块与道路标注）
  - 43 栋低细节配景体块 + 3 个储罐（按材质合并，仅墙身与屋顶两色）
  - 600m 外的径向雾气与透明渐隐（贴图 + 材质 shader 双重处理，与场景 FogExp2 叠加）
-->
<template>
  <primitive :object="surroundings.root" />
</template>
