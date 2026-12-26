/**
 * 港景共享资源 — 当前挂载周期的材质库 / 几何工具 / 反射 / 动态世界状态
 *
 * 由 HarborRuntime 在挂载时确保就绪、卸载时统一释放。
 * 各场景组件通过 getHarborMaterials() 或 getHarborBuildContext() 取同一份资源；
 * 组件自身不对共享材质、全局几何缓存或反射 RT 做 dispose。
 */
import * as THREE from 'three'
import { createHarborMaterials, type HarborMaterials } from './materials/toon'
import { HARBOR_UNIFORMS } from './materials/uniforms'
import { HARBOR_LAYOUT } from './data/layout'
import { HARBOR_PALETTE } from './data/palette'
import { HARBOR_LAYER_NOREFLECT } from './core/layers'
import { HARBOR_NOISE_GLSL, HARBOR_WAVE_GLSL, harborWaveHeight } from './materials/shaders'
import {
  createHarborReflectionSet,
  disposeHarborReflectionSet,
  type HarborReflectionSet
} from './core/reflection'
import { createHarborWorldState, type HarborWorldState } from './core/worldState'
import { harborFxPrimitives } from './fx/primitives'
import { createHarborGeometryKit, type HarborGeometryKit } from './utils/geometry'
import type { HarborBuildContext } from './core/buildContext'

/** 当前挂载周期的共享材质库 */
let materials: HarborMaterials | undefined
/** 当前挂载周期的共享几何工具（几何缓存 + 动态几何） */
let geometry: HarborGeometryKit | undefined
/** 当前挂载周期的两路反射（水面 / 湿地面） */
let reflections: HarborReflectionSet | undefined
/** 当前挂载周期的动态世界状态 */
let world: HarborWorldState | undefined
/** 对外提供的 builder 上下文（惰性构造一次） */
let context: HarborBuildContext | undefined
/** 当前活动相机（由 HarborRuntime 同步，供 FX 更新回调读取） */
let activeCamera: THREE.PerspectiveCamera | undefined

/** 更新当前活动相机引用（HarborRuntime 调用） */
export function setHarborCamera(camera: THREE.PerspectiveCamera | undefined): void {
  activeCamera = camera
}

/** 取得（必要时创建）当前挂载周期的共享 toon 材质库 */
export function getHarborMaterials(): HarborMaterials {
  if (!materials) materials = createHarborMaterials()
  return materials
}

/** 取得（必要时创建）当前挂载周期的共享几何工具 */
export function getHarborGeometryKit(): HarborGeometryKit {
  if (!geometry) geometry = createHarborGeometryKit()
  return geometry
}

/** 取得（必要时创建）当前挂载周期的两路反射 */
export function getHarborReflections(): HarborReflectionSet {
  if (!reflections) reflections = createHarborReflectionSet()
  return reflections
}

/** 取得（必要时创建）当前挂载周期的动态世界状态 */
export function getHarborWorldState(): HarborWorldState {
  if (!world) world = createHarborWorldState()
  return world
}

/** 取得（必要时创建）TS builder 上下文 */
export function getHarborBuildContext(): HarborBuildContext {
  if (context) return context
  const mats = getHarborMaterials()
  const geo = getHarborGeometryKit()
  const reflect = getHarborReflections()
  const state = getHarborWorldState()
  context = {
    THREE,
    U: HARBOR_UNIFORMS,
    L: HARBOR_LAYOUT,
    PAL: HARBOR_PALETTE,
    mats,
    paint: mats.paint,
    geo,
    fx: harborFxPrimitives,
    reflect,
    weather: state.weather,
    LAYER_NOREFLECT: HARBOR_LAYER_NOREFLECT,
    boats: state.boats,
    perches: state.perches,
    drips: state.drips,
    waveHeight: harborWaveHeight,
    WAVE_GLSL: HARBOR_WAVE_GLSL,
    NOISE_GLSL: HARBOR_NOISE_GLSL,
    onUpdate: state.onUpdate,
    addPerch: state.addPerch,
    addDrip: state.addDrip,
    world: state,
    get camera() {
      return activeCamera
    }
  }
  return context
}

/** 释放共享材质库；一般通过 disposeHarborBuildContext() 统一调用 */
export function disposeHarborMaterials(): void {
  materials?.dispose()
  materials = undefined
}

/** 释放本挂载周期的全部共享资源（HarborRuntime 卸载时调用） */
export function disposeHarborBuildContext(): void {
  // 先清理动态世界状态（解除更新回调/停栖点等对场景对象的引用）
  world?.reset()
  world = undefined
  activeCamera = undefined
  context = undefined
  geometry?.dispose()
  geometry = undefined
  if (reflections) {
    disposeHarborReflectionSet(reflections)
    reflections = undefined
  }
  disposeHarborMaterials()
}
