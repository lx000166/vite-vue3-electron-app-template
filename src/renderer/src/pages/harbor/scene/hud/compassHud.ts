/**
 * harbor 3D 指南针 HUD — 独立小场景 + 同 renderer 叠加层（做旧黄铜风玫瑰）
 *
 * 左下角只保留一枚手绘 3D 风玫瑰指针摆件：
 * - 六向主指针（±X / ±Y / ±Z）与多层做旧黄铜小刺，无实心表盘、无外圈圆环
 * - 金属/黄铜材质带污渍、氧化斑与磨损，与港景手绘 3 渲 2 画风一致
 *
 * 渲染方式：
 * - 不新开 WebGL 上下文：在 HarborRuntime 的主画面合成之后，用同一个 WebGLRenderer
 *   把小场景画到左下角 scissor 区域；仅清深度，不覆盖主画面颜色，天然与主场景融合
 * - 固定正交相机 + 固定补光的“小舞台”；每帧把主相机四元数的逆交给模型，
 *   让模型保持世界轴向，而锚点固定在屏幕像素位置
 * - 与主场景反射、阴影、云雾、雨幕和遮挡解耦；卸载时释放全部自建资源
 */
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  OrthographicCamera,
  Quaternion,
  Scene,
  Vector4,
  type WebGLRenderer
} from 'three'
import type { HarborPalette } from '../data/palette'
import type { HarborMaterials } from '../materials/toon'
import { createPointerCompass } from './pointerCompass'
import type { HarborCompassModel, HarborCompassModelContext } from './types'

/** HUD 展示区尺寸（CSS px；也是叠加渲染的 scissor 尺寸） */
const HUD_WIDTH = 220
const HUD_HEIGHT = 150
/** 展示区距窗口左 / 下边距（CSS px） */
const HUD_MARGIN_LEFT = 16
const HUD_MARGIN_BOTTOM = 14
/** 正交相机到模型平面的距离与裁剪范围 */
const CAMERA_Z = 600
const CAMERA_NEAR = 1
const CAMERA_FAR = 1200
/** 单枚风玫瑰在展示区内的中心位置（局部屏幕坐标：x 向右、y 向上，原点是展示区中心） */
const COMPASS_X = -HUD_WIDTH / 2 + 84
const COMPASS_Y = -HUD_HEIGHT / 2 + 82
/** 显示缩放：名义 76×70px 的模型放大 1.3 倍，让做旧与多层小刺在 1x 窗口下仍能读出 */
const COMPASS_SCALE = 1.3
/** 轻微悬浮的幅度（CSS px） */
const COMPASS_BOB = 0.9

/** HUD 展示层接口 */
export interface HarborCompassHud {
  /**
   * 在主场景合成到屏幕之后调用：更新朝向并叠加绘制风玫瑰指针
   *
   * @param renderer 港景共用渲染器
   * @param cameraQuaternion 港景主相机的世界四元数（会取逆驱动模型）
   * @param time HUD 连续时间（秒），仅用于轻微悬浮
   */
  render(renderer: WebGLRenderer, cameraQuaternion: Quaternion, time: number): void
  /** 释放模型自建的几何/材质/贴图与小场景 */
  dispose(): void
}

/**
 * 创建港景做旧黄铜风玫瑰 HUD 展示层
 *
 * @param materials 港景共享材质库（模型只借用，不释放）
 * @param palette 港景配色表
 * @returns HUD 展示层
 */
export function createHarborCompassHud(
  materials: HarborMaterials,
  palette: HarborPalette
): HarborCompassHud {
  const scene = new Scene()
  const camera = new OrthographicCamera(
    -HUD_WIDTH / 2,
    HUD_WIDTH / 2,
    HUD_HEIGHT / 2,
    -HUD_HEIGHT / 2,
    CAMERA_NEAR,
    CAMERA_FAR
  )
  camera.position.set(0, 0, CAMERA_Z)
  camera.lookAt(0, 0, 0)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()

  // ── HUD 小舞台灯光：沿用港景主场景的暖主光 + 冷补光色温，固定在屏幕空间 ──
  // 模型已去掉自发光，实机确认后把强度与主光中性度略微提亮，让旧黄铜的亮面与暗层在 1x 下都能读出。
  scene.add(new HemisphereLight('#d9f6f8', '#8ec2c5', 2))
  const keyLight = new DirectionalLight('#fff4df', 2.15)
  keyLight.position.set(-45, 70, 60)
  scene.add(keyLight)
  // 一点冷色补光让背光面仍有手绘水彩的通透感，不抢暖色主光
  const fillLight = new DirectionalLight('#9fe1e0', 0.42)
  fillLight.position.set(55, -8, 40)
  scene.add(fillLight)

  // ── 构建做旧黄铜风玫瑰模型（共享材质库 / 配色表） ──
  const modelContext: HarborCompassModelContext = { materials, palette }
  let pointerModel: HarborCompassModel | null = null
  try {
    pointerModel = createPointerCompass(modelContext)
  } catch (error) {
    // 模型构建失败不应拖垮整个港景；清理已建模型并把 HUD 留空
    pointerModel?.dispose()
    pointerModel = null
    console.error('[harbor] 指南针 HUD 模型构建失败', error)
  }

  const pointerAnchor = new Group()
  pointerAnchor.name = 'harbor-compass-pointer-anchor'
  pointerAnchor.position.set(COMPASS_X, COMPASS_Y, 0)
  pointerAnchor.scale.setScalar(COMPASS_SCALE)
  if (pointerModel) pointerAnchor.add(pointerModel.root)
  scene.add(pointerAnchor)

  // ── 每帧复用的临时对象（避免在渲染回调里反复分配） ──
  /** 主相机世界四元数的逆，供两枚模型共享 */
  const inverseCameraQuaternion = new Quaternion()

  // ── 渲染器状态缓存（用于把共用 renderer 完整还原给主流程） ──
  const savedViewport = new Vector4()
  const savedScissor = new Vector4()

  /** 释放 HUD 自建资源：先释放模型，再断开场景引用 */
  function dispose(): void {
    pointerModel?.dispose()
    pointerModel = null
    pointerAnchor.clear()
    scene.clear()
  }

  /** 叠加渲染（见文件头说明；在主场景 post 之后调用） */
  function render(renderer: WebGLRenderer, cameraQuaternion: Quaternion, time: number): void {
    if (!pointerModel) return
    // ── 朝向与轻微悬浮 ──
    inverseCameraQuaternion.copy(cameraQuaternion).invert()
    pointerAnchor.position.y = COMPASS_Y + Math.sin(time * 0.68) * COMPASS_BOB
    pointerModel.update(inverseCameraQuaternion, time)

    const savedViewportState = savedViewport
    const savedScissorState = savedScissor
    const savedScissorTest = renderer.getScissorTest()
    const savedAutoClear = renderer.autoClear
    const savedTarget = renderer.getRenderTarget()
    renderer.getViewport(savedViewportState)
    renderer.getScissor(savedScissorState)

    try {
      renderer.setRenderTarget(null)
      renderer.autoClear = false
      renderer.setViewport(HUD_MARGIN_LEFT, HUD_MARGIN_BOTTOM, HUD_WIDTH, HUD_HEIGHT)
      renderer.setScissor(HUD_MARGIN_LEFT, HUD_MARGIN_BOTTOM, HUD_WIDTH, HUD_HEIGHT)
      renderer.setScissorTest(true)
      renderer.clearDepth()
      renderer.render(scene, camera)
    } finally {
      renderer.setRenderTarget(savedTarget)
      renderer.setScissorTest(savedScissorTest)
      renderer.setScissor(
        savedScissorState.x,
        savedScissorState.y,
        savedScissorState.z,
        savedScissorState.w
      )
      renderer.setViewport(
        savedViewportState.x,
        savedViewportState.y,
        savedViewportState.z,
        savedViewportState.w
      )
      renderer.autoClear = savedAutoClear
    }
  }

  return { render, dispose }
}
