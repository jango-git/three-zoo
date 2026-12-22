import { Quaternion, Vector3 } from "three";

import { EPSILON } from "./ikMath.js";

/** Sine of the angle between the bones, 3 degrees, from which a chain clearly shows its bend */
const CLEAR_BEND_SINE = 0.05;

/**
 * Remembers the plane a two-bone chain bends in as the normal of that plane in the local space of
 * both bones, where a hinge joint has it fixed. A chain close to straight shows the plane poorly, so
 * its bend only replaces one that was shown even worse.
 */
export class ChainBend {
  private readonly rootNormal = new Vector3();
  private readonly middleNormal = new Vector3();
  private readonly observed = new Vector3();
  private readonly inverse = new Quaternion();

  /** Sine of the bend the normals were taken from, 0 for none yet */
  private sine = 0;

  public get isKnown(): boolean {
    return this.sine > 0;
  }

  /** Takes over the bend between the world directions of the bones, turned in the world by `root` and `middle`. */
  public observe(upper: Vector3, lower: Vector3, root: Quaternion, middle: Quaternion): void {
    const sine = this.observed.crossVectors(upper, lower).length();
    if (sine >= CLEAR_BEND_SINE || sine > Math.max(this.sine, EPSILON)) {
      this.store(this.observed.divideScalar(sine), root, middle);
      this.sine = sine;
    }
  }

  /** Has a chain along the unit vector `chain` bend toward `direction` until it clearly shows its bend. */
  public assume(direction: Vector3, chain: Vector3, root: Quaternion, middle: Quaternion): void {
    this.observed.crossVectors(direction, chain);
    const length = this.observed.length();
    if (length > EPSILON * direction.length()) {
      this.store(this.observed.divideScalar(length), root, middle);
      this.sine = CLEAR_BEND_SINE;
    }
  }

  /** The normal in world space as the first bone, turned by `rotation`, has it; zero for none yet. */
  public rootNormalAt(rotation: Quaternion, target: Vector3): Vector3 {
    return target.copy(this.rootNormal).applyQuaternion(rotation);
  }

  /** The same as the second bone has it. */
  public middleNormalAt(rotation: Quaternion, target: Vector3): Vector3 {
    return target.copy(this.middleNormal).applyQuaternion(rotation);
  }

  private store(normal: Vector3, root: Quaternion, middle: Quaternion): void {
    this.rootNormal.copy(normal).applyQuaternion(this.inverse.copy(root).invert());
    this.middleNormal.copy(normal).applyQuaternion(this.inverse.copy(middle).invert());
  }
}
