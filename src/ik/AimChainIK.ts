import type { Object3D } from "three";
import { MathUtils, Quaternion, Vector3 } from "three";

import {
  EPSILON,
  limitSoftly,
  pickPerpendicular,
  turnInWorld,
  updateWorldMatrices,
} from "./ikMath.js";

/** Most refinements of an aim at a point, each taking up the miss of the last one */
const MAX_POINT_ITERATIONS = 16;

/**
 * Distributes aim rotation across a chain of bones.
 *
 * Computes the swing rotation from the current direction to the target one
 * and splits it across bones according to `curve` weights.
 *
 * Mutates `bone.quaternion` directly. Call after AnimationMixer update.
 *
 * Matrices are handled as in `TwoBoneIK`.
 */
export class AimChainIK {
  /**
   * Global blend weight. 0 = solver has no effect, 1 = full effect.
   * Clamped to 0-1 internally.
   */
  public weight = 1;

  /**
   * Per-bone rotation weights. Normalized internally so their sum equals 1.
   *
   * `[1, 1, 1, 1]` = uniform. `[0.2, 0.5, 0.8, 1.0]` = root gets least, tip gets most.
   *
   * Compared by reference - mutating values in-place won't trigger
   * renormalization. Assign a new array to update.
   *
   * Length must match bone count; mismatches throw on a solve.
   */
  public curve: readonly number[];

  /** Largest turn of the whole chain from its pose, in radians. */
  public maxAngle = Math.PI;

  /** Range before `maxAngle`, in radians, over which the turn eases into it instead of stopping at it. */
  public angleSoftness = 0;

  private readonly bonePositions: readonly Vector3[];
  private readonly pivot = new Vector3();
  private readonly swingAxis = new Vector3();
  private readonly from = new Vector3();
  private readonly to = new Vector3();
  private readonly unitFrom = new Vector3();
  private readonly rayDirection = new Vector3();
  private readonly rayPoint = new Vector3();
  private readonly correctedTarget = new Vector3();

  private readonly boneTurn = new Quaternion();

  private shares: readonly number[] = [];
  private sharesCurve: readonly number[] | undefined = undefined;

  /**
   * @param bones - Ordered from root to tip, each below the one before it. Must contain at least
   * one bone.
   */
  constructor(public readonly bones: readonly Object3D[]) {
    if (bones.length === 0) {
      throw new Error("AimChainIK requires at least one bone.");
    }

    this.curve = bones.map(() => 1);
    this.bonePositions = bones.map(() => new Vector3());
  }

  /**
   * Rotate the chain so that `currentDirection` aligns with `targetDirection`.
   *
   * Both vectors are in world space and are not mutated.
   *
   * Sample directions **before** calling - this method mutates bone quaternions,
   * so any direction derived from the chain will be stale after the call.
   *
   * @param currentDirection - Where the chain currently aims.
   * @param targetDirection - Where it should aim.
   */
  public solve(currentDirection: Vector3, targetDirection: Vector3): void {
    if (this.weight < EPSILON) {
      return;
    }
    this.updateMatrices();
    this.turnBones(this.measureSwing(currentDirection, targetDirection));
  }

  /**
   * Rotate the chain so that a ray carried by its last bone, e.g. the barrel of a gun or a line of
   * sight, passes through `target`. Unlike `solve`, accounts for the origin of the ray moving as
   * the chain turns, which matters for near targets.
   *
   * All vectors are in world space, sampled **before** the call, and are not mutated.
   *
   * A target closer to the chain than `origin` is behind the start of the ray in any pose. The chain
   * then only turns `origin` toward it. With a turn past about 120 degrees the ray can miss a near
   * target.
   *
   * @param origin - Where the ray currently starts.
   * @param direction - Where the ray currently points.
   * @param target - Point it should pass through.
   */
  public solveToPoint(origin: Vector3, direction: Vector3, target: Vector3): void {
    if (this.weight < EPSILON || direction.lengthSq() === 0) {
      return;
    }
    this.updateMatrices();
    this.readPivot();
    this.rayDirection.copy(direction).normalize();

    const tolerance = EPSILON * this.pivot.distanceTo(target);
    this.correctedTarget.copy(target);
    let angle = 0;
    for (let iteration = 0; iteration < MAX_POINT_ITERATIONS; iteration++) {
      const ahead = this.findRayPoint(origin, this.correctedTarget.distanceTo(this.pivot));
      angle = this.measureSwing(
        this.from.subVectors(this.rayPoint, this.pivot),
        this.to.subVectors(this.correctedTarget, this.pivot),
      );
      this.carryPoint(this.rayPoint, angle);
      const miss = this.rayPoint.sub(target);
      if (!ahead || miss.length() < tolerance) {
        break;
      }
      this.correctedTarget.sub(miss);
    }
    this.turnBones(angle);
  }

  /**
   * Finds the point the chain turns about as a whole: the positions of the bones averaged by their
   * shares. A small swing moves a point fixed to the last bone exactly as one about this pivot.
   */
  private readPivot(): void {
    const shares = this.getShares();
    this.pivot.set(0, 0, 0);
    this.bones.forEach((bone, index) => {
      const position = this.bonePositions[index].setFromMatrixPosition(bone.matrixWorld);
      this.pivot.addScaledVector(position, shares[index]);
    });
  }

  /**
   * Finds the point of the ray `distance` away from the pivot, which a turn about the pivot can bring
   * to a target as far away. For the ray `o + s * v` from the pivot,
   * `s = -o.v + sqrt((o.v)^2 - o.o + distance^2)`. Returns false, with the point at the start of the
   * ray, when the whole ray is farther away.
   */
  private findRayPoint(origin: Vector3, distance: number): boolean {
    const offset = this.from.subVectors(origin, this.pivot);
    const along = offset.dot(this.rayDirection);
    const discriminant = along * along - offset.lengthSq() + distance * distance;
    const step = Math.sqrt(Math.max(0, discriminant)) - along;
    const ahead = discriminant >= 0 && step >= 0;
    this.rayPoint.copy(origin).addScaledVector(this.rayDirection, ahead ? step : 0);
    return ahead;
  }

  /** Sets `swingAxis` to the axis of the swing between two directions and returns its angle. */
  private measureSwing(from: Vector3, to: Vector3): number {
    const lengths = from.length() * to.length();
    if (lengths === 0) {
      return 0;
    }
    const sine = this.swingAxis.crossVectors(from, to).length() / lengths;
    const cosine = from.dot(to) / lengths;

    if (sine > EPSILON) {
      this.swingAxis.normalize();
    } else if (cosine < 0) {
      pickPerpendicular(this.unitFrom.copy(from).normalize(), this.swingAxis);
    } else {
      return 0;
    }
    return Math.atan2(sine, cosine);
  }

  /** Moves a world-space point fixed to the last bone to where a swing of the chain by `angle` takes it. */
  private carryPoint(point: Vector3, angle: number): void {
    const shares = this.getShares();
    for (let index = this.bones.length - 1; index >= 0; index--) {
      const center = this.bonePositions[index];
      point
        .sub(center)
        .applyAxisAngle(this.swingAxis, angle * shares[index])
        .add(center);
    }
  }

  /**
   * Turns the bones about `swingAxis` by their shares of `angle`, within the limit. Turns about one
   * axis commute, so each bone takes its share from the parent rotation of the unsolved pose.
   */
  private turnBones(angle: number): void {
    const shares = this.getShares();
    const turn =
      limitSoftly(angle, this.maxAngle, this.angleSoftness) * MathUtils.clamp(this.weight, 0, 1);
    if (turn === 0) {
      return;
    }

    this.bones.forEach((bone, index) => {
      this.boneTurn.setFromAxisAngle(this.swingAxis, turn * shares[index]);
      turnInWorld(bone, this.boneTurn);
    });
  }

  private updateMatrices(): void {
    updateWorldMatrices(this.bones[this.bones.length - 1]);
  }

  /** `curve` scaled to a sum of 1, uniform for a curve of zeros. Rebuilt when `curve` is assigned. */
  private getShares(): readonly number[] {
    if (this.sharesCurve !== this.curve) {
      if (this.curve.length !== this.bones.length) {
        throw new Error(
          `AimChainIK: curve length (${this.curve.length}) must match bone count (${this.bones.length}).`,
        );
      }
      const sum = this.curve.reduce((total, value) => total + value, 0);
      this.shares = this.curve.map((value) =>
        sum < EPSILON ? 1 / this.bones.length : value / sum,
      );
      this.sharesCurve = this.curve;
    }
    return this.shares;
  }
}
