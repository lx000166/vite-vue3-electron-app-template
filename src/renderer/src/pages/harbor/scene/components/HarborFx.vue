<script setup lang="ts">
/**
 * HarborFx — 港景真实动态效果组件（雨幕/海鸥群/滴水/光柱/彩虹/雾气/水花/闪光）
 *
 * 职责：
 * - onMounted 时从运行时取得共享 HarborBuildContext，调用 buildHarborFx 同步构建
 *   原版 fx 根 Group（name = 'fx'、userData.batchRoot = true）
 * - 以 shallowRef 持有根组（不做深层代理，避免 three 对象被 Vue 响应式包裹）
 * - 卸载时先置空模型引用，再调用 disposeHarborFx 释放本模块直接创建的着色器材质、
 *   几何（含实例化几何包装、海鸥合并几何）及三束光柱的几何/材质；
 *   共享材质库、ctx.geo 几何与 Canvas 纹理由 HarborRuntime 统一释放
 * - 不实现任何渲染管线；每帧驱动由 buildHarborFx 通过 ctx.onUpdate 注册
 */
import { onMounted, onUnmounted, shallowRef } from 'vue'
import type { Group } from 'three'
import { buildHarborFx, disposeHarborFx } from '../fx/buildFx'
import { getHarborBuildContext } from '../resources'

// ── 本挂载周期的模型引用 ──────────────────────────
/** 构建完成的 FX 根组；shallowRef 只追踪引用替换 */
const model = shallowRef<Group | null>(null)
/** 组件是否已卸载（用于丢弃迟到的构建结果） */
let disposed = false
/** 当前已构建根组的原始引用，便于卸载时释放登记资源 */
let builtRoot: Group | null = null

// ── 挂载：构建全部 FX ──────────────────────────────
onMounted(() => {
  try {
    const root = buildHarborFx(getHarborBuildContext())
    // 同步构建期间若已卸载，则直接释放本次成果，不挂回场景
    if (disposed) {
      disposeHarborFx(root)
      return
    }
    builtRoot = root
    model.value = root
  } catch (error) {
    console.error('[harbor] FX 构建失败', error)
    model.value = null
  }
})

// ── 卸载：释放本模块自建资源 ────────────────────────
onUnmounted(() => {
  disposed = true
  const root = builtRoot
  builtRoot = null
  model.value = null
  if (root) disposeHarborFx(root)
})
</script>

<!--
  HarborFx — 港景原版 FX 根组（天空/彩虹/雨雾/雨丝与水花/闪光/滴水/海鸥/光柱）

  Props：无
  Emits：无

  primitive 直接挂载 buildHarborFx 返回的根 Group（名为 fx），不把根组另行加入场景；
  挂载顺序上位于地形/建筑/道具/船只/水体之后，此时各模块的停栖点与滴水点已注册。
-->
<template>
  <primitive v-if="model" :object="model" />
</template>
