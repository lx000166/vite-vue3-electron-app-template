<script setup lang="ts">
/**
 * 港景 — 港景场景复刻页面
 *
 * 路由：/harbor
 * 布局：header（返回标题栏 + 全屏内容区）
 * 当前阶段：TresCanvas + HarborRuntime（全局光照与渲染管线）包裹
 * HarborBase / HarborLandscape / HarborBuildings / HarborProps / HarborBoats / HarborFx 等组件积木；
 * 各模型采用 Vue/Tres 声明式组合，共享材质由运行时统一管理。
 */
import { TresCanvas } from '@tresjs/core'
import { OrbitControls } from '@tresjs/cientos'
import { MathUtils, NoToneMapping, Vector3 } from 'three'
import HarborRuntime from './scene/HarborRuntime.vue'
import HarborBase from './scene/components/HarborBase.vue'
import HarborBuildings from './scene/components/HarborBuildings.vue'
import HarborLandscape from './scene/components/HarborLandscape.vue'
import HarborBoats from './scene/components/HarborBoats.vue'
import HarborFx from './scene/components/HarborFx.vue'
import HarborProps from './scene/components/HarborProps.vue'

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
/** 相机视线目标与环绕中心：原版 OrbitControls 的 target */
const cameraLookAt = new Vector3(0, -2.5, 0)
/** 相机垂直视场角（原版 fov 26°，TresPerspectiveCamera 使用同一值） */
const cameraFov = 26
/**
 * 原版默认机位距离（boot 中的 p()）：
 * 按当前宽高比在「35 / tan(fov/2)」与「50 / (tan(fov/2) * aspect)」中取较大值，
 * 再沿方位 38°、俯仰 31° 的方向从 target 反推相机位置。
 */
const halfFovTangent = Math.tan(MathUtils.degToRad(cameraFov / 2))
const aspect = window.innerWidth / Math.max(1, window.innerHeight)
const cameraDistance = Math.max(35 / halfFovTangent, 50 / (halfFovTangent * aspect))
const azimuth = MathUtils.degToRad(38)
const elevation = MathUtils.degToRad(31)
const cameraPosition = new Vector3(
  Math.sin(azimuth) * Math.cos(elevation),
  Math.sin(elevation),
  Math.cos(azimuth) * Math.cos(elevation)
)
  .multiplyScalar(cameraDistance)
  .add(cameraLookAt)
/** 最大极角：与原版一致，不允许绕到底座下方 */
const maxPolarAngle = Math.PI * 0.525
</script>

<!--
  港景 — Vue/Tres 组件积木场景

  结构：
  - .harbor-page   全屏容器（no-drag，保证画布可交互）
  - TresCanvas     由 TresJS 创建 WebGLRenderer 与画布，不手动新建 renderer
  - 透视相机        原版默认机位（fov 26、近 2、远 1600）
  - HarborRuntime  全局光照与渲染管线，默认插槽承载世界组件
    - HarborBase             地基：HarborTerrainModel + HarborWaterModel
    - HarborLandscape        原版山坡台地、民家、植被、防波堤细节与原版灯塔
    - HarborBuildings        仓库 / 候船室 / 自动贩卖机
    - HarborProps            码头道具、招牌、灯柱、网具等
    - HarborBoats            四艘船与缆绳/旗帜动画
    - HarborFx               雨、海鸥、滴水、彩虹、雾气、天空穹顶与光柱
-->
<template>
  <div class="harbor-page no-drag">
    <TresCanvas
      render-mode="always"
      preserve-drawing-buffer
      :antialias="false"
      clear-color="#d4f1f0"
      :tone-mapping="NoToneMapping"
      power-preference="high-performance"
    >
      <!-- ═══ 相机与环绕控制 ═══ -->
      <TresPerspectiveCamera
        :position="cameraPosition"
        :look-at="cameraLookAt"
        :fov="cameraFov"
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

      <!-- ═══ 全局运行时（光照/渲染管线）包裹场景积木 ═══ -->
      <HarborRuntime>
        <HarborBase />
        <HarborLandscape />
        <HarborBuildings />
        <HarborProps />
        <HarborBoats />
        <HarborFx />
      </HarborRuntime>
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
