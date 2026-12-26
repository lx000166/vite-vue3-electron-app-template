<script setup lang="ts">
/**
 * HarborBoats — 港池四艘船（汐風丸 / つばめ丸 / 第三はるか / こはる）
 *
 * 职责：
 * - 在 onMounted 时取得本挂载周期的 HarborBuildContext，同步构建 boats 根 Group
 * - 用 shallowRef 持有根组，避免 Vue 深度代理大量 Three 对象
 * - 卸载时释放 boats 直接创建的几何/屏幕材质；共享材质与几何缓存由 HarborRuntime 释放
 */
import { onMounted, onUnmounted, shallowRef } from 'vue'
import type { Group } from 'three'
import { getHarborBuildContext } from '../resources'
import { buildHarborBoats, disposeHarborBoats } from '../boats/buildBoats'

/** 构建完成的船只根组（name='boats'）；shallowRef 只追踪引用替换 */
const boats = shallowRef<Group | null>(null)

// ── 挂载：构建全部船只 ────────────────────────────
onMounted(() => {
  boats.value = buildHarborBoats(getHarborBuildContext())
})

// ── 卸载：释放本组件直接创建的资源并断开引用 ────────
onUnmounted(() => {
  if (boats.value) {
    disposeHarborBoats(boats.value)
    boats.value = null
  }
})
</script>

<!--
  HarborBoats — 四艘船及其随波/缆绳动态

  Props：无
  Emits：无

  primitive 直接挂载 buildHarborBoats 返回的根 Group（name = 'boats'，userData.batchRoot = true），
  不把根组另行加入 scene。
-->
<template>
  <primitive v-if="boats" :object="boats" />
</template>
