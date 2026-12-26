<script setup lang="ts">
import type { ThemeKey } from '../scene/setup'

interface Props {
  /** 实时帧率 */
  fps: number
  /** 体素数量 */
  voxels: number
  /** 自动巡游开关 */
  autoRotate: boolean
  /** 当前时段主题 */
  theme: ThemeKey
  /** 俯仰角度（deg） */
  elevation: number
  /** 视距偏移（%） */
  distance: number
  /** 当前机位名称 */
  viewLabel: string
}

const props = defineProps<Props>()

const emit = defineEmits<{
  'update:autoRotate': [value: boolean]
  'update:theme': [value: ThemeKey]
  'update:elevation': [value: number]
  'update:distance': [value: number]
  'cycle-view': []
}>()

/** 读取滑块数值 */
function rangeValue(event: Event): number {
  return Number((event.target as HTMLInputElement).value)
}
</script>

<!--
  SceneHud — 云阙宫体素场景 HUD

  布局：
  - 左上：印章 + 标题（中文衬线 + 英文小字）
  - 右上：时段切换（暮色 / 晨光）+ 模式标识
  - 左下：建筑索引与操作提示
  - 右下：巡游 / 机位控制、俯仰与视距滑块、帧率与体素数

  除面板外整体 pointer-events: none，不拦截 OrbitsControls 的拖拽。
-->
<template>
  <div class="hud">
    <!-- ═══ 左上：标题 ═══ -->
    <header class="hud-title">
      <div class="seal">阙</div>
      <div class="titles">
        <h1 class="title">云阙宫</h1>
        <p class="title-en">
          {{ props.theme === 'dusk' ? 'A VOXEL COURTYARD IN DUSK' : 'A VOXEL COURTYARD IN DAWN' }}
        </p>
        <p class="title-sub">
          {{ props.theme === 'dusk' ? '繁望暮色 · 七殿一院' : '清晓晨光 · 七殿一院' }}
        </p>
      </div>
    </header>

    <!-- ═══ 右上：时段 ═══ -->
    <div class="hud-time">
      <div class="time-switch">
        <button
          type="button"
          class="time-btn"
          :class="{ 'is-active': props.theme === 'dusk' }"
          @click="emit('update:theme', 'dusk')"
        >
          暮色
        </button>
        <span class="time-divider">·</span>
        <button
          type="button"
          class="time-btn"
          :class="{ 'is-active': props.theme === 'dawn' }"
          @click="emit('update:theme', 'dawn')"
        >
          晨光
        </button>
      </div>
      <span class="mode">VOXEL DIORAMA</span>
    </div>

    <!-- ═══ 左下：建筑索引 ═══ -->
    <footer class="hud-index">
      <p class="index-line">山门 · 钟鼓楼 · 东西配殿 · 紫宸殿 · 藏经阁</p>
      <p class="index-hint">拖拽旋转 · 滚轮缩放 · 拖拽打断自动巡游</p>
    </footer>

    <!-- ═══ 右下：控制面板 ═══ -->
    <aside class="hud-panel">
      <div class="panel-actions">
        <button
          type="button"
          class="action"
          :class="{ 'is-on': props.autoRotate }"
          @click="emit('update:autoRotate', !props.autoRotate)"
        >
          <span class="action-dot"></span>
          自动巡游
        </button>
        <button type="button" class="action" @click="emit('cycle-view')">
          <span class="action-icon">◎</span>
          {{ props.viewLabel }}机位
        </button>
      </div>

      <label class="slider-row">
        <span class="slider-label">俯仰角度</span>
        <input
          class="slider"
          type="range"
          min="22"
          max="72"
          step="1"
          :value="props.elevation"
          @input="emit('update:elevation', rangeValue($event))"
        />
        <span class="slider-value">{{ Math.round(props.elevation) }}°</span>
      </label>

      <label class="slider-row">
        <span class="slider-label">视距偏移</span>
        <input
          class="slider"
          type="range"
          min="65"
          max="135"
          step="1"
          :value="props.distance"
          @input="emit('update:distance', rangeValue($event))"
        />
        <span class="slider-value">{{ Math.round(props.distance) }}%</span>
      </label>

      <div class="panel-stats">
        <span
          ><b>{{ props.fps }}</b> FPS</span
        >
        <span
          ><b>{{ props.voxels.toLocaleString() }}</b> VOXELS</span
        >
      </div>
    </aside>
  </div>
</template>

<style scoped lang="scss">
/* ── 容器：不拦截拖拽 ─────────────────────────── */
.hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  color: #f6f0e2;
  font-family: 'MF MiMeng', 'Songti SC', serif;
  user-select: none;
}

/* ── 左上标题 ─────────────────────────────────── */
.hud-title {
  position: absolute;
  top: calc(var(--title-h, 40px) + 22px);
  left: 30px;
  display: flex;
  align-items: flex-start;
  gap: 14px;
}

.seal {
  width: 52px;
  height: 52px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: linear-gradient(150deg, #b83a2f 0%, #9c2820 100%);
  border: 1px solid rgba(255, 214, 170, 0.45);
  border-radius: 6px;
  font-size: 26px;
  line-height: 1;
  color: #ffe9cf;
  box-shadow:
    inset 0 0 12px rgba(70, 10, 6, 0.55),
    0 6px 18px rgba(0, 0, 0, 0.35);
}

.titles {
  padding-top: 2px;
}

.title {
  margin: 0;
  font-size: 30px;
  font-weight: 500;
  letter-spacing: 0.18em;
  line-height: 1.15;
  text-shadow: 0 2px 16px rgba(0, 0, 0, 0.45);
}

.title-en {
  margin: 6px 0 0;
  font-family: 'Fira Code', monospace;
  font-size: 9px;
  letter-spacing: 0.26em;
  color: rgba(246, 240, 226, 0.5);
}

.title-sub {
  margin: 5px 0 0;
  font-size: 12px;
  letter-spacing: 0.14em;
  color: rgba(246, 240, 226, 0.72);
}

/* ── 右上时段 ─────────────────────────────────── */
.hud-time {
  position: absolute;
  top: calc(var(--title-h, 40px) + 24px);
  right: 30px;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
}

.time-switch {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  background: rgba(18, 17, 24, 0.42);
  backdrop-filter: blur(14px);
  pointer-events: auto;
}

.time-btn {
  padding: 2px 6px;
  border: none;
  background: transparent;
  color: rgba(246, 240, 226, 0.55);
  font-family: inherit;
  font-size: 13px;
  letter-spacing: 0.16em;
  cursor: pointer;
  transition: color 0.2s ease;

  &.is-active {
    color: #f4d09a;
    text-shadow: 0 0 12px rgba(244, 208, 154, 0.45);
  }

  &:hover {
    color: #f6f0e2;
  }
}

.time-divider {
  font-size: 12px;
  color: rgba(246, 240, 226, 0.3);
}

.mode {
  font-family: 'Fira Code', monospace;
  font-size: 9px;
  letter-spacing: 0.24em;
  color: rgba(246, 240, 226, 0.42);
}

/* ── 左下索引 ─────────────────────────────────── */
.hud-index {
  position: absolute;
  left: 30px;
  bottom: 26px;
}

.index-line {
  margin: 0;
  font-size: 12px;
  letter-spacing: 0.2em;
  color: rgba(246, 240, 226, 0.7);
  text-shadow: 0 1px 10px rgba(0, 0, 0, 0.5);
}

.index-hint {
  margin: 8px 0 0;
  font-size: 10px;
  letter-spacing: 0.14em;
  color: rgba(246, 240, 226, 0.38);
}

/* ── 右下控制面板 ─────────────────────────────── */
.hud-panel {
  position: absolute;
  right: 26px;
  bottom: 24px;
  width: 286px;
  padding: 13px 14px 11px;
  border-radius: 14px;
  border: 1px solid rgba(255, 255, 255, 0.12);
  background: rgba(16, 15, 20, 0.52);
  backdrop-filter: blur(18px) saturate(140%);
  box-shadow: 0 10px 32px rgba(0, 0, 0, 0.35);
  pointer-events: auto;
}

.panel-actions {
  display: flex;
  gap: 8px;
}

.action {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 32px;
  border-radius: 8px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  background: rgba(255, 255, 255, 0.05);
  color: rgba(246, 240, 226, 0.72);
  font-family: inherit;
  font-size: 12px;
  letter-spacing: 0.1em;
  cursor: pointer;
  transition:
    border-color 0.2s ease,
    background 0.2s ease,
    color 0.2s ease;

  &:hover {
    color: #f6f0e2;
    border-color: rgba(244, 208, 154, 0.4);
  }

  &.is-on {
    color: #f4d09a;
    border-color: rgba(244, 208, 154, 0.55);
    background: rgba(216, 163, 74, 0.16);
  }
}

.action-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: rgba(246, 240, 226, 0.35);

  .is-on & {
    background: #f4d09a;
    box-shadow: 0 0 8px rgba(244, 208, 154, 0.8);
  }
}

.action-icon {
  font-size: 11px;
  color: rgba(244, 208, 154, 0.8);
}

/* ── 滑块 ─────────────────────────────────────── */
.slider-row {
  display: flex;
  align-items: center;
  gap: 9px;
  margin-top: 11px;
}

.slider-label {
  flex: none;
  width: 56px;
  font-size: 11px;
  letter-spacing: 0.08em;
  color: rgba(246, 240, 226, 0.55);
}

.slider-value {
  flex: none;
  width: 34px;
  text-align: right;
  font-family: 'Fira Code', monospace;
  font-size: 10px;
  color: rgba(244, 208, 154, 0.85);
}

.slider {
  flex: 1;
  height: 2px;
  appearance: none;
  border-radius: 2px;
  background: rgba(255, 255, 255, 0.18);
  cursor: pointer;

  &::-webkit-slider-thumb {
    appearance: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: #e7bd6d;
    box-shadow: 0 0 0 3px rgba(231, 189, 109, 0.18);
  }
}

/* ── 底部统计 ─────────────────────────────────── */
.panel-stats {
  display: flex;
  justify-content: space-between;
  margin-top: 12px;
  padding-top: 9px;
  border-top: 1px solid rgba(255, 255, 255, 0.08);
  font-family: 'Fira Code', monospace;
  font-size: 10px;
  letter-spacing: 0.1em;
  color: rgba(246, 240, 226, 0.42);

  b {
    color: rgba(244, 208, 154, 0.9);
    font-weight: 500;
  }
}
</style>
