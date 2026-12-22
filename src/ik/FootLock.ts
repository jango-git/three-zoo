import { MathUtils, Quaternion, Vector3 } from "three";

/** How far a held foot may get from its animated pose, and how it steps back to it. */
export interface FootLockSettings {
  /** How far the animation may carry a held foot from its spot before it steps, in world units. */
  maxLockDistance: number;
  /** How far the animation may turn a held foot about the vertical before it steps, in radians. */
  maxLockAngle: number;
  /** Seconds a foot takes to get back to its animated pose. */
  stepDuration: number;
  /** How high a foot is lifted on the way, in world units. At 0 it slides. */
  stepHeight: number;
}

/** Shift of a foot along the ground in world units, with its turn about the vertical in radians. */
export interface FootShift {
  x: number;
  z: number;
  yaw: number;
}

/** Held on its spot, on the way back to the animated pose, with a step or level, or in it */
type FootLockState = "held" | "stepping" | "returning" | "free";

/**
 * Holds an animated foot at the spot and heading it was locked with, as a shift from its animated pose.
 *
 * A foot that is let go returns to the animated pose in a fixed time and is locked anew there. The
 * whole range up to the limits is then free again, so it does not flicker between held and let go.
 */
export class FootLock {
  /** Shift of the foot from its animated pose */
  public readonly shift: FootShift = { x: 0, z: 0, yaw: 0 };
  /** Height of the foot over the ground */
  public lift = 0;

  private state: FootLockState = "free";
  /** Share of the way back to the animated pose done */
  private progress = 0;

  private readonly heldPosition = new Vector3();
  private readonly heldRotation = new Quaternion();
  private readonly turn = new Quaternion();

  /** Shift that would put a held foot exactly on its spot */
  private readonly deviation: FootShift = { x: 0, z: 0, yaw: 0 };
  /** Shift the way back started with */
  private readonly start: FootShift = { x: 0, z: 0, yaw: 0 };

  public get isStepping(): boolean {
    return this.state === "stepping";
  }

  /** Puts the foot in its animated pose at once. */
  public reset(): void {
    this.state = "free";
    scaleShift(this.shift, 0, this.shift);
    this.lift = 0;
  }

  /**
   * Shifts a held foot from its animated pose, given in world space, back to its spot by `weight`,
   * 0 to 1. At 0 lets it go level, since the animation then lifts it by itself.
   */
  public hold(position: Vector3, rotation: Quaternion, weight: number): void {
    if (this.state !== "held") {
      return;
    }
    if (weight <= 0) {
      this.leave("returning");
    } else {
      this.deviation.x = this.heldPosition.x - position.x;
      this.deviation.z = this.heldPosition.z - position.z;
      this.deviation.yaw = this.measureYaw(rotation);
      scaleShift(this.deviation, weight, this.shift);
    }
  }

  /**
   * How far the animated pose has gone from the spot of a held foot, in shares of the limits: the
   * larger of distance and angle. 0 for a foot that is not held.
   */
  public measureStrain({ maxLockDistance, maxLockAngle }: Readonly<FootLockSettings>): number {
    if (this.state !== "held") {
      return 0;
    }
    const { x, z, yaw } = this.deviation;
    return Math.max(
      shareOf(Math.hypot(x, z), maxLockDistance),
      shareOf(Math.abs(yaw), maxLockAngle),
    );
  }

  /** Has a held foot step back to its animated pose. */
  public step(): void {
    this.leave("stepping");
  }

  /** Moves a foot that was let go on, and locks one in its animated pose when `weight` is above 0. */
  public advance(
    position: Vector3,
    rotation: Quaternion,
    weight: number,
    { stepDuration, stepHeight }: Readonly<FootLockSettings>,
    deltaTime: number,
  ): void {
    if (this.state === "stepping" || this.state === "returning") {
      this.progress = stepDuration > 0 ? this.progress + deltaTime / stepDuration : 1;
      if (this.progress < 1) {
        const left = 1 - MathUtils.smoothstep(this.progress, 0, 1);
        scaleShift(this.start, left, this.shift);
        this.lift = this.isStepping ? stepHeight * Math.sin(Math.PI * this.progress) : 0;
      } else {
        this.reset();
      }
    }

    if (this.state === "free" && weight > 0) {
      this.state = "held";
      this.heldPosition.copy(position);
      this.heldRotation.copy(rotation);
    }
  }

  private leave(state: "stepping" | "returning"): void {
    this.state = state;
    this.progress = 0;
    scaleShift(this.shift, 1, this.start);
  }

  /**
   * Turn about the vertical from the animated to the held rotation. It is the twist of
   * `q = held * inverse(animated)` about Y, `2 atan2(q.y, q.w)`, which leaves out the roll of the foot
   * from heel to toe.
   */
  private measureYaw(rotation: Quaternion): number {
    const { y, w } = this.turn.copy(rotation).invert().premultiply(this.heldRotation);
    return w < 0 ? 2 * Math.atan2(-y, -w) : 2 * Math.atan2(y, w);
  }
}

function scaleShift(source: Readonly<FootShift>, factor: number, target: FootShift): void {
  target.x = source.x * factor;
  target.z = source.z * factor;
  target.yaw = source.yaw * factor;
}

/** `value / limit`, with 0 of any limit, a limit of 0 included, being 0. */
function shareOf(value: number, limit: number): number {
  return value > 0 ? value / limit : 0;
}
