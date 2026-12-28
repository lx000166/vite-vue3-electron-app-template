<script setup lang="ts">
/**
 * HarborLightingToggle — 港景左上角光照 / 天空盒切换条
 *
 * 纯展示组件：只负责渲染与向上抛出选择意图，不接触 Three、运行时、网络或持久状态。
 * - 深海玻璃条：内联小太阳 +「光照」标题 + 两段式切换组（港景晴空 / 晨光天空）
 * - ready：只显示玻璃条；loading：条下显示脉冲状态 chip，两档仍可点击；error：条下显示告警 chip
 * - 根节点只做左上定位且 pointer-events:none，仅玻璃条自身可交互，空白处仍归画布
 */
import {
  HARBOR_LIGHTING_LABELS,
  HARBOR_LIGHTING_MODES,
  type HarborLightingMode,
  type HarborLightingStatus
} from '../scene/core/lighting'

// ── 组件契约：全部必填的只读快照 + 单一更新事件 ──────────────
interface Props {
  /** 当前选择/实际生效的光照模式 */
  mode: HarborLightingMode
  /** 运行时切换状态：ready / loading / error（error 时运行时已回退到港景晴空） */
  status: HarborLightingStatus
  /** 失败提示；非 error 时通常为 null */
  error: string | null
}

const props = defineProps<Props>()

const emit = defineEmits<{
  /** 用户点选了某个光照模式；error 下再次点选晨光即请求重试 */
  'update:mode': [value: HarborLightingMode]
}>()

// ── 展示常量：标签取共享契约，顺序与运行时保持一致 ──────────────
/** 切换按钮的展示选项：值、中文标签与悬浮提示 */
interface LightingOption {
  /** 该按钮对应的光照模式 */
  value: HarborLightingMode
  /** 按钮可见文字（同时是按钮的可访问名称） */
  label: string
  /** 原生 title 提示 */
  title: string
}

/** 两档切换选项：顺序来自共享契约，文案取 HARBOR_LIGHTING_LABELS */
const LIGHTING_OPTIONS: readonly LightingOption[] = HARBOR_LIGHTING_MODES.map((value) => ({
  value,
  label: HARBOR_LIGHTING_LABELS[value],
  title: value === 'harbor' ? '切换到原版港景晴空' : '切换到晨光天空（Morning Sky 天空盒 + 暖光）'
}))

/** error 为空或仅含空白时的兜底提示 */
const FALLBACK_ERROR = '晨光天空加载失败，已保持港景晴空'

// ── 派生展示状态：不持有任何业务状态 ──────────────────────────
/** 是否正在等待晨光天空就绪（用于当前档金色圆点的温和呼吸提示） */
const isMorningPending = computed(() => props.status === 'loading' && props.mode === 'morning')

/** 条下状态 chip 的文案：loading 说明当前去向，error 优先展示运行时给出的提示 */
const statusMessage = computed<string>(() => {
  if (props.status === 'error') return props.error?.trim() || FALLBACK_ERROR
  if (props.status === 'loading') {
    return props.mode === 'morning' ? '正在铺开晨光天空…' : '正在切回港景晴空…'
  }
  return ''
})

// ── 交互：只向上 emit 目标模式 ────────────────────────────────
/**
 * 点选某个光照模式
 *
 * - ready：点当前项不重复 emit，点另一项 emit 目标模式
 * - loading：不禁用任何按钮，点另一项立即 emit，便于随时切回另一种模式
 * - error：点晨光总是 emit（即使当前显示仍是晨光，也视为重试）；点晴空沿用通用规则保持 / 回到晴空
 *
 * @param next 用户点击的目标模式
 */
function handleSelect(next: HarborLightingMode): void {
  const isMorningRetry = next === 'morning' && props.status === 'error'
  if (next === props.mode && !isMorningRetry) return
  emit('update:mode', next)
}
</script>

<!--
  HarborLightingToggle — 左上角深海玻璃光照 / 天空盒切换条

  Props（全部必填）：
  - mode     当前选择/实际生效的光照模式：'harbor' | 'morning'
  - status   运行时切换状态：'ready' | 'loading' | 'error'（error 时运行时已回退港景晴空）
  - error    失败提示；非 error 时通常为 null

  Emits：
  - update:mode [value: HarborLightingMode]  用户点选的模式；error 下点晨光即重试

  布局：
  - 根节点绝对定位在左上角（标题栏之下），pointer-events:none，no-drag
  - 玻璃条自身 pointer-events:auto；阻止 pointerdown / mousedown / wheel / contextmenu 冒泡
  - ready 只渲染玻璃条；loading / error 在条下（absolute）渲染宽度不超过条的状态 chip
-->
<template>
  <!-- ═══ 根容器：只负责左上定位，透明区域放行画布 ═══ -->
  <div
    class="harbor-lighting no-drag"
    @pointerdown.stop
    @mousedown.stop
    @wheel.stop
    @contextmenu.stop
  >
    <!-- ═══ 深海玻璃切换条：小太阳 +「光照」标题 + 两段式按钮组 ═══ -->
    <div class="lighting-toggle__bar">
      <!-- ── 标题：MF MiMeng 金色字 + 内联手绘小太阳 ── -->
      <span class="lighting-toggle__title">
        <svg
          class="lighting-toggle__sun"
          viewBox="0 0 20 20"
          width="16"
          height="16"
          fill="none"
          aria-hidden="true"
          focusable="false"
        >
          <circle cx="10" cy="10" r="3" fill="currentColor" />
          <g stroke="currentColor" stroke-width="1.35" stroke-linecap="round">
            <path d="M10 1.9v2.2" />
            <path d="M10 15.9v2.2" />
            <path d="M1.9 10h2.2" />
            <path d="M15.9 10h2.2" />
            <path d="m4.27 4.27 1.56 1.56" />
            <path d="m14.17 14.17 1.56 1.56" />
            <path d="m15.73 4.27-1.56 1.56" />
            <path d="m5.83 14.17-1.56 1.56" />
          </g>
        </svg>
        <span>光照</span>
      </span>

      <!-- ── 切换组：aria-pressed 标明当前档，加载 / 失败时两档也都不禁用 ── -->
      <div
        class="lighting-toggle__segments"
        role="group"
        aria-label="光照与天空盒"
        :aria-busy="status === 'loading'"
      >
        <button
          v-for="option in LIGHTING_OPTIONS"
          :key="option.value"
          type="button"
          class="lighting-toggle__btn"
          :class="{
            'is-active': mode === option.value,
            'is-pending': isMorningPending && option.value === 'morning'
          }"
          :aria-pressed="mode === option.value"
          :title="option.title"
          @click="handleSelect(option.value)"
        >
          {{ option.label }}
        </button>
      </div>
    </div>

    <!-- ═══ 条下状态 chip：ready 不渲染；loading 为礼貌播报的脉冲提示 ═══ -->
    <div
      v-if="status === 'loading'"
      class="lighting-toggle__chip is-loading"
      role="status"
      aria-live="polite"
      aria-atomic="true"
    >
      <span class="lighting-toggle__chip-dot" aria-hidden="true"></span>
      <span class="lighting-toggle__chip-text">{{ statusMessage }}</span>
    </div>

    <!-- ═══ 条下状态 chip：error 为暖珊瑚告警，展示运行时提示或兜底文案 ═══ -->
    <div
      v-else-if="status === 'error'"
      class="lighting-toggle__chip is-error"
      role="alert"
      aria-atomic="true"
    >
      <span class="lighting-toggle__chip-dot" aria-hidden="true"></span>
      <span class="lighting-toggle__chip-text">{{ statusMessage }}</span>
    </div>
  </div>
</template>

<style scoped>
/* ── 根容器：只负责左上定位，透明区域放行画布 ─────────────── */
.harbor-lighting {
  /* 色板：深海玻璃 + 奶油正文 + 潮金 / 海青强调（与右侧控制台同源） */
  --hl-ink: #f2eedb;
  --hl-muted: #a9bbb1;
  --hl-gold: #e6c37a;
  --hl-sea: #72c9c3;
  --hl-coral: #ffb3a1;
  --hl-line: rgba(242, 238, 219, 0.14);
  --hl-line-soft: rgba(242, 238, 219, 0.08);
  --hl-sans: 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', system-ui, sans-serif;
  --hl-display: 'MF MiMeng', 'Songti SC', 'STSong', serif;
  --hl-speed: 0.18s;
  --hl-ease: cubic-bezier(0.22, 0.61, 0.36, 1);

  position: absolute;
  top: calc(var(--title-h, 40px) + 14px);
  left: 16px;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  box-sizing: border-box;
  width: max-content;
  max-width: calc(100vw - 32px);
  color: var(--hl-ink);
  font-family: var(--hl-sans);
  font-size: 13px;
  line-height: 1.5;
  text-align: left;
  pointer-events: none;
  user-select: none;
  -webkit-font-smoothing: antialiased;
}

/* ── 玻璃条：深海玻璃底 + 左上柔光 + 顶部反光细线 ───────────── */
.lighting-toggle__bar {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  max-width: 100%;
  height: 46px;
  padding: 4px 9px 4px 12px;
  color: var(--hl-ink);
  background-color: rgba(17, 45, 49, 0.78);
  background-image:
    radial-gradient(120% 72% at 0% 0%, rgba(114, 201, 195, 0.13) 0%, rgba(114, 201, 195, 0) 56%),
    linear-gradient(180deg, rgba(242, 238, 219, 0.05) 0%, rgba(242, 238, 219, 0) 30%);
  border: 1px solid var(--hl-line);
  border-radius: 14px;
  -webkit-backdrop-filter: blur(16px) saturate(1.15);
  backdrop-filter: blur(16px) saturate(1.15);
  box-shadow:
    0 22px 48px rgba(2, 17, 20, 0.42),
    0 6px 16px rgba(2, 17, 20, 0.26),
    inset 0 1px 0 rgba(242, 238, 219, 0.08);
  pointer-events: auto;
}

/* 顶边一条极淡的潮金→海青反光，呼应右侧控制台的玻璃边缘层次 */
.lighting-toggle__bar::before {
  position: absolute;
  top: 0;
  right: 16px;
  left: 16px;
  height: 1px;
  background: linear-gradient(
    90deg,
    rgba(230, 195, 122, 0.46) 0%,
    rgba(230, 195, 122, 0.28) 40%,
    rgba(114, 201, 195, 0.5) 100%
  );
  pointer-events: none;
  content: '';
  opacity: 0.75;
}

/* ── 标题：MF MiMeng 潮金手写感 + 内联小太阳 ────────────────── */
.lighting-toggle__title {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 5px;
  color: var(--hl-gold);
  font-family: var(--hl-display);
  font-size: 14px;
  font-weight: 400;
  line-height: 1;
  letter-spacing: 0.1em;
  white-space: nowrap;
  text-shadow: 0 1px 10px rgba(2, 17, 20, 0.4);
}

.lighting-toggle__sun {
  display: block;
  flex: none;
  width: 16px;
  height: 16px;
  color: var(--hl-gold);
  filter: drop-shadow(0 0 5px rgba(230, 195, 122, 0.32));
  overflow: visible;
}

/* ── 两段式切换组：深海凹槽底 ──────────────────────────────── */
.lighting-toggle__segments {
  display: inline-flex;
  align-items: center;
  flex: none;
  gap: 3px;
  box-sizing: border-box;
  padding: 3px;
  background-color: rgba(6, 25, 28, 0.46);
  border: 1px solid var(--hl-line-soft);
  border-radius: 11px;
  box-shadow: inset 0 1px 2px rgba(2, 14, 16, 0.35);
}

/* ── 分段按钮：未选中为次级文字 / 透明底，hover 提亮 ─────────── */
.lighting-toggle__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  box-sizing: border-box;
  min-width: 0;
  height: 28px;
  padding: 0 10px;
  color: var(--hl-muted);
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
  -webkit-appearance: none;
  appearance: none;
  transition:
    color var(--hl-speed) var(--hl-ease),
    background-color var(--hl-speed) var(--hl-ease),
    border-color var(--hl-speed) var(--hl-ease),
    box-shadow var(--hl-speed) var(--hl-ease);
}

/* 圆点槽位两档都保留：未选中透明占位，切换时按钮宽度与文字位置不跳动 */
.lighting-toggle__btn::before {
  flex: none;
  width: 4px;
  height: 4px;
  background-color: transparent;
  border-radius: 50%;
  content: '';
  transition:
    background-color var(--hl-speed) var(--hl-ease),
    box-shadow var(--hl-speed) var(--hl-ease);
}

.lighting-toggle__btn:not(.is-active):hover {
  color: var(--hl-ink);
  background-color: rgba(242, 238, 219, 0.06);
}

.lighting-toggle__btn:focus-visible {
  outline: 2px solid var(--hl-sea);
  outline-offset: 2px;
}

/* ── 当前档：深海青渐变实底 + 潮金文字 / 细金边 / 金色小圆点 ── */
.lighting-toggle__btn.is-active {
  color: var(--hl-gold);
  background: linear-gradient(180deg, rgba(38, 88, 92, 0.96) 0%, rgba(24, 65, 70, 0.96) 100%);
  border-color: rgba(230, 195, 122, 0.38);
  box-shadow:
    0 2px 8px rgba(2, 16, 18, 0.35),
    inset 0 1px 0 rgba(242, 238, 219, 0.08);
  text-shadow: 0 0 10px rgba(230, 195, 122, 0.25);
}

.lighting-toggle__btn.is-active::before {
  background-color: var(--hl-gold);
  box-shadow: 0 0 6px rgba(230, 195, 122, 0.75);
}

.lighting-toggle__btn.is-active:hover {
  background: linear-gradient(180deg, rgba(46, 101, 105, 0.98) 0%, rgba(28, 74, 79, 0.98) 100%);
  border-color: rgba(230, 195, 122, 0.58);
}

/* 加载中的晨光档：金色圆点轻微呼吸，提示请求尚在进行；按钮保持可点击 */
.lighting-toggle__btn.is-pending.is-active::before {
  animation: harbor-lighting-breathe 1.3s ease-in-out infinite;
}

@keyframes harbor-lighting-breathe {
  0%,
  100% {
    box-shadow: 0 0 3px rgba(230, 195, 122, 0.35);
    opacity: 0.45;
    transform: scale(0.82);
  }

  50% {
    box-shadow: 0 0 8px rgba(230, 195, 122, 0.85);
    opacity: 1;
    transform: scale(1);
  }
}

/* ── 条下状态 chip：绝对定位不撑开布局，宽度不超过切换条 ─────── */
.lighting-toggle__chip {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  display: inline-flex;
  align-items: flex-start;
  gap: 6px;
  box-sizing: border-box;
  width: max-content;
  max-width: 100%;
  margin: 0;
  padding: 6px 10px 6px 9px;
  font-family: var(--hl-sans);
  font-size: 11px;
  font-weight: 500;
  line-height: 1.55;
  letter-spacing: 0.02em;
  text-align: left;
  border: 1px solid transparent;
  border-radius: 10px;
  -webkit-backdrop-filter: blur(16px) saturate(1.15);
  backdrop-filter: blur(16px) saturate(1.15);
  pointer-events: none;
  user-select: none;
}

.lighting-toggle__chip-dot {
  flex: none;
  width: 6px;
  height: 6px;
  /* 6px 圆点与 11px × 1.55 行高首行中线对齐 */
  margin-top: 5.5px;
  border-radius: 50%;
}

.lighting-toggle__chip-text {
  min-width: 0;
  overflow-wrap: anywhere;
}

/* loading：深海玻璃小胶囊 + 海青脉冲圆点 */
.lighting-toggle__chip.is-loading {
  color: rgba(242, 238, 219, 0.9);
  background-color: rgba(17, 45, 49, 0.78);
  background-image: linear-gradient(
    180deg,
    rgba(242, 238, 219, 0.05) 0%,
    rgba(242, 238, 219, 0) 100%
  );
  border-color: rgba(114, 201, 195, 0.3);
  box-shadow:
    0 10px 24px rgba(2, 17, 20, 0.34),
    0 2px 8px rgba(2, 17, 20, 0.24),
    inset 0 1px 0 rgba(114, 201, 195, 0.12);
}

.lighting-toggle__chip.is-loading .lighting-toggle__chip-dot {
  background-color: var(--hl-sea);
  box-shadow: 0 0 7px rgba(114, 201, 195, 0.7);
  animation: harbor-lighting-pulse 1.4s ease-in-out infinite;
}

@keyframes harbor-lighting-pulse {
  0%,
  100% {
    box-shadow: 0 0 3px rgba(114, 201, 195, 0.35);
    opacity: 0.4;
    transform: scale(0.82);
  }

  50% {
    box-shadow: 0 0 8px rgba(114, 201, 195, 0.78);
    opacity: 1;
    transform: scale(1);
  }
}

/* error：浅红暗底 + 暖珊瑚文字，长提示在条宽内换行 */
.lighting-toggle__chip.is-error {
  color: var(--hl-coral);
  background-color: rgba(56, 29, 28, 0.84);
  background-image: linear-gradient(
    180deg,
    rgba(255, 154, 134, 0.12) 0%,
    rgba(255, 154, 134, 0) 100%
  );
  border-color: rgba(255, 154, 134, 0.36);
  box-shadow:
    0 10px 24px rgba(2, 17, 20, 0.34),
    0 2px 8px rgba(2, 17, 20, 0.24),
    inset 0 1px 0 rgba(255, 185, 168, 0.1);
}

.lighting-toggle__chip.is-error .lighting-toggle__chip-dot {
  background-color: #ff9d89;
  box-shadow: 0 0 7px rgba(255, 157, 137, 0.65);
}

/* ── 响应式：约 600px 以下收起「光照」标题，只留两段按钮组 ──── */
@media (max-width: 600px) {
  .lighting-toggle__title {
    display: none;
  }

  .lighting-toggle__bar {
    gap: 0;
    padding: 4px 8px;
  }
}

/* 小窗口：收紧按钮内边距与字号，仍保留选中圆点与完整标签 */
@media (max-width: 320px) {
  .lighting-toggle__bar {
    padding: 4px 6px;
  }

  .lighting-toggle__segments {
    gap: 2px;
    padding: 2px;
    border-radius: 10px;
  }

  .lighting-toggle__btn {
    gap: 4px;
    padding: 0 7px;
    font-size: 11px;
    letter-spacing: 0.01em;
  }
}

/* 极窄窗口：隐藏圆点槽位并进一步收紧，保证按钮文字仍在屏内 */
@media (max-width: 200px) {
  .lighting-toggle__bar {
    height: 44px;
    padding: 3px 4px;
  }

  .lighting-toggle__segments {
    gap: 1px;
    padding: 2px 1px;
    border-radius: 9px;
  }

  .lighting-toggle__btn {
    gap: 0;
    height: 26px;
    padding: 0 5px;
  }

  .lighting-toggle__btn::before {
    display: none;
  }
}

/* ── 减弱动态效果：关闭过渡、脉冲与呼吸动效，状态仍由文案 / aria-busy 表达 ── */
@media (prefers-reduced-motion: reduce) {
  .harbor-lighting,
  .harbor-lighting *,
  .harbor-lighting *::before,
  .harbor-lighting *::after {
    transition: none !important;
    animation: none !important;
  }
}
</style>
