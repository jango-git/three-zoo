import { MathUtils, Quaternion, Vector3 } from "three";

import type { FootShift } from "./FootLock.js";

const UP = new Vector3(0, 1, 0);
const LEVEL = new Quaternion();

/** Surface the feet stand on, in world space with Y up. */
export interface FootGround {
  /** Height of the surface at (x, z). */
  heightAt(x: number, z: number): number;
  /** Writes the unit normal of the surface at (x, z) to `target`. Without it the feet do not tilt. */
  normalAt?(x: number, z: number, target: Vector3): Vector3;
}

/** Limits of the way a foot goes from the floor of the animation to the ground. */
export interface FootPlacementSettings {
  /** Farthest a foot, and the hips with it, is moved up or down from the animation, in world units. */
  maxHeightOffset: number;
  /** Steepest slope a foot tilts with, in radians. */
  maxTilt: number;
}

/** Pose of a foot in world space. */
export interface FootPose {
  anklePosition: Vector3;
  ankleRotation: Quaternion;
  /** Joint the foot stands and turns on. */
  contactPosition: Vector3;
}

/** Stands a foot, given as on the flat floor of the animation, on the ground. */
export class FootPlacement {
  /** Where the ankle of the standing foot is */
  public readonly position = new Vector3();
  public readonly rotation = new Quaternion();

  private readonly normal = new Vector3();
  private readonly tilt = new Quaternion();
  private readonly turn = new Quaternion();

  /**
   * The foot turns by the yaw of `shift` and with the ground, around the point of the floor under its
   * contact joint, which moves to the ground.
   */
  public place(
    { anklePosition, ankleRotation, contactPosition }: Readonly<FootPose>,
    shift: Readonly<FootShift>,
    ground: FootGround,
    floorHeight: number,
    { maxHeightOffset, maxTilt }: Readonly<FootPlacementSettings>,
  ): void {
    const x = contactPosition.x + shift.x;
    const z = contactPosition.z + shift.z;
    const heightOffset = MathUtils.clamp(
      ground.heightAt(x, z) - floorHeight,
      -maxHeightOffset,
      maxHeightOffset,
    );

    this.findTilt(ground, x, z, maxTilt);
    this.turn.setFromAxisAngle(UP, shift.yaw).premultiply(this.tilt);

    this.position
      .set(
        anklePosition.x - contactPosition.x,
        anklePosition.y - floorHeight,
        anklePosition.z - contactPosition.z,
      )
      .applyQuaternion(this.turn);
    this.position.x += x;
    this.position.y += floorHeight + heightOffset;
    this.position.z += z;
    this.rotation.multiplyQuaternions(this.turn, ankleRotation);
  }

  /** Sets `tilt` to the turn from level ground to the ground at (x, z), at most `maxTilt`. */
  private findTilt(ground: FootGround, x: number, z: number, maxTilt: number): void {
    if (ground.normalAt === undefined) {
      this.tilt.identity();
      return;
    }
    ground.normalAt(x, z, this.normal);
    this.tilt.setFromUnitVectors(UP, this.normal);
    const angle = this.normal.angleTo(UP);
    if (angle > maxTilt) {
      this.tilt.slerp(LEVEL, 1 - maxTilt / angle);
    }
  }
}
