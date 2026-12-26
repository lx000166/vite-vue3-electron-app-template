/**
 * 港景场景 — 共享类型定义
 *
 * HarborContext 由 HarborRuntime 从 TresJS 上下文组装，
 * 传给各世界模块（world/*.ts）与后续渲染管线使用。
 */
import type { Group, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { HarborLayout } from './data/layout'
import type { HarborPalette } from './data/palette'
import type { HarborMaterials } from './materials/toon'

/** 世界模块挂载点（沿用原版 scene 顶层分组命名） */
export type HarborRootName =
  'terrain' | 'landscape' | 'buildings' | 'props' | 'boats' | 'water' | 'fx'

/** 每帧更新回调（elapsed、delta 单位为秒） */
export type HarborUpdateFn = (elapsed: number, delta: number) => void

/**
 * 港景场景上下文（对应原版上下文对象）
 *
 * 当前阶段包含基础世界模块所需字段；后续接入反射、后处理、
 * 纹理与统一 uniforms 时在此扩展。
 */
export interface HarborContext {
  /** TresCanvas 托管的场景 */
  scene: Scene
  /** 当前透视相机（来自 Tres activeCamera） */
  camera: PerspectiveCamera
  /** TresCanvas 托管的渲染器 */
  renderer: WebGLRenderer
  /** 布局数据（坐标、区域、道具点位） */
  layout: HarborLayout
  /** 配色表 */
  palette: HarborPalette
  /** 共享材质库（当前为 toon 材质缓存） */
  materials: HarborMaterials
  /** 取得 / 创建指定名称的世界模块分组 */
  root(name: HarborRootName): Group
  /** 注册每帧更新回调 */
  onUpdate(fn: HarborUpdateFn): void
  /** 推进一次更新回调 */
  update(elapsed: number, delta: number): void
  /** 移除本上下文创建的分组并释放自建 GPU 资源 */
  dispose(): void
}

/** 世界模块签名：在 HarborContext 上构建并挂载世界内容 */
export type HarborWorldModule = (ctx: HarborContext) => void
