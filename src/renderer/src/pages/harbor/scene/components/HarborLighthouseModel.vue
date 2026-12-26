<script setup lang="ts">
/**
 * HarborLighthouseModel — Sculta 灯塔 GLB 组件
 *
 * 模型源：assets-src/harbor/lighthouse.sculta（Sculta 0.5.1）
 * 生成命令：pnpm run sculta:harbor-lighthouse
 * 产物：src/renderer/src/assets/harbor/models/lighthouse.glb（Y-up、底座中心在原点、高 6.2m）
 *
 * 职责：
 * - 在组件内异步加载 GLB，用 shallowRef 持有模型
 * - 按材质名把 GLB 的 PBR 材质替换为港景共享 toon 材质
 * - 通过 primitive 放入场景，外层 TresGroup 负责按布局点位摆放
 * - 卸载时释放几何、未映射的原 GLB 材质，并丢弃加载中取消的结果
 */
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Group, Material, Mesh, Object3D } from 'three'
import lighthouseUrl from '../../../../assets/harbor/models/lighthouse.glb?url'
import { HARBOR_LAYOUT } from '../data/layout'
import { HARBOR_PALETTE, type HarborPalette } from '../data/palette'
import { getHarborMaterials } from '../resources'

/** GLB 材质名 → 港景配色键 */
const MATERIAL_PALETTE: Record<string, keyof HarborPalette> = {
  harbor_concrete: 'concrete',
  harbor_white: 'white',
  harbor_red: 'red',
  harbor_navy: 'navy',
  harbor_iron: 'iron',
  harbor_glass: 'gold',
  harbor_brass: 'brass'
}

const materials = getHarborMaterials()
const spec = HARBOR_LAYOUT.LIGHTHOUSE
/** 灯塔摆放位置（GLB 自身底座在原点） */
const lighthousePosition: [number, number, number] = [spec.x, spec.y, spec.z]

/** 加载完成后的 GLB 场景；用 shallowRef 避免深层响应式代理 Three 对象 */
const model = shallowRef<Group | null>(null)
/** 未命中 toon 映射、由本组件负责释放的 GLB 原始材质 */
const originalMaterials = new Set<Material>()
let disposed = false

/**
 * 释放对象树中的几何体（模板外的 GLB 资源需手动释放）
 *
 * @param root 对象树根节点
 */
function disposeGeometry(root: Object3D): void {
  root.traverse((object) => {
    const mesh = object as Mesh
    if (mesh.isMesh) mesh.geometry.dispose()
  })
}

/**
 * 加载结果尚未接入就卸载时，释放几何与全部原始材质
 *
 * @param root GLB 场景根节点
 */
function disposeGltf(root: Object3D): void {
  root.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return
    mesh.geometry.dispose()
    const source = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    for (const material of source) material.dispose()
  })
}

/**
 * 把 GLB 材质替换为共享 toon 材质（按 Sculta 材质名匹配）
 *
 * 已替换的原始 GLB 材质立即释放；未命中映射的材质留给卸载时释放。
 * 共享 toon 材质由 HarborRuntime 统一释放，不在此处 dispose。
 *
 * @param root GLB 场景根节点
 */
function applyToonMaterials(root: Object3D): void {
  root.traverse((object) => {
    const mesh = object as Mesh
    if (!mesh.isMesh) return

    const sourceMaterials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    const mapped = sourceMaterials.map((material) => {
      const paletteKey = MATERIAL_PALETTE[material.name]
      if (!paletteKey) {
        originalMaterials.add(material)
        return material
      }

      material.dispose()
      return materials.paint(HARBOR_PALETTE[paletteKey])
    })
    mesh.material = Array.isArray(mesh.material) ? mapped : mapped[0]
  })
}

onMounted(() => {
  const loader = new GLTFLoader()
  void loader
    .loadAsync(lighthouseUrl)
    .then((gltf) => {
      // 加载期间已卸载：丢弃结果，不再挂入场景
      if (disposed) {
        disposeGltf(gltf.scene)
        return
      }

      applyToonMaterials(gltf.scene)
      model.value = gltf.scene
    })
    .catch((error) => {
      if (!disposed) console.error('[harbor] 灯塔 GLB 加载失败', error)
    })
})

onUnmounted(() => {
  disposed = true
  if (model.value) {
    disposeGeometry(model.value)
    model.value = null
  }
  for (const material of originalMaterials) material.dispose()
  originalMaterials.clear()
})
</script>

<!--
  HarborLighthouseModel — 灯塔组件
  外层 TresGroup 位于布局的 LIGHTHOUSE 点位；primitive 挂载加载完成的 GLB 场景。
-->
<template>
  <TresGroup name="lighthouse" :position="lighthousePosition">
    <primitive v-if="model" :object="model" />
  </TresGroup>
</template>
