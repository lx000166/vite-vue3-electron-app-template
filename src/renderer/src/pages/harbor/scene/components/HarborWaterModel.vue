<script setup lang="ts">
/**
 * HarborWaterModel — 港景完整水体（Vue/Tres 声明式挂载入口）
 *
 * 职责：
 * - onMounted 时取得当前挂载周期的 HarborBuildContext，同步构建原版完整 water 模块
 * - 以 shallowRef 持有根 Group，避免 Vue 深度代理大量 Three 对象与实例化网格
 * - 模板通过 primitive 挂载 buildHarborWater 返回的根组（name='water'、userData.batchRoot=true）
 * - onUnmounted 时释放本模块直接创建的着色器/toon/basic 材质与几何并清空引用；
 *   ctx.mats / ctx.geo / ctx.reflect 等共享资源仍由 HarborRuntime 统一释放
 */
import { onMounted, onUnmounted, shallowRef } from 'vue'
import type { Group } from 'three'
import { getHarborBuildContext } from '../resources'
import { buildHarborWater } from '../water/buildWater'
import { disposeHarborWater } from '../water/ownership'

/** 构建完成的完整水体根组；shallowRef 只追踪引用替换 */
const model = shallowRef<Group | null>(null)

// ── 挂载：取得共享上下文并构建完整水体 ──────────────────────────
onMounted(() => {
  model.value = buildHarborWater(getHarborBuildContext())
})

// ── 卸载：释放 water 自建的材质与几何，断开根组引用 ───────────────
onUnmounted(() => {
  if (model.value) {
    disposeHarborWater(model.value)
    model.value = null
  }
})
</script>

<!--
  HarborWaterModel — 完整港景水体

  Props：无
  Emits：无

  primitive 直接挂载 buildHarborWater 返回的根组：
  水面着色器 / 边缘水体剖面 / 程序化海床与层理 / 水草、鱼群、气泡与浪花泡沫。
  根组不另行加入 scene，由 Tres 的 primitive 纳入当前场景并随组件卸载。
-->
<template>
  <primitive v-if="model" :object="model" />
</template>
