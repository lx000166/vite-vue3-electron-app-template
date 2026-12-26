/**
 * boats 贴图图集 — 原版 Fx / Cn / Yd 的 CanvasTexture 移植
 *
 * 一张 1024×1024 图集同时承载：四艘船的船名/注册号、海图桌海图、潮汐表、
 * 三张渔获照片、大渔旗、仪表盘与护身符。所有绘制回调与字体字符串均与原版一致，
 * 纹理通过 ctx.geo.canvasTexture 创建，sRGB 与 anisotropy=8，由几何工具统一释放。
 */
import type { CanvasTexture } from 'three'
import type { HarborBuildContext } from '../core/buildContext'

/** 原版 FONT（无衬线：原生和/日文/中文回退） */
export const BOAT_FONT = '"Yu Gothic", "Meiryo", "Microsoft YaHei", "MS Gothic", sans-serif'
/** 原版 FONT_SERIF（衬线：船名/海图标题/护身符） */
export const BOAT_FONT_SERIF = '"Yu Mincho", "MS Mincho", "SimSun", serif'

/** 图集内一块矩形的像素范围及归一化 UV 范围 */
export interface TextureRect {
  x: number
  y: number
  w: number
  h: number
  u0: number
  u1: number
  v0: number
  v1: number
}

/** 图集内所有区域的键名 */
export type BoatAtlasKey =
  | 'name_angler'
  | 'name_fisher'
  | 'name_small'
  | 'name_skiff'
  | 'num_angler'
  | 'num_fisher'
  | 'num_small'
  | 'chart'
  | 'tide'
  | 'photo0'
  | 'photo1'
  | 'photo2'
  | 'flag'
  | 'gauges'
  | 'omamori'

/** 原版 Cn(s,t,e,n,i)：登记像素区域并推导翻转 Y 的 UV */
function makeAtlasRect(x: number, y: number, w: number, h: number): TextureRect {
  return {
    x,
    y,
    w,
    h,
    u0: x / 1024,
    u1: (x + w) / 1024,
    v0: 1 - (y + h) / 1024,
    v1: 1 - y / 1024
  }
}

/** 原版 Xe：图集区域表（布局顺序与原版 Yd 一致） */
export const BOAT_ATLAS: Record<BoatAtlasKey, TextureRect> = {
  name_angler: makeAtlasRect(0, 0, 512, 96),
  name_fisher: makeAtlasRect(512, 0, 512, 96),
  name_small: makeAtlasRect(0, 96, 512, 96),
  name_skiff: makeAtlasRect(512, 96, 512, 96),
  num_angler: makeAtlasRect(0, 192, 384, 64),
  num_fisher: makeAtlasRect(384, 192, 384, 64),
  num_small: makeAtlasRect(0, 256, 384, 64),
  chart: makeAtlasRect(0, 320, 320, 320),
  tide: makeAtlasRect(320, 320, 256, 320),
  photo0: makeAtlasRect(576, 320, 144, 176),
  photo1: makeAtlasRect(720, 320, 144, 176),
  photo2: makeAtlasRect(864, 320, 144, 176),
  flag: makeAtlasRect(0, 640, 512, 320),
  gauges: makeAtlasRect(576, 512, 256, 96),
  omamori: makeAtlasRect(848, 512, 64, 112)
}

/**
 * 绘制一艘船及船上陈设共用的 1024×1024 图集。
 * 对应原版 Fx(s)，绘制回调逐句移植。
 *
 * @param ctx 港景构建上下文（使用 ctx.geo.canvasTexture）
 * @returns sRGB CanvasTexture（由 ctx.geo 持有，卸载时统一释放）
 */
export function createBoatAtlasTexture(ctx: HarborBuildContext): CanvasTexture {
  return ctx.geo.canvasTexture(1024, 1024, (g) => {
    g.clearRect(0, 0, 1024, 1024)
    g.textAlign = 'center'
    g.textBaseline = 'middle'

    // ── 船名 / 注册号：区域居中，留 16px 边距 ─────────────
    const text = (key: BoatAtlasKey, value: string, color: string, font: string): void => {
      const rect = BOAT_ATLAS[key]
      g.fillStyle = color
      g.font = font
      g.fillText(value, rect.x + rect.w / 2, rect.y + rect.h / 2 + 4, rect.w - 16)
    }
    text('name_angler', '\u6C50 \u98A8 \u4E38', '#1f4766', `bold 76px ${BOAT_FONT_SERIF}`)
    text('name_fisher', '\u7B2C\u4E09\u306F\u308B\u304B', '#1f3550', `bold 72px ${BOAT_FONT_SERIF}`)
    text('name_small', '\u3064\u3070\u3081\u4E38', '#1f5c5a', `bold 74px ${BOAT_FONT_SERIF}`)
    text('name_skiff', '\u3053\u306F\u308B', '#2c5f86', `bold 78px ${BOAT_FONT}`)
    text('num_angler', 'SM3-2718', '#2b3b47', `bold 46px ${BOAT_FONT}`)
    text('num_fisher', 'SM3-0531', '#2b3b47', `bold 46px ${BOAT_FONT}`)
    text('num_small', 'SM2-1204', '#2b3b47', `bold 46px ${BOAT_FONT}`)

    // ── 海图：等深线、陆地、暗礁、指北针与题字 ───────────
    let rect = BOAT_ATLAS.chart
    g.fillStyle = '#eef4e6'
    g.fillRect(rect.x, rect.y, rect.w, rect.h)
    g.save()
    g.beginPath()
    g.rect(rect.x, rect.y, rect.w, rect.h)
    g.clip()
    g.translate(rect.x, rect.y)
    for (let band = 4; band > 0; band--) {
      g.strokeStyle = `rgba(60,130,160,${0.25 + band * 0.08})`
      g.lineWidth = 2
      g.beginPath()
      for (let i = 0; i <= 40; i++) {
        const x = i * 8
        const y = 110 + band * 38 + Math.sin(i * 0.33 + band) * 14 + Math.sin(i * 0.9) * 5
        if (i) g.lineTo(x, y)
        else g.moveTo(x, y)
      }
      g.stroke()
    }
    g.fillStyle = '#e3cf93'
    g.beginPath()
    g.moveTo(0, 0)
    g.lineTo(320, 0)
    g.lineTo(320, 70)
    ;[
      [270, 82],
      [240, 60],
      [200, 96],
      [170, 88],
      [150, 130],
      [110, 112],
      [70, 140],
      [40, 120],
      [0, 150]
    ].forEach(([x, y]) => g.lineTo(x, y))
    g.closePath()
    g.fill()
    g.strokeStyle = '#7a6a45'
    g.lineWidth = 3
    g.stroke()
    g.fillStyle = '#33586b'
    g.font = `16px ${BOAT_FONT}`
    for (let i = 0; i < 26; i++)
      g.fillText(String(3 + ((i * 7) % 23)), 22 + ((i * 97) % 280), 170 + ((i * 53) % 130))
    g.font = `bold 22px ${BOAT_FONT_SERIF}`
    g.fillText('\u6C50\u898B\u6E2F \u6D77\u56F3', 90, 34)
    g.strokeStyle = '#c4544a'
    g.lineWidth = 3
    g.setLineDash([10, 6])
    g.beginPath()
    g.moveTo(150, 140)
    g.quadraticCurveTo(190, 210, 280, 260)
    g.stroke()
    g.setLineDash([])
    g.strokeStyle = '#33586b'
    g.lineWidth = 2
    g.beginPath()
    g.arc(258, 180, 30, 0, 7)
    g.moveTo(258, 142)
    g.lineTo(258, 218)
    g.moveTo(220, 180)
    g.lineTo(296, 180)
    g.stroke()
    g.restore()

    // ── 潮汐表：标题条、日期/满潮/干潮三列 ───────────────
    rect = BOAT_ATLAS.tide
    g.fillStyle = '#fbfaf1'
    g.fillRect(rect.x, rect.y, rect.w, rect.h)
    g.fillStyle = '#1f4766'
    g.fillRect(rect.x, rect.y, rect.w, 46)
    g.fillStyle = '#fff'
    g.font = `bold 28px ${BOAT_FONT}`
    g.fillText('\u6F6E\u6C50\u8868 \u4E03\u6708', rect.x + 128, rect.y + 25)
    g.strokeStyle = '#9ab'
    g.lineWidth = 2
    g.font = `20px ${BOAT_FONT}`
    const tideRows: Array<[string, string, string]> = [
      ['\u65E5', '\u6E80\u6F6E', '\u5E72\u6F6E'],
      ['18', '05:12', '11:30'],
      ['19', '05:58', '12:14'],
      ['20', '06:41', '12:55'],
      ['21', '07:23', '13:36'],
      ['22', '08:05', '14:18'],
      ['23', '08:49', '15:02'],
      ['24', '09:37', '15:51']
    ]
    tideRows.forEach((row, index) => {
      const y = rect.y + 66 + index * 33
      g.beginPath()
      g.moveTo(rect.x + 8, y + 16)
      g.lineTo(rect.x + 248, y + 16)
      g.stroke()
      g.fillStyle = index === 3 ? '#c4544a' : '#2b3b47'
      g.fillText(row[0], rect.x + 40, y)
      g.fillText(row[1], rect.x + 112, y)
      g.fillText(row[2], rect.x + 200, y)
    })

    // ── 三条渔获照片：鱼身、尾鳍、背鳍、眼睛与说明 ───────
    const fish = (x: number, y: number, s: number, body: string, accent: string): void => {
      g.fillStyle = body
      g.beginPath()
      g.ellipse(x, y, 40 * s, 17 * s, 0, 0, 7)
      g.fill()
      g.beginPath()
      g.moveTo(x - 36 * s, y)
      g.lineTo(x - 58 * s, y - 17 * s)
      g.lineTo(x - 58 * s, y + 17 * s)
      g.fill()
      g.fillStyle = accent
      g.beginPath()
      g.moveTo(x - 8 * s, y - 15 * s)
      g.lineTo(x + 10 * s, y - 28 * s)
      g.lineTo(x + 18 * s, y - 14 * s)
      g.fill()
      g.fillStyle = '#fff'
      g.beginPath()
      g.arc(x + 26 * s, y - 4 * s, 5 * s, 0, 7)
      g.fill()
      g.fillStyle = '#222'
      g.beginPath()
      g.arc(x + 27 * s, y - 4 * s, 2.5 * s, 0, 7)
      g.fill()
    }
    const photos: Array<[string, string, string, string]> = [
      ['#7fc4d6', '#d9493f', '#b8624c', '\u771F\u9BDB 62cm'],
      ['#d8b488', '#5d6b73', '#3e7fa6', '\u9C78 71cm'],
      ['#9fd6c4', '#3e7fa6', '#2c4a63', '\u5927\u6F01\uFF01']
    ]
    photos.forEach(([bg, body, accent, label], index) => {
      const photo = BOAT_ATLAS[`photo${index}` as 'photo0' | 'photo1' | 'photo2']
      g.fillStyle = '#fffef8'
      g.fillRect(photo.x, photo.y, photo.w, photo.h)
      g.fillStyle = bg
      g.fillRect(photo.x + 9, photo.y + 9, photo.w - 18, photo.h - 46)
      g.fillStyle = 'rgba(255,255,255,0.5)'
      g.fillRect(photo.x + 9, photo.y + 92, photo.w - 18, 12)
      fish(photo.x + 78, photo.y + 72, 1.05, body, accent)
      g.fillStyle = '#44525c'
      g.font = `18px ${BOAT_FONT}`
      g.fillText(label, photo.x + photo.w / 2, photo.y + photo.h - 18)
    })

    // ── 大渔旗：蓝底、红色放射光芒、黄色圆与白字 ─────────
    rect = BOAT_ATLAS.flag
    g.save()
    g.beginPath()
    g.rect(rect.x, rect.y, rect.w, rect.h)
    g.clip()
    g.translate(rect.x, rect.y)
    g.fillStyle = '#2f6f9e'
    g.fillRect(0, 0, 512, 320)
    g.fillStyle = '#d9493f'
    for (let i = 0; i < 12; i++) {
      const angle = -Math.PI + (i / 11) * Math.PI
      g.beginPath()
      g.moveTo(256, 250)
      g.lineTo(256 + Math.cos(angle - 0.07) * 440, 250 + Math.sin(angle - 0.07) * 440)
      g.lineTo(256 + Math.cos(angle + 0.07) * 440, 250 + Math.sin(angle + 0.07) * 440)
      g.fill()
    }
    g.fillStyle = '#f6cf3a'
    g.beginPath()
    g.arc(256, 250, 70, 0, 7)
    g.fill()
    g.fillStyle = '#f4fffc'
    for (let i = 0; i < 7; i++) {
      g.beginPath()
      g.arc(20 + i * 80, 312, 48, Math.PI, 0)
      g.fill()
    }
    g.font = `900 150px ${BOAT_FONT_SERIF}`
    g.lineWidth = 14
    g.strokeStyle = '#1d3350'
    g.strokeText('\u5927\u6F01', 256, 135)
    g.fillStyle = '#fffdf2'
    g.fillText('\u5927\u6F01', 256, 135)
    g.restore()

    // ── 仪表盘：深色底板与三个指针仪表 ────────────────────
    rect = BOAT_ATLAS.gauges
    g.fillStyle = '#2c3a45'
    g.fillRect(rect.x, rect.y, rect.w, rect.h)
    for (let i = 0; i < 3; i++) {
      const x = rect.x + 45 + i * 83
      const y = rect.y + 50
      g.fillStyle = '#eef4ee'
      g.beginPath()
      g.arc(x, y, 34, 0, 7)
      g.fill()
      g.strokeStyle = '#d9a94e'
      g.lineWidth = 5
      g.stroke()
      g.strokeStyle = '#2b2f33'
      g.lineWidth = 2
      for (let tick = 0; tick < 8; tick++) {
        const angle = 2.4 + tick * 0.66
        g.beginPath()
        g.moveTo(x + Math.cos(angle) * 24, y + Math.sin(angle) * 24)
        g.lineTo(x + Math.cos(angle) * 30, y + Math.sin(angle) * 30)
        g.stroke()
      }
      g.strokeStyle = '#d9493f'
      g.lineWidth = 3
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + Math.cos(3.4 + i) * 24, y + Math.sin(3.4 + i) * 24)
      g.stroke()
    }

    // ── 护身符：红色锦囊、浅金内签与「海上安全」 ─────────
    rect = BOAT_ATLAS.omamori
    g.fillStyle = '#d9493f'
    g.beginPath()
    g.moveTo(rect.x + 14, rect.y + 4)
    g.lineTo(rect.x + 50, rect.y + 4)
    g.lineTo(rect.x + 60, rect.y + 24)
    g.lineTo(rect.x + 60, rect.y + 108)
    g.lineTo(rect.x + 4, rect.y + 108)
    g.lineTo(rect.x + 4, rect.y + 24)
    g.fill()
    g.fillStyle = '#ffe2a0'
    g.fillRect(rect.x + 18, rect.y + 30, 28, 72)
    g.fillStyle = '#8a2a24'
    g.font = `bold 16px ${BOAT_FONT_SERIF}`
    ;['\u6D77', '\u4E0A', '\u5B89', '\u5168'].forEach((char, index) =>
      g.fillText(char, rect.x + 32, rect.y + 40 + index * 17)
    )
  })
}
