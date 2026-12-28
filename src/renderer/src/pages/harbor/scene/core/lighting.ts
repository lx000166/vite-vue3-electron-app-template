/**
 * 港景光照模式 — 控制面板之外的光照 / 天空盒切换契约
 *
 * 两种模式：
 * - harbor：原版程序化天空穹顶 + 原版半球光 / 暖主光（进入页面默认）
 * - morning：按需加载 Morning Sky EXR 作为背景与环境贴图，隐藏天空穹顶，切换到晨光灯光
 *
 * 本文件只放类型、标签与灯光预设，供 HarborRuntime 与左上角切换按钮共用，避免参数漂移。
 */

/** 港景光照 / 天空盒模式 */
export type HarborLightingMode = 'harbor' | 'morning'

/** 光照切换的异步状态（error 时运行时已回退到港景晴空） */
export type HarborLightingStatus = 'loading' | 'ready' | 'error'

/** 页面与运行时之间的光照状态快照 */
export interface HarborLightingState {
  /** 当前展示的模式：加载中为请求目标 morning；失败回退后为实际生效的 harbor */
  mode: HarborLightingMode
  /** 当前切换状态 */
  status: HarborLightingStatus
  /** 失败时的用户可读提示；其余状态为 null */
  error: string | null
}

/** 一个光照模式的完整灯光预设 */
export interface HarborLightingPreset {
  /** 半球光天空色 */
  hemisphereSky: string
  /** 半球光地面反光色 */
  hemisphereGround: string
  /** 半球光强度 */
  hemisphereIntensity: number
  /** 暖色主平行光颜色 */
  sunColor: string
  /** 暖色主平行光强度 */
  sunIntensity: number
  /** 太阳方向（会归一化后 × 90 作为 DirectionalLight 位置） */
  sunDirection: readonly [number, number, number]
  /** 晨光 LDR 背景强度（颜色已按 ACES 压缩到 [0,1]）；港景晴空无场景背景，保留 1 */
  backgroundIntensity: number
  /** scene.environment 强度；港景晴空为 1 */
  environmentIntensity: number
  /**
   * EXR 天空背景 / 环境的欧拉旋转（弧度，XYZ 顺序）。
   * 港景默认机位朝下俯视，等距柱状贴图的天空带需要向上抬起一个 X 角，
   * 才能把 EXR 的云层与晨光区域带入画面，而不是只看到地平线以下的平色。
   */
  backgroundRotation: readonly [number, number, number]
}

/** 选项顺序与中文标签（左上角切换按钮用） */
export const HARBOR_LIGHTING_MODES: readonly HarborLightingMode[] = ['harbor', 'morning']

/** 两种模式的中文显示名 */
export const HARBOR_LIGHTING_LABELS: Record<HarborLightingMode, string> = {
  harbor: '港景晴空',
  morning: '晨光天空'
}

/** 运行时灯光预设（harbor 与原版模板参数完全一致，保证默认画面不变） */
export const HARBOR_LIGHTING_PRESETS: Record<HarborLightingMode, HarborLightingPreset> = {
  harbor: {
    hemisphereSky: '#d5f3f7',
    hemisphereGround: '#86bcc0',
    hemisphereIntensity: 1.75,
    sunColor: '#fff0d6',
    sunIntensity: 1.95,
    sunDirection: [0.5, 0.72, 0.36],
    backgroundIntensity: 1,
    environmentIntensity: 1,
    backgroundRotation: [0, 0, 0]
  },
  morning: {
    // 晨光：暖杏色天光 + 略低角度的金橙主光，暗部由偏冷的米灰地面反光托住
    hemisphereSky: '#ffe9d4',
    hemisphereGround: '#96a9a8',
    hemisphereIntensity: 1.65,
    sunColor: '#ffd2a1',
    sunIntensity: 2.1,
    sunDirection: [0.72, 0.56, 0.42],
    backgroundIntensity: 0.9,
    environmentIntensity: 0.6,
    // 默认 31° 俯视只采样到 EXR 下方平色区；向上抬起约 46° 并偏航，让斜向朝霞与晨光进入画面
    backgroundRotation: [-0.8, 0.8, 0]
  }
}
