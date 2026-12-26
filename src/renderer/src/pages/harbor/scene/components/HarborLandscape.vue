<script setup lang="ts">
/**
 * HarborLandscape — 山坡、挡土墙、台阶、四栋民家、道路牌与植被
 *
 * 职责：
 * - 在本组件挂载周期内创建独立几何工具 kit，并取用运行时共享的 toon 材质库
 * - onMounted 后并行加载木纹水渍与津波避难路两张 PNG，设置 sRGB 与各向异性 8
 * - 贴图就绪且组件仍在挂载时构建并缓存 landscape 根 Group（shallowRef，避免深层代理）
 * - 卸载或加载中取消时释放贴图、kit 几何与构建器登记的专用几何，不释放共享材质
 */
import { SRGBColorSpace, TextureLoader, type Group, type Texture } from 'three'
import woodStainsUrl from '../../../../assets/harbor/textures/wood-stains.png?url'
import evacuationSignUrl from '../../../../assets/harbor/textures/evacuation-sign.png?url'
import { buildHarborLandscape, disposeHarborLandscape } from '../landscape/buildLandscape'
import { getHarborMaterials } from '../resources'
import { createHarborGeometryKit } from '../utils/geometry'

/** 贴图加载结果：单张失败不提前打断另一张，便于统一释放已加载资源 */
type TextureLoadResult = { ok: true; texture: Texture } | { ok: false; error: unknown }

// ── 本挂载周期的材质库引用与几何工具 ──────────────
const materials = getHarborMaterials()
const kit = createHarborGeometryKit()
/** 构建完成的植被/建筑根组；shallowRef 只追踪引用替换 */
const landscape = shallowRef<Group | null>(null)
/** 本组件已成功加载、由本组件负责释放的贴图 */
const loadedTextures = new Set<Texture>()
/** 组件是否已卸载（用于丢弃迟到的加载/构建结果） */
let disposed = false

/** 释放本组件加载的全部贴图并清空登记 */
function disposeLoadedTextures(): void {
  for (const texture of loadedTextures) texture.dispose()
  loadedTextures.clear()
}

/** 释放本挂载周期由组件拥有的全部资源（共享材质除外） */
function disposeOwnedResources(): void {
  if (landscape.value) {
    disposeHarborLandscape(landscape.value)
    landscape.value = null
  }
  kit.dispose()
  disposeLoadedTextures()
}

/** 加载单张贴图并设置港景色彩空间与各向异性；失败转为结果对象 */
function loadTexture(loader: TextureLoader, url: string): Promise<TextureLoadResult> {
  return loader.loadAsync(url).then(
    (texture) => {
      texture.colorSpace = SRGBColorSpace
      texture.anisotropy = 8
      loadedTextures.add(texture)
      return { ok: true, texture } as const
    },
    (error: unknown) => ({ ok: false, error }) as const
  )
}

// ── 挂载：加载两张 PNG 后构建山坡 ────────────────
onMounted(() => {
  const loader = new TextureLoader()
  void Promise.all([loadTexture(loader, woodStainsUrl), loadTexture(loader, evacuationSignUrl)])
    .then(([woodStainsResult, evacuationSignResult]) => {
      if (!woodStainsResult.ok || !evacuationSignResult.ok) {
        if (!disposed) {
          const loadError = !woodStainsResult.ok
            ? woodStainsResult.error
            : evacuationSignResult.ok
              ? undefined
              : evacuationSignResult.error
          console.error('[harbor] 山坡贴图加载失败', loadError)
        }
        disposeOwnedResources()
        return
      }

      // 加载期间已卸载：两张贴图已登记，直接统一释放
      if (disposed) {
        disposeOwnedResources()
        return
      }

      try {
        const root = buildHarborLandscape(materials, kit, {
          woodStains: woodStainsResult.texture,
          evacuationSign: evacuationSignResult.texture
        })
        // 构建是同步的；这里仍防御性检查卸载标记，避免把已释放的根组挂回场景
        if (disposed) {
          disposeHarborLandscape(root)
          disposeOwnedResources()
          return
        }
        landscape.value = root
      } catch (error) {
        console.error('[harbor] 山坡构建失败', error)
        disposeOwnedResources()
      }
    })
    .catch((error: unknown) => {
      // 兜底捕获设置贴图参数、意外同步异常等非加载器拒绝，避免未处理 Promise rejection
      if (!disposed) console.error('[harbor] 山坡资源初始化失败', error)
      disposeOwnedResources()
    })
})

// ── 卸载：丢弃迟到结果并释放本组件资源 ────────────
onUnmounted(() => {
  disposed = true
  disposeOwnedResources()
})
</script>

<!--
  HarborLandscape — 山坡景观组件

  Props：无
  Emits：无

  primitive 直接挂载 buildHarborLandscape 返回的根 Group（name = 'landscape'），
  不把根组另行加入场景；未加载完成时不渲染任何内容。
-->
<template>
  <primitive v-if="landscape" :object="landscape" />
</template>
