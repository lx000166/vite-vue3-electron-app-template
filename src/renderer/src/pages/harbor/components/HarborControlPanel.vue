<script setup lang="ts">
/**
 * HarborControlPanel — 汐見港场景右侧可收起的纯展示控制台（M1：镜头 + 渲染）
 *
 * 只做「读数展示 + 意图上抛」，不接触 Three / OrbitControls / 运行时内部：
 * - Props 向下：镜头读数、FPS、页面画质意图与运行时实际画质状态
 * - Emits 向上：update:pitch / update:distance / update:height / update:qualityMode / reset-camera
 * - 组件自身只持有 collapsed 一个局部状态；其余显示全部由 props 推导
 * - 收起后只保留右上角玻璃胶囊；展开时按 Esc 收起（window keydown，卸载时移除）
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { HARBOR_CAMERA_LIMITS } from '../composables/harborCameraLimits'
import {
  HARBOR_DEFAULT_AUTO_QUALITY_LEVEL,
  HARBOR_QUALITY_LABELS,
  HARBOR_QUALITY_LEVELS,
  HARBOR_QUALITY_LEVELS_ORDERED
} from '../scene/core/quality'
import type {
  HarborQualityLevel,
  HarborQualityMode,
  HarborQualityState
} from '../scene/core/quality'

// ── Props / Emits（精确契约，全部必填） ─────────────────────────────
const props = defineProps<{
  /** 相机相对目标点的仰角（度） */
  pitch: number
  /** 相机到目标点的视距（米） */
  distance: number
  /** 世界 Y 相对初始 target 的高度偏移（米） */
  height: number
  /** 实时帧率；尚未采样时为 null */
  fps: number | null
  /** 页面意图的画质模式：'auto' 自动，或手动固定档位 0–4 */
  qualityMode: HarborQualityMode
  /** 运行时回传的实际画质状态；尚未回传时为 null */
  qualityState: HarborQualityState | null
}>()

const emit = defineEmits<{
  'update:pitch': [value: number]
  'update:distance': [value: number]
  'update:height': [value: number]
  'update:qualityMode': [value: HarborQualityMode]
  'reset-camera': []
}>()

// ── 局部 UI 状态：只持有收起状态 ────────────────────────────────────
/** 是否收起为胶囊；默认展开 */
const collapsed = ref(false)

// ── 静态选项：画质分段按钮（顺序 0–4） ──────────────────────────────
/** 画质状态胶囊的色调 */
type QualityStatusTone = 'is-auto' | 'is-manual' | 'is-url'

/** 画质分段按钮的静态描述 */
interface QualityOption {
  /** 档位编号（同时也是点击后上抛的数值） */
  level: HarborQualityLevel
  /** 档位中文名，取自 HARBOR_QUALITY_LABELS */
  label: string
  /** 悬停提示：该档位规格表中的内部渲染比例与抗锯齿方式，仅供参考，实际值以运行时状态为准 */
  hint: string
}

/** 5 个档位按钮：标签取自 HARBOR_QUALITY_LABELS，提示取自 HARBOR_QUALITY_LEVELS */
const qualityOptions: readonly QualityOption[] = HARBOR_QUALITY_LEVELS_ORDERED.map((level) => {
  const spec = HARBOR_QUALITY_LEVELS[level]
  return {
    level,
    label: HARBOR_QUALITY_LABELS[level],
    hint: `${HARBOR_QUALITY_LABELS[level]}档 · 基准渲染比例 ${spec.pr} · ${
      spec.fxaa ? 'FXAA' : `MSAA ${spec.samples}×`
    }`
  }
})

// ── 格式化纯函数 ────────────────────────────────────────────────────
/**
 * 计算滑杆已选比例，用于 CSS 变量 --fill
 *
 * @param value 当前值
 * @param min 滑杆下限
 * @param max 滑杆上限
 * @returns 0–100 的百分比（最多保留两位小数，越界值会被钳制）
 */
function toFillPercent(value: number, min: number, max: number): number {
  if (!Number.isFinite(value) || max <= min) return 0
  const ratio = (value - min) / (max - min)
  return Math.round(Math.min(1, Math.max(0, ratio)) * 10000) / 100
}

/**
 * 固定 1 位小数，并把 ASCII 连字符换成排版减号
 *
 * @param value 原始数值
 * @returns 保留 1 位小数的文本
 */
function formatFixedOne(value: number): string {
  return value.toFixed(1).replace('-', '−')
}

/**
 * 高度读数：显式正负号 + 1 位小数 + 单位 m
 *
 * @param value 相对初始 target 的世界 Y 偏移（米）
 * @returns 例如 +3.0 m / −1.5 m / +0.0 m
 */
function formatSignedHeight(value: number): string {
  const rounded = Math.round(value * 10) / 10
  if (!Number.isFinite(rounded)) return '—'
  // 四舍五入到 0 的极小负数也按 +0.0 m 展示，避免出现 −0.0
  if (rounded === 0) return '+0.0 m'
  const sign = rounded > 0 ? '+' : '−'
  return `${sign}${Math.abs(rounded).toFixed(1)} m`
}

/**
 * 像素比文本：最多保留 2 位小数并去掉多余尾随 0
 *
 * @param value 运行时实际 pixelRatio
 * @returns 例如 1 / 1.25 / 0.8
 */
function formatPixelRatio(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return `${Number(value.toFixed(2))}`
}

// ── 镜头：滑杆进度与读数 ────────────────────────────────────────────
/** 俯仰滑杆进度（--fill 百分比） */
const pitchFill = computed(() =>
  toFillPercent(props.pitch, HARBOR_CAMERA_LIMITS.minPitch, HARBOR_CAMERA_LIMITS.maxPitch)
)

/** 视距滑杆进度（--fill 百分比） */
const distanceFill = computed(() =>
  toFillPercent(props.distance, HARBOR_CAMERA_LIMITS.minDistance, HARBOR_CAMERA_LIMITS.maxDistance)
)

/** 高度滑杆进度（--fill 百分比） */
const heightFill = computed(() =>
  toFillPercent(props.height, HARBOR_CAMERA_LIMITS.minHeight, HARBOR_CAMERA_LIMITS.maxHeight)
)

/** 俯仰读数：1 位小数 + ° */
const pitchText = computed(() => `${formatFixedOne(props.pitch)}°`)

/** 视距读数：四舍五入整数 + m */
const distanceText = computed(() =>
  Number.isFinite(props.distance) ? `${Math.round(props.distance)} m` : '—'
)

/** 高度读数：带正负号、1 位小数 + m */
const heightText = computed(() => formatSignedHeight(props.height))

// ── 渲染：FPS ──────────────────────────────────────────────────────
/** FPS 读数：null 显示破折号，否则取整 */
const fpsText = computed(() => {
  if (props.fps === null || !Number.isFinite(props.fps)) return '—'
  return `${Math.round(props.fps)}`
})

// ── 渲染：画质状态与档位推导 ────────────────────────────────────────
/** 是否被 URL ?q= 调试参数固定：优先级最高，面板只读 */
const isUrlLocked = computed(() => props.qualityState?.mode === 'url')

/** 是否处于手动模式：未被 URL 锁定，且页面意图不是自动 */
const isManualMode = computed(() => !isUrlLocked.value && props.qualityMode !== 'auto')

/** 「画面质量」行右侧状态胶囊：URL 固定 > 自动 > 手动 */
const qualityStatus = computed<{ label: string; tone: QualityStatusTone }>(() => {
  if (isUrlLocked.value) return { label: 'URL 固定', tone: 'is-url' }
  if (props.qualityMode === 'auto') return { label: '自动', tone: 'is-auto' }
  return { label: '手动', tone: 'is-manual' }
})

/** 当前高亮档位：URL 用实际档位；自动用实际档位/默认档；手动用页面意图档位 */
const activeLevel = computed<HarborQualityLevel>(() => {
  const state = props.qualityState
  if (state?.mode === 'url') return state.level
  if (props.qualityMode === 'auto') {
    return state?.level ?? HARBOR_DEFAULT_AUTO_QUALITY_LEVEL
  }
  return props.qualityMode
})

/** 运行时实际状态行：档位 · 档名 · 实际 DPR · 实际抗锯齿（MSAA 或 FXAA） */
const qualityStateText = computed(() => {
  const state = props.qualityState
  if (!state) return ''
  const label = HARBOR_QUALITY_LABELS[state.level]
  const pixelRatio = formatPixelRatio(state.pixelRatio)
  const antialias = state.fxaa ? 'FXAA' : `MSAA ${state.samples}×`
  return `${state.level} 档 · ${label} · DPR ${pixelRatio} · ${antialias}`
})

/** 模式说明小字：与状态胶囊同一优先级（URL > 自动 > 手动） */
const qualityHelp = computed(() => {
  if (isUrlLocked.value) return '调试参数 ?q= 已固定画质档位，面板不可修改。'
  if (props.qualityMode === 'auto') return '自动模式按帧率在 5 档间升降；点选档位后改为手动。'
  return '已停止自动调节，可点「恢复自动」继续自动升降。'
})

// ── 交互：全部只抛事件，不直接修改 props ────────────────────────────
/** 收起控制台为右上角胶囊 */
function collapsePanel(): void {
  collapsed.value = true
}

/** 从胶囊恢复展开控制台 */
function expandPanel(): void {
  collapsed.value = false
}

/**
 * 俯仰滑杆 input：解析原生值，有限则上抛 update:pitch
 *
 * @param event 原生 input 事件
 */
function handlePitchInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) emit('update:pitch', value)
}

/**
 * 视距滑杆 input：解析原生值，有限则上抛 update:distance
 *
 * @param event 原生 input 事件
 */
function handleDistanceInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) emit('update:distance', value)
}

/**
 * 高度滑杆 input：解析原生值，有限则上抛 update:height
 *
 * @param event 原生 input 事件
 */
function handleHeightInput(event: Event): void {
  const value = Number((event.target as HTMLInputElement).value)
  if (Number.isFinite(value)) emit('update:height', value)
}

/**
 * 点选画质档位：携带数字档位上抛；自动模式下点选即转手动，URL 锁定时不响应
 *
 * @param level 点击的档位编号 0–4
 */
function selectQuality(level: HarborQualityLevel): void {
  if (isUrlLocked.value) return
  emit('update:qualityMode', level)
}

/** 退出手动模式、恢复自动升降：仅在非 URL 锁定时可触发 */
function restoreAutoQuality(): void {
  if (isUrlLocked.value) return
  emit('update:qualityMode', 'auto')
}

/** 请求页面重置视角（恢复默认机位） */
function requestResetCamera(): void {
  emit('reset-camera')
}

/**
 * 窗口级键盘监听：展开状态下按 Escape 收起；收起后不再处理
 *
 * @param event 原生 keydown 事件
 */
function handleWindowKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Escape' || collapsed.value) return
  collapsed.value = true
}

// ── 生命周期：仅挂载期间监听 window keydown ─────────────────────────
onMounted(() => {
  window.addEventListener('keydown', handleWindowKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleWindowKeydown)
})
</script>

<!--
  HarborControlPanel — 汐見港右侧可收起控制台（纯展示，M1 只有镜头 / 渲染两区）

  Props：
  - pitch         相机相对目标点的仰角（度）
  - distance      相机到目标点的视距（米）
  - height        世界 Y 相对初始 target 的高度偏移（米）
  - fps           实时帧率；未就绪为 null
  - qualityMode   页面意图：'auto' 或手动档位 0–4
  - qualityState  运行时实际状态：level / pixelRatio / samples / mode；未回传为 null

  Emits：
  - update:pitch        俯仰滑杆 input（有限数值）
  - update:distance     视距滑杆 input（有限数值）
  - update:height       高度滑杆 input（有限数值）
  - update:qualityMode  点选档位（数字 0–4）或「恢复自动」（'auto'）
  - reset-camera        点击「重置视角」

  布局：
  - 根节点只负责右上定位且 pointer-events:none，卡片 / 胶囊自身 auto
  - 卡片为 flex column：标题行固定，主体 overflow-y:auto 内部滚动
  - 收起后只渲染玻璃胶囊；展开时 Esc 收起
-->
<template>
  <div
    class="harbor-console no-drag"
    @pointerdown.stop
    @mousedown.stop
    @wheel.stop
    @contextmenu.stop
  >
    <!-- ═══ 展开态：深海玻璃控制台卡片 ═══ -->
    <section
      v-show="!collapsed"
      id="harbor-control-panel"
      class="harbor-console__card"
      aria-labelledby="harbor-console-title"
    >
      <!-- ── 标题行：标题 + 收起按钮 ── -->
      <header class="console-head">
        <h2 id="harbor-console-title" class="console-head__title">汐見港 · 场景控制</h2>
        <button
          type="button"
          class="icon-button"
          aria-label="收起控制面板"
          title="收起控制面板"
          aria-expanded="true"
          aria-controls="harbor-control-panel"
          @click="collapsePanel"
        >
          <svg
            viewBox="0 0 16 16"
            width="16"
            height="16"
            fill="none"
            aria-hidden="true"
            focusable="false"
          >
            <path
              d="M6 3.5 10.5 8 6 12.5"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </button>
      </header>

      <!-- ── 面板主体：超高时仅此处纵向滚动 ── -->
      <div class="console-body">
        <!-- ═══ 镜头：俯仰 / 视距 / 高度（世界 Y） ═══ -->
        <section class="console-section" aria-labelledby="harbor-console-camera-title">
          <header class="section-head">
            <h3 id="harbor-console-camera-title" class="section-title">
              镜头
              <span class="section-kicker" aria-hidden="true">CAMERA</span>
            </h3>
          </header>

          <div class="sliders">
            <!-- 俯仰（机位）：度，保留 1 位小数 -->
            <div class="slider-field">
              <div class="slider-field__head">
                <label class="slider-field__label" for="harbor-pitch-input">俯仰（机位）</label>
                <span class="slider-field__value">{{ pitchText }}</span>
              </div>
              <input
                id="harbor-pitch-input"
                class="range"
                type="range"
                :min="HARBOR_CAMERA_LIMITS.minPitch"
                :max="HARBOR_CAMERA_LIMITS.maxPitch"
                :step="HARBOR_CAMERA_LIMITS.pitchStep"
                :value="pitch"
                :aria-valuetext="pitchText"
                :style="{ '--fill': `${pitchFill}%` }"
                @input="handlePitchInput"
              />
            </div>

            <!-- 视距：米，读数四舍五入到整数 -->
            <div class="slider-field">
              <div class="slider-field__head">
                <label class="slider-field__label" for="harbor-distance-input">视距</label>
                <span class="slider-field__value">{{ distanceText }}</span>
              </div>
              <input
                id="harbor-distance-input"
                class="range"
                type="range"
                :min="HARBOR_CAMERA_LIMITS.minDistance"
                :max="HARBOR_CAMERA_LIMITS.maxDistance"
                :step="HARBOR_CAMERA_LIMITS.distanceStep"
                :value="distance"
                :aria-valuetext="distanceText"
                :style="{ '--fill': `${distanceFill}%` }"
                @input="handleDistanceInput"
              />
            </div>

            <!-- 高度：世界 Y 相对初始 target 的偏移，带正负号 -->
            <div class="slider-field">
              <div class="slider-field__head">
                <label
                  class="slider-field__label"
                  for="harbor-height-input"
                  title="相对初始 target.y 的世界 Y 偏移"
                >
                  高度（世界 Y）
                </label>
                <span class="slider-field__value">{{ heightText }}</span>
              </div>
              <input
                id="harbor-height-input"
                class="range"
                type="range"
                :min="HARBOR_CAMERA_LIMITS.minHeight"
                :max="HARBOR_CAMERA_LIMITS.maxHeight"
                :step="HARBOR_CAMERA_LIMITS.heightStep"
                :value="height"
                :aria-valuetext="heightText"
                :style="{ '--fill': `${heightFill}%` }"
                @input="handleHeightInput"
              />
            </div>
          </div>

          <!-- 重置视角：只请求页面恢复默认机位 -->
          <button type="button" class="reset-button" @click="requestResetCamera">
            <svg
              class="reset-button__icon"
              viewBox="0 0 24 24"
              width="14"
              height="14"
              fill="none"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
              <path
                d="M1 4v6h6"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            <span>重置视角</span>
          </button>
        </section>

        <!-- ═══ 渲染：实时 FPS / 画面质量 / 档位 / 运行时状态 ═══ -->
        <section class="console-section" aria-labelledby="harbor-console-render-title">
          <header class="section-head">
            <h3 id="harbor-console-render-title" class="section-title">
              渲染
              <span class="section-kicker" aria-hidden="true">RENDER</span>
            </h3>

            <!-- 实时帧率：null -> —，否则整数 -->
            <span class="fps" :class="{ 'is-idle': fpsText === '—' }" title="实时帧率">
              <span class="fps__value">{{ fpsText }}</span>
              <span class="fps__unit">FPS</span>
            </span>
          </header>

          <div class="quality">
            <!-- 画面质量行：标签 + 手动模式「恢复自动」+ 右侧状态胶囊 -->
            <div class="quality-head">
              <span class="quality-head__label">画面质量</span>
              <span class="quality-head__meta">
                <button
                  v-if="isManualMode"
                  type="button"
                  class="restore-button"
                  title="恢复自动画质调节"
                  @click="restoreAutoQuality"
                >
                  恢复自动
                </button>
                <span class="status-pill" :class="qualityStatus.tone">
                  <svg
                    v-if="isUrlLocked"
                    class="status-pill__lock"
                    viewBox="0 0 16 16"
                    width="10"
                    height="10"
                    fill="none"
                    aria-hidden="true"
                    focusable="false"
                  >
                    <rect
                      x="3.2"
                      y="7"
                      width="9.6"
                      height="6.4"
                      rx="1.7"
                      stroke="currentColor"
                      stroke-width="1.4"
                    />
                    <path
                      d="M5.4 7V5.1a2.6 2.6 0 0 1 5.2 0V7"
                      stroke="currentColor"
                      stroke-width="1.4"
                      stroke-linecap="round"
                    />
                  </svg>
                  <span v-else class="status-pill__dot" aria-hidden="true"></span>
                  {{ qualityStatus.label }}
                </span>
              </span>
            </div>

            <!-- 手动画质档位：0–4 分段按钮，URL 固定时整组 disabled -->
            <div
              class="segments"
              :class="{ 'is-locked': isUrlLocked }"
              role="group"
              aria-label="手动画质档位"
            >
              <button
                v-for="option in qualityOptions"
                :key="option.level"
                type="button"
                class="segments__btn"
                :class="{ 'is-active': activeLevel === option.level }"
                :aria-pressed="activeLevel === option.level"
                :disabled="isUrlLocked"
                :title="option.hint"
                @click="selectQuality(option.level)"
              >
                {{ option.label }}
              </button>
            </div>

            <!-- 运行时实际状态：档位 · 档名 · 实际 DPR · 实际 MSAA -->
            <p v-if="qualityState" class="quality-state">{{ qualityStateText }}</p>

            <!-- 当前画质模式说明 -->
            <p class="quality-help">{{ qualityHelp }}</p>
          </div>
        </section>
      </div>
    </section>

    <!-- ═══ 收起态：右上角玻璃胶囊，点击或再次操作后恢复展开 ═══ -->
    <button
      v-if="collapsed"
      type="button"
      class="harbor-console__capsule"
      aria-expanded="false"
      aria-controls="harbor-control-panel"
      title="展开场景控制面板"
      @click="expandPanel"
    >
      <svg
        class="capsule__icon"
        viewBox="0 0 16 16"
        width="15"
        height="15"
        fill="none"
        aria-hidden="true"
        focusable="false"
      >
        <path
          d="M2.2 5h1.5M7.3 5h6.5M2.2 11h6.1M12.3 11h1.5"
          stroke="currentColor"
          stroke-width="1.4"
          stroke-linecap="round"
        />
        <circle cx="5.4" cy="5" r="1.65" stroke="currentColor" stroke-width="1.4" />
        <circle cx="10.3" cy="11" r="1.65" stroke="currentColor" stroke-width="1.4" />
      </svg>
      <span>场景控制</span>
    </button>
  </div>
</template>

<style scoped>
/* ── 根容器：只负责右上定位，透明区域不拦截画布 ─────────────── */
.harbor-console {
  /* 色板：深海玻璃 + 奶油正文 + 潮金 / 海青强调 */
  --hc-ink: #f2eedb;
  --hc-muted: #a9bbb1;
  --hc-gold: #e6c37a;
  --hc-sea: #72c9c3;
  --hc-line: rgba(242, 238, 219, 0.14);
  --hc-line-soft: rgba(242, 238, 219, 0.08);
  --hc-mono: 'Fira Code', ui-monospace, monospace;
  --hc-sans: 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif;
  --hc-display: 'MF MiMeng', 'Songti SC', 'STSong', serif;
  --hc-max-h: calc(100vh - var(--title-h, 40px) - 30px);
  --hc-speed: 0.18s;
  --hc-ease: cubic-bezier(0.22, 0.61, 0.36, 1);

  position: absolute;
  top: calc(var(--title-h, 40px) + 14px);
  right: 16px;
  z-index: 10;
  display: flex;
  align-items: flex-start;
  justify-content: flex-end;
  box-sizing: border-box;
  width: min(304px, calc(100vw - 24px));
  max-height: var(--hc-max-h);
  color: var(--hc-ink);
  font-family: var(--hc-sans);
  font-size: 13px;
  line-height: 1.5;
  text-align: left;
  pointer-events: none;
  user-select: none;
  -webkit-font-smoothing: antialiased;
}

/* ── 展开态卡片：flex column，主体内部滚动 ───────────────────── */
.harbor-console__card {
  position: relative;
  display: flex;
  flex-direction: column;
  box-sizing: border-box;
  width: 100%;
  max-height: var(--hc-max-h);
  overflow: hidden;
  pointer-events: auto;
  color: var(--hc-ink);
  border: 1px solid rgba(242, 238, 219, 0.14);
  border-radius: 16px;
  background-color: rgba(17, 45, 49, 0.78);
  background-image:
    radial-gradient(120% 72% at 0% 0%, rgba(114, 201, 195, 0.13) 0%, rgba(114, 201, 195, 0) 56%),
    linear-gradient(180deg, rgba(242, 238, 219, 0.05) 0%, rgba(242, 238, 219, 0) 30%);
  -webkit-backdrop-filter: blur(16px) saturate(1.15);
  backdrop-filter: blur(16px) saturate(1.15);
  box-shadow:
    0 22px 48px rgba(2, 17, 20, 0.42),
    0 6px 16px rgba(2, 17, 20, 0.26),
    inset 0 1px 0 rgba(242, 238, 219, 0.08);
}

/* 卡片顶部一条极淡的海青→潮金反光，增加玻璃边缘层次 */
.harbor-console__card::before {
  position: absolute;
  top: 0;
  right: 20px;
  left: 20px;
  height: 1px;
  background: linear-gradient(
    90deg,
    rgba(114, 201, 195, 0.55) 0%,
    rgba(230, 195, 122, 0.42) 52%,
    rgba(230, 195, 122, 0) 100%
  );
  pointer-events: none;
  content: '';
  opacity: 0.7;
}

/* ── 标题行 ───────────────────────────────────────────────── */
.console-head {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 12px 13px 18px;
  border-bottom: 1px solid var(--hc-line-soft);
}

.console-head__title {
  min-width: 0;
  margin: 0;
  color: var(--hc-ink);
  font-family: var(--hc-display);
  font-size: 17px;
  font-weight: 400;
  line-height: 1.35;
  letter-spacing: 0.08em;
  text-shadow: 0 1px 10px rgba(2, 17, 20, 0.4);
}

/* 收起按钮：小方形幽灵按钮 */
.icon-button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  width: 28px;
  height: 28px;
  padding: 0;
  color: var(--hc-muted);
  background-color: rgba(242, 238, 219, 0.04);
  border: 1px solid rgba(242, 238, 219, 0.1);
  border-radius: 9px;
  cursor: pointer;
  transition:
    color var(--hc-speed) var(--hc-ease),
    background-color var(--hc-speed) var(--hc-ease),
    border-color var(--hc-speed) var(--hc-ease);
}

.icon-button:hover {
  color: var(--hc-gold);
  background-color: rgba(230, 195, 122, 0.1);
  border-color: rgba(230, 195, 122, 0.3);
}

.icon-button:focus-visible {
  color: var(--hc-gold);
  outline: 2px solid var(--hc-sea);
  outline-offset: 2px;
}

.icon-button:active {
  transform: translateY(1px);
}

/* ── 面板主体：只有这里滚动 ────────────────────────────────── */
.console-body {
  flex: 1 1 auto;
  box-sizing: border-box;
  min-height: 0;
  padding: 15px 18px 18px;
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-color: rgba(230, 195, 122, 0.3) transparent;
  scrollbar-width: thin;
}

.console-body::-webkit-scrollbar {
  width: 6px;
}

.console-body::-webkit-scrollbar-track {
  background: transparent;
}

.console-body::-webkit-scrollbar-thumb {
  border-radius: 999px;
  background-color: rgba(230, 195, 122, 0.28);
}

.console-body::-webkit-scrollbar-thumb:hover {
  background-color: rgba(230, 195, 122, 0.46);
}

/* ── 分区与小标题 ─────────────────────────────────────────── */
.console-section {
  display: flex;
  flex-direction: column;
}

.console-section + .console-section {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--hc-line-soft);
}

.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 24px;
  margin-bottom: 12px;
}

.section-title {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  color: var(--hc-ink);
  font-family: var(--hc-sans);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.14em;
}

.section-title::before {
  flex: none;
  width: 3px;
  height: 11px;
  background: linear-gradient(180deg, var(--hc-gold) 0%, rgba(230, 195, 122, 0.45) 100%);
  border-radius: 999px;
  box-shadow: 0 0 8px rgba(230, 195, 122, 0.25);
  content: '';
}

.section-kicker {
  margin-left: 1px;
  color: rgba(169, 187, 177, 0.55);
  font-family: var(--hc-mono);
  font-size: 9px;
  font-weight: 400;
  line-height: 1;
  letter-spacing: 0.18em;
}

/* ── 镜头：三组滑杆 ────────────────────────────────────────── */
.sliders {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.slider-field {
  display: flex;
  flex-direction: column;
  gap: 5px;
}

.slider-field__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.slider-field__label {
  color: rgba(242, 238, 219, 0.88);
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.slider-field__value {
  flex: none;
  color: var(--hc-ink);
  font-family: var(--hc-mono);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.5;
  letter-spacing: 0.01em;
  text-align: right;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

/* 原生 range：6px 轨道由 --fill 切成「海青→潮金进度 | 暖白余量」 */
.range {
  display: block;
  box-sizing: border-box;
  width: 100%;
  height: 20px;
  margin: 0;
  padding: 0;
  background: transparent;
  border: none;
  border-radius: 999px;
  outline: none;
  cursor: pointer;
  -webkit-appearance: none;
  appearance: none;
}

.range::-webkit-slider-runnable-track {
  width: 100%;
  height: 6px;
  background: linear-gradient(
    90deg,
    var(--hc-sea) 0%,
    var(--hc-gold) var(--fill, 0%),
    rgba(242, 238, 219, 0.14) var(--fill, 0%)
  );
  border-radius: 999px;
  box-shadow: inset 0 1px 2px rgba(2, 17, 20, 0.32);
}

.range::-webkit-slider-thumb {
  box-sizing: border-box;
  width: 14px;
  height: 14px;
  margin-top: -4px;
  background: radial-gradient(circle at 35% 30%, #ffe9b4 0%, var(--hc-gold) 58%, #c99a4e 100%);
  border: 1px solid rgba(255, 247, 223, 0.9);
  border-radius: 50%;
  box-shadow: 0 1px 4px rgba(2, 17, 20, 0.55);
  cursor: grab;
  transition:
    box-shadow var(--hc-speed) var(--hc-ease),
    transform var(--hc-speed) var(--hc-ease);
  -webkit-appearance: none;
  appearance: none;
}

.range:hover::-webkit-slider-thumb {
  box-shadow:
    0 0 0 4px rgba(230, 195, 122, 0.24),
    0 0 12px rgba(230, 195, 122, 0.34),
    0 1px 4px rgba(2, 17, 20, 0.55);
  transform: scale(1.06);
}

.range:focus-visible::-webkit-slider-thumb {
  box-shadow:
    0 0 0 3px rgba(17, 45, 49, 0.92),
    0 0 0 5px rgba(114, 201, 195, 0.9),
    0 0 14px rgba(114, 201, 195, 0.4);
}

.range:active::-webkit-slider-thumb {
  cursor: grabbing;
}

/* Firefox：同一套 --fill 进度与暖金滑块 */
.range::-moz-range-track {
  width: 100%;
  height: 6px;
  background: linear-gradient(
    90deg,
    var(--hc-sea) 0%,
    var(--hc-gold) var(--fill, 0%),
    rgba(242, 238, 219, 0.14) var(--fill, 0%)
  );
  border-radius: 999px;
  box-shadow: inset 0 1px 2px rgba(2, 17, 20, 0.32);
}

.range::-moz-range-thumb {
  box-sizing: border-box;
  width: 14px;
  height: 14px;
  background: radial-gradient(circle at 35% 30%, #ffe9b4 0%, var(--hc-gold) 58%, #c99a4e 100%);
  border: 1px solid rgba(255, 247, 223, 0.9);
  border-radius: 50%;
  box-shadow: 0 1px 4px rgba(2, 17, 20, 0.55);
  cursor: grab;
  transition:
    box-shadow var(--hc-speed) var(--hc-ease),
    transform var(--hc-speed) var(--hc-ease);
}

.range:hover::-moz-range-thumb {
  box-shadow:
    0 0 0 4px rgba(230, 195, 122, 0.24),
    0 0 12px rgba(230, 195, 122, 0.34),
    0 1px 4px rgba(2, 17, 20, 0.55);
  transform: scale(1.06);
}

.range:focus-visible::-moz-range-thumb {
  box-shadow:
    0 0 0 3px rgba(17, 45, 49, 0.92),
    0 0 0 5px rgba(114, 201, 195, 0.9),
    0 0 14px rgba(114, 201, 195, 0.4);
}

.range:active::-moz-range-thumb {
  cursor: grabbing;
}

/* 重置视角：克制的幽灵按钮，靠右收尾 */
.reset-button {
  align-self: flex-end;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  box-sizing: border-box;
  height: 28px;
  margin-top: 12px;
  padding: 0 11px 0 9px;
  color: var(--hc-gold);
  background-color: rgba(230, 195, 122, 0.06);
  border: 1px solid rgba(230, 195, 122, 0.24);
  border-radius: 8px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition:
    color var(--hc-speed) var(--hc-ease),
    background-color var(--hc-speed) var(--hc-ease),
    border-color var(--hc-speed) var(--hc-ease),
    box-shadow var(--hc-speed) var(--hc-ease);
}

.reset-button:hover {
  color: #f7d995;
  background-color: rgba(230, 195, 122, 0.14);
  border-color: rgba(230, 195, 122, 0.48);
  box-shadow: 0 0 16px rgba(230, 195, 122, 0.1);
}

.reset-button:focus-visible {
  outline: 2px solid var(--hc-sea);
  outline-offset: 2px;
}

.reset-button:active {
  transform: translateY(1px);
}

.reset-button__icon {
  flex: none;
}

/* ── 渲染：实时 FPS ────────────────────────────────────────── */
.fps {
  flex: none;
  display: inline-flex;
  align-items: baseline;
  gap: 5px;
  box-sizing: border-box;
  padding: 4px 8px 3px 9px;
  background-color: rgba(6, 25, 28, 0.36);
  border: 1px solid rgba(114, 201, 195, 0.16);
  border-radius: 999px;
  font-family: var(--hc-mono);
  line-height: 1;
  white-space: nowrap;
  transition:
    background-color var(--hc-speed) var(--hc-ease),
    border-color var(--hc-speed) var(--hc-ease);
}

.fps__value {
  min-width: 2ch;
  color: var(--hc-gold);
  font-size: 13px;
  font-weight: 500;
  letter-spacing: 0.01em;
  text-align: right;
  text-shadow: 0 0 12px rgba(230, 195, 122, 0.26);
  font-variant-numeric: tabular-nums;
}

.fps__unit {
  color: var(--hc-sea);
  font-size: 9px;
  font-weight: 500;
  letter-spacing: 0.14em;
}

.fps.is-idle {
  border-color: rgba(242, 238, 219, 0.1);
}

.fps.is-idle .fps__value {
  color: var(--hc-muted);
  text-shadow: none;
}

.fps.is-idle .fps__unit {
  color: rgba(169, 187, 177, 0.62);
}

/* ── 渲染：画面质量行 + 状态胶囊 ───────────────────────────── */
.quality {
  display: flex;
  flex-direction: column;
}

.quality-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-height: 24px;
}

.quality-head__label {
  flex: none;
  color: rgba(242, 238, 219, 0.88);
  font-size: 12px;
  line-height: 1.5;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.quality-head__meta {
  display: inline-flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  min-width: 0;
}

/* URL 锁定时的手动模式「恢复自动」入口 */
.restore-button {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  height: 22px;
  padding: 0 8px;
  color: var(--hc-sea);
  background-color: rgba(114, 201, 195, 0.08);
  border: 1px solid rgba(114, 201, 195, 0.3);
  border-radius: 999px;
  font-family: inherit;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.03em;
  white-space: nowrap;
  cursor: pointer;
  transition:
    color var(--hc-speed) var(--hc-ease),
    background-color var(--hc-speed) var(--hc-ease),
    border-color var(--hc-speed) var(--hc-ease);
}

.restore-button:hover {
  color: var(--hc-ink);
  background-color: rgba(114, 201, 195, 0.2);
  border-color: rgba(114, 201, 195, 0.55);
}

.restore-button:focus-visible {
  outline: 2px solid var(--hc-sea);
  outline-offset: 2px;
}

.restore-button:active {
  transform: translateY(1px);
}

/* 状态胶囊：自动=海青，手动=潮金，URL 固定=奶油 + 潮金锁 */
.status-pill {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-sizing: border-box;
  height: 22px;
  padding: 0 9px;
  color: var(--hc-muted);
  background-color: rgba(242, 238, 219, 0.05);
  border: 1px solid var(--hc-line);
  border-radius: 999px;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.04em;
  white-space: nowrap;
  transition:
    color var(--hc-speed) var(--hc-ease),
    background-color var(--hc-speed) var(--hc-ease),
    border-color var(--hc-speed) var(--hc-ease);
}

.status-pill__dot {
  flex: none;
  width: 5px;
  height: 5px;
  background-color: currentColor;
  border-radius: 50%;
  box-shadow: 0 0 7px currentColor;
}

.status-pill__lock {
  flex: none;
  color: var(--hc-gold);
}

.status-pill.is-auto {
  color: var(--hc-sea);
  background-color: rgba(114, 201, 195, 0.1);
  border-color: rgba(114, 201, 195, 0.32);
}

.status-pill.is-manual {
  color: var(--hc-gold);
  background-color: rgba(230, 195, 122, 0.1);
  border-color: rgba(230, 195, 122, 0.34);
}

.status-pill.is-url {
  color: var(--hc-ink);
  background-color: rgba(242, 238, 219, 0.07);
  border-color: rgba(242, 238, 219, 0.22);
}

/* ── 渲染：5 档分段按钮 ────────────────────────────────────── */
.segments {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 3px;
  box-sizing: border-box;
  margin-top: 10px;
  padding: 3px;
  background-color: rgba(6, 25, 28, 0.46);
  border: 1px solid var(--hc-line-soft);
  border-radius: 11px;
  box-shadow: inset 0 1px 2px rgba(2, 14, 16, 0.35);
  transition:
    background-color var(--hc-speed) var(--hc-ease),
    border-color var(--hc-speed) var(--hc-ease);
}

.segments__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  box-sizing: border-box;
  min-width: 0;
  height: 30px;
  padding: 0 2px;
  color: var(--hc-muted);
  background-color: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.02em;
  white-space: nowrap;
  cursor: pointer;
  transition:
    color var(--hc-speed) var(--hc-ease),
    background-color var(--hc-speed) var(--hc-ease),
    border-color var(--hc-speed) var(--hc-ease),
    box-shadow var(--hc-speed) var(--hc-ease);
  -webkit-appearance: none;
  appearance: none;
}

.segments__btn:not(:disabled):not(.is-active):hover {
  color: var(--hc-ink);
  background-color: rgba(242, 238, 219, 0.06);
}

.segments__btn:focus-visible {
  outline: 2px solid var(--hc-sea);
  outline-offset: 2px;
}

/* 当前档位：深青实底 + 潮金文字 / 圆点 */
.segments__btn.is-active {
  color: var(--hc-gold);
  background: linear-gradient(180deg, rgba(38, 88, 92, 0.96) 0%, rgba(24, 65, 70, 0.96) 100%);
  border-color: rgba(230, 195, 122, 0.38);
  box-shadow:
    0 2px 8px rgba(2, 16, 18, 0.35),
    inset 0 1px 0 rgba(242, 238, 219, 0.08);
  text-shadow: 0 0 10px rgba(230, 195, 122, 0.25);
}

.segments__btn.is-active::before {
  flex: none;
  width: 4px;
  height: 4px;
  background-color: var(--hc-gold);
  border-radius: 50%;
  box-shadow: 0 0 6px rgba(230, 195, 122, 0.75);
  content: '';
}

.segments__btn.is-active:not(:disabled):hover {
  background: linear-gradient(180deg, rgba(46, 101, 105, 0.98) 0%, rgba(28, 74, 79, 0.98) 100%);
  border-color: rgba(230, 195, 122, 0.58);
}

/* URL 固定：整组不可操作，当前档位仍可辨认但降低存在感 */
.segments__btn:disabled {
  cursor: not-allowed;
}

.segments.is-locked {
  background-color: rgba(6, 25, 28, 0.3);
}

.segments.is-locked .segments__btn:not(.is-active) {
  color: rgba(169, 187, 177, 0.52);
}

.segments.is-locked .segments__btn.is-active {
  color: rgba(230, 195, 122, 0.82);
  background: linear-gradient(180deg, rgba(30, 70, 75, 0.82) 0%, rgba(21, 54, 59, 0.82) 100%);
  border-color: rgba(230, 195, 122, 0.26);
  box-shadow: none;
  text-shadow: none;
}

.segments.is-locked .segments__btn.is-active::before {
  opacity: 0.72;
  box-shadow: none;
}

/* ── 渲染：运行时状态行与帮助小字 ─────────────────────────── */
.quality-state {
  margin: 10px 0 0;
  color: rgba(242, 238, 219, 0.76);
  /* 数字走 Fira Code，中文回落到黑体（避免命中 monospace 的 CJK 衬线回退） */
  font-family: 'Fira Code', var(--hc-sans);
  font-size: 11px;
  font-weight: 400;
  line-height: 1.5;
  letter-spacing: 0;
  text-wrap: pretty;
  font-variant-numeric: tabular-nums;
}

.quality-help {
  margin: 7px 0 0;
  color: var(--hc-muted);
  font-size: 11px;
  line-height: 1.7;
  letter-spacing: 0.01em;
  text-wrap: pretty;
}

/* ── 收起态：右上角玻璃胶囊 ────────────────────────────────── */
.harbor-console__capsule {
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  box-sizing: border-box;
  height: 36px;
  padding: 0 15px 0 12px;
  color: var(--hc-ink);
  background-color: rgba(17, 45, 49, 0.78);
  background-image: linear-gradient(
    180deg,
    rgba(242, 238, 219, 0.06) 0%,
    rgba(242, 238, 219, 0) 100%
  );
  border: 1px solid var(--hc-line);
  border-radius: 999px;
  -webkit-backdrop-filter: blur(16px) saturate(1.15);
  backdrop-filter: blur(16px) saturate(1.15);
  box-shadow:
    0 10px 28px rgba(2, 17, 20, 0.34),
    0 2px 8px rgba(2, 17, 20, 0.24),
    inset 0 1px 0 rgba(242, 238, 219, 0.08);
  font-family: var(--hc-sans);
  font-size: 12px;
  font-weight: 500;
  line-height: 1;
  letter-spacing: 0.08em;
  white-space: nowrap;
  cursor: pointer;
  transition:
    color var(--hc-speed) var(--hc-ease),
    background-color var(--hc-speed) var(--hc-ease),
    border-color var(--hc-speed) var(--hc-ease),
    box-shadow var(--hc-speed) var(--hc-ease);
}

.harbor-console__capsule:hover {
  background-color: rgba(24, 61, 66, 0.9);
  border-color: rgba(230, 195, 122, 0.42);
  box-shadow:
    0 12px 30px rgba(2, 17, 20, 0.4),
    0 0 16px rgba(230, 195, 122, 0.12),
    inset 0 1px 0 rgba(242, 238, 219, 0.1);
}

.harbor-console__capsule:focus-visible {
  outline: 2px solid var(--hc-sea);
  outline-offset: 2px;
}

.harbor-console__capsule:active {
  transform: translateY(1px);
}

.capsule__icon {
  flex: none;
  color: var(--hc-gold);
}

/* ── 极窄视口：收紧留白并隐藏选中圆点，保证 5 档标签仍完整可读 ── */
@media (max-width: 280px) {
  .console-head {
    padding-right: 10px;
    padding-left: 14px;
  }

  .console-body {
    padding-right: 14px;
    padding-left: 14px;
  }

  .segments__btn {
    padding: 0;
    font-size: 11px;
  }

  .segments__btn.is-active {
    gap: 0;
  }

  .segments__btn.is-active::before {
    display: none;
  }
}

/* ── 减弱动态效果：关闭过渡与动画，控件仍即时可用 ─────────── */
@media (prefers-reduced-motion: reduce) {
  .harbor-console,
  .harbor-console *,
  .harbor-console *::before,
  .harbor-console *::after {
    transition: none !important;
    animation: none !important;
    scroll-behavior: auto !important;
  }

  .range::-webkit-slider-thumb,
  .range::-moz-range-thumb {
    transition: none !important;
  }
}
</style>
