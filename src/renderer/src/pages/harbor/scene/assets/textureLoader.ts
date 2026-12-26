/**
 * 港景 PNG 资源统一加载器
 *
 * 页面生命周期在进入 loading 阶段调用 loadHarborTextures()，所有 PNG 预加载完成后再挂载场景。
 * 当前消费「津波避難路」告示牌、P0/P1 20 张招牌/海报/图集/编号环带，以及 P2 22 张
 * 小招牌、贴纸、数字、贴花与乐谱（tex-01 警示条纹与 tex-09 光晕仍保留运行时 Canvas）。
 *
 * 约定：
 * - 所有贴图保持 sRGB、anisotropy=8（与原 CanvasTexture 路径一致；其余 filter/wrap/flipY 为 three 默认）
 * - 支持 AbortSignal 取消：已加载的贴图会被释放；保证所有并发任务落定后再清理，避免迟到纹理泄漏
 * - 贴图所有权归页面 loader：由 HarborLoading composable 在离场/卸载时调用 disposeHarborTextures()
 */
import { SRGBColorSpace, TextureLoader, type Texture } from 'three'
import auctionPriceBoardUrl from '../../../../assets/harbor/textures/auction-price-board.png?url'
import baseNameplateUrl from '../../../../assets/harbor/textures/base-nameplate.png?url'
import bigCatchFlagUrl from '../../../../assets/harbor/textures/big-catch-flag.png?url'
import boatsAtlasUrl from '../../../../assets/harbor/textures/boats-atlas.png?url'
import buoyBand12Url from '../../../../assets/harbor/textures/buoy-band-12.png?url'
import buoyBandShiomi07Url from '../../../../assets/harbor/textures/buoy-band-shiomi-07.png?url'
import buoyBandShiomi5Url from '../../../../assets/harbor/textures/buoy-band-shiomi-5.png?url'
import buoyBandThird3Url from '../../../../assets/harbor/textures/buoy-band-third-3.png?url'
import caseStickerAnimalUrl from '../../../../assets/harbor/textures/case-sticker-animal.png?url'
import caseStickerBadgeUrl from '../../../../assets/harbor/textures/case-sticker-badge.png?url'
import caseStickerBandUrl from '../../../../assets/harbor/textures/case-sticker-band.png?url'
import clockFaceUrl from '../../../../assets/harbor/textures/clock-face.png?url'
import dangerSignUrl from '../../../../assets/harbor/textures/danger-sign.png?url'
import evacuationSignUrl from '../../../../assets/harbor/textures/evacuation-sign.png?url'
import ferryScheduleUrl from '../../../../assets/harbor/textures/ferry-schedule.png?url'
import fireworksPosterUrl from '../../../../assets/harbor/textures/fireworks-poster.png?url'
import fishBoxLabelCoopUrl from '../../../../assets/harbor/textures/fish-box-label-coop.png?url'
import fishBoxLabelFreshUrl from '../../../../assets/harbor/textures/fish-box-label-fresh.png?url'
import fishBoxLabelSuisanUrl from '../../../../assets/harbor/textures/fish-box-label-suisan.png?url'
import flagFisheryUrl from '../../../../assets/harbor/textures/flag-fishery.png?url'
import flagShiomiUrl from '../../../../assets/harbor/textures/flag-shiomi.png?url'
import groundNumber1Url from '../../../../assets/harbor/textures/ground-number-1.png?url'
import groundNumber2Url from '../../../../assets/harbor/textures/ground-number-2.png?url'
import groundNumber3Url from '../../../../assets/harbor/textures/ground-number-3.png?url'
import groundNumber4Url from '../../../../assets/harbor/textures/ground-number-4.png?url'
import harborSignUrl from '../../../../assets/harbor/textures/harbor-sign.png?url'
import lighthousePlaqueUrl from '../../../../assets/harbor/textures/lighthouse-plaque.png?url'
import platformSignUrl from '../../../../assets/harbor/textures/platform-sign.png?url'
import rustStainsUrl from '../../../../assets/harbor/textures/rust-stains.png?url'
import safetySignUrl from '../../../../assets/harbor/textures/safety-sign.png?url'
import sheetMusicUrl from '../../../../assets/harbor/textures/sheet-music.png?url'
import slipwayBoatNameUrl from '../../../../assets/harbor/textures/slipway-boat-name.png?url'
import tideTableUrl from '../../../../assets/harbor/textures/tide-table.png?url'
import tsunamiPosterUrl from '../../../../assets/harbor/textures/tsunami-poster.png?url'
import vendingBinLabelUrl from '../../../../assets/harbor/textures/vending-bin-label.png?url'
import vendingHeaderUrl from '../../../../assets/harbor/textures/vending-header.png?url'
import vendingPriceStripUrl from '../../../../assets/harbor/textures/vending-price-strip.png?url'
import vendingRecycleNoticeUrl from '../../../../assets/harbor/textures/vending-recycle-notice.png?url'
import vendingTemperatureSignUrl from '../../../../assets/harbor/textures/vending-temperature-sign.png?url'
import waitingRoomSignUrl from '../../../../assets/harbor/textures/waiting-room-sign.png?url'
import warehouseBannerUrl from '../../../../assets/harbor/textures/warehouse-banner.png?url'
import warehouseSignUrl from '../../../../assets/harbor/textures/warehouse-sign.png?url'
import weightDialUrl from '../../../../assets/harbor/textures/weight-dial.png?url'

/** 当前场景使用的 PNG 贴图键（P0/P1 与既有告示牌；以后新增 PNG 时在此扩展） */
export type HarborTextureKey =
  | 'evacuationSign'
  | 'baseNameplate'
  | 'warehouseSign'
  | 'warehouseBanner'
  | 'auctionBoard'
  | 'tideTable'
  | 'safetySign'
  | 'waitingRoomSign'
  | 'platformSign'
  | 'ferrySchedule'
  | 'fireworksPoster'
  | 'tsunamiPoster'
  | 'harborSign'
  | 'dangerSign'
  | 'bigCatchFlag'
  | 'buoyBandShiomi07'
  | 'buoyBandThird3'
  | 'buoyBand12'
  | 'buoyBandShiomi5'
  | 'vendingHeader'
  | 'boatsAtlas'
  | 'slipwayBoatName'
  | 'groundNumber1'
  | 'groundNumber2'
  | 'groundNumber3'
  | 'groundNumber4'
  | 'lighthousePlaque'
  | 'rustStains'
  | 'weightDial'
  | 'clockFace'
  | 'fishBoxLabelCoop'
  | 'fishBoxLabelSuisan'
  | 'fishBoxLabelFresh'
  | 'vendingPriceStrip'
  | 'vendingTemperatureSign'
  | 'vendingRecycleNotice'
  | 'vendingBinLabel'
  | 'flagFishery'
  | 'flagShiomi'
  | 'caseStickerBadge'
  | 'caseStickerBand'
  | 'caseStickerAnimal'
  | 'sheetMusic'

/** 统一加载器返回的贴图集合（键与页面组件共享） */
export type HarborTextureBundle = Record<HarborTextureKey, Texture>

/** 单次预加载进度 */
export interface HarborTextureLoadProgress {
  loaded: number
  total: number
  /** 0–1 的完成比例 */
  ratio: number
  /** 刚完成加载的贴图键 */
  key: HarborTextureKey
}

/** 预加载选项 */
export interface HarborTextureLoadOptions {
  /** 离场/取消加载时中止进行中的请求 */
  signal?: AbortSignal
  /** 每完成一张贴图回调一次（可用于加载进度条） */
  onProgress?: (progress: HarborTextureLoadProgress) => void
}

/** 资源清单（保持与实际场景消费一致，避免加载无用贴图） */
const TEXTURE_MANIFEST: ReadonlyArray<{ key: HarborTextureKey; url: string }> = [
  { key: 'evacuationSign', url: evacuationSignUrl },
  { key: 'baseNameplate', url: baseNameplateUrl },
  { key: 'warehouseSign', url: warehouseSignUrl },
  { key: 'warehouseBanner', url: warehouseBannerUrl },
  { key: 'auctionBoard', url: auctionPriceBoardUrl },
  { key: 'tideTable', url: tideTableUrl },
  { key: 'safetySign', url: safetySignUrl },
  { key: 'waitingRoomSign', url: waitingRoomSignUrl },
  { key: 'platformSign', url: platformSignUrl },
  { key: 'ferrySchedule', url: ferryScheduleUrl },
  { key: 'fireworksPoster', url: fireworksPosterUrl },
  { key: 'tsunamiPoster', url: tsunamiPosterUrl },
  { key: 'harborSign', url: harborSignUrl },
  { key: 'dangerSign', url: dangerSignUrl },
  { key: 'bigCatchFlag', url: bigCatchFlagUrl },
  { key: 'buoyBandShiomi07', url: buoyBandShiomi07Url },
  { key: 'buoyBandThird3', url: buoyBandThird3Url },
  { key: 'buoyBand12', url: buoyBand12Url },
  { key: 'buoyBandShiomi5', url: buoyBandShiomi5Url },
  { key: 'vendingHeader', url: vendingHeaderUrl },
  { key: 'boatsAtlas', url: boatsAtlasUrl },
  { key: 'slipwayBoatName', url: slipwayBoatNameUrl },
  { key: 'groundNumber1', url: groundNumber1Url },
  { key: 'groundNumber2', url: groundNumber2Url },
  { key: 'groundNumber3', url: groundNumber3Url },
  { key: 'groundNumber4', url: groundNumber4Url },
  { key: 'lighthousePlaque', url: lighthousePlaqueUrl },
  { key: 'rustStains', url: rustStainsUrl },
  { key: 'weightDial', url: weightDialUrl },
  { key: 'clockFace', url: clockFaceUrl },
  { key: 'fishBoxLabelCoop', url: fishBoxLabelCoopUrl },
  { key: 'fishBoxLabelSuisan', url: fishBoxLabelSuisanUrl },
  { key: 'fishBoxLabelFresh', url: fishBoxLabelFreshUrl },
  { key: 'vendingPriceStrip', url: vendingPriceStripUrl },
  { key: 'vendingTemperatureSign', url: vendingTemperatureSignUrl },
  { key: 'vendingRecycleNotice', url: vendingRecycleNoticeUrl },
  { key: 'vendingBinLabel', url: vendingBinLabelUrl },
  { key: 'flagFishery', url: flagFisheryUrl },
  { key: 'flagShiomi', url: flagShiomiUrl },
  { key: 'caseStickerBadge', url: caseStickerBadgeUrl },
  { key: 'caseStickerBand', url: caseStickerBandUrl },
  { key: 'caseStickerAnimal', url: caseStickerAnimalUrl },
  { key: 'sheetMusic', url: sheetMusicUrl }
]

/** 创建与 DOMException 一致的 AbortError，便于上层区分取消与加载失败 */
function createAbortError(): DOMException {
  return new DOMException('Harbor texture preload was aborted', 'AbortError')
}

/** 若已取消则立即抛出 AbortError */
function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw createAbortError()
}

/**
 * 预加载全部港景 PNG 贴图
 *
 * 并发加载；任一失败、或 signal.aborted 时释放本轮已加载的全部贴图并抛出错误。
 * 所有并发任务落定后才返回/清理，避免失败后仍有迟到纹理挂进结果。
 *
 * @param options 取消信号与进度回调
 * @returns 按语义键组织的 HarborTextureBundle（所有权归调用方，需用 disposeHarborTextures 释放）
 */
export async function loadHarborTextures(
  options: HarborTextureLoadOptions = {}
): Promise<HarborTextureBundle> {
  const { signal, onProgress } = options
  throwIfAborted(signal)

  const loader = new TextureLoader()
  const textures: Partial<Record<HarborTextureKey, Texture>> = {}
  let loadedCount = 0

  /** 加载单张贴图并写入结果 */
  async function loadOne(entry: { key: HarborTextureKey; url: string }): Promise<Texture> {
    throwIfAborted(signal)
    const texture = await loader.loadAsync(entry.url)
    // 加载过程中被取消：刚返回的纹理不进入结果，就地释放
    if (signal?.aborted) {
      texture.dispose()
      throw createAbortError()
    }
    texture.name = entry.key
    texture.colorSpace = SRGBColorSpace
    texture.anisotropy = 8
    textures[entry.key] = texture
    loadedCount += 1
    onProgress?.({
      loaded: loadedCount,
      total: TEXTURE_MANIFEST.length,
      ratio: loadedCount / TEXTURE_MANIFEST.length,
      key: entry.key
    })
    return texture
  }

  const results = await Promise.allSettled(TEXTURE_MANIFEST.map((entry) => loadOne(entry)))
  const failed = results.find(
    (result): result is PromiseRejectedResult => result.status === 'rejected'
  )

  if (signal?.aborted) {
    disposeHarborTextures(textures as HarborTextureBundle)
    throw createAbortError()
  }
  if (failed) {
    disposeHarborTextures(textures as HarborTextureBundle)
    throw failed.reason
  }
  return textures as HarborTextureBundle
}

/**
 * 释放统一 loader 加载的全部贴图
 *
 * 由页面 loader 所有者调用；组件只借用纹理，不自行 dispose。
 * 对 null/undefined 与重复调用安全。
 *
 * @param bundle loadHarborTextures 返回的贴图集合
 */
export function disposeHarborTextures(bundle: HarborTextureBundle | null | undefined): void {
  if (!bundle) return
  for (const texture of Object.values(bundle)) {
    if (texture && typeof texture.dispose === 'function') texture.dispose()
  }
}
