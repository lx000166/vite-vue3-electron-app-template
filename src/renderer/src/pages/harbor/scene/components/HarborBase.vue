<script setup lang="ts">
/**
 * HarborBase — 港景地基模型
 *
 * 由更小的场景组件组合而成：
 * - HarborTerrainModel：原版地形（码头砌石与湿地面、护轮坎、平台台阶、下水斜坡等）
 * - HarborWaterModel：原版水体（水面着色器、剖面、水下植物/鱼群/气泡等）
 */
import HarborTerrainModel from './HarborTerrainModel.vue'
import HarborWaterModel from './HarborWaterModel.vue'
</script>

<!--
  HarborBase — 港池地基分组

  一个 TresGroup 把地形模型与水体模型归为「地基」这一块积木；
  子组件使用布局数据定位，共享周围场景世界坐标系。
-->
<template>
  <TresGroup name="harbor-base">
    <HarborTerrainModel />
    <HarborWaterModel />
  </TresGroup>
</template>
