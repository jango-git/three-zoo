import {
  AnimationClip,
  AnimationMixer,
  Bone,
  Group,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";

import { AimChainIK, BoneTransform, PoseSnapshot } from "../../src/index.js";
import { expectRotation, freezeMatrices, worldRotation } from "../helpers/world.js";

const TURN = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 0.7);

function createBone(frozen: boolean) {
  const parent = new Group();
  const bone = new Bone();
  parent.rotation.set(0.4, -0.6, 0.2);
  bone.rotation.set(0.1, 0.5, 0.3);
  parent.add(bone);
  if (frozen) {
    freezeMatrices(parent);
  }
  return bone;
}

describe.each([false, true])("BoneTransform, matrices frozen: %s", (frozen) => {
  it("sets the world rotation", () => {
    const bone = createBone(frozen);
    BoneTransform.setWorldQuaternion(bone, TURN);
    expectRotation(worldRotation(bone), TURN);
  });

  it("turns on top of the pose", () => {
    const bone = createBone(frozen);
    const expected = TURN.clone().multiply(worldRotation(bone));
    BoneTransform.rotateWorld(bone, TURN);
    expectRotation(worldRotation(bone), expected);
  });
});

describe("BoneTransform", () => {
  it("works for an object without a parent", () => {
    const bone = new Bone();
    BoneTransform.setWorldQuaternion(bone, TURN);
    expectRotation(bone.quaternion, TURN);
  });

  it("sets and turns the world rotation under a mirrored parent", () => {
    const bone = createBone(false);
    bone.parent!.scale.y = -1;
    BoneTransform.setWorldQuaternion(bone, TURN);
    expectRotation(worldRotation(bone), TURN);
    BoneTransform.rotateWorld(bone, TURN);
    expectRotation(worldRotation(bone), TURN.clone().multiply(TURN));
  });

  it("takes over a move of the parent made since the last scene update", () => {
    const bone = createBone(false);
    worldRotation(bone);
    bone.parent!.rotation.x = 1.5;
    const expected = new Quaternion()
      .setFromEuler(bone.parent!.rotation)
      .multiply(bone.quaternion)
      .premultiply(TURN);
    BoneTransform.rotateWorld(bone, TURN);
    expectRotation(worldRotation(bone), expected);
  });
});

describe("PoseSnapshot", () => {
  it("restores the position and rotation it captured", () => {
    const bone = new Bone();
    const pose = new PoseSnapshot([bone]);
    bone.position.set(1, 2, 3);
    bone.quaternion.copy(TURN);
    pose.capture();
    bone.position.set(0, 0, 0);
    bone.quaternion.identity();
    pose.restore();
    expect(bone.position.toArray()).toEqual([1, 2, 3]);
    expectRotation(bone.quaternion, TURN);
  });

  it("keeps solvers from adding up on a clip that holds its pose", () => {
    const bone = new Bone();
    const pose = new PoseSnapshot([bone]);
    const mixer = new AnimationMixer(bone);
    const track = new QuaternionKeyframeTrack(".quaternion", [0, 1], [0, 0, 0, 1, 0, 0, 0, 1]);
    mixer.clipAction(new AnimationClip("hold", 1, [track])).play();
    const ik = new AimChainIK([bone]);
    for (let frame = 0; frame < 20; frame++) {
      pose.restore();
      mixer.update(0.01);
      pose.capture();
      ik.solve(new Vector3(0, 0, 1), new Vector3(0.3, 0, 1));
    }
    expect(bone.quaternion.angleTo(new Quaternion())).toBeCloseTo(Math.atan(0.3), 3);
  });
});
