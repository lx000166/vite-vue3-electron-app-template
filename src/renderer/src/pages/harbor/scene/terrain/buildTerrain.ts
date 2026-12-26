/**
 * 港景地形 — 构建入口（原版 terrain 模块 Og / zg / Pw）
 *
 * 按原版调用顺序一次性搭出整个地形根组：
 *   Lg 岸壁砌石与转角护角 → bw/Mw 贻贝、藤壶、海藻
 *   → ww 护轮坎 → Tw 上下船平台 → Ew 台阶 → Aw 下水斜坡 → Rw 斜坡木船
 *   → Dg 湿地面码头铺装 → Cw 基座铭牌 → Iw 系船柱（注册停栖点）
 *   → Lw 铁梯/墙面挂件/落水管（注册滴水点）→ masonry 顶点色砌体网格
 *
 * 根组不加入 scene，也不做静态合批/反射/后处理接线；由调用方以 primitive 挂载。
 * 共享材质与 ctx.geo 几何由 HarborRuntime 释放；本模块直接 new 出的几何、湿地面与
 * 砌体材质、1×1 回退纹理登记在 WeakMap 中，由 disposeHarborTerrain 释放。
 */
import { Group } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import { addBaseNameplate, addBollards, addWallFittings } from './details'
import { addLandingPlatform, addSteps } from './landingSteps'
import { createMasonryMaterial } from './masonryMaterial'
import { MasonryBuilder } from './masonryBuilder'
import { createTerrainOwnership, type HarborTerrainOwnership } from './ownership'
import { addQuayCurbs, addQuayDeck } from './quayDeck'
import { addQuayWalls } from './quayWalls'
import { addSlipway, addSlipwayBoat } from './slipway'
import type { HarborTerrainScope } from './types'
import { createWetGround } from './wetGround'

/** 每次构建的自有资源登记表：根组 → 登记表（WeakMap 不阻止根组被回收） */
const terrainResources = new WeakMap<Group, HarborTerrainOwnership>()

/**
 * 构建完整港景地形根组（原版 zg）
 *
 * 不会把根组添加到 scene；返回根组 `name = 'terrain'`、`userData.batchRoot = true`。
 * 构建抛错时释放本次已登记的自有资源后原样抛出；ctx.geo / ctx.mats 仍由运行时释放。
 *
 * @param ctx 港景 TS builder 上下文（由 getHarborBuildContext 取得）
 * @returns 名为 terrain 的根 Group
 */
export function buildHarborTerrain(ctx: HarborBuildContext): Group {
  const owned = createTerrainOwnership()
  // 原版 s.root('terrain')：只创建并命名，不加入 scene
  const root = new Group()
  root.name = 'terrain'
  root.userData.batchRoot = true

  try {
    // 原版 e = new cu(s.THREE)：顶点色砌体累加器
    const masonry = new MasonryBuilder(ctx.THREE)
    // 原版 yc / Od / lu：本次构建的湿地面材质缓存与反射 RT 避让纹理
    const wetGround = createWetGround(ctx, owned)
    const scope: HarborTerrainScope = { ctx, root, owned, masonry, wetGround }

    // ── 原版 zg 的调用顺序 ──────────────────────────────────────────
    // 1. Lg：岸壁砌石 + bw 附着物 + Mw 海藻
    addQuayWalls(scope)
    // 2. Ug(s,t,e)：ww 护轮坎 → Tw 平台 → Ew 台阶 → Aw 斜坡 → Rw 斜坡木船
    addQuayCurbs(scope)
    addLandingPlatform(scope)
    addSteps(scope)
    addSlipway(scope)
    addSlipwayBoat(scope)
    // 3. Dg：湿地面码头铺装（PAL.concrete 底色）
    addQuayDeck(scope)
    // 4. Cw：基座铜质铭牌
    addBaseNameplate(scope)
    // 5. Iw：系船柱（逐个注册海鸥停栖点）
    addBollards(scope)
    // 6. Lw(s,t,n)：铁梯、墙面挂环与落水管（部分注册滴水点）
    addWallFittings(scope)

    // 7. masonry：把累加器里的三角形合成一个顶点色网格
    const masonryGeometry = owned.geometry(masonry.geometry())
    const masonryMaterial = createMasonryMaterial(ctx, owned)
    const masonryMesh = new ctx.THREE.Mesh(masonryGeometry, masonryMaterial)
    masonryMesh.name = 'masonry'
    masonryMesh.castShadow = true
    masonryMesh.receiveShadow = true
    root.add(masonryMesh)
  } catch (error) {
    owned.dispose()
    throw error
  }

  terrainResources.set(root, owned)
  return root
}

/**
 * 释放一次地形构建的自有资源（湿地面/砌体材质、空白回退纹理、直接创建的几何）
 *
 * 不释放 ctx.mats 共享材质、ctx.geo 的几何与 CanvasTexture（由 HarborRuntime 统一释放）。
 * 重复调用无副作用。
 *
 * @param root buildHarborTerrain 返回的根组
 */
export function disposeHarborTerrain(root: Group): void {
  const owned = terrainResources.get(root)
  if (!owned) return
  terrainResources.delete(root)
  owned.dispose()
}
