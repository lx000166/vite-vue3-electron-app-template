/**
 * useHarborLoading — 港景页面加载 / 揭示 / 离场销毁编排
 *
 * 进入：先让 PageFade 的进入动画与 500ms 最低等待结束（只显示遮罩，不创建 WebGL），
 * 然后用统一 loader 预加载 PNG 与系船柱 GLB，再按阶段挂载场景组件；全部挂载后等待 HarborRuntime
 * 输出 ready（完整预热帧），最后淡出遮罩。加载期间 / 错误 / 离场状态全部在此管理。
 *
 * 离开：onBeforeRouteLeave 先显示离场遮罩，再取消进行中的加载、卸载 TresCanvas 与场景、
 * 释放贴图，等 Vue 卸载钩子和一帧绘制完成后才放行路由；路由过渡期间不再渲染旧场景。
 */
import {
  nextTick,
  onErrorCaptured,
  onMounted,
  onUnmounted,
  ref,
  shallowRef,
  type Ref,
  type ShallowRef
} from 'vue'
import { onBeforeRouteLeave, useRouter } from 'vue-router'
import {
  disposeHarborTextures,
  loadHarborTextures,
  type HarborTextureBundle
} from '../scene/assets/textureLoader'
import {
  disposeHarborBollardTemplate,
  loadHarborBollardTemplate,
  type HarborBollardTemplate
} from '../scene/assets/bollardModel'
import { setHarborBollardTemplate, setHarborTextures } from '../scene/resources'

/** 页面加载阶段 */
export type HarborPhase = 'entering' | 'loading' | 'revealing' | 'ready' | 'leaving' | 'error'

/** 离场 / 加载 / 错误展示模式（传给 HarborLoading） */
export type HarborOverlayMode = 'loading' | 'leaving' | 'error'

/** 进入时至少等待的毫秒数：覆盖 PageFade 0.5s 进入动画，避免与场景构建同时抢主线程 */
const MIN_ENTER_WAIT_MS = 500
/** 等待进入 transitionend 的兜底时间（PageFade enter 0.5s；减少动效时可能不触发 transitionend） */
const ENTER_TRANSITION_FALLBACK_MS = 650
/** 等待 HarborRuntime 首帧 ready 的超时（避免异常时永久卡在 loading） */
const READY_TIMEOUT_MS = 15_000
/** 预加载阶段占总进度的起止值 */
const PRELOAD_PROGRESS_START = 4
const PRELOAD_PROGRESS_END = 18
/** 预加载完成、开始组装模块时的进度 */
const PRELOAD_DONE_PROGRESS = 20

/** 分阶段挂载顺序（与 index.vue 的 v-if 对应，HarborFx 必须最后） */
export const HARBOR_SCENE_STAGES = [
  { stage: 1, label: '正在生成码头与水体…', progress: 34 },
  { stage: 2, label: '正在生成山坡、民房与灯塔…', progress: 52 },
  { stage: 3, label: '正在搭建仓库与候船室…', progress: 68 },
  { stage: 4, label: '正在布置码头道具…', progress: 81 },
  { stage: 5, label: '正在组装四艘船…', progress: 91 },
  { stage: 6, label: '正在准备雨景与海鸥…', progress: 97 }
] as const

/** HarborRuntime 就绪等待器 */
interface ReadyWaiter {
  resolve: () => void
  timer: number
}

/** useHarborLoading 对外暴露的状态与操作 */
export interface HarborLoadingController {
  /** 模板函数 ref：收集页面根元素 */
  setPageRoot: (element: unknown) => void
  phase: Ref<HarborPhase>
  overlayVisible: Ref<boolean>
  overlayMode: Ref<HarborOverlayMode>
  progress: Ref<number>
  stageLabel: Ref<string>
  errorMessage: Ref<string>
  sceneMounted: Ref<boolean>
  currentStage: Ref<number>
  allModulesMounted: Ref<boolean>
  textures: ShallowRef<HarborTextureBundle | null>
  handleRuntimeReady: () => void
  handleOverlayAfterLeave: () => void
  retryLoading: () => Promise<void>
  leaveFromError: () => void
}

/** 睡眠等待（可被运行 token 失效，调用方在 await 之后需自行检查 token） */
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}

/**
 * 等浏览器完成至少一次绘制。
 * 由于 requestAnimationFrame 回调在绘制前执行，单次 rAF 后立即开始重活仍可能吞掉这次绘制，
 * 所以这里等两次 rAF，确保遮罩 / 进度条文字已经真正提交到屏幕。
 */
async function nextPaint(): Promise<void> {
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
}

/** 是否为加载取消（AbortError）；取消属于正常流程，不切错误态 */
function isAbortError(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') return true
  return error instanceof Error && error.name === 'AbortError'
}

/** 把未知异常转成遮罩上可读的短提示 */
function toErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message
  if (typeof error === 'string' && error.trim()) return error.trim()
  return '资源加载失败，请检查资源文件后重试。'
}

/**
 * 等待页面根节点的 PageFade 进入动画结束。
 * 只监听根节点的 opacity transitionend；同时设兜底定时器（减少动效/无过渡场景）。
 */
function waitForEnterTransition(element: HTMLElement | null): Promise<void> {
  return new Promise((resolve) => {
    if (!element) {
      window.setTimeout(resolve, MIN_ENTER_WAIT_MS)
      return
    }
    let settled = false
    const finish = (): void => {
      if (settled) return
      settled = true
      element.removeEventListener('transitionend', handleEnd)
      window.clearTimeout(fallbackTimer)
      resolve()
    }
    const handleEnd = (event: TransitionEvent): void => {
      if (event.target !== element) return
      if (event.propertyName && event.propertyName !== 'opacity') return
      finish()
    }
    const fallbackTimer = window.setTimeout(finish, ENTER_TRANSITION_FALLBACK_MS)
    element.addEventListener('transitionend', handleEnd)
  })
}

/** 页面加载 / 离开编排 composable */
export function useHarborLoading(): HarborLoadingController {
  const router = useRouter()

  // ── 供模板使用的状态 ────────────────────────────────
  /** 页面根元素（等 PageFade 进入动画结束用） */
  const pageRoot = ref<HTMLElement | null>(null)
  const phase = ref<HarborPhase>('entering')
  const overlayVisible = ref(true)
  const overlayMode = ref<HarborOverlayMode>('loading')
  const progress = ref(0)
  const stageLabel = ref('准备进入港景…')
  const errorMessage = ref('')
  /** 是否挂载 TresCanvas + HarborRuntime（真实构建阶段才为 true） */
  const sceneMounted = ref(false)
  /** 已挂载的场景阶段序号（0 = runtime 刚挂载；1..6 对应 HARBOR_SCENE_STAGES） */
  const currentStage = ref(0)
  /** 所有场景模块构建完毕；传给 HarborRuntime 作为开始渲染 / 预热 / ready 的开关 */
  const allModulesMounted = ref(false)
  /** 统一预加载得到的 PNG 集合（ownership 归本页面，离开/失败时释放） */
  const textures = shallowRef<HarborTextureBundle | null>(null)

  // ── 内部可变状态 ────────────────────────────────────
  /** 当前加载运行 token；取消/重新加载后旧异步流程自动失效 */
  let runToken = 0
  let abortController: AbortController | null = null
  let readyWaiter: ReadyWaiter | null = null
  /** 本轮预加载的系船柱 GLB 模板（所有权归页面 loader；场景 builder 只克隆） */
  let bollardTemplate: HarborBollardTemplate | null = null
  /** 错误态/离场卸载场景后，等纹理与模型模板不再被组件引用再释放的 Promise */
  let pendingAssetDisposal: Promise<void> = Promise.resolve()

  /** 取消所有进行中的加载等待、加载请求和 ready 等待（不卸载已挂载的场景） */
  function cancelPendingWork(): void {
    runToken += 1
    abortController?.abort()
    abortController = null
    if (readyWaiter) {
      window.clearTimeout(readyWaiter.timer)
      const waiter = readyWaiter
      readyWaiter = null
      // resolve（而不是 reject）让正在 await 的流程醒来后凭 runToken 静默退出
      waiter.resolve()
    }
  }

  /** 等待 HarborRuntime 的 ready 事件（带超时） */
  function waitForSceneReady(): Promise<void> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        readyWaiter = null
        reject(new Error('场景首帧渲染超时，请重试。'))
      }, READY_TIMEOUT_MS)
      readyWaiter = { resolve, timer }
    })
  }

  /** HarborRuntime 发出 ready：结束等待（只认第一个有效等待器） */
  function handleRuntimeReady(): void {
    if (!readyWaiter) return
    const waiter = readyWaiter
    readyWaiter = null
    window.clearTimeout(waiter.timer)
    waiter.resolve()
  }

  /** 遮罩淡出后切换到 ready；离场/错误流程中忽略该事件 */
  function handleOverlayAfterLeave(): void {
    if (phase.value === 'revealing') phase.value = 'ready'
  }

  /** 加载失败：切错误态、取消当前运行并卸载任何已挂载的部分场景 */
  function failLoading(error: unknown): void {
    if (phase.value === 'leaving' || phase.value === 'error') return
    console.error('[harbor] 场景加载失败', error)
    cancelPendingWork()
    phase.value = 'error'
    overlayMode.value = 'error'
    overlayVisible.value = true
    errorMessage.value = toErrorMessage(error)
    progress.value = 0
    stageLabel.value = ''

    /** 卸载场景并释放本轮贴图；等待 nextTick 保证组件先卸载再 dispose 贴图 */
    allModulesMounted.value = false
    sceneMounted.value = false
    currentStage.value = 0
    const pending = textures.value
    const pendingTemplate = bollardTemplate
    textures.value = null
    bollardTemplate = null
    setHarborTextures(undefined)
    setHarborBollardTemplate(undefined)
    pendingAssetDisposal = nextTick().then(() => {
      disposeHarborTextures(pending)
      disposeHarborBollardTemplate(pendingTemplate)
    })
  }

  /**
   * 执行一次完整加载。
   *
   * @param token 本次运行 token（调用方已递增 runToken）
   * @param withEnterWait 是否等待位置进入过渡与 500ms 最低等待（初次进入 true；重试 false）
   */
  async function runLoading(token: number, withEnterWait: boolean): Promise<void> {
    try {
      // ── 阶段 1：只显示遮罩，等 PageFade 进入动画与最低 500ms ──
      if (withEnterWait) {
        phase.value = 'entering'
        stageLabel.value = '准备进入港景…'
        progress.value = 0
        const startedAt = performance.now()
        await waitForEnterTransition(pageRoot.value)
        const elapsed = performance.now() - startedAt
        if (elapsed < MIN_ENTER_WAIT_MS) await wait(MIN_ENTER_WAIT_MS - elapsed)
        if (token !== runToken) return
      }

      // ── 阶段 2：统一预加载 PNG 与系船柱 GLB（进度 4 → 18 → 20） ──
      phase.value = 'loading'
      overlayMode.value = 'loading'
      overlayVisible.value = true
      stageLabel.value = '正在加载贴图与模型资源…'
      progress.value = PRELOAD_PROGRESS_START
      const controller = new AbortController()
      abortController = controller
      let bundle: HarborTextureBundle | null = null
      let template: HarborBollardTemplate | null = null
      try {
        const [textureResult, templateResult] = await Promise.allSettled([
          loadHarborTextures({
            signal: controller.signal,
            onProgress: ({ ratio }) => {
              if (token !== runToken) return
              progress.value = Math.round(
                PRELOAD_PROGRESS_START + ratio * (PRELOAD_PROGRESS_END - PRELOAD_PROGRESS_START)
              )
            }
          }),
          loadHarborBollardTemplate(controller.signal)
        ])
        bundle = textureResult.status === 'fulfilled' ? textureResult.value : null
        template = templateResult.status === 'fulfilled' ? templateResult.value : null
        if (token !== runToken || controller.signal.aborted) {
          disposeHarborTextures(bundle)
          disposeHarborBollardTemplate(template)
          return
        }
        if (textureResult.status === 'rejected') throw textureResult.reason
        if (templateResult.status === 'rejected') throw templateResult.reason
      } catch (error) {
        disposeHarborTextures(bundle)
        disposeHarborBollardTemplate(template)
        if (token !== runToken || isAbortError(error)) return
        throw error
      } finally {
        if (abortController === controller) abortController = null
      }
      if (!bundle || !template) throw new Error('港景场景资源预加载不完整')
      textures.value = bundle
      bollardTemplate = template
      // 场景组件挂载时从共享 builder 上下文借用这组预加载贴图；所有权仍归本 composable
      setHarborTextures(bundle)
      setHarborBollardTemplate(template)
      progress.value = PRELOAD_DONE_PROGRESS
      stageLabel.value = '正在装载场景模块…'
      await nextPaint()
      if (token !== runToken) return

      // ── 阶段 3：挂载 TresCanvas + HarborRuntime（runtime 此时不渲染，等 sceneComplete） ──
      sceneMounted.value = true
      await nextTick()
      await nextPaint()
      if (token !== runToken) return

      // ── 阶段 4：按依赖顺序逐个挂载模块；每阶段先让进度文案绘制，再执行同步构建 ──
      for (const sceneStage of HARBOR_SCENE_STAGES) {
        stageLabel.value = sceneStage.label
        await nextPaint()
        if (token !== runToken) return
        currentStage.value = sceneStage.stage
        await nextTick()
        if (token !== runToken) return
        progress.value = sceneStage.progress
        await nextPaint()
        if (token !== runToken) return
      }

      // ── 阶段 5：所有模块完成 → runtime 开始正式渲染 + 预热帧 → ready ──
      stageLabel.value = '正在完成首帧渲染…'
      const ready = waitForSceneReady()
      allModulesMounted.value = true
      await ready
      if (token !== runToken) return
      progress.value = 100

      // ── 阶段 6：首帧与预热完成，淡出遮罩（Transition after-leave 后切 ready） ──
      stageLabel.value = '场景已就绪'
      await nextPaint()
      if (token !== runToken) return
      phase.value = 'revealing'
      overlayVisible.value = false
    } catch (error) {
      if (token !== runToken || isAbortError(error)) return
      failLoading(error)
    }
  }

  /** 失败后重试：等错误时的卸载/贴图释放完成，再从头（不再等进入动画）加载 */
  async function retryLoading(): Promise<void> {
    if (phase.value !== 'error') return
    const token = runToken + 1
    runToken = token
    phase.value = 'loading'
    overlayMode.value = 'loading'
    overlayVisible.value = true
    errorMessage.value = ''
    progress.value = 0
    stageLabel.value = '正在重新加载场景…'
    await pendingAssetDisposal
    await nextPaint()
    if (token !== runToken || phase.value !== 'loading') return
    void runLoading(token, false)
  }

  /** 失败遮罩上的返回按钮：走正常路由离开钩子 */
  function leaveFromError(): void {
    router.back()
  }

  /**
   * 模板函数 ref：收集页面根元素，供等待 PageFade 进入动画使用。
   * 使用函数 ref 而非字符串 ref，保证模板表达式与类型检查都能追踪该绑定。
   */
  function setPageRoot(element: unknown): void {
    pageRoot.value = element instanceof HTMLElement ? element : null
  }

  /**
   * 卸载场景子树并释放本轮贴图。
   * 在 guard 中调用；sceneMounted=false 触发 Vue 卸载 HarborRuntime + 所有场景组件，
   * nextTick 后其 onUnmounted 释放全部资源；TresCanvas 卸载时另行 dispose renderer / loss context。
   */
  async function unmountScene(): Promise<void> {
    allModulesMounted.value = false
    currentStage.value = 0
    sceneMounted.value = false
    await nextTick()
    const pending = textures.value
    const pendingTemplate = bollardTemplate
    textures.value = null
    bollardTemplate = null
    setHarborTextures(undefined)
    setHarborBollardTemplate(undefined)
    disposeHarborTextures(pending)
    disposeHarborBollardTemplate(pendingTemplate)
    pendingAssetDisposal = Promise.resolve()
    await nextPaint()
  }

  // ── 进入：挂载后启动加载 ────────────────────────────
  onMounted(() => {
    const token = runToken + 1
    runToken = token
    void runLoading(token, true)
  })

  // 场景构建中抛出的未捕获异常（非组件内部 catch 的）→ 加载失败态
  onErrorCaptured((error) => {
    if (phase.value === 'entering' || phase.value === 'loading' || phase.value === 'revealing') {
      failLoading(error)
      return false
    }
    return true
  })

  // ── 离开：路由钩子内先遮罩、取消加载、销毁场景，再放行 ──
  onBeforeRouteLeave(async () => {
    // 已进入离场流程后再次触发导航（重复点返回等）：拒绝，保证只销毁一次
    if (phase.value === 'leaving') return false

    phase.value = 'leaving'
    overlayMode.value = 'leaving'
    overlayVisible.value = true
    errorMessage.value = ''
    stageLabel.value = '正在关闭场景…'
    // 立刻让进行中的 wait/loader/ready 等待失效；loader 自带 AbortController 会释放已加载纹理
    cancelPendingWork()

    // 先让离场遮罩完成一次绘制，再卸载 canvas，避免出现白屏 / 闪帧
    await nextTick()
    await nextPaint()

    // 卸载场景并释放资源；await 完成后才放行路由
    await unmountScene()
    return true
  })

  // 异常卸载兜底（例如父级销毁/HMR 不走路由钩子）：取消任务并释放尚未释放的贴图
  onUnmounted(() => {
    cancelPendingWork()
    setHarborTextures(undefined)
    setHarborBollardTemplate(undefined)
    disposeHarborTextures(textures.value)
    disposeHarborBollardTemplate(bollardTemplate)
    textures.value = null
    bollardTemplate = null
  })

  return {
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
  }
}
