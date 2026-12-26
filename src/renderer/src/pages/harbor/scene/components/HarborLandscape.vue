<script setup lang="ts">
/**
 * HarborLandscape — 山坡、岸线、原版灯塔组件
 *
 * 职责：
 * - 接收页面统一 PNG loader 预加载好的贴图（组件只借用，不负责 dispose）
 * - onMounted 时用 HarborRuntime 的共享构建上下文同步构建原版 Jg + jg 全量场景
 * - 用 shallowRef 持有根组，通过 primitive 挂入 Tres scene
 * - 卸载时释放本模块直接创建的几何/材质（共享 kit、共享材质库由 runtime 统一释放）
 *
 * 贴图加载、进入等待、分阶段挂载与错误态由页面 useHarborLoading 统一管理。
 */
import { onMounted, onUnmounted, shallowRef } from 'vue'
import type { Group } from 'three'
import type { HarborTextureBundle } from '../assets/textureLoader'
import { buildHarborLandscape, disposeHarborLandscape } from '../landscape/buildLandscape'
import { getHarborBuildContext } from '../resources'

const props = defineProps<{
  /** 统一 loader 预加载完成的 PNG 集合（含「津波避難路」告示牌） */
  textures: HarborTextureBundle
}>()

const context = getHarborBuildContext()
/** 构建完成的景观根组；shallowRef 只追踪引用替换，避免深层响应式代理 Three 对象 */
const landscape = shallowRef<Group | null>(null)
/** 同步构建期间组件是否已被卸载（onUnmounted 可能发生在异常/中断路径） */
let disposed = false

onMounted(() => {
  // 构建失败直接向上抛出，由页面 onErrorCaptured 切到错误遮罩；builder 已自行清理半成品自有资源
  const root = buildHarborLandscape(context, { evacuationSign: props.textures.evacuationSign })
  if (disposed) {
    disposeHarborLandscape(root)
    return
  }
  landscape.value = root
})

onUnmounted(() => {
  disposed = true
  if (landscape.value) {
    disposeHarborLandscape(landscape.value)
    landscape.value = null
  }
})
</script>

<!--
  HarborLandscape — 原版山坡、岸线、建筑与灯塔根组

  Props:
  - textures  统一 loader 预加载得到的 HarborTextureBundle（组件只借用；页面 loader 释放）

  单个 primitive 挂载 buildHarborLandscape 返回的根 Group（name = 'landscape'）。
-->
<template>
  <primitive v-if="landscape" :object="landscape" />
</template>
