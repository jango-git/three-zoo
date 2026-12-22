import type { Object3D } from "three";
import { MathUtils, Matrix4, Vector3 } from "three";

import { CriticalSpring } from "./CriticalSpring.js";
import type { FootGround } from "./FootPlacement.js";
import type { FootGroundingSettings, LegBones } from "./GroundedLeg.js";
import { GroundedLeg } from "./GroundedLeg.js";
import { updateWorldMatrices } from "./ikMath.js";

/** Strain of a locked foot, in shares of its limits, at which it steps without waiting for the others */
const URGENT_STRAIN = 1.5;

/**
 * Stands the feet of an animated character on uneven ground.
 *
 * Moves each foot from the flat floor of the animation to the ground under it and tilts it with the
 * slope. Lowers the hips when a leg would not reach. Knees bend the way they do in the animation.
 * Feet with a `lockWeight` keep their spot and heading, and step after the body once it has moved or
 * turned too far.
 *
 * Works in world space with Y up. Call `solve()` after AnimationMixer update and after anything
 * that moves the hips. Hold the animated pose with a `PoseSnapshot` if clips can pause.
 *
 * Matrices are handled as in `TwoBoneIK`.
 */
export class FootGroundingIK implements FootGroundingSettings {
  /** Legs in the order they were given. */
  public readonly legs: readonly GroundedLeg[];

  /** Blend weight. 0 = solver has no effect, 1 = full effect. Clamped to 0-1 internally. */
  public weight = 1;

  /** Farthest a foot, and the hips with it, is moved up or down from the animation, in world units. */
  public maxHeightOffset = 0.5;

  /** Steepest slope a foot tilts with, in radians. Default: 45 degrees. */
  public maxTilt = Math.PI / 4;

  /** How far the animation may carry a locked foot from its spot before it steps, in world units. */
  public maxLockDistance = 0.3;

  /** How far the animation may turn a locked foot before it steps, in radians. Default: 35 degrees. */
  public maxLockAngle = (Math.PI * 35) / 180;

  /** Seconds the step of a locked foot to its animated pose takes. */
  public stepDuration = 0.22;

  /** How high a stepping foot is lifted, in world units. At 0 it slides. */
  public stepHeight = 0.04;

  /** Rate per second at which the hips follow the height the legs need. Critically damped. */
  public hipsRate = 18;

  private readonly hipsPosition = new Vector3();
  private readonly parentInverse = new Matrix4();

  /** How far the hips are lowered */
  private readonly drop = new CriticalSpring();

  /**
   * Create it in a pose with the toes pointing forward, e.g. the bind pose: straight legs take the
   * bend of the knees from the toes.
   *
   * @param hips - Bone the legs hang from.
   */
  constructor(
    public readonly hips: Object3D,
    legs: readonly LegBones[],
    public ground: FootGround,
  ) {
    this.legs = legs.map((bones) => new GroundedLeg(hips, bones));
  }

  /** Forgets locked spots and the height of the hips. Call after moving the character at once. */
  public reset(): void {
    this.drop.reset();
    for (const leg of this.legs) {
      leg.reset();
    }
  }

  /**
   * @param floorHeight - World height of the floor in the animation, typically that of the
   * character's root. If the hips were raised on top of the animation, add the raise.
   * @param deltaTime - Seconds since the last call.
   */
  public solve(floorHeight: number, deltaTime: number): void {
    const weight = MathUtils.clamp(this.weight, 0, 1);
    if (weight <= 0) {
      this.reset();
      return;
    }

    updateWorldMatrices(this.hips);
    for (const leg of this.legs) {
      leg.readPose(weight);
    }
    this.stepInTurn();

    let neededDrop = 0;
    for (const leg of this.legs) {
      leg.place(this.ground, floorHeight, this, deltaTime);
      neededDrop = Math.max(neededDrop, leg.measureDrop());
    }

    this.drop.approach(Math.min(neededDrop, this.maxHeightOffset), this.hipsRate, deltaTime);
    if (this.drop.value !== 0) {
      this.lowerHips(this.drop.value);
    }
    for (const leg of this.legs) {
      leg.solve(this.drop.value);
    }
  }

  /**
   * Has the locked feet that reached their limits step one at a time, the farthest gone first, while
   * the others stand. A foot far past its limits does not wait.
   */
  private stepInTurn(): void {
    let next: GroundedLeg | undefined = undefined;
    let nextStrain = 1;
    for (const leg of this.legs) {
      const strain = leg.measureStrain(this);
      if (strain >= URGENT_STRAIN) {
        leg.step();
      } else if (strain >= nextStrain) {
        next = leg;
        nextStrain = strain;
      }
    }
    if (next !== undefined && !this.legs.some((leg) => leg.isLifted)) {
      next.step();
    }
  }

  private lowerHips(drop: number): void {
    const position = this.hipsPosition.setFromMatrixPosition(this.hips.matrixWorld);
    position.y -= drop;
    if (this.hips.parent !== null) {
      position.applyMatrix4(this.parentInverse.copy(this.hips.parent.matrixWorld).invert());
    }
    this.hips.position.copy(position);
    this.hips.updateMatrix();
    updateWorldMatrices(this.hips, this.hips.parent);
  }
}
