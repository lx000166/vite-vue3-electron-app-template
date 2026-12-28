/**
 * 港景水面平面反射 — 从原版 Fd / reflect 移植（性能优化 5.1：去掉湿地面反射）
 *
 * 水面反射拥有独立 WebGLRenderTarget（sRGB，无 MSAA）与镜像透视相机：
 * - 相机只渲染 layer 0（不渲染 LAYER_NOREFLECT = 1 的物体）
 * - 通过反射平面镜像相机位置/朝向，并用斜裁剪近平面避免平面下方物体进入反射
 * - 输出 texture（材质采样）与 matrix（世界坐标 → 反射纹理投影坐标）
 *
 * 5.1 第一梯队降档：
 * - 反射比例由 0.55 降到 0.44（RT 像素数按线性比例平方下降）
 * - 不再创建湿地面反射路与 RT；湿地面改用天空色近似（见 terrain/wetGround*）
 * - 水面反射由 HarborRuntime 每 3 帧更新一次（隔 2 帧），并只反射大轮廓
 */
import {
  Matrix4,
  PerspectiveCamera,
  Plane,
  SRGBColorSpace,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Scene,
  type WebGLRenderer
} from 'three'

/** 一路平面反射（原版 reflect.water / reflect.ground 的结构） */
export interface HarborReflection {
  /** 反射纹理（供材质采样） */
  texture: WebGLRenderTarget['texture']
  /** 世界坐标 → 反射纹理投影坐标（含 0.5 偏移与 2 倍深度范围） */
  matrix: Matrix4
  /** 按主渲染像素尺寸与比例重建反射 RT */
  setSize(width: number, height: number): void
  /** 渲染本路反射到自己的 RT（不改主场景） */
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void
  /** 释放 RT 与内部相机 */
  dispose(): void
}

/**
 * 创建一路平面反射（对应原版 Fd）。
 *
 * @param planeY 反射平面高度（水面 0）
 * @param scale 相对主渲染像素的分辨率比例（默认 0.44）
 */
export function createHarborReflection(planeY: number, scale = 0.44): HarborReflection {
  const renderTarget = new WebGLRenderTarget(16, 16, { colorSpace: SRGBColorSpace })
  const reflectionCamera = new PerspectiveCamera()
  reflectionCamera.layers.set(0)
  const textureMatrix = new Matrix4()
  const planeNormal = new Vector3(0, 1, 0)
  const reflectionPlane = new Plane()
  const clipPlane = new Vector4()
  const obliqueVector = new Vector4()

  const view = new Vector3()
  const lookAtPosition = new Vector3()
  const cameraDirection = new Vector3()
  const lookDirection = new Vector3()
  const cameraUp = new Vector3()

  /** 按主渲染像素尺寸设置反射 RT 分辨率 */
  function setSize(width: number, height: number): void {
    renderTarget.setSize(
      Math.max(2, Math.floor(width * scale)),
      Math.max(2, Math.floor(height * scale))
    )
  }

  /** 渲染本路平面反射 */
  function render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    if (camera.position.y <= planeY + 0.05) return

    camera.getWorldDirection(cameraDirection)
    // 镜像相机位置与视线方向（相对反射平面）
    view.copy(camera.position)
    view.y = 2 * planeY - view.y
    lookAtPosition.copy(camera.position).add(cameraDirection)
    lookAtPosition.y = 2 * planeY - lookAtPosition.y
    cameraUp.set(0, 1, 0).applyQuaternion(camera.quaternion)
    cameraUp.y = -cameraUp.y

    reflectionCamera.position.copy(view)
    reflectionCamera.up.copy(cameraUp)
    reflectionCamera.lookAt(lookAtPosition)
    reflectionCamera.far = camera.far
    reflectionCamera.near = camera.near
    reflectionCamera.updateMatrixWorld()
    reflectionCamera.projectionMatrix.copy(camera.projectionMatrix)

    // 纹理矩阵：裁剪空间 → [0,1]，供材质从世界坐标投影采样
    textureMatrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1)
    textureMatrix
      .multiply(reflectionCamera.projectionMatrix)
      .multiply(reflectionCamera.matrixWorldInverse)

    // 斜裁剪：用稍高于反射平面的平面切掉下方几何
    planeNormal.set(0, 1, 0)
    reflectionPlane.setFromNormalAndCoplanarPoint(
      planeNormal,
      lookDirection.set(0, planeY + 0.015, 0)
    )
    reflectionPlane.applyMatrix4(reflectionCamera.matrixWorldInverse)
    clipPlane.set(
      reflectionPlane.normal.x,
      reflectionPlane.normal.y,
      reflectionPlane.normal.z,
      reflectionPlane.constant
    )

    const projection = reflectionCamera.projectionMatrix
    obliqueVector.x = (Math.sign(clipPlane.x) + projection.elements[8]) / projection.elements[0]
    obliqueVector.y = (Math.sign(clipPlane.y) + projection.elements[9]) / projection.elements[5]
    obliqueVector.z = -1
    obliqueVector.w = (1 + projection.elements[10]) / projection.elements[14]
    clipPlane.multiplyScalar(2 / clipPlane.dot(obliqueVector))
    projection.elements[2] = clipPlane.x
    projection.elements[6] = clipPlane.y
    projection.elements[10] = clipPlane.z + 1
    projection.elements[14] = clipPlane.w

    const previousTarget = renderer.getRenderTarget()
    renderer.setRenderTarget(renderTarget)
    renderer.clear()
    renderer.render(scene, reflectionCamera)
    renderer.setRenderTarget(previousTarget)
  }

  /** 释放 RT 与相机 */
  function dispose(): void {
    renderTarget.dispose()
    reflectionCamera.clear()
  }

  return { texture: renderTarget.texture, matrix: textureMatrix, setSize, render, dispose }
}

/** 水面反射比例（5.1：0.55 → 0.44） */
export const HARBOR_WATER_REFLECTION_SCALE = 0.44
/** 水面反射更新间隔（帧；5.1：隔帧交替 → 每 3 帧一次） */
export const HARBOR_WATER_REFLECTION_INTERVAL = 3

/** 水面反射集合（对应原版 reflect；5.1 起只保留水面一路） */
export interface HarborReflectionSet {
  water: HarborReflection
}

/** 创建水面反射（高度 0、比例 0.44）；不再创建湿地面反射 RT */
export function createHarborReflectionSet(): HarborReflectionSet {
  return {
    water: createHarborReflection(0, HARBOR_WATER_REFLECTION_SCALE)
  }
}

/** 释放水面反射 */
export function disposeHarborReflectionSet(set: HarborReflectionSet): void {
  set.water.dispose()
}
