/**
 * 港景画质档位 — 控制面板与 HarborRuntime 共享的档位定义
 *
 * 运行时保留原有 5 档 DPR/MSAA 自适应；控制面板提供「自动 + 5 个手动档位」：
 * - auto：由运行时按帧时间在 0–4 档之间自动升降（进入页面时的默认模式）
 * - 0–4：手动固定档位，停止自动升降，直到切回 auto
 * - URL `?q=0..4`：调试固定档位，优先级最高，面板只读
 *
 * 性能优化 5.1（第一梯队）后的档位预算：
 * - 内部渲染比例 0.8–0.95，最高档基准 1.0；最高档再按系统 DPR 放大，但封顶 1.25（不再到 1.5–2）
 * - MSAA 最高 2×，不再默认开启 4×；最低两档关闭 MSAA，改由合成 pass 内 FXAA 平滑边缘
 * - 阴影图 2048²（低档 1024²/1536²），预热后低频刷新（12/20 帧）
 */

/** 画质档位编号（与运行时 QUALITY_LEVELS 下标一致） */
export type HarborQualityLevel = 0 | 1 | 2 | 3 | 4

/** 单档画质参数：内部渲染比例、主 RT MSAA / FXAA 与阴影预算 */
export interface HarborQualityLevelSpec {
  /** 内部渲染比例基准；4 档会再乘系统 DPR（限制在 1–1.25），实际像素比仍以运行时状态为准 */
  pr: number
  /** 主 RT 的 MSAA samples；0 表示关闭 MSAA */
  samples: number
  /** 是否在合成 pass 内启用 FXAA（低档 0× MSAA 时开启） */
  fxaa: boolean
  /** 方向光阴影图边长（像素） */
  shadowMapSize: number
  /** 阴影图刷新间隔（帧；预热/光照/档位/视口变化时仍会立即刷新） */
  shadowInterval: number
}

/** 5 档画质参数（自动模式在这些档位之间升降） */
export const HARBOR_QUALITY_LEVELS: readonly HarborQualityLevelSpec[] = [
  { pr: 0.8, samples: 0, fxaa: true, shadowMapSize: 1024, shadowInterval: 20 },
  { pr: 0.85, samples: 0, fxaa: true, shadowMapSize: 1536, shadowInterval: 20 },
  { pr: 0.9, samples: 2, fxaa: false, shadowMapSize: 2048, shadowInterval: 12 },
  { pr: 0.95, samples: 2, fxaa: false, shadowMapSize: 2048, shadowInterval: 12 },
  { pr: 1, samples: 2, fxaa: false, shadowMapSize: 2048, shadowInterval: 12 }
]

/** 5 档的显示名称（从最低到最高） */
export const HARBOR_QUALITY_LABELS: Record<HarborQualityLevel, string> = {
  0: '流畅',
  1: '轻量',
  2: '均衡',
  3: '清晰',
  4: '精细'
}

/** 按从低到高排序的档位列表（模板循环用） */
export const HARBOR_QUALITY_LEVELS_ORDERED: readonly HarborQualityLevel[] = [0, 1, 2, 3, 4]

/** 自动模式的起始档位（与原版默认档位一致） */
export const HARBOR_DEFAULT_AUTO_QUALITY_LEVEL: HarborQualityLevel = 2

/** 页面传给运行时的画质模式：auto 或手动固定档位 */
export type HarborQualityMode = 'auto' | HarborQualityLevel

/** 运行时实际生效的模式（url 表示被 ?q= 调试参数固定） */
export type HarborQualityApplyMode = 'auto' | 'manual' | 'url'

/** 运行时回传给页面的当前画质快照 */
export interface HarborQualityState {
  /** 当前实际档位 */
  level: HarborQualityLevel
  /** 当前实际像素比（含最高档的系统 DPR 放大，最高 1.25） */
  pixelRatio: number
  /** 当前主 RT 的 MSAA 采样数 */
  samples: number
  /** 当前是否启用合成 pass 的 FXAA */
  fxaa: boolean
  /** 当前实际生效的模式 */
  mode: HarborQualityApplyMode
}
