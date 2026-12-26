/**
 * 港景地形 — 构建作用域类型
 *
 * 把原版各函数共享的上下文 (s)、根组 (t)、砌体累加器 (e) 与湿地面材质工厂打包，
 * 供 quayWalls / quayDeck / landingSteps / slipway / details 各子构建器使用。
 */
import type { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { MasonryBuilder } from './masonryBuilder'
import type { HarborTerrainOwnership } from './ownership'
import type { HarborWetGroundFactory } from './wetGround'

/** 一次地形构建的共享作用域 */
export interface HarborTerrainScope {
  /** 港景构建上下文（原版 s） */
  ctx: HarborBuildContext
  /** 地形根组（原版 s.root('terrain')，name = 'terrain'） */
  root: Group
  /** 本模块自有资源登记表 */
  owned: HarborTerrainOwnership
  /** 砌体顶点色累加器（原版 cu 实例 e） */
  masonry: MasonryBuilder
  /** 湿地面材质工厂（原版 yc） */
  wetGround: HarborWetGroundFactory
}
