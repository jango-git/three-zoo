import type { Object3D, Quaternion, Vector3 } from "three";

interface BonePose {
  bone: Object3D;
  position: Vector3;
  quaternion: Quaternion;
}

/**
 * Pose of a set of bones as the animation left it, before the solvers changed it.
 *
 * `AnimationMixer` writes a bone only when the animated value changes. On a paused or held clip
 * the solvers would start from their own result of the last frame and build up on it. To prevent
 * that, call each frame `restore()`, `mixer.update()`, `capture()` and then the solvers.
 */
export class PoseSnapshot {
  private readonly poses: BonePose[];

  /** Captures the current pose. */
  constructor(bones: readonly Object3D[]) {
    this.poses = bones.map((bone) => ({
      bone,
      position: bone.position.clone(),
      quaternion: bone.quaternion.clone(),
    }));
  }

  public capture(): void {
    for (const { bone, position, quaternion } of this.poses) {
      position.copy(bone.position);
      quaternion.copy(bone.quaternion);
    }
  }

  /** Leaves the local matrices of bones with `matrixAutoUpdate` off to the caller. */
  public restore(): void {
    for (const { bone, position, quaternion } of this.poses) {
      bone.position.copy(position);
      bone.quaternion.copy(quaternion);
    }
  }
}
