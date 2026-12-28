/**
 * 港景晨光天空资源 — Morning Sky EXR 的按需加载、背景色调映射、PMREM 转换与释放
 *
 * 供 HarborRuntime 在用户首次请求晨光天空时懒加载（默认港景晴空不触发 EXR 请求）：
 * - 原始 EXR 是高动态范围辐射图，太阳核心亮度超过 18。港景主渲染走 NoToneMapping + RGBA8 后处理，
 *   若直接作为 scene.background 渲染，面向太阳时整片会裁成纯白、比 /tres 的 ACES 画面刺眼得多。
 *   因此先在 CPU 上按 ACES Filmic（与 /tres 的 TresCanvas 默认 toneMapping 同曲线、略低曝光）压缩到 [0, 1]，
 *   再编码成 sRGB 字节的 LDR 等距柱状背景纹理；任何相机角度都不会再溢出纯白。
 * - 原始 HDR EXR 仍用于生成 PMREM 环境贴图（scene.environment），生成后立即释放；环境贴图保留。
 * - 资源创建与释放都在本模块内完成，不修改 scene、灯光或渲染器状态。
 */
import {
  ClampToEdgeWrapping,
  DataTexture,
  EquirectangularReflectionMapping,
  FloatType,
  LinearFilter,
  PMREMGenerator,
  RepeatWrapping,
  RGBAFormat,
  SRGBColorSpace,
  UnsignedByteType,
  type Texture,
  type WebGLRenderTarget,
  type WebGLRenderer
} from 'three'
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js'
// ?url 导入让 Vite 处理路径与打包（Poly Haven Morning Sky 1K，CC0 授权；与 /tres 共用同一份资源）
import skyUrl from '../../../../assets/hdr/morning_sky_1k.exr?url'

/** 晨光背景的 ACES 曝光：/tres 默认 1.0；港景后处理整体更亮，略降曝光避免天空抢眼 */
const MORNING_BACKGROUND_EXPOSURE = 0.8
/** ACES Filmic 的基准曝光补偿（与 Three 内建 ACESFilmicToneMapping 的 / 0.6 一致） */
const ACES_EXPOSURE_BASE = 0.6

/** 晨光天空资源：已色调映射的 LDR 背景 / HDR PMREM 环境贴图以及幂等的资源释放 */
export interface HarborMorningSky {
  /** 已按 ACES 压缩并编码为 sRGB 的 LDR 等距柱状背景纹理（可直接赋给 scene.background） */
  readonly background: Texture
  /** 原始 HDR EXR 经 PMREM 预过滤后的 CubeUV 环境纹理（赋给 scene.environment） */
  readonly environment: Texture
  /** 释放 PMREM 产生的环境 RenderTarget 及其纹理和 LDR 背景纹理；重复调用无副作用 */
  dispose(): void
}

/**
 * 把 [0, 1] 的线性通道值编码成 sRGB 字节。
 *
 * @param value 线性通道值
 * @returns 0–255 的 sRGB 字节
 */
function linearToSrgbByte(value: number): number {
  const clamped = Math.max(0, Math.min(1, value))
  const srgb = clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055
  return Math.round(Math.max(0, Math.min(1, srgb)) * 255)
}

/**
 * 把 HDR EXR 的线性 RGBA float 数据转换成可直接作为 sRGB 背景使用的 RGBA8 字节。
 *
 * 使用的 ACES Filmic 输入 / 输出矩阵、RRTAndODTFit 与曝光补偿与 Three r188 的
 * ACESFilmicToneMapping 相同；这样 /tres 上看到的晨光天空在港景里亮度关系相近，
 * 不会因为港景的 NoToneMapping 而被 RGBA8 主 RT 直接裁白。
 *
 * @param source EXRLoader（FloatType）输出的线性 RGBA float 数据
 * @param texelCount 纹理像素数（width × height）
 * @returns 长度 texelCount × 4 的 sRGB RGBA8 字节
 */
function toneMapExrToSrgbDisplay(source: Float32Array, texelCount: number): Uint8Array {
  const display = new Uint8Array(texelCount * 4)
  const exposureScale = MORNING_BACKGROUND_EXPOSURE / ACES_EXPOSURE_BASE
  for (let i = 0; i < texelCount; i++) {
    const offset = i * 4
    const r = source[offset] * exposureScale
    const g = source[offset + 1] * exposureScale
    const b = source[offset + 2] * exposureScale

    // sRGB → ACES 输入空间（列主序写法对应 GLSL 的 mat3(vec3(...), ...))
    const inputR = 0.59719 * r + 0.35458 * g + 0.04823 * b
    const inputG = 0.076 * r + 0.90834 * g + 0.01566 * b
    const inputB = 0.0284 * r + 0.13383 * g + 0.83777 * b

    // RRTAndODTFit：电影级高光滚降，太阳核心由数倍 HDR 压成接近 1 的暖白
    const fitR =
      (inputR * (inputR + 0.0245786) - 0.000090537) /
      (inputR * (0.983729 * inputR + 0.432951) + 0.238081)
    const fitG =
      (inputG * (inputG + 0.0245786) - 0.000090537) /
      (inputG * (0.983729 * inputG + 0.432951) + 0.238081)
    const fitB =
      (inputB * (inputB + 0.0245786) - 0.000090537) /
      (inputB * (0.983729 * inputB + 0.432951) + 0.238081)

    // ACES 输出空间 → sRGB 线性
    const outputR = 1.60475 * fitR - 0.53108 * fitG - 0.07367 * fitB
    const outputG = -0.10208 * fitR + 1.10813 * fitG - 0.00605 * fitB
    const outputB = -0.00327 * fitR - 0.07276 * fitG + 1.07602 * fitB

    display[offset] = linearToSrgbByte(outputR)
    display[offset + 1] = linearToSrgbByte(outputG)
    display[offset + 2] = linearToSrgbByte(outputB)
    display[offset + 3] = 255
  }
  return display
}

/**
 * 懒加载晨光天空 EXR，生成色调映射后的 LDR 背景与 HDR PMREM 环境贴图。
 *
 * 任何一步失败都会先释放本次已创建的纹理 / RenderTarget / PMREM 临时资源，
 * 再抛出带原始 cause 的可读错误，由调用方决定回退表现。
 *
 * @param renderer TresCanvas 托管的 WebGLRenderer（仅用于 PMREM 预过滤，不改变其状态）
 * @returns 可应用到 scene 的晨光天空资源句柄（由调用方负责 dispose）
 */
export async function loadHarborMorningSky(renderer: WebGLRenderer): Promise<HarborMorningSky> {
  /** 已解码的原始 HDR EXR 纹理（只用于 PMREM 与色调映射，成功后立即释放） */
  let sourceTexture: Texture | null = null
  /** 生成的 LDR 背景纹理（失败时需释放） */
  let backgroundTexture: DataTexture | null = null
  /** PMREM 生成器：无论成败都在 finally 释放其内部临时资源 */
  let pmrem: PMREMGenerator | null = null
  /** PMREM 输出的环境 RenderTarget（成功后归返回句柄所有） */
  let envTarget: WebGLRenderTarget | null = null

  try {
    // ── 1. 解码 EXR 为 Float32 线性 RGBA（便于 CPU 逐像素做 ACES 色调映射） ──
    const loader = new EXRLoader()
    loader.setDataType(FloatType)
    const hdr = await loader.loadAsync(skyUrl)
    sourceTexture = hdr
    const pixels = hdr.image.data
    const width = hdr.image.width
    const height = hdr.image.height
    if (!(pixels instanceof Float32Array) || width <= 0 || height <= 0) {
      throw new Error('晨光天空 EXR 解码结果不是预期的 RGBA float 数据')
    }
    const texelCount = width * height
    if (pixels.length < texelCount * 4) {
      throw new Error('晨光天空 EXR 像素数据长度不足')
    }

    // ── 2. CPU ACES Filmic → sRGB 编码，生成不会在 RGBA8 主 RT 中裁白的 LDR 背景 ──
    const display = toneMapExrToSrgbDisplay(pixels, texelCount)
    const background = new DataTexture(display, width, height, RGBAFormat, UnsignedByteType)
    background.name = 'harbor-morning-sky-background'
    background.mapping = EquirectangularReflectionMapping
    background.colorSpace = SRGBColorSpace
    background.wrapS = RepeatWrapping
    background.wrapT = ClampToEdgeWrapping
    background.minFilter = LinearFilter
    background.magFilter = LinearFilter
    background.generateMipmaps = false
    background.needsUpdate = true
    backgroundTexture = background

    // ── 3. 原始 HDR EXR 生成 PMREM 环境（保留真实高动态范围给环境反射） ──
    hdr.mapping = EquirectangularReflectionMapping
    pmrem = new PMREMGenerator(renderer)
    envTarget = pmrem.fromEquirectangular(hdr)

    // EXR 原始纹理只服务本次 CPU 转换与 PMREM，生成完毕即可释放显存
    hdr.dispose()
    sourceTexture = null

    // ── 4. 资源所有权移交给返回句柄：环境 RT 及其纹理、LDR 背景纹理由 dispose 释放 ──
    const target = envTarget
    const backgroundResult = background
    envTarget = null
    backgroundTexture = null
    let disposed = false
    return {
      background: backgroundResult,
      environment: target.texture,
      dispose(): void {
        if (disposed) return
        disposed = true
        // 先释放环境 RT（渲染器收到 dispose 事件后回收 FBO 与挂接纹理），
        // 再显式释放其纹理（覆盖未被渲染器跟踪的情况）与 LDR 背景纹理
        target.dispose()
        target.texture.dispose()
        backgroundResult.dispose()
      }
    }
  } catch (error) {
    // 失败清理：先回收已分配的资源，再把原始错误包成可读信息抛出
    envTarget?.dispose()
    envTarget?.texture.dispose()
    backgroundTexture?.dispose()
    sourceTexture?.dispose()
    throw new Error('晨光天空加载失败：EXR 解码、背景色调映射或 PMREM 环境贴图生成出错', {
      cause: error
    })
  } finally {
    // PMREMGenerator 的临时资源总是释放；它返回的 target 归调用方所有，不受影响
    pmrem?.dispose()
  }
}
