<script setup lang="ts">
/**
 * LogisticsParkGround — 物流园区基础地面
 *
 * 大范围有限平面（12 km × 12 km）：MeshStandardMaterial、粗糙度 1、金属度 0。
 * 地面颜色为明亮清透的浅冷灰绿 #c6cec8（替代卢浮宫参考的偏暖卡其灰 #a7a595），
 * 与总图底图纸面同色，在日光下能把环境提亮、去掉土黄底色，同时保留白模与路网的清晰层次。
 *
 * 为什么用“大范围有限平面”而不是真正的无限平面：
 * - 相机远裁剪面 1400m，平面半边长 6000m，边界始终远在远裁剪面之外；加上同色 FogExp2，
 *   地平线处的地面会先融入天空色 #d8e8ee，看不到几何边缘，视觉上等同于无限延伸。
 * - 仅 2 个三角形，无每帧跟随相机的开销；后续调色、分区、叠加路网都直接在 y = 0 平面之上进行。
 *
 * 当前地面只负责接收阴影（receiveShadow），场景中暂无投影物体。
 */

// ── 地面参数 ──────────────────────────────────────────
/** 地面边长（m）：远大于相机远裁剪面 1400m 与轨道最大距离 660m 之和，边界不可见 */
const GROUND_SIZE = 12000
/** 地面颜色与粗糙度：浅冷灰绿 #c6cec8（与底图纸面同色）、roughness 1 */
const GROUND_COLOR = '#c6cec8'
const GROUND_ROUGHNESS = 1
/** 平面绕 X 轴旋转 -90°，使法线朝上、地面位于 y = 0 水平面 */
const groundRotationX = -Math.PI / 2
</script>

<!--
  LogisticsParkGround — 大范围灰色地面（y = 0）

  Props：无
  Emits：无

  单张 12000×12000m 平面；远处依赖场景 FogExp2 与相机远裁剪面隐藏边界。
-->
<template>
  <TresMesh name="logistics-park-ground" :rotation-x="groundRotationX" receive-shadow>
    <TresPlaneGeometry :args="[GROUND_SIZE, GROUND_SIZE]" />
    <TresMeshStandardMaterial :color="GROUND_COLOR" :roughness="GROUND_ROUGHNESS" :metalness="0" />
  </TresMesh>
</template>
