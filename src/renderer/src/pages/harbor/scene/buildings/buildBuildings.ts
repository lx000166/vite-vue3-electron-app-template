/**
 * 港景建筑模块入口 — 原版 hx(s) 的移植
 *
 * 构建顺序与原版一致：
 * 1. 新建名为 buildings 的根 Group（userData.batchRoot = true，不加入 scene）
 * 2. 创建原版 sx 零件库（主随机序列种子 4127）
 * 3. 新建独有 MeshToonMaterial「buildingPuddle」，写入 fxUniform(0.6, 0.12) 并以
 *    patchToon 注入 buildingPuddle 片元（水洼噪波混色），不放入共享材质库
 * 4. ox → 渔协仓库外观与室内；lx → 候船室外观与室内
 *
 * 卸载时由 disposeHarborBuildings 释放本模块登记的独有几何/材质与 FX 每实例资源；
 * 共享材质（ctx.mats）、共享几何缓存（ctx.geo）由 HarborRuntime 统一释放。
 */
import { Group, MeshToonMaterial, Vector2 } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { createBuildingParts, type BuildingParts } from './buildingParts'
import { buildWarehouse } from './warehouse'
import { buildWaitingRoom } from './waitingRoom'

/** 每个建筑根组对应的自有资源登记表（WeakMap 不阻止根组被回收） */
const buildingResourceOwners = new WeakMap<Group, BuildingParts>()

/**
 * 构建完整港景建筑根组（渔协仓库 + 候船室及全部室内陈设）
 *
 * 不会把根组加入 scene；由调用方通过 primitive 挂载。构建抛错时自动释放已登记资源。
 *
 * @param ctx 港景构建上下文（共享材质库 / 几何工具 / 动态世界状态）
 * @returns 名为 buildings、userData.batchRoot = true 的根 Group
 */
export function buildHarborBuildings(ctx: HarborBuildContext): Group {
  const root = new Group()
  root.name = 'buildings'
  root.userData.batchRoot = true
  const parts = createBuildingParts(ctx)
  buildingResourceOwners.set(root, parts)
  try {
    // 原版 n：建筑场景独享的水洼 toon 材质（非共享缓存）
    const puddleMaterial = new MeshToonMaterial({
      color: '#a9d2d3',
      gradientMap: ctx.mats.gradientMap
    })
    puddleMaterial.userData.fxUniform = { value: new Vector2(0.6, 0.12) }
    ctx.mats.patchToon(puddleMaterial, {
      key: 'buildingPuddle',
      fragment: `
      float pn = vnoise(vWPos.xz * vec2(1.1, 2.6) + vec2(uTime * 0.07, 0.0)) * 0.7 + vnoise(vWPos.xz * 4.0 - uTime * 0.1) * 0.3;
      outgoingLight = mix(outgoingLight, vec3(0.82, 0.96, 0.97), step(0.60, pn) * 0.75);
      outgoingLight = mix(outgoingLight, vec3(0.22, 0.46, 0.53), step(pn, 0.36) * 0.4);`
    })
    parts.ownMaterial(puddleMaterial)

    // 原版 ox：渔协仓库（外观 + 室内 + 门前陈设）
    buildWarehouse(ctx, parts, root, puddleMaterial)
    // 原版 lx：候船室（外观 + 室内）
    buildWaitingRoom(ctx, parts, root, puddleMaterial)
    return root
  } catch (error) {
    parts.dispose()
    buildingResourceOwners.delete(root)
    throw error
  }
}

/**
 * 释放一次建筑构建所拥有的全部非共享资源
 *
 * 包括直接 new 的几何/材质/纹理（招牌与锈渍平面、玻璃合并几何、鱼与冰的源几何、
 * blob 形片、表盘圆片、叶片形片）、buildingPuddle 材质，以及 ctx.fx 为本次构建
 * 生成的每实例光束/焦散/光晕材质与几何。不会释放共享材质库与 ctx.geo 缓存。
 * 重复调用无副作用。
 *
 * @param root buildHarborBuildings 返回的根组
 */
export function disposeHarborBuildings(root: Group): void {
  const parts = buildingResourceOwners.get(root)
  if (!parts) return
  buildingResourceOwners.delete(root)
  parts.dispose()
}
