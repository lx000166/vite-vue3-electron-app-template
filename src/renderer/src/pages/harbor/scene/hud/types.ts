/**
 * harbor HUD 3D 摆件 — 模型工厂与展示层之间的契约
 *
 * 指南针不再使用 SVG/DOM 仪表，而是作为港景里的两枚手绘 3D 小摆件，
 * 由 HarborRuntime 在同一 WebGLRenderer 的主画面合成之后叠加渲染：
 * - 共享同一份港景 toon 材质库与配色表，保证与主场景画风一致
 * - 独立的小型展示场景与正交相机，固定在屏幕左下角（1 局部单位 = 1 CSS 像素）
 * - 不参与主场景的反射、阴影、遮挡与天气粒子
 */
import type { Group, Quaternion } from 'three'
import type { HarborMaterials } from '../materials/toon'
import type { HarborPalette } from '../data/palette'

/** 模型工厂可用的港景共享资源（只读借用；模型不得 dispose 共享材质） */
export interface HarborCompassModelContext {
  /** 港景共享材质库：paint / textured / unlit 等均为运行时统一持有的缓存材质 */
  materials: HarborMaterials
  /** 港景配色表（PAL） */
  palette: HarborPalette
}

/**
 * 一个可独立构建与释放的 3D 指南针模型
 *
 * 坐标约定（局部单位 = CSS 像素）：
 * - 原点在模型中心；**X = 东（+X）、Y = 上（+Y）、Z = 南（+Z）**
 * - 展示层把 root 放进一个固定在屏幕位置、不旋转的锚点组里
 * - 模型内部需要跟随世界朝向的内容，在 update 中用 inverseCameraQuaternion 旋转；
 *   固定朝向屏幕的内容（如玻璃球轮廓环）不要跟随旋转
 */
export interface HarborCompassModel {
  /** 锚点组内的根节点；root 本身不旋转 */
  readonly root: Group
  /** 名义占位宽度（CSS px；含外伸部分，供展示层布局） */
  readonly width: number
  /** 名义占位高度（CSS px；含上下外伸部分，供展示层布局） */
  readonly height: number
  /**
   * 每帧更新（展示层在 HUD 渲染前调用）
   *
   * @param inverseCameraQuaternion 港景主相机世界四元数的逆（相机朝向 → 模型朝向）
   * @param time HUD 自己的连续时间（秒；用于轻微的悬浮/呼吸与标签排序，不驱动指南针方位）
   */
  update(inverseCameraQuaternion: Quaternion, time: number): void
  /** 释放本模型直接创建的几何、材质与贴图（共享材质库中的材质由运行时释放） */
  dispose(): void
}
