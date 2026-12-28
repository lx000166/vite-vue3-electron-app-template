/**
 * 港景 5.1 渲染预算 — 投影白名单与反射大轮廓过滤
 *
 * 落地《港景场景性能优化与渐进降级预案》§5.1 第一梯队 ② 与 ④ 的层/投影部分；
 * 在静态合批之前对尚未处理的网格生效，规则只降级、不升级：
 * - 反射层只保留大轮廓：小道具根组（props）与特效根组（fx：雨、海鸥、光晕等）
 *   整组移出不反射层（layer 1）；带 aSway 的风摆细枝叶 / 草卡片 / 旗幡同样移出。
 *   建筑、大船、灯塔、树、防波堤与岸体保持原有反射层，由水面反射相机继续绘制。
 *   例外：fx 里的天空穹顶（userData.harborSkyDome）保留在反射层，让水面继续倒映天空色。
 * - 投影白名单：只让明显的几何大剪影投影——小道具、fx、风摆细枝叶、原本只在不反射层的
 *   网格，以及大轮廓根组里世界包围球半径过小的普通网格一律 castShadow = false；
 *   实例化大件（消波块等）不按单实例半径误伤。
 *
 * 合批按 material.side | castShadow | receiveShadow | layers.mask | renderOrder 分组，
 * 因此本模块必须在 batchReadyHarborRoots 之前运行，属性才会被合并结果继承；
 * 合批产生的新网格下一帧首次遇到时再按同一规则判定（幂等），不会反向打开任何投影或反射。
 */
import { Vector3, type Mesh, type Object3D, type Scene } from 'three'
import { LAYER_NOREFLECT } from './layers'

/** 小道具与特效根组：整组不参与水面反射，也不投影（海鸥、雨丝、光晕粒子等都在其中） */
const DETAIL_ROOT_NAMES = new Set(['props', 'fx'])
/** 这些根组提供场景的大剪影：只有其中半径过小的普通网格会被移出投影白名单 */
const BULK_ROOT_NAMES = new Set(['terrain', 'landscape', 'buildings', 'boats'])
/** 场景模块根组名称；terrain / water 可能包在 HarborBase 的 TresGroup（harbor-base）下，需按名称识别 */
const MODULE_ROOT_NAMES = new Set([
  'terrain',
  'water',
  'landscape',
  'buildings',
  'props',
  'boats',
  'fx'
])
/** 大轮廓根组里普通网格的投影半径下限（米；约小于 0.36m 的零件只贡献数个像素的软阴影） */
const SMALL_PROJECTION_RADIUS = 0.36

/** 读取世界缩放时的临时向量 */
const tmpScale = new Vector3()
/** 对象所属模块根组名称缓存（避免每帧沿父级链重复查找） */
const rootNames = new WeakMap<Object3D, string>()

/**
 * 查找对象所属模块根组的名称。
 *
 * 优先沿父级链找到已知的模块根组名称（兼容 HarborBase 等把多个模块包在
 * 子分组里的情况）；找不到时退回直接挂在场景下的顶层祖先名称。
 *
 * @param object 场景中的对象
 * @param scene 港景主场景
 * @returns 根组名称；尚未挂在场景下时返回空串
 */
function findRootName(object: Object3D, scene: Scene): string {
  const cached = rootNames.get(object)
  if (cached !== undefined) return cached
  let moduleName = ''
  let current: Object3D | null = object
  while (current && current !== scene) {
    if (MODULE_ROOT_NAMES.has(current.name)) {
      moduleName = current.name
      break
    }
    current = current.parent
  }
  let top: Object3D = object
  while (top.parent && top.parent !== scene) top = top.parent
  const name = moduleName || (top.parent === scene ? top.name : '')
  rootNames.set(object, name)
  return name
}

/**
 * 普通网格的世界包围球半径（不作为实例组分布半径使用）
 *
 * @param mesh 非 InstancedMesh 的普通网格
 * @returns 近似世界半径（米）
 */
function ordinaryMeshRadius(mesh: Mesh): number {
  const geometry = mesh.geometry
  if (!geometry) return 0
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const radius = geometry.boundingSphere?.radius ?? 0
  mesh.getWorldScale(tmpScale)
  return radius * Math.max(Math.abs(tmpScale.x), Math.abs(tmpScale.y), Math.abs(tmpScale.z))
}

/**
 * 是否为风摆网格（草叶、树冠细叶、旗幡等合并或独立的 aSway 网格）
 *
 * @param mesh 待判断网格
 * @returns 几何是否带 aSway 属性
 */
function isSwayMesh(mesh: Mesh): boolean {
  const attributes = mesh.geometry?.attributes as Record<string, unknown> | undefined
  return Boolean(attributes && attributes.aSway)
}

/**
 * 应用 5.1 的反射层过滤与投影白名单。
 *
 * 可每帧在静态合批之前调用：已处理过的网格直接跳过，新挂载的根组或合批产生的网格只处理一次。
 * 只修改网格的 layers（降为 LAYER_NOREFLECT）与 castShadow（只关闭、不打开）。
 *
 * @param scene 港景主场景
 */
export function applyHarborRenderBudget(scene: Scene): void {
  const pending: Mesh[] = []
  scene.traverse((object) => {
    if (object.userData.harborBudgetDone) return
    if ((object as Mesh).isMesh) pending.push(object as Mesh)
  })
  if (!pending.length) return

  // 先更新世界矩阵，保证投影半径判定使用当前世界缩放
  scene.updateMatrixWorld(true)
  for (const mesh of pending) {
    mesh.userData.harborBudgetDone = true
    const rootName = findRootName(mesh, scene)
    const isDetail = DETAIL_ROOT_NAMES.has(rootName)
    const isSway = isSwayMesh(mesh)
    // 天空穹顶挂在 fx 根组内，但水面倒影必须继续绘制它（倒映天空色）；只取消它的投影
    const isSkyDome = mesh.userData.harborSkyDome === true

    // ── ① 反射层大轮廓过滤：只把小道具 / 特效 / 风摆细枝叶移出不反射层 ──
    if ((isDetail && !isSkyDome) || isSway) mesh.layers.set(LAYER_NOREFLECT)

    // ── ② 投影白名单：已不投影的网格保持关闭 ──
    if (!mesh.castShadow) continue
    if (isSkyDome) {
      mesh.castShadow = false
      continue
    }
    const onlyNoReflect =
      (mesh.layers.mask & (1 << LAYER_NOREFLECT)) !== 0 && (mesh.layers.mask & 1) === 0
    if (isDetail || isSway || onlyNoReflect) {
      mesh.castShadow = false
      continue
    }
    // 大轮廓根组内的普通小件：只贡献数个像素的软阴影，直接不投影；
    // 实例化大件（消波块、树等）不按单实例几何半径判定，避免误伤成片轮廓。
    if (BULK_ROOT_NAMES.has(rootName)) {
      const isInstanced = Boolean((mesh as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh)
      if (!isInstanced && ordinaryMeshRadius(mesh) < SMALL_PROJECTION_RADIUS) {
        mesh.castShadow = false
      }
    }
  }
}
