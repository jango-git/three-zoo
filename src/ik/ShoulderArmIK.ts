import type { Object3D } from "three";
import { MathUtils, Quaternion, Vector3 } from "three";

import {
  EPSILON,
  limitSoftly,
  readWorldRotation,
  turnInWorld,
  updateWorldMatrices,
} from "./ikMath.js";
import type { TwoBoneIKGoal } from "./TwoBoneIK.js";
import { TwoBoneIK } from "./TwoBoneIK.js";

/**
 * Arm that brings its shoulder forward when the target is too far for the arm alone.
 *
 * The clavicle turns toward the target just enough for the arm to reach it, then `arm` solves the
 * rest. A target within reach leaves the clavicle in its pose.
 *
 * Call `solve()` after AnimationMixer update each frame. Matrices are handled as in `TwoBoneIK`.
 */
export class ShoulderArmIK {
  /** Solver of the arm below the clavicle, for its extension and hand rotation settings. */
  public readonly arm: TwoBoneIK;

  /**
   * Share of the arm's full length past which the clavicle starts to help. It starts earlier when
   * the extension settings of `arm` do not let the hand get that far. Default: 0.95.
   */
  public reachExtension = 0.95;

  /** Largest turn of the clavicle from its pose, in radians. Default: 30 degrees. */
  public maxClavicleAngle = Math.PI / 6;

  /** Range before `maxClavicleAngle`, in radians, over which the turn eases into it. Default: 10 degrees. */
  public clavicleSoftness = Math.PI / 18;

  private readonly claviclePosition = new Vector3();
  private readonly shoulderPosition = new Vector3();
  private readonly toShoulder = new Vector3();
  private readonly toTarget = new Vector3();
  private readonly turnAxis = new Vector3();
  private readonly turn = new Quaternion();
  private readonly handRotation = new Quaternion();

  constructor(
    /** Bone from the chest to the shoulder joint. */
    public readonly clavicle: Object3D,
    upperArm: Object3D,
    forearm: Object3D,
    hand: Object3D,
  ) {
    this.arm = new TwoBoneIK(upperArm, forearm, hand);
  }

  /** Blend weight of the clavicle and the arm. 0 = solver has no effect, 1 = full effect. */
  public get weight(): number {
    return this.arm.weight;
  }

  public set weight(value: number) {
    this.arm.weight = value;
  }

  /** No-op when `weight` is 0. */
  public solve(goal: Readonly<TwoBoneIKGoal>): void {
    if (this.weight < EPSILON) {
      return;
    }
    updateWorldMatrices(this.arm.end);
    readWorldRotation(this.arm.end, this.handRotation);

    const angle = this.measureClavicleTurn(goal.position);
    if (angle > 0) {
      this.turn.setFromAxisAngle(this.turnAxis, angle * MathUtils.clamp(this.weight, 0, 1));
      turnInWorld(this.clavicle, this.turn);
      updateWorldMatrices(this.arm.end, this.clavicle.parent);
    }
    this.arm.solveFrom(goal, this.handRotation);
  }

  /**
   * Sets `turnAxis` and returns the angle the clavicle turns by, in the plane of its joint, the shoulder
   * and the target, until the shoulder is `reach` away from the target. By the law of cosines the
   * angle at the clavicle's joint is then `acos((r^2 + d^2 - reach^2) / (2 r d))`, with `r` the
   * distance to the shoulder and `d` to the target.
   */
  private measureClavicleTurn(target: Vector3): number {
    const reach = this.arm.measureLength() * Math.min(this.reachExtension, this.arm.exactExtension);
    this.claviclePosition.setFromMatrixPosition(this.clavicle.matrixWorld);
    this.shoulderPosition.setFromMatrixPosition(this.arm.root.matrixWorld);
    if (this.shoulderPosition.distanceTo(target) <= reach) {
      return 0;
    }

    this.toShoulder.subVectors(this.shoulderPosition, this.claviclePosition);
    this.toTarget.subVectors(target, this.claviclePosition);
    const r = this.toShoulder.length();
    const d = this.toTarget.length();
    this.turnAxis.crossVectors(this.toShoulder, this.toTarget);
    if (this.turnAxis.length() <= EPSILON * r * d) {
      return 0;
    }
    this.turnAxis.normalize();

    const cosine = MathUtils.clamp((r * r + d * d - reach * reach) / (2 * r * d), -1, 1);
    return limitSoftly(
      this.toShoulder.angleTo(this.toTarget) - Math.acos(cosine),
      this.maxClavicleAngle,
      this.clavicleSoftness,
    );
  }
}
