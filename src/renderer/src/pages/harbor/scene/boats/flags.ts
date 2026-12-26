/**
 * boats 旗面 — 原版 qx(s) 内的闭包 g 的移植
 *
 * 每面旗都是 10×3 细分的 PlaneGeometry：无贴图时按顶点抬起/偏转成三角布旗并挂风摆材质；
 * 大渔旗使用带 boatFlagTex aSway 顶点位移修补的贴图材质，并额外克隆一片背面网格
 *（反绕序、镜像 UV、反向法线）实现双面可见。
 * 所有这些直接 new 的 PlaneGeometry 都由资源登记表随根组释放。
 */
import type { BufferGeometry, Material, Mesh, MeshToonMaterial } from 'three'
import type { HarborBuildContext } from '../core/buildContext'
import type { HarborBoatResourceTracker } from './resources'
import type { FlagMaker } from './types'

/**
 * 创建布旗/大渔旗工厂（对应原版 g）
 *
 * @param ctx 构建上下文
 * @param tracker 自有几何登记表（旗面几何直接 new，不经过 ctx.geo）
 * @param flagMaterial 已修补 boatFlagTex aSway 顶点风摆的贴图 toon 材质（原版 m）
 * @param windAngle 构建时的风向角 atan2(-uWind.y, uWind.x)（原版 d）
 * @returns FlagMaker 闭包
 */
export function createBoatFlagMaker(
  ctx: HarborBuildContext,
  tracker: HarborBoatResourceTracker,
  flagMaterial: MeshToonMaterial,
  windAngle: number
): FlagMaker {
  return function makeFlag(parent, def, x, y, z, width, height, color, rect = null): Mesh {
    // 平面以旗杆为左缘、上缘挂在 (x,y,z)，沿 +X 展开、向 -Y 垂下
    const geometry = tracker.trackGeometry(new ctx.THREE.PlaneGeometry(width, height, 10, 3))
    geometry.translate(width / 2 + 0.02, -height / 2, 0)
    let material: Material
    if (rect) {
      const uv = geometry.attributes.uv
      for (let i = 0; i < uv.count; i++)
        uv.setXY(
          i,
          rect.u0 + (rect.u1 - rect.u0) * uv.getX(i),
          rect.v0 + (rect.v1 - rect.v0) * uv.getY(i)
        )
      material = flagMaterial
      ctx.geo.addSway(geometry, (position) => Math.min(1, Math.max(0, position.x / width)))
    } else {
      const position = geometry.attributes.position
      for (let i = 0; i < position.count; i++) {
        const across = position.getX(i) / (width + 0.02)
        const droop = position.getY(i) + height / 2
        position.setY(i, -height / 2 + droop * (1 - 0.88 * across))
      }
      geometry.computeVertexNormals()
      ctx.geo.addSway(geometry, (point) => Math.min(1, Math.max(0, point.x / width)))
      material = ctx.mats.sway(color as string, {
        amp: 0.11,
        speed: 5,
        freq: 3.2,
        emissive: 0.15
      })
    }

    /** 挂一面朝风展开的旗，抵消船体自身朝向 */
    const hang = (meshGeometry: BufferGeometry): Mesh => {
      const mesh = ctx.geo.mesh(parent, meshGeometry, material, x, y, z)
      mesh.rotation.y = windAngle - def.ry
      mesh.userData.noMerge = true
      return mesh
    }

    if (rect) {
      // 双面大渔旗：克隆后翻转绕序、镜像图集 U、反向法线（与原版完全一致）
      const back = tracker.trackGeometry(geometry.clone())
      const index = back.index
      if (index) {
        for (let i = 0; i < index.count; i += 3) {
          const second = index.getX(i + 1)
          index.setX(i + 1, index.getX(i + 2))
          index.setX(i + 2, second)
        }
      }
      const uv = back.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setX(i, rect.u0 + rect.u1 - uv.getX(i))
      const normal = back.attributes.normal
      for (let i = 0; i < normal.count; i++)
        normal.setXYZ(i, -normal.getX(i), -normal.getY(i), -normal.getZ(i))
      hang(back)
    }
    return hang(geometry)
  }
}
