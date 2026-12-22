import type { Object3D } from "three";
import { Bone, Group, Vector3 } from "three";

import type { FootGround, LegBones } from "../../src/index.js";
import { FootGroundingIK, PoseSnapshot } from "../../src/index.js";
import { freezeMatrices, worldAxis, worldPosition } from "./world.js";

/** World height of the floor the character stands on */
export const FLOOR = 1;

export interface FootState {
  position: Vector3;
  yaw: number;
}

function createLeg(hips: Object3D, x: number): Required<LegBones> {
  const upperLeg = new Bone();
  const lowerLeg = new Bone();
  const foot = new Bone();
  const toe = new Bone();
  upperLeg.position.set(x, 0, 0);
  lowerLeg.position.y = -45;
  foot.position.y = -45;
  toe.position.set(0, -5, 12);
  hips.add(upperLeg);
  upperLeg.add(lowerLeg);
  lowerLeg.add(foot);
  foot.add(toe);
  return { upperLeg, lowerLeg, foot, toe };
}

/**
 * Character with straight legs whose toes touch the floor at `FLOOR`. Its bones are in centimeters,
 * as in a Mixamo rig. The left leg is on the negative side of x, and its toe points along z.
 */
export class Character {
  public readonly root = new Group();
  public readonly hips = new Bone();
  public readonly left: Required<LegBones>;
  public readonly right: Required<LegBones>;
  public readonly grounding: FootGroundingIK;

  private readonly bones: Object3D[] = [];
  private readonly pose: PoseSnapshot;

  constructor(ground: FootGround, frozen = false) {
    this.root.position.set(2, FLOOR, 3);
    this.root.scale.setScalar(0.01);
    this.hips.position.y = 95;
    this.root.add(this.hips);
    this.left = createLeg(this.hips, -10);
    this.right = createLeg(this.hips, 10);
    this.root.updateMatrixWorld(true);
    if (frozen) {
      freezeMatrices(this.root);
    }
    this.hips.traverse((bone) => this.bones.push(bone));
    this.pose = new PoseSnapshot(this.bones);
    this.grounding = new FootGroundingIK(this.hips, [this.left, this.right], ground);
  }

  public get feet(): FootState[] {
    return [this.left, this.right].map(({ foot, toe }) => {
      const forward = worldAxis(foot, 0, 0, 1);
      return { position: worldPosition(toe), yaw: Math.atan2(forward.x, forward.z) };
    });
  }

  public lockFeet(weight = 1): void {
    for (const leg of this.grounding.legs) {
      leg.lockWeight = weight;
    }
  }

  /** Takes over the current pose as the one of the animation. */
  public capturePose(): void {
    this.pose.capture();
  }

  /** Solves frames of a clip that holds one pose, with the body at `yaw`. */
  public run(frames = 1, yaw = this.root.rotation.y): void {
    this.root.rotation.y = yaw;
    this.root.updateMatrix();
    for (let i = 0; i < frames; i++) {
      this.pose.restore();
      for (const bone of this.bones) {
        bone.updateMatrix();
      }
      this.grounding.solve(FLOOR, 1 / 60);
    }
  }
}
