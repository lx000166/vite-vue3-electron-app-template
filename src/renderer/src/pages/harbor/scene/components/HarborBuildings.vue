<script setup lang="ts">
/**
 * HarborBuildings — 港景真实建筑分组（渔协仓库、候船室及全部室内外细节）
 *
 * 职责：
 * - 从 HarborRuntime 持有的共享构建上下文取材质库/几何工具/动态世界状态
 * - onMounted 同步构建 buildings 根 Group（原版 sx/ox/Ow/lx/Bw/hx 全量移植）
 * - 以 shallowRef + primitive 挂载，避免 Vue 对 three 对象做深层代理
 * - onUnmounted 释放本次构建自有的几何/材质/FX 资源并置空引用；
 *   共享材质与 ctx.geo 由 HarborRuntime 统一释放，本组件不重复释放
 *
 * 原版入口 hx(s) 已拆分为 scene/buildings 下的 builder：
 * - buildingParts.ts        sx 零件库（招牌/锈渍/鱼/冰/箱筐/玻璃合并/blob）
 * - warehouse.ts            ox 渔协仓库外观
 * - warehouseInterior.ts    Ow 仓库室内与门前陈设（含 onUpdate 指针微摆）
 * - waitingRoom.ts          lx 候船室外观
 * - waitingRoomInterior.ts  Bw 候船室室内（含挂钟/风车 onUpdate）
 * - buildBuildings.ts       hx 入口、buildingPuddle 材质与独有资源释放
 */
import { onMounted, onUnmounted, shallowRef } from 'vue'
import type { Group } from 'three'
import { buildHarborBuildings, disposeHarborBuildings } from '../buildings/buildBuildings'
import { getHarborBuildContext } from '../resources'

// ── 挂载状态 ──────────────────────────────────
/** 构建完成的建筑根组；shallowRef 只追踪引用替换 */
const model = shallowRef<Group | null>(null)

/** 释放本次构建登记的自有资源并解除挂载引用（共享资源不在此处释放） */
function disposeModel(): void {
  if (!model.value) return
  disposeHarborBuildings(model.value)
  model.value = null
}

// ── 生命周期：构建 / 清理 ─────────────────────
onMounted(() => {
  try {
    const context = getHarborBuildContext()
    model.value = buildHarborBuildings(context)
  } catch (error) {
    console.error('[harbor] 建筑构建失败', error)
    disposeModel()
  }
})

onUnmounted(() => {
  disposeModel()
})
</script>

<!--
  HarborBuildings — 港景真实建筑根组

  单个 primitive 挂载 buildHarborBuildings 返回的 buildings Group；
  船/雨/海鸥等 FX 与反射/阴影/后处理由 HarborRuntime 及后续模块负责。
-->
<template>
  <primitive v-if="model" :object="model" />
</template>
