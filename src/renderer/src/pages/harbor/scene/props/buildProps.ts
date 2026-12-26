/**
 * 港景道具总装 — 原版 props 模块 Rx 的 TypeScript 入口
 *
 * 构建顺序严格对应原版 Rx：
 * 1. mx  → 灯柱 / 系泊高杆（buildHarborLamps）
 * 2. xx  → 泡沫鱼箱 / 塑料周转箱 / 木托盘（buildFishBoxes）
 * 3. _x  → 晾网架 / 绞盘 / 吊杆 / 浮标 / 仓库外墙挂饰（buildQuayEquipment）
 * 4. Mx  → 自动售货机（buildVendingMachine）
 * 5. wx  → 招牌 / 警示牌 / 风向袋 / 渔旗 / 串旗（buildSignsAndFlags）
 * 6. Ex  → 乐器箱 / 乐谱 / 透明沙滩伞（buildInstrumentCases）
 *
 * 根 Group 只返回、不加入 scene；由 HarborProps.vue 通过 primitive 挂载。
 * 所有共享材质与 kit 几何仍由 HarborRuntime 统一释放；本模块自建的非共享几何由
 * HarborPropRegistry 登记，经 disposeHarborProps 在卸载时释放。
 */
import { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { buildFishBoxes } from './fishBoxes'
import { buildInstrumentCases } from './instrumentCases'
import { buildHarborLamps } from './lamps'
import { disposeHarborProps, bindPropRegistry, createPropFx, createPropRegistry } from './propKit'
import { buildQuayEquipment } from './quayEquipment'
import { buildSignsAndFlags } from './signsFlags'
import { buildVendingMachine } from './vendingMachine'

/**
 * 构建港景全部原版道具根组（原版 Rx）
 *
 * 不会把根组添加到 scene；返回根组 `name = 'props'`、`userData.batchRoot = true`。
 * 若任一子段抛错，会先释放本次已登记的自建资源再原样抛出。
 *
 * @param ctx 运行时共享构建上下文（材质库、几何工具、布局/配色、FX 与动态状态）
 * @returns 名为 props 的根 Group
 */
export function buildHarborProps(ctx: HarborBuildContext): Group {
  const root = new Group()
  root.name = 'props'
  root.userData.batchRoot = true

  // 本次构建的自建资源登记：只记录直接 new / 合并得到的几何、实例化网格与光晕材质
  const registry = createPropRegistry()
  bindPropRegistry(root, registry)
  // 原版 dx(s) 的 decal / weather 辅助（贴花平面几何登记到 registry）
  const propFx = createPropFx(ctx, registry)

  try {
    // 原版 Rx 的调用顺序：mx, xx, _x, Mx, wx, Ex
    buildHarborLamps(ctx, root, registry)
    buildFishBoxes(ctx, root, propFx, registry)
    buildQuayEquipment(ctx, root, propFx, registry)
    buildVendingMachine(ctx, root, propFx, registry)
    buildSignsAndFlags(ctx, root, propFx, registry)
    buildInstrumentCases(ctx, root, propFx, registry)
  } catch (error) {
    disposeHarborProps(root)
    throw error
  }
  return root
}
