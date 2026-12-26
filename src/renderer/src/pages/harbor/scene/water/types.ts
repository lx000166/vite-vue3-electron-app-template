/**
 * 港景 water — 内部共享类型
 */

/** 海床高度场：输入世界 x/z，返回该处海床高度 y（原版 n2 内的 r / t2、jx 的 e） */
export type HarborSeabedHeight = (x: number, z: number) => number
