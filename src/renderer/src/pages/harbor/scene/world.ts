/**
 * 港景世界 — 世界模块组合根
 *
 * 按原版的模块边界依次构建场景；当前阶段只接入 terrain 基础体块与 water 占位，
 * landscape / buildings / props / boats / fx 将在后续阶段逐步接入。
 */
import type { HarborContext } from './types'
import { buildTerrain } from './world/terrain'
import { buildWater } from './world/water'

/**
 * 构建港景世界并挂载到 HarborContext 的场景分组
 *
 * @param ctx 港景上下文
 */
export function buildHarborWorld(ctx: HarborContext): void {
  buildTerrain(ctx)
  buildWater(ctx)
}
