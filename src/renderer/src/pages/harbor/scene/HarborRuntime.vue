<script setup lang="ts">
/**
 * HarborRuntime — 港景场景运行时（TresCanvas 内层组件）
 *
 * 职责：
 * - 从 useTresContext() 取出 TresCanvas 托管的 scene / activeCamera / renderer
 * - 组装 HarborContext，构建港景世界模块（当前为基础地形体块 + 水体占位）
 * - 用 useLoop() 统一驱动：onBeforeRender 推进世界更新，render() 接管每帧渲染
 * - 卸载时取消更新钩子、释放自建资源，并还原 TresJS 默认渲染
 */
import { useLoop, useTresContext } from '@tresjs/core'
import type { PerspectiveCamera, WebGLRenderer } from 'three'
import { createHarborContext } from './context'
import { buildHarborWorld } from './world'
import type { HarborContext } from './types'

// ── TresJS 上下文 ────────────────────────────
const ctx = useTresContext()
const loop = useLoop()
/** TresCanvas 托管的渲染器实例（后续所有 pass 共用） */
const renderer = ctx.renderer.instance

// ── 自定义渲染接管 ─────────────────────────────
/**
 * 最小自定义 render：当前只做一次场景渲染（HarborContext 构建的世界已在场景中）。
 * notifySuccess() 通知 TresJS 本帧渲染完成；后续在此扩展反射 / 主 RT / 后处理 pass。
 */
const restoreRender = loop.render((notifySuccess) => {
  renderer.render(ctx.scene.value, ctx.camera.activeCamera.value)
  notifySuccess()
})

// ── 世界与更新循环 ─────────────────────────────
/** 港景上下文（含世界模块分组、材质库与更新回调） */
let harbor: HarborContext | undefined
/** 取消 onBeforeRender 更新钩子的函数 */
let stopUpdates: (() => void) | undefined

onMounted(() => {
  // onMounted 时 TresPerspectiveCamera 已注册为 activeCamera
  harbor = createHarborContext({
    scene: ctx.scene.value,
    camera: ctx.camera.activeCamera.value as PerspectiveCamera,
    renderer: renderer as WebGLRenderer
  })
  buildHarborWorld(harbor)

  const beforeRender = loop.onBeforeRender(({ elapsed, delta }) => {
    harbor?.update(elapsed, delta)
  })
  stopUpdates = beforeRender.off
})

// ── 卸载清理 ──────────────────────────────────
onUnmounted(() => {
  stopUpdates?.()
  stopUpdates = undefined
  harbor?.dispose()
  harbor = undefined
  restoreRender()
})
</script>

<!--
  HarborRuntime — 场景运行时占位节点

  组件不渲染具体几何体，只输出一个空的 TresGroup 占位；
  世界内容由 HarborContext / world 模块直接挂载到场景。
-->
<template>
  <TresGroup />
</template>
