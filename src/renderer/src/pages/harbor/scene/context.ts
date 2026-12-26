/**
 * 港景场景上下文 — 由 TresJS 上下文组装 HarborContext
 *
 * 负责共享资源（布局、配色、材质库）、世界模块分组 roots、每帧更新回调
 * 与卸载时的资源释放。Tres 对象（相机、渲染器、场景）由 HarborRuntime 传入。
 */
import { Group } from 'three'
import type { BufferGeometry, Material, Mesh, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { HARBOR_LAYOUT } from './data/layout'
import { HARBOR_PALETTE } from './data/palette'
import { createHarborMaterials } from './materials/toon'
import type { HarborContext, HarborRootName, HarborUpdateFn } from './types'

/** 创建 HarborContext 所需的最小 Tres 上下文 */
export interface HarborContextParts {
  scene: Scene
  camera: PerspectiveCamera
  renderer: WebGLRenderer
}

/**
 * 创建港景场景上下文。
 *
 * 世界模块通过 ctx.root(name) 取得各自顶层分组，通过 ctx.onUpdate() 注册动画；
 * 卸载时调用 ctx.dispose() 统一移除分组并释放几何/材质/贴图。
 */
export function createHarborContext({
  scene,
  camera,
  renderer
}: HarborContextParts): HarborContext {
  // ── 共享状态 ─────────────────────────────────
  const materials = createHarborMaterials()
  const roots = new Map<HarborRootName, Group>()
  const updateCallbacks: HarborUpdateFn[] = []
  let disposed = false

  // ── 上下文对象 ───────────────────────────────
  const ctx: HarborContext = {
    scene,
    camera,
    renderer,
    layout: HARBOR_LAYOUT,
    palette: HARBOR_PALETTE,
    materials,

    /** 取得 / 创建指定名称的世界模块分组并挂到场景 */
    root(name: HarborRootName): Group {
      const existing = roots.get(name)
      if (existing) return existing

      const group = new Group()
      group.name = name
      group.userData.harborRoot = true
      roots.set(name, group)
      scene.add(group)
      return group
    },

    /** 注册每帧更新回调 */
    onUpdate(fn: HarborUpdateFn): void {
      updateCallbacks.push(fn)
    },

    /** 按注册顺序推进所有每帧回调 */
    update(elapsed: number, delta: number): void {
      for (const fn of updateCallbacks) fn(elapsed, delta)
    },

    /** 移除全部世界分组，并释放自建几何 / 材质 / 贴图 */
    dispose(): void {
      if (disposed) return
      disposed = true

      const geometries = new Set<BufferGeometry>()
      const materialsToDispose = new Set<Material>()

      for (const group of roots.values()) {
        group.removeFromParent()
        group.traverse((object) => {
          const mesh = object as Mesh
          if (!mesh.isMesh) return
          geometries.add(mesh.geometry)
          const meshMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
          for (const material of meshMaterials) materialsToDispose.add(material)
        })
      }

      for (const geometry of geometries) geometry.dispose()
      for (const material of materialsToDispose) material.dispose()
      roots.clear()
      updateCallbacks.length = 0
      materials.dispose()
    }
  }

  return ctx
}
