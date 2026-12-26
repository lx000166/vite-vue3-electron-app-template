<script setup lang="ts">
/**
 * HarborProps — 港景真实道具组件（鱼箱、网具、招牌、灯柱、系泊柱、绞盘、吊杆、旗帜等）
 *
 * 职责：
 * - onMounted 时从运行时取得共享 HarborBuildContext，调用 buildHarborProps 同步构建
 *   原版 props 根 Group（name = 'props'、userData.batchRoot = true）
 * - 以 shallowRef 持有根组（不做深层代理，避免 three 对象被 Vue 响应式包裹）
 * - 卸载时先将模型引用置空，再调用 disposeHarborProps 释放本模块自建的非共享几何、
 *   实例化网格与光晕材质；共享材质、kit 几何与 Canvas 纹理由 HarborRuntime 统一释放
 */
import { onMounted, onUnmounted, shallowRef } from 'vue'
import type { Group } from 'three'
import { buildHarborProps } from '../props/buildProps'
import { disposeHarborProps } from '../props/propKit'
import { getHarborBuildContext } from '../resources'

// ── 本挂载周期的模型引用 ──────────────────────────
/** 构建完成的道具根组；shallowRef 只追踪引用替换 */
const model = shallowRef<Group | null>(null)
/** 组件是否已卸载（用于丢弃迟到的构建结果） */
let disposed = false
/** 当前已构建根组的原始引用，便于卸载时释放登记资源 */
let builtRoot: Group | null = null

// ── 挂载：构建全部道具 ────────────────────────────
onMounted(() => {
  try {
    const root = buildHarborProps(getHarborBuildContext())
    // 同步构建期间若已卸载，则直接释放本次成果，不挂回场景
    if (disposed) {
      disposeHarborProps(root)
      return
    }
    builtRoot = root
    model.value = root
  } catch (error) {
    console.error('[harbor] 道具构建失败', error)
    model.value = null
  }
})

// ── 卸载：释放本模块自建资源 ────────────────────────
onUnmounted(() => {
  disposed = true
  const root = builtRoot
  builtRoot = null
  model.value = null
  if (root) disposeHarborProps(root)
})
</script>

<!--
  HarborProps — 港景原版道具根组

  Props：无
  Emits：无

  primitive 直接挂载 buildHarborProps 返回的根 Group（名为 props），
  不把根组另行加入场景；构建未完成或不渲染任何内容。
-->
<template>
  <primitive v-if="model" :object="model" />
</template>
