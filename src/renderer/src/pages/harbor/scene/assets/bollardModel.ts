/**
 * 港景系船柱 GLB 模板加载器
 *
 * 页面 loading 阶段预加载 Sculta 生成并导出的 bollard.glb。模板在场景挂载前就绪，
 * 地形 builder 以同步方式克隆九个实例，确保它们仍参与首次静态合批与小件分层规则。
 * 模板（几何 + 原始 GLB 材质）所有权归页面 loader，builder 只读取并克隆，不修改模板。
 */
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Group, Mesh } from 'three'
import bollardUrl from '../../../../assets/harbor/models/bollard.glb?url'

/** 加载完成的系船柱 GLB 模板（GLTFLoader 的 scene 根节点） */
export type HarborBollardTemplate = Group

/** 创建与 DOMException 一致的 AbortError，便于上层区分取消与加载失败 */
function createAbortError(): DOMException {
  return new DOMException('Harbor bollard model preload was aborted', 'AbortError')
}

/**
 * 预加载系船柱 GLB 模板
 *
 * GLTFLoader 没有原生 AbortSignal；这里在加载完成后检查取消标记，迟到结果立即释放。
 *
 * @param signal 离场/取消加载时使用的中止信号
 * @returns 可直接交给地形 builder 克隆的模板根节点
 */
export async function loadHarborBollardTemplate(
  signal?: AbortSignal
): Promise<HarborBollardTemplate> {
  if (signal?.aborted) throw createAbortError()
  const loader = new GLTFLoader()
  const gltf = await loader.loadAsync(bollardUrl)
  if (signal?.aborted) {
    disposeHarborBollardTemplate(gltf.scene)
    throw createAbortError()
  }
  return gltf.scene
}

/**
 * 释放系船柱 GLB 模板的几何与原始 GLB 材质
 *
 * 运行时已被共享 paint 替换/由场景克隆使用的实例不在这里释放；必须在场景卸载后调用。
 * 对 null/undefined 与重复调用安全。
 *
 * @param template loadHarborBollardTemplate 返回的模板根节点
 */
export function disposeHarborBollardTemplate(
  template: HarborBollardTemplate | null | undefined
): void {
  if (!template) return
  template.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const material of materials) material.dispose()
  })
  template.clear()
}
