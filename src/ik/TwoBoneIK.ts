import type { Object3D } from "three";
import { MathUtils, Quaternion, Vector3 } from "three";

import { ChainBend } from "./ChainBend.js";
import {
  EPSILON,
  limitSoftly,
  pickPerpendicular,
  readWorldRotation,
  rejectAxis,
  rotationBetweenFrames,
  setWorldRotation,
  toChildAxes,
  updateWorldMatrices,
} from "./ikMath.js";

/** What a limb reaches for, in world space. The solver does not change or keep the vectors. */
export interface TwoBoneIKGoal {
  /** Where the `end` bone goes. */
  position: Vector3;
  /** Point the middle joint bends toward. Without it the joint bends the way it does in the pose. */
  pole?: Vector3;
  /** Rotation of the `end` bone. Without it the bone turns along with `middle`. */
  rotation?: Quaternion;
}

/**
 * Analytical two-bone IK solver operating in world space.
 *
 * Chain: root → middle → end. Writes local quaternions of `root` and `middle`, and of `end` when
 * the goal has a rotation. The bones keep their roll relative to the bend of the chain, so the
 * middle joint stays a hinge about the axis the animation bends it about.
 *
 * Call `solve()` after AnimationMixer update each frame.
 *
 * Bones with `matrixAutoUpdate` off need their local matrices up to date before `solve()`. The
 * solver updates those of the bones it turns, so several solvers can follow one another. After the
 * last one, call `updateMatrixWorld(true)` on the armature before reading world transforms.
 */
export class TwoBoneIK {
  /**
   * Blend weight. 0 = solver has no effect, 1 = full effect. Clamped to 0-1 internally.
   *
   * In between, the local rotations of `root` and `middle` are slerped from their pose before
   * `solve()` to the solved one.
   */
  public weight = 1;

  /**
   * How far `end` turns to the rotation of the goal, multiplied by `weight`. Clamped to 0-1.
   * At 0 `end` keeps the world rotation it had before `solve()`.
   */
  public rotationWeight = 1;

  /** Share of its full length the chain stretches to at most. Below 1 the middle joint stays bent. */
  public maxExtension = 1;

  /**
   * Share of the full length over which the chain eases into `maxExtension` instead of stopping at
   * it, which hides the snap of a straightening limb. Within it `end` falls short of the target.
   */
  public extensionSoftness = 0;

  private readonly bend = new ChainBend();

  private readonly rootPosition = new Vector3();
  private readonly middlePosition = new Vector3();
  private readonly endPosition = new Vector3();

  private readonly rootRotation = new Quaternion();
  private readonly rootParentRotation = new Quaternion();
  private readonly middleRotation = new Quaternion();
  private readonly middleParentRotation = new Quaternion();
  private readonly endRotation = new Quaternion();

  private upperLength = 0;
  private lowerLength = 0;

  /** Directions of the bones and of the chain from `root` to `end` in the given pose */
  private readonly upperDirection = new Vector3();
  private readonly lowerDirection = new Vector3();
  private readonly chainDirection = new Vector3();

  /** The same in the solved pose, with the direction across the chain the middle joint is put in */
  private readonly solvedUpperDirection = new Vector3();
  private readonly solvedLowerDirection = new Vector3();
  private readonly solvedChainDirection = new Vector3();
  private readonly solvedBendDirection = new Vector3();
  private readonly solvedNormal = new Vector3();

  private readonly normal = new Vector3();
  private readonly rootTurn = new Quaternion();
  private readonly middleTurn = new Quaternion();
  private readonly localRotation = new Quaternion();
  private readonly blendedRotation = new Quaternion();

  constructor(
    /** First bone in the chain (e.g. upper leg, upper arm). */
    public readonly root: Object3D,
    /** Second bone in the chain (e.g. lower leg, forearm). */
    public readonly middle: Object3D,
    /** Terminal bone (e.g. foot, hand). */
    public readonly end: Object3D,
  ) {}

  /**
   * Longest distance, as a share of the full length, at which `end` gets exactly to its target.
   *
   * @internal
   */
  public get exactExtension(): number {
    return Math.max(0, this.maxExtension - Math.max(0, this.extensionSoftness));
  }

  /**
   * Tells which way, in world space, the middle joint bends from the current pose. Needed for a
   * chain that is straight in its first pose: otherwise it bends in an arbitrary direction, or
   * toward the pole with an arbitrary roll. A clear bend in a later pose replaces it.
   */
  public setBendDirection(direction: Vector3): void {
    updateWorldMatrices(this.end);
    this.readPose();
    this.bend.assume(direction, this.chainDirection, this.rootRotation, this.middleRotation);
  }

  /** No-op when `weight` is 0. */
  public solve(goal: Readonly<TwoBoneIKGoal>): void {
    if (this.weight < EPSILON) {
      return;
    }
    updateWorldMatrices(this.end);
    if (goal.rotation !== undefined) {
      readWorldRotation(this.end, this.endRotation);
    }
    this.solveFrom(goal, this.endRotation);
  }

  /**
   * Solves with the world matrices of the chain up to date and `endRest` as the world rotation
   * `end` is blended from to the one of the goal.
   *
   * @internal
   */
  public solveFrom(goal: Readonly<TwoBoneIKGoal>, endRest: Quaternion): void {
    const weight = MathUtils.clamp(this.weight, 0, 1);

    this.readPose();
    if (Math.min(this.upperLength, this.lowerLength) > 0) {
      this.bend.observe(
        this.upperDirection,
        this.lowerDirection,
        this.rootRotation,
        this.middleRotation,
      );
      this.findSolvedDirections(goal);
      this.turnBones(weight);
    }

    if (goal.rotation !== undefined) {
      const rotationWeight = weight * MathUtils.clamp(this.rotationWeight, 0, 1);
      this.blendedRotation.slerpQuaternions(endRest, goal.rotation, rotationWeight);
      updateWorldMatrices(this.end.parent, this.root.parent);
      setWorldRotation(this.end, this.blendedRotation);
    }
  }

  /** Length of the chain with the middle joint straight, from its world matrices. @internal */
  public measureLength(): number {
    this.readPositions();
    return this.upperLength + this.lowerLength;
  }

  private readPositions(): void {
    this.rootPosition.setFromMatrixPosition(this.root.matrixWorld);
    this.middlePosition.setFromMatrixPosition(this.middle.matrixWorld);
    this.endPosition.setFromMatrixPosition(this.end.matrixWorld);
    this.upperLength = this.rootPosition.distanceTo(this.middlePosition);
    this.lowerLength = this.middlePosition.distanceTo(this.endPosition);
  }

  private readPose(): void {
    this.readPositions();
    readWorldRotation(this.root, this.rootRotation);
    readWorldRotation(this.root.parent, this.rootParentRotation);
    readWorldRotation(this.middle, this.middleRotation);
    if (this.middle.parent === this.root) {
      this.middleParentRotation.copy(this.rootRotation);
    } else {
      readWorldRotation(this.middle.parent, this.middleParentRotation);
    }

    this.upperDirection.subVectors(this.middlePosition, this.rootPosition).normalize();
    this.lowerDirection.subVectors(this.endPosition, this.middlePosition).normalize();

    this.chainDirection.subVectors(this.endPosition, this.rootPosition);
    if (this.chainDirection.length() < EPSILON * (this.upperLength + this.lowerLength)) {
      this.chainDirection.copy(this.upperDirection);
    }
    this.chainDirection.normalize();
  }

  /**
   * Places the triangle of the bones. With the bones `u` and `l` long and `end` at the distance `d`,
   * the law of cosines gives the angle at `root`: `cos = (u^2 + d^2 - l^2) / (2 u d)`.
   */
  private findSolvedDirections({ position, pole }: Readonly<TwoBoneIKGoal>): void {
    const upper = this.upperLength;
    const lower = this.lowerLength;
    const length = upper + lower;
    const chain = this.solvedChainDirection.subVectors(position, this.rootPosition);

    const wantedDistance = chain.length();
    if (wantedDistance < EPSILON * length) {
      chain.copy(this.chainDirection);
    } else {
      chain.divideScalar(wantedDistance);
    }
    const distance = MathUtils.clamp(
      limitSoftly(wantedDistance, length * this.maxExtension, length * this.extensionSoftness),
      Math.max(Math.abs(upper - lower), EPSILON * length),
      length,
    );

    const bend = this.findBendDirection(pole);
    this.solvedNormal.crossVectors(bend, chain);

    const cosine = MathUtils.clamp(
      (upper * upper + distance * distance - lower * lower) / (2 * upper * distance),
      -1,
      1,
    );
    this.solvedUpperDirection
      .copy(chain)
      .multiplyScalar(cosine)
      .addScaledVector(bend, Math.sqrt(1 - cosine * cosine));
    this.solvedLowerDirection
      .copy(chain)
      .multiplyScalar(distance)
      .addScaledVector(this.solvedUpperDirection, -upper)
      .normalize();
  }

  /**
   * Finds the unit vector across the solved chain toward the pole. Without a pole, or with one on
   * the line of the chain, takes the bend of the pose, swung along with the chain.
   */
  private findBendDirection(pole: Vector3 | undefined): Vector3 {
    const chain = this.solvedChainDirection;
    const direction = this.solvedBendDirection;

    if (pole !== undefined) {
      direction.subVectors(pole, this.rootPosition).normalize();
      if (rejectAxis(direction, chain).length() > EPSILON) {
        return direction.normalize();
      }
    }

    if (this.bend.isKnown) {
      this.bend.rootNormalAt(this.rootRotation, this.normal);
      this.rootTurn.setFromUnitVectors(this.chainDirection, chain);
      direction.crossVectors(chain, this.normal.applyQuaternion(this.rootTurn));
      if (direction.length() > EPSILON) {
        return direction.normalize();
      }
    }

    return pickPerpendicular(chain, direction);
  }

  /** Turns both bones from the given to the solved pose, their directions together with the normal of the bend. */
  private turnBones(weight: number): void {
    rotationBetweenFrames(
      this.upperDirection,
      this.bend.rootNormalAt(this.rootRotation, this.normal),
      this.solvedUpperDirection,
      this.solvedNormal,
      this.rootTurn,
    );
    if (this.bend.isKnown) {
      rotationBetweenFrames(
        this.lowerDirection,
        this.bend.middleNormalAt(this.middleRotation, this.normal),
        this.solvedLowerDirection,
        this.solvedNormal,
        this.middleTurn,
      );
    } else {
      this.lowerDirection.applyQuaternion(this.rootTurn);
      this.middleTurn
        .setFromUnitVectors(this.lowerDirection, this.solvedLowerDirection)
        .multiply(this.rootTurn);
    }

    this.turnBone(this.root, this.rootParentRotation, this.rootTurn, this.rootRotation, weight);
    this.middleParentRotation.premultiply(this.rootTurn);
    this.turnBone(
      this.middle,
      this.middleParentRotation,
      this.middleTurn,
      this.middleRotation,
      weight,
    );
  }

  /** Slerps `bone` to the world rotation `turn * rotation` under a parent turned by `parent`. */
  private turnBone(
    bone: Object3D,
    parent: Quaternion,
    turn: Quaternion,
    rotation: Quaternion,
    weight: number,
  ): void {
    this.localRotation.copy(parent).invert().multiply(turn).multiply(rotation);
    bone.quaternion.slerp(toChildAxes(this.localRotation, bone.parent), weight);
    bone.updateMatrix();
  }
}
