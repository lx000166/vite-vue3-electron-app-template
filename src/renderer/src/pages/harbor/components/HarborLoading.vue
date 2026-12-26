<script setup lang="ts">
/**
 * HarborLoading — 港景页面进入 / 离开 / 失败时的全屏遮罩
 *
 * 以纯 DOM/CSS 覆盖在 TresCanvas 上方（z-index 低于全局 TitleBar，保留返回与窗口控制）：
 * - loading：中央进度条 + 阶段文案 + 百分比
 * - leaving：离开场景时的不可逆清理提示（不定态进度条）
 * - error：加载失败提示 + 重试 / 返回按钮
 *
 * 只负责展示与抛出动作；计时、取消、销毁顺序由 useHarborLoading 管理。
 */
import { computed } from 'vue'

/** 遮罩模式 */
export type HarborLoadingMode = 'loading' | 'leaving' | 'error'

const props = withDefaults(
  defineProps<{
    mode: HarborLoadingMode
    /** 0–100 的阶段进度（loading 模式使用） */
    progress?: number
    /** 当前阶段文案 */
    label?: string
    /** 失败提示（error 模式使用） */
    errorMessage?: string
  }>(),
  {
    progress: 0,
    label: '',
    errorMessage: ''
  }
)

const emit = defineEmits<{
  /** 失败后重试 */
  retry: []
  /** 失败后返回 */
  back: []
}>()

/** 进度限制在 0–100 的整数，避免样式宽度超出 */
const percent = computed(() => Math.min(100, Math.max(0, Math.round(props.progress))))

/** 当前模式对应标题 */
const title = computed(() => {
  if (props.mode === 'error') return '场景加载失败'
  if (props.mode === 'leaving') return '正在关闭场景'
  return '正在加载场景'
})

/** 当前模式对应默认副文案 */
const description = computed(() => {
  if (props.mode === 'leaving') return props.label || '正在释放场景资源…'
  if (props.mode === 'error') return props.errorMessage || '资源加载失败，请检查后重试。'
  return props.label || '正在准备资源…'
})
</script>

<!--
  HarborLoading — 全屏 loading / leaving / error 遮罩

  Props:
  - mode           loading | leaving | error
  - progress       0–100 进度（loading）
  - label          阶段文案
  - errorMessage   失败提示（error）
  Emits:
  - retry / back   失败时的两个动作
-->
<template>
  <div
    class="harbor-loading"
    :class="`is-${mode}`"
    :role="mode === 'error' ? 'alert' : 'status'"
    aria-live="polite"
  >
    <div class="harbor-loading__panel">
      <!-- ═══ 标题区 ═══ -->
      <p class="harbor-loading__eyebrow">港景</p>
      <h1 class="harbor-loading__title">{{ title }}</h1>

      <!-- ═══ 失败态：提示 + 重试/返回 ═══ -->
      <template v-if="mode === 'error'">
        <p class="harbor-loading__error">{{ description }}</p>
        <div class="harbor-loading__actions">
          <button type="button" class="is-primary" @click="emit('retry')">重试</button>
          <button type="button" @click="emit('back')">返回</button>
        </div>
      </template>

      <!-- ═══ 加载/离开态：进度条 + 阶段文案 ═══ -->
      <template v-else>
        <div
          class="harbor-loading__track"
          role="progressbar"
          aria-label="场景加载进度"
          :aria-valuemin="0"
          :aria-valuemax="100"
          :aria-valuenow="mode === 'loading' ? percent : undefined"
        >
          <div
            v-if="mode === 'loading'"
            class="harbor-loading__fill"
            :style="{ width: `${percent}%` }"
          />
          <div v-else class="harbor-loading__fill is-indeterminate" />
        </div>
        <div class="harbor-loading__meta">
          <span class="harbor-loading__label">{{ description }}</span>
          <span v-if="mode === 'loading'" class="harbor-loading__percent">{{ percent }}%</span>
        </div>
      </template>
    </div>
  </div>
</template>

<style scoped>
/* ── 遮罩底层：与天空同色，低于 TitleBar 的 z-72 ───────────── */
.harbor-loading {
  position: absolute;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  padding: calc(var(--title-h, 40px) + 24px) 24px 24px;
  color: #21454d;
  background:
    radial-gradient(
      circle at 50% 42%,
      rgba(250, 255, 254, 0.96) 0%,
      rgba(222, 246, 244, 0.92) 42%,
      rgba(196, 233, 232, 0.98) 100%
    ),
    #d4f1f0;
  cursor: progress;
  user-select: none;
  overflow: hidden;
}

.harbor-loading.is-error {
  cursor: default;
}

/* ── 内容面板 ───────────────────────────────── */
.harbor-loading__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  width: min(360px, 78vw);
  text-align: center;
}

.harbor-loading__eyebrow {
  margin: 0 0 14px;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: 0.42em;
  text-indent: 0.42em;
  color: #5b8e94;
}

.harbor-loading__title {
  margin: 0 0 26px;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.3;
  letter-spacing: 0.12em;
  text-indent: 0.12em;
  color: #21454d;
}

.harbor-loading.is-error .harbor-loading__title {
  margin-bottom: 12px;
}

/* ── 进度条 ─────────────────────────────────── */
.harbor-loading__track {
  position: relative;
  width: 100%;
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(47, 111, 119, 0.16);
}

.harbor-loading__fill {
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, #7acbc2 0%, #48a6aa 58%, #2f7f8e 100%);
  box-shadow: 0 0 12px rgba(67, 160, 166, 0.32);
  transition: width 0.24s ease;
}

.harbor-loading__fill.is-indeterminate {
  width: 38%;
  transition: none;
  animation: harbor-loading-indeterminate 1.15s cubic-bezier(0.4, 0, 0.2, 1) infinite;
  will-change: transform;
}

.harbor-loading__meta {
  display: flex;
  justify-content: space-between;
  width: 100%;
  gap: 16px;
  margin-top: 12px;
  font-size: 13px;
  line-height: 1.5;
  color: #507880;
}

.harbor-loading__label {
  min-width: 0;
  text-align: left;
  letter-spacing: 0.02em;
}

.harbor-loading__percent {
  flex: none;
  min-width: 38px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

/* ── 失败态 ─────────────────────────────────── */
.harbor-loading__error {
  max-width: 340px;
  margin: 0 0 24px;
  font-size: 13px;
  line-height: 1.8;
  color: #53757c;
  word-break: break-word;
}

.harbor-loading__actions {
  display: flex;
  gap: 12px;
}

.harbor-loading__actions button {
  min-width: 92px;
  height: 36px;
  padding: 0 22px;
  border: 1px solid rgba(47, 111, 119, 0.28);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.6);
  color: #2f6069;
  font: inherit;
  font-size: 13px;
  letter-spacing: 0.08em;
  cursor: pointer;
  transition:
    background-color 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease;
}

.harbor-loading__actions button:hover {
  border-color: #2f7f8e;
  background: #ffffff;
}

.harbor-loading__actions button:focus-visible {
  outline: 2px solid #2f7f8e;
  outline-offset: 2px;
}

.harbor-loading__actions button.is-primary {
  border-color: #2f7f8e;
  background: #2f7f8e;
  color: #ffffff;
}

.harbor-loading__actions button.is-primary:hover {
  border-color: #266e7b;
  background: #266e7b;
}

.harbor-loading__actions button:active {
  transform: translateY(1px);
}

/* ── 离开态不定进度动画 ─────────────────────── */
@keyframes harbor-loading-indeterminate {
  0% {
    transform: translateX(-110%);
  }

  100% {
    transform: translateX(280%);
  }
}
</style>
