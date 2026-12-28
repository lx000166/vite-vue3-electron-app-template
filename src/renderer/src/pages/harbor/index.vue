<script setup lang="ts">
/**
 * 港景 — 港景场景复刻页面
 *
 * 路由：/harbor
 * 布局：header（返回标题栏 + 全屏内容区）
 *
 * 页面生命周期：
 * - 进入：先显示 HarborLoading 遮罩，等 PageFade 进入动画与 500ms 最低等待结束；
 *   再由统一 loader 预加载 PNG，按阶段挂载 HarborRuntime + 六个场景积木；
 *   runtime 首帧/预热完成并发出 ready 后淡出遮罩、启用交互
 * - 离开：onBeforeRouteLeave 中先显示离场遮罩、取消加载，再卸载 TresCanvas/场景并释放资源，
 *   等 Vue 卸载钩子与一帧绘制完成才放行路由
 * - ready 后：左上角光照 / 天空盒切换、右侧控制台（镜头 / FPS / 画质）；左下角黄铜风玫瑰指南针由 HarborRuntime 叠加渲染
 */
import { TresCanvas } from '@tresjs/core'
import { OrbitControls } from '@tresjs/cientos'
import { MathUtils, NoToneMapping, Vector3 } from 'three'
import HarborControlPanel from './components/HarborControlPanel.vue'
import HarborLightingToggle from './components/HarborLightingToggle.vue'
import HarborLoading from './components/HarborLoading.vue'
import {
  useHarborCameraControls,
  type HarborControlsHandle
} from './composables/useHarborCameraControls'
import { HARBOR_CAMERA_LIMITS } from './composables/harborCameraLimits'
import { useHarborLoading } from './composables/useHarborLoading'
import HarborRuntime from './scene/HarborRuntime.vue'
import HarborBase from './scene/components/HarborBase.vue'
import HarborBuildings from './scene/components/HarborBuildings.vue'
import HarborLandscape from './scene/components/HarborLandscape.vue'
import HarborBoats from './scene/components/HarborBoats.vue'
import HarborFx from './scene/components/HarborFx.vue'
import HarborProps from './scene/components/HarborProps.vue'
import type { HarborLightingMode, HarborLightingState } from './scene/core/lighting'
import type { HarborQualityMode, HarborQualityState } from './scene/core/quality'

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
/**
 * 极角约束（极角 = 90° − 机位俯仰角）：
 * - maxPolarAngle = 90° → 机位俯仰最低 0°
 * - minPolarAngle = 0° → 机位俯仰最高 90°（正上方俯视）
 * 滑杆、setPitch 写入与鼠标/滚轮轨道旋转共用同一约束。
 */
const maxPolarAngle = MathUtils.degToRad(90 - HARBOR_CAMERA_LIMITS.minPitch)
const minPolarAngle = MathUtils.degToRad(90 - HARBOR_CAMERA_LIMITS.maxPitch)
/** OrbitControls 组件引用：加载完成时手动同步朝向，ready 后供控制面板读写 */
const orbitControls = ref<HarborControlsHandle | null>(null)

// ── 页面加载 / 离开 / 资源生命周期编排 ─────────────
const {
  setPageRoot,
  phase,
  overlayVisible,
  overlayMode,
  progress,
  stageLabel,
  errorMessage,
  sceneMounted,
  currentStage,
  allModulesMounted,
  textures,
  handleRuntimeReady,
  handleOverlayAfterLeave,
  retryLoading,
  leaveFromError
} = useHarborLoading()

// ── M1 控制面板：画质、镜头与遥测 ────────────────────────────
/** 画质意图：进入页面默认自动（沿用运行时 5 档自适应）；手动选档后停止自动 */
const qualityMode = ref<HarborQualityMode>('auto')
/** 运行时回传的实际画质快照（档位/DPR/MSAA/生效模式，包含 ?q= 固定状态） */
const qualityState = ref<HarborQualityState | null>(null)

/** 接收运行时实际画质变化（只在状态变化后的渲染帧触发） */
function handleQualityState(state: HarborQualityState): void {
  qualityState.value = state
}

/** 面板切换画质模式：数字档位=手动固定并停止自动；'auto'=恢复 5 档自适应（?q= 由运行时优先） */
function handleQualityModeChange(mode: HarborQualityMode): void {
  qualityMode.value = mode
}

// ── M2 光照 / 天空盒切换 ─────────────────────────────────────
/** 页面请求的光照模式：进入页面默认港景晴空（不预加载 EXR） */
const lightingMode = ref<HarborLightingMode>('harbor')
/** 运行时回传的光照状态：切换状态、失败提示与实际生效模式（加载中为请求目标 morning） */
const lightingState = ref<HarborLightingState>({ mode: 'harbor', status: 'ready', error: null })

/** 左上角切换按钮上抛：更新目标模式，由运行时按需加载 / 应用晨光天空与灯光 */
function handleLightingModeChange(mode: HarborLightingMode): void {
  lightingMode.value = mode
}

/** 接收运行时状态；失败回退时把选择同步回实际生效的 harbor，错误提示留在状态里展示 */
function handleLightingState(state: HarborLightingState): void {
  lightingState.value = state
  if (state.mode !== lightingMode.value) lightingMode.value = state.mode
}

/**
 * 镜头控制与遥测：
 * - 直接复用模板中的 OrbitControls 实例，不另建控制器
 * - 只在 phase === 'ready' 时采样相机姿态/FPS 并接受滑块写入
 */
const { pitch, distance, height, fps, setPitch, setDistance, setHeight, resetCamera } =
  useHarborCameraControls({
    controls: orbitControls,
    phase,
    defaultTarget: cameraLookAt,
    defaultPosition: cameraPosition
  })

/**
 * OrbitControls 构造时会先用默认 target(0,0,0) 执行 update，覆盖相机原本的 look-at；
 * target 属性随后才写入，而 loading 阶段控件被禁用，Cientos 不会自动 update。
 * 因此在场景完整、首帧渲染前（此时 target 已设置好）手动同步一次，避免揭示瞬间镜头跳动。
 */
watch(allModulesMounted, (complete) => {
  if (complete) orbitControls.value?.instance?.update()
})
</script>

<!--
  港景 — Vue/Tres 组件积木场景

  结构：
  - .harbor-page   全屏容器（no-drag，保证画布可交互；进入时先只渲染 HarborLoading 遮罩）
  - TresCanvas     加载完成后才挂载（v-if="sceneMounted"），由 TresJS 创建 WebGLRenderer 与画布
  - 透视相机        原版默认机位（fov 26、近 2、远 1600）；ready 前禁用 OrbitControls
  - HarborRuntime  全局光照与渲染管线，sceneComplete 前不渲染/不计画质；ready 事件驱动遮罩淡出
    - HarborBase              阶段 1：地基（HarborTerrainModel + HarborWaterModel）
    - HarborLandscape         阶段 2：原版山坡台地、民家、植被、防波堤与原版灯塔（借用统一 loader 的贴图）
    - HarborBuildings         阶段 3：仓库 / 候船室
    - HarborProps             阶段 4：码头道具、招牌、灯柱、网具等
    - HarborBoats             阶段 5：四艘船与缆绳/旗帜动画
    - HarborFx                阶段 6：雨、海鸥、滴水、彩虹、雾气、天空穹顶与光柱
  - HarborLoading  进入/离开/失败遮罩（z-index 低于全局 TitleBar，返回与窗口控制仍可用）
  - HarborLightingToggle  仅 ready 显示：左上角光照 / 天空盒切换（港景晴空 / 晨光天空）
  - HarborControlPanel  仅 ready 显示：镜头三滑杆、实时 FPS、自动/手动 5 档画质
  - 黄铜风玫瑰指南针    由 HarborRuntime 在同一 renderer 上叠加渲染（左下角单枚做旧黄铜指针摆件）
-->
<template>
  <div :ref="setPageRoot" class="harbor-page no-drag">
    <!-- ═══ 场景容器：完成进入等待 + 贴图预加载后才创建 ═══ -->
    <TresCanvas
      v-if="sceneMounted"
      render-mode="always"
      preserve-drawing-buffer
      :antialias="true"
      clear-color="#d4f1f0"
      :tone-mapping="NoToneMapping"
      power-preference="high-performance"
    >
      <!-- ═══ 相机与环绕控制（ready 之前禁用交互） ═══ -->
      <TresPerspectiveCamera
        :position="cameraPosition"
        :look-at="cameraLookAt"
        :fov="cameraFov"
        :near="2"
        :far="1600"
      />
      <OrbitControls
        ref="orbitControls"
        :target="cameraLookAt"
        :enabled="phase === 'ready'"
        :enable-damping="true"
        :damping-factor="0.07"
        :min-distance="10"
        :max-distance="320"
        :min-polar-angle="minPolarAngle"
        :max-polar-angle="maxPolarAngle"
        :screen-space-panning="true"
      />

      <!-- ═══ 全局运行时：挂完后按阶段挂载世界积木，全部完成才开始渲染 ═══ -->
      <HarborRuntime
        :scene-complete="allModulesMounted"
        :quality-mode="qualityMode"
        :lighting-mode="lightingMode"
        @ready="handleRuntimeReady"
        @quality-state="handleQualityState"
        @lighting-state="handleLightingState"
      >
        <HarborBase v-if="currentStage >= 1" />
        <HarborLandscape v-if="currentStage >= 2 && textures" :textures="textures" />
        <HarborBuildings v-if="currentStage >= 3" />
        <HarborProps v-if="currentStage >= 4" />
        <HarborBoats v-if="currentStage >= 5" />
        <HarborFx v-if="currentStage >= 6" />
      </HarborRuntime>
    </TresCanvas>

    <!-- ═══ 进入 loading / 离开遮罩 / 加载失败重试（淡出后回到可交互场景） ═══ -->
    <Transition name="harbor-loading" @after-leave="handleOverlayAfterLeave">
      <HarborLoading
        v-if="overlayVisible"
        :mode="overlayMode"
        :progress="progress"
        :label="stageLabel"
        :error-message="errorMessage"
        @retry="retryLoading"
        @back="leaveFromError"
      />
    </Transition>

    <!-- ═══ 光照 / 天空盒切换：左上角，仅 ready 显示 ═══ -->
    <HarborLightingToggle
      v-if="phase === 'ready'"
      :mode="lightingMode"
      :status="lightingState.status"
      :error="lightingState.error"
      @update:mode="handleLightingModeChange"
    />

    <!-- ═══ M1 场景控制台：仅 ready 显示；加载 / 离场 / 错误阶段不出现 ═══ -->
    <HarborControlPanel
      v-if="phase === 'ready'"
      :pitch="pitch"
      :distance="distance"
      :height="height"
      :fps="fps"
      :quality-mode="qualityMode"
      :quality-state="qualityState"
      @update:pitch="setPitch"
      @update:distance="setDistance"
      @update:height="setHeight"
      @update:quality-mode="handleQualityModeChange"
      @reset-camera="resetCamera"
    />
  </div>
</template>

<style scoped>
/* ── 页面容器：占满全屏，作为 TresCanvas 与遮罩的尺寸参考 ── */
.harbor-page {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #d4f1f0;
}

/* ── loading 遮罩揭示：首帧完成后淡出，淡出期间不拦截鼠标 ── */
.harbor-loading-leave-active {
  transition: opacity 0.28s ease;
  pointer-events: none;
}

.harbor-loading-leave-to {
  opacity: 0;
}
</style>
