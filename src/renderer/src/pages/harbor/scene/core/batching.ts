/**
 * 港景静态合批 — 从原版 Tg / vw / wg / vg 流程移植
 *
 * 对每个 `userData.batchRoot = true` 的模块根组：
 * 1. 小件规则：painted / instanced 网格按世界包围球半径 <0.34 放入 layer 1（不反射），<0.13 不投影
 * 2. 收集静态 painted 网格（单材质、无子节点、无 noMerge/dynamic/paintBatched）
 * 3. 按 material.side | castShadow | receiveShadow | layers.mask | renderOrder 分组
 * 4. 把颜色/gloss/emissive 写入顶点色与 aFx，世界坐标合并为一个 Mesh（材质 paintBatched）
 *
 * 由 HarborRuntime 在渲染前对尚未合批的根组自动执行；根组构建完成即合批，避免异步组件漏批。
 * 合批后的几何由本模块追踪并在运行时卸载时 dispose。
 */
import {
  BufferGeometry,
  Float32BufferAttribute,
  Matrix3,
  Matrix4,
  Mesh,
  Uint32BufferAttribute,
  Vector3,
  type Material,
  type Object3D,
  type Scene,
  type Side
} from 'three'
import type { HarborMaterials } from '../materials/toon'
import { HARBOR_LAYER_NOREFLECT } from './layers'

/** 世界包围球半径阈值：小于此值的 painted/instanced 物件不参与反射（原版 pw） */
const SMALL_REFLECT_LIMIT = 0.34
/** 世界包围球半径阈值：小于此值的 painted/instanced 物件不投射阴影（原版 mw） */
const SMALL_SHADOW_LIMIT = 0.13

/** 本挂载周期由合批产生的几何（组件原始几何由各组件/节点工具释放） */
const batchedGeometries = new Set<BufferGeometry>()

/** 临时矩阵/向量（避免逐顶点分配） */
const tmpMatrix = new Matrix4()
const tmpNormalMatrix = new Matrix3()
const tmpVector = new Vector3()
const tmpMeshMatrix = new Matrix4()

/** 释放全部合批几何（HarborRuntime 卸载时调用） */
export function disposeHarborBatching(): void {
  for (const geometry of batchedGeometries) geometry.dispose()
  batchedGeometries.clear()
}

/**
 * 计算网格的近似世界包围球半径（原版 gw）。
 * InstancedMesh 额外乘首个实例的缩放最大值。
 */
function approximateWorldRadius(mesh: Mesh): number {
  const geometry = mesh.geometry
  if (!geometry.boundingSphere) geometry.computeBoundingSphere()
  const sphere = geometry.boundingSphere
  if (!sphere) return 0
  tmpVector.setFromMatrixScale(mesh.matrixWorld)
  let radius = sphere.radius * Math.max(tmpVector.x, tmpVector.y, tmpVector.z)
  if ((mesh as Mesh & { isInstancedMesh?: boolean; count?: number }).isInstancedMesh) {
    const instanced = mesh as Mesh & {
      count: number
      getMatrixAt(index: number, matrix: Matrix4): void
    }
    if (instanced.count) {
      instanced.getMatrixAt(0, tmpMeshMatrix)
      tmpVector.setFromMatrixScale(tmpMeshMatrix)
      radius *= Math.max(tmpVector.x, tmpVector.y, tmpVector.z)
    }
  }
  return radius
}

/**
 * 原版 wg：判断一个网格是否可合批。
 * 单材质、无子节点、可见、无 noMerge/dynamic，材质带 paint 标记且不是普通合批材质。
 */
function isBatchCandidate(object: Object3D): object is Mesh {
  const mesh = object as Mesh
  if (!mesh.isMesh || (mesh as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh) return false
  if ((mesh as Mesh & { isSkinnedMesh?: boolean }).isSkinnedMesh) return false
  if (mesh.userData.noMerge || mesh.userData.dynamic || !mesh.visible) return false
  if (mesh.children.length > 0) return false
  if (Array.isArray(mesh.material)) return false
  const material = mesh.material as Material & {
    userData: { paint?: unknown }
    defines?: Record<string, unknown>
  }
  if (!material.userData?.paint) return false
  if (material.defines && 'PAINT_ATTR' in material.defines) return false
  const geometry = mesh.geometry
  return Boolean(geometry.attributes.position && geometry.attributes.normal)
}

/** 对一个根组执行小件规则并合批；返回合并掉的原始网格数量 */
function batchRoot(root: Object3D, materials: HarborMaterials): number {
  // ── 1. 小件规则：先更新矩阵，保证世界包围球半径准确 ──
  root.updateMatrixWorld(true)
  root.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material
    const isInstanced = Boolean((mesh as Mesh & { isInstancedMesh?: boolean }).isInstancedMesh)
    if (!isInstanced && !material?.userData?.paint) return
    const radius = approximateWorldRadius(mesh)
    if (radius < SMALL_REFLECT_LIMIT) mesh.layers.set(HARBOR_LAYER_NOREFLECT)
    if (radius < SMALL_SHADOW_LIMIT) mesh.castShadow = false
  })

  // ── 2. 收集候选网格（对应原版 vw 的递归） ──
  /** key → 待合并网格列表 */
  const groups = new Map<string, Mesh[]>()
  /** root 世界矩阵的逆：把子网格世界坐标转回根组局部坐标 */
  const rootInverse = new Matrix4().copy(root.matrixWorld).invert()
  /** 递归收集：跳过 dynamic/batchRoot 子树，与所有不可见子树 */
  function collect(parent: Object3D): void {
    for (const child of parent.children) {
      if (child.userData.dynamic || child.userData.batchRoot || child.visible === false) continue
      if (isBatchCandidate(child)) {
        const material = child.material as Material
        const key = `${material.side}|${child.castShadow}|${child.receiveShadow}|${child.layers.mask}|${child.renderOrder}`
        let list = groups.get(key)
        if (!list) {
          list = []
          groups.set(key, list)
        }
        list.push(child)
      } else {
        collect(child)
      }
    }
  }
  if (isBatchCandidate(root)) return 0
  collect(root)
  if (!groups.size) return 0

  // ── 3. 每组生成一个合并网格 ──
  let mergedCount = 0
  for (const list of groups.values()) {
    let vertexCount = 0
    let indexCount = 0
    for (const mesh of list) {
      const geometry = mesh.geometry
      vertexCount += geometry.attributes.position.count
      indexCount += geometry.index ? geometry.index.count : geometry.attributes.position.count
    }

    const positions = new Float32Array(vertexCount * 3)
    const normals = new Float32Array(vertexCount * 3)
    const colors = new Float32Array(vertexCount * 3)
    const paintData = new Float32Array(vertexCount * 2)
    const indices = new Uint32Array(indexCount)
    let vertexOffset = 0
    let indexOffset = 0

    for (const mesh of list) {
      const geometry = mesh.geometry
      const position = geometry.attributes.position
      const normal = geometry.attributes.normal
      tmpMatrix.multiplyMatrices(rootInverse, mesh.matrixWorld)
      tmpNormalMatrix.getNormalMatrix(tmpMatrix)
      const determinant = tmpMatrix.determinant()
      const material = mesh.material as Material & {
        color: { r: number; g: number; b: number }
        userData: { paint: { gloss: number; emissive: number } }
      }
      const paint = material.userData.paint

      // 顶点：位置/法线变换到根组局部；颜色与 gloss/emissive 写到顶点属性
      for (let i = 0; i < position.count; i++) {
        tmpVector.fromBufferAttribute(position, i).applyMatrix4(tmpMatrix)
        tmpVector.toArray(positions, (vertexOffset + i) * 3)
        tmpVector.fromBufferAttribute(normal, i).applyMatrix3(tmpNormalMatrix).normalize()
        tmpVector.toArray(normals, (vertexOffset + i) * 3)
        colors[(vertexOffset + i) * 3] = material.color.r
        colors[(vertexOffset + i) * 3 + 1] = material.color.g
        colors[(vertexOffset + i) * 3 + 2] = material.color.b
        paintData[(vertexOffset + i) * 2] = paint.gloss
        paintData[(vertexOffset + i) * 2 + 1] = paint.emissive
      }

      // 索引：负行列式时翻转三角形绕序
      const geometryIndex = geometry.index
      const count = geometryIndex ? geometryIndex.count : position.count
      for (let i = 0; i < count; i += 3) {
        const a = geometryIndex ? geometryIndex.getX(i) : i
        const b = geometryIndex ? geometryIndex.getX(i + 1) : i + 1
        const c = geometryIndex ? geometryIndex.getX(i + 2) : i + 2
        indices[indexOffset + i] = vertexOffset + a
        indices[indexOffset + i + 1] = vertexOffset + (determinant < 0 ? c : b)
        indices[indexOffset + i + 2] = vertexOffset + (determinant < 0 ? b : c)
      }
      vertexOffset += position.count
      indexOffset += count
    }

    const mergedGeometry = new BufferGeometry()
    mergedGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    mergedGeometry.setAttribute('normal', new Float32BufferAttribute(normals, 3))
    mergedGeometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    mergedGeometry.setAttribute('aFx', new Float32BufferAttribute(paintData, 2))
    mergedGeometry.setIndex(new Uint32BufferAttribute(indices, 1))
    mergedGeometry.computeBoundingSphere()
    batchedGeometries.add(mergedGeometry)

    const first = list[0]
    const material = materials.paintBatched((first.material as Material).side as Side)
    const mergedMesh = new Mesh(mergedGeometry, material)
    mergedMesh.castShadow = first.castShadow
    mergedMesh.receiveShadow = first.receiveShadow
    mergedMesh.layers.mask = first.layers.mask
    mergedMesh.renderOrder = first.renderOrder
    mergedMesh.name = 'batched'
    mergedMesh.userData.batched = true
    for (const mesh of list) mesh.parent?.remove(mesh)
    root.add(mergedMesh)
    mergedCount += list.length
  }
  return mergedCount
}

/**
 * 对场景中尚未合批的根组执行静态合批。
 *
 * 每个根组只处理一次（`userData.harborBatchDone`）；异步组件挂载后下一帧自动被处理。
 * 必须在根组内容完整后调用，因此 runtime 在渲染前扫描，而不是在 setup 时一次性处理。
 *
 * @param scene Tres 场景
 * @param materials 共享材质库（取得 paintBatched 合批材质）
 * @returns 本轮合并掉的原始网格数量
 */
export function batchReadyHarborRoots(scene: Scene, materials: HarborMaterials): number {
  scene.updateMatrixWorld(true)
  const roots: Object3D[] = []
  scene.traverse((object) => {
    // 原版 Tg 同时收集 batchRoot 与 dynamic 节点：
    // - batchRoot：整个模块根组，合并其非 dynamic 子树
    // - dynamic：可整体移动的分组（如每艘船）；合并它内部的静态子网格，
    //   合并结果仍挂在该分组下，随分组一起摇晃/移动
    const isBatchNode = Boolean(object.userData.batchRoot || object.userData.dynamic)
    if (isBatchNode && !object.userData.harborBatchDone && !object.userData.noMerge) {
      roots.push(object)
    }
  })
  let count = 0
  for (const root of roots) {
    // 标记已处理，避免异常时每帧重复；内容构建是同步的，根组一旦入场景即完整
    root.userData.harborBatchDone = true
    count += batchRoot(root, materials)
  }
  return count
}
