import type { Object3D, Quaternion } from "three";

import { setWorldRotation, turnInWorld, updateWorldMatrices } from "./ikMath.js";

/**
 * Rotates bones in world space.
 *
 * Brings the local matrix of a bone up to date too, so that bones with `matrixAutoUpdate` off need
 * no `updateMatrix()` after a call.
 */
export class BoneTransform {
  /** Turns `bone` under its parent to the world rotation `rotation`. */
  public static setWorldQuaternion(bone: Object3D, rotation: Quaternion): void {
    updateWorldMatrices(bone.parent);
    setWorldRotation(bone, rotation);
  }

  /** Turns `bone` by the world rotation `rotation` on top of its pose. */
  public static rotateWorld(bone: Object3D, rotation: Quaternion): void {
    updateWorldMatrices(bone.parent);
    turnInWorld(bone, rotation);
  }
}
