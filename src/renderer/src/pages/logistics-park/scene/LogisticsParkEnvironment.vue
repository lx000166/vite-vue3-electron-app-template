<script setup lang="ts">
/**
 * LogisticsParkEnvironment — 物流园区基础氛围（天空、距离雾与灯光）
 *
 * 光照框架（三灯 + 同色背景/指数平方雾 + 2048² 静态阴影）取自
 * D:\DSH_workspace_default\arenaofbias-louvre-scene\index.html（离线版卢浮宫场景），
 * 并按“明亮、清透、去土黄”的目标重新校色：
 * - 天空 / 雾：浅蓝白 #d8e8ee；FogExp2 密度降到 0.0011（远处仍融入天色，近处不再灰蒙）
 * - 半球光：高亮冷白天光 #ecf7fb、冷灰地面反光 #aebcbd、强度 2.45（消除原棕色反光带来的土黄感）
 * - 太阳主光：更中性的暖白 #fff8ed、强度 3.05，位于 (170, 240, 120)，2048² 阴影，偏置沿用参考
 * - 冷色补光：#c4def3、强度 0.9（加强背光面提亮，降低明暗反差里的浊感）
 *
 * 渲染器阴影采用与参考一致的静态更新节奏：autoUpdate = false，由 needsUpdate 触发一次刷新。
 * 阴影正交范围适配以园区原点为中心的场景（±450m）；后续加入投影物体或修改内容后，
 * 需要显式把 shadowMap.needsUpdate 置 true 刷新一次阴影图。
 *
 * 必须作为 TresCanvas 的子组件挂载，useTres 才能取到同一 scene / renderer。
 */
import { useTres } from '@tresjs/core'
import { Color, FogExp2, Vector3, type DirectionalLight, type WebGLRenderer } from 'three'

// ── 参考场景参数：天空与雾 ──────────────────────────────
/** 天空背景色与雾色（两者同色，浅蓝白、干净清透；远处地面与物体自然融入天空） */
const SKY_COLOR = '#d8e8ee'
/**
 * 指数平方雾密度（FogExp2）：比卢浮宫参考的 0.00155 减淡约三成。
 * 核心场地（距相机约 300m）只保留约一成的空气感，约 700m 外仍明显融入天色，
 * 既留住“远处渐隐”的层次，又不会让整个画面灰蒙蒙。
 */
const FOG_DENSITY = 0.0011

// ── 灯光：沿用参考的三灯结构与方位，颜色/强度为明亮清透重新校色 ──
/** 半球光：高亮冷白天光 / 冷灰地面反光（替代原暖棕 #776b55）/ 强度 2.45 */
const HEMISPHERE_SKY = '#ecf7fb'
const HEMISPHERE_GROUND = '#aebcbd'
const HEMISPHERE_INTENSITY = 2.45
/** 中性暖白太阳主光：颜色 / 强度 / 位置（位置沿用参考 (170, 240, 120)） */
const SUN_LIGHT_NAME = 'logistics-park-sun'
const SUN_COLOR = '#fff8ed'
const SUN_INTENSITY = 3.05
const sunPosition = new Vector3(170, 240, 120)
/** 冷色补光（主光对侧的冷蓝天光，提亮背光面、让阴影更清透）：颜色 / 强度 / 位置 */
const FILL_LIGHT_NAME = 'logistics-park-fill'
const FILL_COLOR = '#c4def3'
const FILL_INTENSITY = 0.9
const fillPosition = new Vector3(-220, 90, -130)

// ── 方向光阴影（沿用参考的贴图尺寸、裁剪范围与偏置，正交范围适配园区原点） ──
/** 阴影图边长（像素）：2048²，与参考一致 */
const SHADOW_MAP_SIZE = 2048
/** 阴影正交相机半边长（m）：覆盖园区原点周围 ±450m（参考为不对称的 -450..350 / -300..300） */
const SHADOW_EXTENT = 450
/** 阴影相机近 / 远裁剪面（与参考一致） */
const SHADOW_NEAR = 20
const SHADOW_FAR = 680
/** 阴影偏置（与参考一致：-35e-5 / 0.65） */
const SHADOW_BIAS = -0.00035
const SHADOW_NORMAL_BIAS = 0.65

const { renderer, scene } = useTres()

onMounted(() => {
  const threeScene = scene.value
  const threeRenderer = renderer as unknown as WebGLRenderer

  // ── 天空与雾：与参考场景相同，纯色背景 + 同色 FogExp2 ──
  threeScene.background = new Color(SKY_COLOR)
  threeScene.fog = new FogExp2(SKY_COLOR, FOG_DENSITY)

  // ── 静态阴影：与参考一致关闭逐帧更新，首帧刷新一次 ──
  threeRenderer.shadowMap.autoUpdate = false
  threeRenderer.shadowMap.needsUpdate = true

  // ── 太阳主光阴影：模板只声明位置/颜色/强度，这里补齐阴影相机、尺寸与偏置 ──
  const sunLight = threeScene.getObjectByName(SUN_LIGHT_NAME) as DirectionalLight | undefined
  if (!sunLight) return
  sunLight.castShadow = true
  sunLight.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)
  const shadowCamera = sunLight.shadow.camera
  shadowCamera.left = -SHADOW_EXTENT
  shadowCamera.right = SHADOW_EXTENT
  shadowCamera.top = SHADOW_EXTENT
  shadowCamera.bottom = -SHADOW_EXTENT
  shadowCamera.near = SHADOW_NEAR
  shadowCamera.far = SHADOW_FAR
  shadowCamera.updateProjectionMatrix()
  sunLight.shadow.bias = SHADOW_BIAS
  sunLight.shadow.normalBias = SHADOW_NORMAL_BIAS
  threeRenderer.shadowMap.needsUpdate = true
})

onUnmounted(() => {
  // 仅解除本组件写入场景的引用；scene / renderer 本身由 TresCanvas 统一销毁
  if (scene.value) {
    scene.value.background = null
    scene.value.fog = null
  }
})
</script>

<!--
  LogisticsParkEnvironment — 天空背景、距离雾与三盏参考灯光

  Props：无
  Emits：无

  灯光按参考场景原值摆放：半球光打底、暖色平行光作太阳并投影、冷色平行光作背光补光；
  天空背景与 FogExp2 在 onMounted 中写入当前 TresCanvas 的场景。
-->
<template>
  <TresHemisphereLight :args="[HEMISPHERE_SKY, HEMISPHERE_GROUND, HEMISPHERE_INTENSITY]" />
  <TresDirectionalLight
    :name="SUN_LIGHT_NAME"
    :position="sunPosition"
    :color="SUN_COLOR"
    :intensity="SUN_INTENSITY"
  />
  <TresDirectionalLight
    :name="FILL_LIGHT_NAME"
    :position="fillPosition"
    :color="FILL_COLOR"
    :intensity="FILL_INTENSITY"
  />
</template>
