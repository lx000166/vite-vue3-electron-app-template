<script setup lang="ts">
/**
 * 港景 — 港景场景复刻页面
 *
 * 路由：/harbor
 * 布局：header（返回标题栏 + 全屏内容区）
 * 当前阶段：TresCanvas + HarborRuntime 自定义渲染，HarborContext 构建
 * 基础地形体块（简化占位）与水体占位；原版细节与后续模块逐步接入。
 */
import { TresCanvas } from '@tresjs/core'
import { OrbitControls } from '@tresjs/cientos'
import { NoToneMapping, Vector3 } from 'three'
import HarborRuntime from './scene/HarborRuntime.vue'

definePage({
  meta: {
    layout: 'header',
    requiresAuth: true,
    addMenu: true,
    sort: 70,
    menuTitle: '港景',
    menuIcon: 'waves',
    // 全屏 WebGL 页面只用淡入淡出，避免 transform 动画影响渲染
    transitionName: 'page-fade'
  }
})

// ── 相机机位（原版默认视角：方位 38°、俯仰 31°） ──
/** 相机位置：fov 26°、目标 (0, -2.5, 0)，距离约 151.6m 的斜俯视机位 */
const cameraPosition = new Vector3(79.99, 75.57, 102.4)
/** 相机视线目标与环绕中心：原版 OrbitControls 的 target */
const cameraLookAt = new Vector3(0, -2.5, 0)
/** 最大极角：与原版一致，不允许绕到底座下方 */
const maxPolarAngle = Math.PI * 0.525

// ── 太阳方向光 ────────────────────────────────
/** 平行光位置：原版太阳方向归一化后 × 90 */
const sunPosition = new Vector3(47.49, 68.38, 34.19)
</script>

<!--
  港景 — TresJS 场景与基础世界

  结构：
  - .harbor-page   全屏容器（no-drag，保证画布可交互）
  - TresCanvas     由 TresJS 创建 WebGLRenderer 与画布，不手动新建 renderer
  - HarborRuntime  组装 HarborContext、构建世界体块，并接管 useLoop 渲染
  - 透视相机        原版默认机位（fov 26、近 2、远 1600）
  - 光照           原版半球光 + 暖色方向光

  世界内容（码头 / 防波堤 / 灯塔 / 水体）由 scene/world/* 模块直接挂入场景。
-->
<template>
  <div class="harbor-page no-drag">
    <TresCanvas
      render-mode="always"
      preserve-drawing-buffer
      clear-color="#d4f1f0"
      :tone-mapping="NoToneMapping"
      power-preference="high-performance"
    >
      <!-- ═══ 渲染运行时：HarborContext + 世界模块 + 自定义渲染 ═══ -->
      <HarborRuntime />

      <!-- ═══ 相机与环绕控制 ═══ -->
      <TresPerspectiveCamera
        :position="cameraPosition"
        :look-at="cameraLookAt"
        :fov="26"
        :near="2"
        :far="1600"
      />
      <OrbitControls
        :target="cameraLookAt"
        :enable-damping="true"
        :damping-factor="0.07"
        :min-distance="10"
        :max-distance="320"
        :max-polar-angle="maxPolarAngle"
        :screen-space-panning="true"
      />

      <!-- ═══ 光照：原版半球光 + 暖色方向光（阴影待后续管线接入） ═══ -->
      <TresHemisphereLight :args="['#d5f3f7', '#86bcc0', 1.75]" />
      <TresDirectionalLight :position="sunPosition" :intensity="1.95" color="#fff0d6" />
    </TresCanvas>
  </div>
</template>

<style scoped>
/* ── 页面容器：占满全屏，作为 TresCanvas 的尺寸参考 ── */
.harbor-page {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #d4f1f0;
}
</style>
