import type { Object3D } from "three";
import { MathUtils, Quaternion, Vector3 } from "three";

import type { FootLockSettings } from "./FootLock.js";
import { FootLock } from "./FootLock.js";
import type { FootGround, FootPlacementSettings, FootPose } from "./FootPlacement.js";
import { FootPlacement } from "./FootPlacement.js";
import { readWorldRotation, updateWorldMatrices } from "./ikMath.js";
import { TwoBoneIK } from "./TwoBoneIK.js";

/** Ground weight below which the animation has the foot in the air */
const LIFTED_WEIGHT = 0.5;

/** Bones of a leg from the hip joint down. */
export interface LegBones {
  upperLeg: Object3D;
  lowerLeg: Object3D;
  foot: Object3D;
  /** Joint the foot rolls over, kept on the ground and locked in place. Without it the foot bone is. */
  toe?: Object3D;
}

/** Settings the legs of a `FootGroundingIK` share. */
export interface FootGroundingSettings extends FootLockSettings, FootPlacementSettings {}

/** One leg of a `FootGroundingIK`. Set its weights each frame, typically from curves of the clip. */
export class GroundedLeg {
  /** Solver of the leg, for its extension settings. The grounding sets its weights. */
  public readonly ik: TwoBoneIK;

  /** How much the foot belongs on the ground: 1 while it stands, 0 while it swings. Clamped to 0-1. */
  public groundWeight = 1;

  /**
   * How firmly a standing foot keeps its spot and heading while the body moves and turns over it.
   * Clamped to 0-1.
   */
  public lockWeight = 0;

  private readonly contact: Object3D;
  private readonly lock = new FootLock();
  private readonly placement = new FootPlacement();

  /** Pose the animation has the foot in */
  private readonly animated: FootPose = {
    anklePosition: new Vector3(),
    ankleRotation: new Quaternion(),
    contactPosition: new Vector3(),
  };

  private readonly hipJointPosition = new Vector3();
  private readonly goal = { position: new Vector3(), rotation: this.placement.rotation };

  private weight = 0;

  /** @param hips - Bone the leg hangs from. */
  constructor(
    private readonly hips: Object3D,
    { upperLeg, lowerLeg, foot, toe }: LegBones,
  ) {
    this.ik = new TwoBoneIK(upperLeg, lowerLeg, foot);
    this.contact = toe ?? foot;
    if (toe !== undefined) {
      /* A knee bends the way the toes point, which a straight leg does not show */
      updateWorldMatrices(this.hips);
      this.readFoot();
      const { anklePosition, contactPosition } = this.animated;
      this.ik.setBendDirection(new Vector3().subVectors(contactPosition, anklePosition));
    }
  }

  /** Whether the foot is off the ground, by the animation or by a step of its own. @internal */
  public get isLifted(): boolean {
    return this.groundWeight < LIFTED_WEIGHT || this.lock.isStepping;
  }

  private get effectiveLockWeight(): number {
    return MathUtils.clamp(this.lockWeight, 0, 1);
  }

  /** Lets go of the spot the foot is locked on. */
  public reset(): void {
    this.lock.reset();
  }

  /**
   * Takes over the animated pose of the foot. The world matrix of the hips has to be up to date.
   *
   * @param weight - Weight of the whole grounding, 0 to 1.
   * @internal
   */
  public readPose(weight: number): void {
    this.readFoot();
    this.weight = MathUtils.clamp(this.groundWeight, 0, 1) * weight;
    if (this.weight > 0) {
      const { contactPosition, ankleRotation } = this.animated;
      this.lock.hold(contactPosition, ankleRotation, this.effectiveLockWeight);
    } else {
      this.reset();
    }
  }

  /** How far the locked foot is from its animated pose, 1 at the limits. @internal */
  public measureStrain(settings: Readonly<FootGroundingSettings>): number {
    return this.lock.measureStrain(settings);
  }

  /** Has the locked foot step to its animated pose. @internal */
  public step(): void {
    this.lock.step();
  }

  /**
   * Finds where the foot stands on the ground.
   *
   * @param floorHeight - World height of the floor the animated foot stands on.
   * @internal
   */
  public place(
    ground: FootGround,
    floorHeight: number,
    settings: Readonly<FootGroundingSettings>,
    deltaTime: number,
  ): void {
    if (this.weight <= 0) {
      return;
    }

    const { contactPosition, ankleRotation } = this.animated;
    this.lock.advance(
      contactPosition,
      ankleRotation,
      this.effectiveLockWeight,
      settings,
      deltaTime,
    );
    this.placement.place(this.animated, this.lock.shift, ground, floorHeight, settings);
    this.placement.position.y += this.lock.lift;
  }

  /**
   * How far the hips have to come down for the foot to stand on the ground, by the weight of the
   * leg. A leg that reaches `r` far has its hip joint at most `sqrt(r^2 - a^2)` above the ankle, with
   * `a` the level distance between them.
   *
   * @internal
   */
  public measureDrop(): number {
    if (this.weight <= 0) {
      return 0;
    }
    const foot = this.placement.position;
    const joint = this.hipJointPosition.setFromMatrixPosition(this.ik.root.matrixWorld);
    const reach = this.ik.measureLength() * this.ik.exactExtension;
    const across = Math.hypot(foot.x - joint.x, foot.z - joint.z);
    const height = Math.sqrt(Math.max(0, reach * reach - across * across));
    return Math.max(0, joint.y - foot.y - height) * this.weight;
  }

  /**
   * Takes the foot to its place, or keeps a swinging one at its animated place under hips that came
   * down by `drop`, with their world matrix up to date.
   *
   * @internal
   */
  public solve(drop: number): void {
    if (this.weight <= 0 && drop === 0) {
      return;
    }
    this.goal.position.copy(this.animated.anklePosition);
    if (this.weight > 0) {
      this.goal.position.lerp(this.placement.position, this.weight);
    }
    this.ik.weight = 1;
    this.ik.rotationWeight = this.weight;
    if (drop !== 0) {
      updateWorldMatrices(this.ik.end, this.hips);
    }
    this.ik.solveFrom(this.goal, this.animated.ankleRotation);
  }

  private readFoot(): void {
    updateWorldMatrices(this.ik.end, this.hips);
    updateWorldMatrices(this.contact, this.ik.end);
    this.animated.anklePosition.setFromMatrixPosition(this.ik.end.matrixWorld);
    this.animated.contactPosition.setFromMatrixPosition(this.contact.matrixWorld);
    readWorldRotation(this.ik.end, this.animated.ankleRotation);
  }
}
