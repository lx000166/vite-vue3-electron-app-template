/**
 * 港景画质档位 — 控制面板与 HarborRuntime 共享的档位定义
 *
 * 运行时保留原有 5 档 DPR/MSAA 自适应；控制面板提供「自动 + 5 个手动档位」：
 * - auto：由运行时按帧时间在 0–4 档之间自动升降（进入页面时的默认模式）
 * - 0–4：手动固定档位，停止自动升降，直到切回 auto
 * - URL `?q=0..4`：调试固定档位，优先级最高，面板只读
 */

/** 画质档位编号（与运行时 QUALITY_LEVELS 下标一致） */
export type HarborQualityLevel = 0 | 1 | 2 | 3 | 4

/** 单档画质参数：DPR 与主渲染目标 MSAA 采样数 */
export interface HarborQualityLevelSpec {
  /** 固定像素比；4 档会按系统 DPR 在 1.5–2 之间取值 */
  pr: number
  /** 主 RT 的 MSAA samples */
  samples: number
}

/** 原有 5 档画质参数（自动模式在这些档位之间升降） */
export const HARBOR_QUALITY_LEVELS: readonly HarborQualityLevelSpec[] = [
  { pr: 0.8, samples: 2 },
  { pr: 0.9, samples: 2 },
  { pr: 1, samples: 2 },
  { pr: 1.25, samples: 4 },
  { pr: 1.5, samples: 4 }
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
  /** 当前实际像素比（最高档跟随系统 DPR，可能为小数） */
  pixelRatio: number
  /** 当前主 RT 的 MSAA 采样数 */
  samples: number
  /** 当前实际生效的模式 */
  mode: HarborQualityApplyMode
}
