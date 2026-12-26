/**
 * test3d — 庭院地面（Canvas 纹理铺装）
 *
 * 地面不用体素铺：170×170 的铺装用一张 2048 纹理绘制，
 * 砖缝、草地、御路、月台都画在纹理里，省下数万体素且更细腻。
 */

import { CanvasTexture, SRGBColorSpace } from 'three'

/** 地面平面边长（世界单位） */
export const GROUND_SIZE = 170

/** 纹理尺寸（px） */
const TEXTURE_SIZE = 2048

/**
 * 生成可平铺的草地纹理（用于院落外围的大地平面）
 *
 * 铺装平面只有 170×170，外围再用一张 repeat 的草地平面延伸，
 * 配合雾效让地块边界不可见。
 */
export function createGrassTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const ctx = canvas.getContext('2d')
  const rand = makeRandom(90210)
  if (ctx) {
    ctx.fillStyle = '#3f5f3b'
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 2400; i++) {
      const tone = 38 + Math.floor(rand() * 22)
      ctx.fillStyle = `rgba(${tone + 10}, ${tone + 24}, ${tone}, 0.5)`
      const size = 1 + rand() * 3
      ctx.fillRect(rand() * 256, rand() * 256, size, size)
    }
    // 少量深色草丛
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = 'rgba(38, 52, 32, 0.5)'
      ctx.beginPath()
      ctx.arc(rand() * 256, rand() * 256, 1 + rand() * 4, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.wrapS = 1000
  texture.wrapT = 1000
  texture.repeat.set(48, 48)
  texture.anisotropy = 4
  return texture
}

/** 世界坐标 → 纹理像素（世界范围 [-85, 85]） */
function toPx(v: number): number {
  return ((v + GROUND_SIZE / 2) / GROUND_SIZE) * TEXTURE_SIZE
}

/** 简单伪随机（固定种子，保证每次生成一致） */
function makeRandom(seed: number): () => number {
  let s = seed
  return () => {
    s = (s * 1103515245 + 12345) & 0x7fffffff
    return s / 0x7fffffff
  }
}

/** 颜色微调（#rrggbb + delta） */
function shadeColor(hex: string, delta: number): string {
  const r = Math.min(255, Math.max(0, parseInt(hex.slice(1, 3), 16) + delta))
  const g = Math.min(255, Math.max(0, parseInt(hex.slice(3, 5), 16) + delta))
  const b = Math.min(255, Math.max(0, parseInt(hex.slice(5, 7), 16) + delta))
  return `rgb(${r}, ${g}, ${b})`
}

/**
 * 画矩形区域的规整砖铺装
 *
 * 砖块尺寸一致、砖缝 2px 均匀、每块仅 ±3 的极轻微色差，
 * 保证俯视时呈现整齐的方格网格（而不是随机花砖）。
 */
function drawBrickArea(
  ctx: CanvasRenderingContext2D,
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  brick: number,
  base: string,
  gap: string,
  rand: () => number
): void {
  ctx.save()
  ctx.beginPath()
  ctx.rect(toPx(x0), toPx(z0), toPx(x1) - toPx(x0), toPx(z1) - toPx(z0))
  ctx.clip()

  // 砖缝底色
  ctx.fillStyle = gap
  ctx.fillRect(toPx(x0), toPx(z0), toPx(x1) - toPx(x0), toPx(z1) - toPx(z0))

  for (let z = z0; z < z1; z += brick) {
    for (let x = x0; x < x1; x += brick) {
      const shade = Math.floor(rand() * 7) - 3
      const px = Math.round(toPx(x)) + 1
      const pz = Math.round(toPx(z)) + 1
      const pw = Math.round(toPx(x + brick)) - px - 1
      const ph = Math.round(toPx(z + brick)) - pz - 1
      ctx.fillStyle = shadeColor(base, shade)
      ctx.fillRect(px, pz, pw, ph)
    }
  }
  ctx.restore()
}

/**
 * 生成庭院地面纹理
 *
 * 布局（世界坐标，+z 为南/前）：
 * - 最外圈：草地
 * - [-72, 72] × [-68, 62]：院外绿环（亮草坪，供树木点缀）
 * - 院墙内 [-56, 56] × [-52, 46]：规整青砖铺装
 * - 中轴甬道 [-9, 9] × [6, 48]：浅色石板 + 中央御路
 */
export function createGroundTexture(): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = TEXTURE_SIZE
  canvas.height = TEXTURE_SIZE
  const ctx = canvas.getContext('2d')
  const rand = makeRandom(20260719)

  if (ctx) {
    // ── 最外层草地 ────────────────────────────
    ctx.fillStyle = '#3f5f3b'
    ctx.fillRect(0, 0, TEXTURE_SIZE, TEXTURE_SIZE)

    // ── 院外绿环：规整矩形草坪带（外侧再接深绿草地） ──
    ctx.fillStyle = '#4f7044'
    ctx.fillRect(toPx(-72), toPx(-68), toPx(72) - toPx(-72), toPx(62) - toPx(-68))
    // 草坪纹理：浅绿色斑与草叶点
    for (let i = 0; i < 700; i++) {
      const x = toPx(-72) + rand() * (toPx(72) - toPx(-72))
      const y = toPx(-68) + rand() * (toPx(62) - toPx(-68))
      const r = 2 + rand() * 6
      const tone = 86 + Math.floor(rand() * 26)
      ctx.fillStyle = `rgba(${tone - 18}, ${tone}, ${tone - 34}, 0.28)`
      ctx.beginPath()
      ctx.arc(x, y, r, 0, Math.PI * 2)
      ctx.fill()
    }

    // ── 院内铺装：统一规格的方格砖 ────────────
    drawBrickArea(ctx, -56, -52, 56, 46, 3, '#c4c3ba', '#8e8c83', rand)

    // ── 中轴甬道：浅色石板 + 御路 ─────────────
    drawBrickArea(ctx, -9, 6, 9, 48, 2, '#d2d0c5', '#97958b', rand)
    // 御路石：中央浅色长条，每 6 单位一道横缝
    ctx.fillStyle = '#dcd9cc'
    ctx.fillRect(toPx(-2.5), toPx(6), toPx(2.5) - toPx(-2.5), toPx(48) - toPx(6))
    ctx.fillStyle = 'rgba(140, 136, 122, 0.55)'
    for (let z = 8; z < 48; z += 6) {
      ctx.fillRect(toPx(-2.5), toPx(z), toPx(2.5) - toPx(-2.5), 2)
    }

    // ── 月台与侧殿前铺装：同规格、略亮的砖 ────
    drawBrickArea(ctx, -26, -30, 26, 12, 3, '#cbc9bf', '#918f86', rand)
    drawBrickArea(ctx, -46, 22, 46, 46, 3, '#c4c3ba', '#8e8c83', rand)
    drawBrickArea(ctx, -50, -20, -26, 4, 3, '#c4c3ba', '#8e8c83', rand)
    drawBrickArea(ctx, 26, -20, 50, 4, 3, '#c4c3ba', '#8e8c83', rand)

    // ── 院内四角草地：与绿环同色系 ────────────
    for (const [x0, z0, x1, z1] of [
      [-56, 22, -46, 40],
      [46, 22, 56, 40],
      [-56, -46, -46, -24],
      [46, -46, 56, -24]
    ] as const) {
      ctx.fillStyle = '#47683c'
      ctx.fillRect(toPx(x0), toPx(z0), toPx(x1) - toPx(x0), toPx(z1) - toPx(z0))
    }

    // ── 墙根阴影：让墙体与地面衔接更自然 ──────
    const shadow = ctx.createLinearGradient(0, toPx(-52), 0, toPx(-40))
    shadow.addColorStop(0, 'rgba(30, 26, 20, 0.5)')
    shadow.addColorStop(1, 'rgba(30, 26, 20, 0)')
    ctx.fillStyle = shadow
    ctx.fillRect(toPx(-56), toPx(-52), toPx(56) - toPx(-56), toPx(-40) - toPx(-52))
  }

  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  texture.anisotropy = 8
  return texture
}
