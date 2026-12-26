<script setup lang="ts">
/**
 * HarborTerrainModel — 港景真实地形模块（原版 terrain / Og）
 *
 * 由 getHarborBuildContext() 取得运行时共享上下文，onMounted 时调用
 * buildHarborTerrain(ctx) 同步构建完整地形根组（岸壁砌石、附着物与海藻、
 * 护轮坎、码头湿地面铺装、上下船平台、台阶、下水斜坡与木船、基座铭牌、
 * 系船柱、铁梯与墙面管件），用 shallowRef 持有，避免 Vue 深层代理 three 对象。
 *
 * 模板只负责通过 <primitive> 挂载根组；不把根组加入 scene。
 * 卸载时调用 disposeHarborTerrain 释放本模块自建的非共享资源并置空引用；
 * 共享材质、ctx.geo 几何与反射 RT 由 HarborRuntime 统一释放。
 */
import { onMounted, onUnmounted, shallowRef } from 'vue'
import type { Group } from 'three'
import { getHarborBuildContext } from '../resources'
import { buildHarborTerrain, disposeHarborTerrain } from '../terrain/buildTerrain'

/** 当前挂载周期的构建上下文（与 HarborRuntime 共享同一份资源） */
const ctx = getHarborBuildContext()
/** 构建完成的地形根组；shallowRef 只追踪引用替换 */
const model = shallowRef<Group | null>(null)

/** 挂载后同步构建地形根组（构建失败时错误向上抛出，由运行时记录） */
onMounted(() => {
  model.value = buildHarborTerrain(ctx)
})

/** 卸载时释放本模块自建资源并置空，共享资源交由 HarborRuntime 处理 */
onUnmounted(() => {
  if (model.value) {
    disposeHarborTerrain(model.value)
    model.value = null
  }
})
</script>

<!--
  HarborTerrainModel — 港景真实地形模块
  通过 primitive 挂载脚本中构建的地形根组（name = 'terrain'，batchRoot = true）；
  根组内部已按原版层级包含 masonry 砌体网格、湿地面码头、各类设施与摆件。
-->
<template>
  <primitive v-if="model" :object="model" />
</template>
