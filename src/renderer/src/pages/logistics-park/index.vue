<script setup lang="ts">
/**
 * 物流园区 — 园区场景起点页面
 *
 * 路由：/logistics-park
 * 布局：header（返回标题栏 + 全屏内容区）
 *
 * 当前仅搭建“园区”的空白基础：
 * - TresCanvas 创建 WebGLRenderer：抗锯齿、ACES Filmic（曝光 1.15）、sRGB 输出、
 *   像素比上限 1.65、阴影开启（PCF；参考场景同款静态阴影由环境组件刷新）
 * - 透视相机与 OrbitControls：FOV 43、近 0.5、远 1400；默认机位俯视园区原点，
 *   轨道约束沿用参考场景
 * - 场景内容由 scene/ 下组件提供：参考场景同款的天空、距离雾与三盏灯，以及大范围地面
 *
 * 天空、雾与灯光参数参考：
 * D:\DSH_workspace_default\arenaofbias-louvre-scene\index.html（离线版卢浮宫场景）
 */
import { TresCanvas } from '@tresjs/core'
import { OrbitControls } from '@tresjs/cientos'
import { ACESFilmicToneMapping, PCFShadowMap, SRGBColorSpace, Vector3 } from 'three'
import LogisticsParkBaseLayer from './scene/LogisticsParkBaseLayer.vue'
import LogisticsParkEnvironment from './scene/LogisticsParkEnvironment.vue'
import LogisticsParkGround from './scene/LogisticsParkGround.vue'
import LogisticsParkSurroundings from './scene/LogisticsParkSurroundings.vue'

definePage({
  meta: {
    layout: 'header',
    requiresAuth: true,
    addMenu: true,
    sort: 90,
    menuTitle: '物流园区',
    menuIcon: 'truck',
    // 全屏 WebGL 页面只用淡入淡出，避免 transform 动画影响渲染
    transitionName: 'page-fade'
  }
})

// ── 渲染器 ──────────────────────────────────────────
/**
 * 渲染器像素比范围：对应参考场景的 Math.min(devicePixelRatio, 1.65)。
 * TresCanvas 在系统 DPR 超出 [1, 1.65] 时按此范围夹取，避免高分屏过度绘制。
 */
const rendererDpr: [number, number] = [1, 1.65]
/** 初始清屏色与场景天空色一致（浅蓝白），画布挂载前不闪白（随后由环境组件写入 scene.background） */
const skyColor = '#d8e8ee'

// ── 相机与环绕控制 ──────────────────────────────────
/** 环绕中心：园区原点略抬高，让地平线落在画面上部，更多展示地面向远处渐隐 */
const cameraLookAt = new Vector3(0, 2, 0)
/** 初始机位：东南偏上俯视园区原点（距目标约 300m、俯视约 20°），可一眼看到仓库、前排办公楼与周边路网 */
const cameraPosition = new Vector3(200, 103, 200)
/** 垂直视场角 / 近裁剪面 / 远裁剪面：沿用参考场景（43° / 0.5 / 1400） */
const cameraFov = 43
const cameraNear = 0.5
const cameraFar = 1400
/** 轨道约束沿用参考场景：俯仰 0.08rad 至 87.3°，距离 34–660m */
const minPolarAngle = 0.08
const maxPolarAngle = Math.PI * 0.485
const minDistance = 34
const maxDistance = 660
</script>

<!--
  物流园区 — 空白园区页面

  Props：无
  Emits：无

  全屏容器内嵌 TresCanvas，放置透视相机、OrbitControls、园区环境与地面；
  后续园区建筑、道路、车辆等内容继续作为 TresCanvas 子组件加入。
-->
<template>
  <div class="logistics-park-page no-drag">
    <TresCanvas
      render-mode="always"
      preserve-drawing-buffer
      :antialias="true"
      :alpha="false"
      power-preference="high-performance"
      :dpr="rendererDpr"
      shadows
      :shadow-map-type="PCFShadowMap"
      :tone-mapping="ACESFilmicToneMapping"
      :tone-mapping-exposure="1.15"
      :output-color-space="SRGBColorSpace"
      :clear-color="skyColor"
    >
      <!-- ═══ 相机与轨道控制：参考场景同款视角参数，初始机位面向园区原点 ═══ -->
      <TresPerspectiveCamera
        :position="cameraPosition"
        :look-at="cameraLookAt"
        :fov="cameraFov"
        :near="cameraNear"
        :far="cameraFar"
      />
      <OrbitControls
        :target="cameraLookAt"
        :enable-damping="true"
        :damping-factor="0.055"
        :min-distance="minDistance"
        :max-distance="maxDistance"
        :min-polar-angle="minPolarAngle"
        :max-polar-angle="maxPolarAngle"
      />

      <!-- ═══ 天空、距离雾与灯光（卢浮宫参考场景同款） ═══ -->
      <LogisticsParkEnvironment />

      <!-- ═══ 地面：大范围有限平面，远处由 FogExp2 融入天空色 ═══ -->
      <LogisticsParkGround />

      <!-- ═══ 基础背景图层：图二风格线稿总图 + 国力物流仓库/办公楼白模 ═══ -->
      <LogisticsParkBaseLayer />

      <!-- ═══ 周边环境：半径 800m 的简化纹理/配景模型，600m 外径向雾气渐隐 ═══ -->
      <LogisticsParkSurroundings />
    </TresCanvas>
  </div>
</template>

<style scoped>
/* 页面容器：占满全屏；与天空色一致的底色，画布挂载前不闪白 */
.logistics-park-page {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #d8e8ee;
}
</style>
