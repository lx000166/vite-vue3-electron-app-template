/**
 * harborCameraLimits — 港景镜头控制面板与 composable 共享的量程
 *
 * 俯仰与世界 Y 高度的范围与页面 OrbitControls 的约束一致：
 * - 俯仰（机位仰角）限制为 0°–90°（用户 2026-12-28 更新；对应控件极角 0°–90°）
 * - 世界 Y 高度为相对初始 target.y 的偏移，限制在 ±30m
 */
export const HARBOR_CAMERA_LIMITS = {
  /** 相机相对目标点的最低仰角（度）：0°（水平视角） */
  minPitch: 0,
  /** 相机相对目标点的最高仰角（度） */
  maxPitch: 90,
  /** 俯仰滑杆步进（度） */
  pitchStep: 0.5,
  /** 视距下限（米） */
  minDistance: 10,
  /** 视距上限（米） */
  maxDistance: 320,
  /** 视距滑杆步进（米） */
  distanceStep: 1,
  /** 世界 Y 相对高度下限（米） */
  minHeight: -30,
  /** 世界 Y 相对高度上限（米） */
  maxHeight: 30,
  /** 世界 Y 高度滑杆步进（米） */
  heightStep: 0.5
} as const
