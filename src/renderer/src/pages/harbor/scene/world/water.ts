/**
 * 港景水体 — 第一阶段占位
 *
 * 先以深色水体体积 + 水面平面占住 WATER_Y=0 的水位与港池区域，
 * 保留与码头、防波堤、台阶的正确高差关系。
 * 原版的自定义水面着色器、隔帧平面反射、雨滴涟漪与泡沫将在后续替换本文件的占位体块。
 */
import { BoxGeometry, Mesh, PlaneGeometry } from 'three'
import type { HarborContext } from '../types'

/**
 * 构建水体占位：水体体积（深色侧面）+ 水面（平面）
 *
 * @param ctx 港景上下文
 */
export function buildWater(ctx: HarborContext): void {
  const { layout: L } = ctx
  const { paint } = ctx.materials
  const palette = ctx.palette
  const root = ctx.root('water')

  // ── 港池范围：左码头右缘 → 底座右缘；后底座边 → 前码头后缘 ──
  const x0 = L.LEFT_QUAY.x1
  const x1 = L.BASE.half
  const z0 = -L.BASE.half
  const z1 = L.FRONT_QUAY.z0
  const width = x1 - x0
  const depth = z1 - z0
  const centerX = (x0 + x1) / 2
  const centerZ = (z0 + z1) / 2

  // ── 水体体积：海床 → 水面下方（顶面略低于水面，避免与水面 Z-fighting） ──
  const surfaceGap = 0.02
  const volumeHeight = L.WATER_Y - surfaceGap - L.SEABED_Y
  const volume = new Mesh(new BoxGeometry(width, volumeHeight, depth), paint(palette.waterMid))
  volume.name = 'water-volume-placeholder'
  volume.position.set(centerX, L.SEABED_Y + volumeHeight / 2, centerZ)
  root.add(volume)

  // ── 水面平面：位于 WATER_Y，旋转到水平 ────────
  const surfaceGeometry = new PlaneGeometry(width, depth)
  surfaceGeometry.rotateX(-Math.PI / 2)
  const surface = new Mesh(surfaceGeometry, paint(palette.water))
  surface.name = 'water-surface-placeholder'
  surface.position.set(centerX, L.WATER_Y, centerZ)
  root.add(surface)
}
