<script setup lang="ts">
import SceneHud from './components/SceneHud.vue'
import { VoxelWorld } from './scene/voxel-world'
import { buildWorld } from './scene/build-world'
import {
  createVoxelScene,
  type ThemeKey,
  type ViewKey,
  type VoxelSceneController
} from './scene/setup'

definePage({
  meta: {
    layout: 'header',
    requiresAuth: true,
    addMenu: true,
    sort: 60,
    menuTitle: '云阙宫',
    menuIcon: 'palace',
    // 全屏 WebGL 页面只用淡入淡出，避免 transform 动画拖慢渲染
    transitionName: 'page-fade'
  }
})

// ── 机位顺序与名称 ────────────────────────────
const VIEW_ORDER: ViewKey[] = ['overview', 'front', 'east', 'aerial']
const VIEW_LABELS: Record<ViewKey, string> = {
  overview: '全景',
  front: '正南',
  east: '东侧',
  aerial: '鸟瞰'
}

// ── 场景状态 ──────────────────────────────────
/** 画布容器 */
const stage = ref<HTMLDivElement>()
/** 场景控制器（卸载时销毁） */
let controller: VoxelSceneController | null = null

const fps = ref(0)
const voxels = ref(0)
const autoRotate = ref(true)
const theme = ref<ThemeKey>('dusk')
const elevation = ref(55)
const distance = ref(100)
const viewIndex = ref(0)
const viewLabel = computed(() => VIEW_LABELS[VIEW_ORDER[viewIndex.value]])

/** 离开时的遮罩与画布显隐（先去画布再走过渡，避免白屏） */
const showCanvas = ref(true)
const showMask = ref(false)

// ── 生命周期 ──────────────────────────────────
onMounted(() => {
  if (!stage.value) return

  // 体素世界在挂载时构建一次（约数十毫秒）
  const world = new VoxelWorld()
  buildWorld(world)

  controller = createVoxelScene(stage.value, world, {
    theme: theme.value,
    onStats: (stats) => {
      fps.value = stats.fps
      voxels.value = stats.voxelCount
      elevation.value = Math.round(stats.elevation)
      distance.value = stats.distance
    },
    // 用户拖拽打断巡游时，回写开关状态
    onAutoRotateChange: (enabled) => {
      autoRotate.value = enabled
    }
  })
})

onBeforeUnmount(() => {
  controller?.dispose()
  controller = null
})

// 画布卸载后立即释放 WebGL 资源
watch(showCanvas, (visible) => {
  if (!visible) {
    controller?.dispose()
    controller = null
  }
})

onBeforeRouteLeave(async () => {
  showMask.value = true
  await new Promise((resolve) => requestAnimationFrame(resolve))
  showCanvas.value = false
  await new Promise((resolve) => requestAnimationFrame(resolve))
})

// ── 控制回调 ──────────────────────────────────
/** 切换自动巡游 */
function handleAutoRotate(value: boolean): void {
  autoRotate.value = value
  controller?.setAutoRotate(value)
}

/** 切换时段（暮色 / 晨光） */
function handleTheme(value: ThemeKey): void {
  theme.value = value
  controller?.setTheme(value)
}

/** 调整俯仰角度 */
function handleElevation(value: number): void {
  elevation.value = value
  controller?.setElevation(value)
}

/** 调整视距偏移 */
function handleDistance(value: number): void {
  distance.value = value
  controller?.setDistancePercent(value)
}

/** 轮换机位 */
function handleCycleView(): void {
  viewIndex.value = (viewIndex.value + 1) % VIEW_ORDER.length
  controller?.flyTo(VIEW_ORDER[viewIndex.value])
}
</script>

<!--
  云阙宫 — 体素中式古建院落（Three.js 实时渲染）

  结构：
  - .stage   WebGL 画布容器（全屏，由 createVoxelScene 挂载 canvas）
  - SceneHud HUD 覆盖层（标题 / 时段 / 机位 / 帧率）
  - .veil    路由离开时的同色遮罩（先遮后卸画布，避免白屏）

  数据流：
  - 场景 → onStats 每 500ms 回传帧率与相机状态
  - HUD 事件 → 控制器方法（巡游 / 时段 / 俯仰 / 视距 / 机位）
-->
<template>
  <div class="voxel-page no-drag">
    <!-- ═══ 3D 画布 ═══ -->
    <div v-if="showCanvas" ref="stage" class="stage"></div>

    <!-- ═══ HUD 覆盖层 ═══ -->
    <SceneHud
      :fps="fps"
      :voxels="voxels"
      :auto-rotate="autoRotate"
      :theme="theme"
      :elevation="elevation"
      :distance="distance"
      :view-label="viewLabel"
      @update:auto-rotate="handleAutoRotate"
      @update:theme="handleTheme"
      @update:elevation="handleElevation"
      @update:distance="handleDistance"
      @cycle-view="handleCycleView"
    />

    <!-- ═══ 离开遮罩 ═══ -->
    <Transition name="veil">
      <div v-if="showMask" class="veil"></div>
    </Transition>
  </div>
</template>

<style scoped lang="scss">
/* ── 页面容器 ─────────────────────────────────── */
.voxel-page {
  position: relative;
  width: 100vw;
  height: 100vh;
  overflow: hidden;
  background: #20263f;
}

/* ── 画布 ─────────────────────────────────────── */
.stage {
  position: absolute;
  inset: 0;
}

/* ── 离开遮罩：与暮色天空同色，避免白屏 ───────── */
.veil {
  position: absolute;
  inset: 0;
  z-index: 70;
  background: #20263f;
}

.veil-enter-active,
.veil-leave-active {
  transition: opacity 0.24s ease;
}

.veil-enter-from,
.veil-leave-to {
  opacity: 0;
}
</style>
