import { Bone, Euler, Group, Object3D, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { AimChainIK } from "../../src/index.js";
import {
  createRandom,
  expectVector,
  freezeMatrices,
  worldAxis,
  worldPosition,
} from "../helpers/world.js";

/** Spine of three bones with a gun on the last one, away from the line of the bones. */
function createSpine(yaw = 0, frozen = false) {
  const parent = new Group();
  parent.position.set(0.5, -0.3, 0.8);
  parent.rotation.y = yaw;
  const bones = [new Bone(), new Bone(), new Bone()];
  parent.add(bones[0]);
  bones[0].add(bones[1]);
  bones[1].add(bones[2]);
  bones[1].position.y = 0.2;
  bones[2].position.y = 0.2;
  bones[1].rotation.x = 0.2;
  bones[2].rotation.y = 0.3;
  const gun = new Object3D();
  gun.position.set(0.2, 0.3, 0.6);
  bones[2].add(gun);
  parent.updateMatrixWorld(true);
  if (frozen) {
    freezeMatrices(parent);
  }
  const aim = (): Vector3 => worldAxis(gun, 0, 0, 1);
  return { bones, gun, aim, ik: new AimChainIK(bones) };
}

describe("AimChainIK.solve", () => {
  it.each([false, true])("aligns the directions, matrices frozen: %s", (frozen) => {
    const random = createRandom();
    for (let i = 0; i < 100; i++) {
      const { aim, ik } = createSpine(random(-3, 3), frozen);
      const wanted = new Vector3(random(-1, 1), random(-1, 1), random(-1, 1)).normalize();
      ik.solve(aim(), wanted);
      expectVector(aim(), wanted, 1e-3);
    }
  });

  it("aligns the directions in a mirrored skeleton", () => {
    const { bones, aim, ik } = createSpine(1);
    bones[0].parent!.scale.x = -1;
    const wanted = new Vector3(0.6, 0.48, 0.64);
    ik.solve(aim(), wanted);
    expectVector(aim(), wanted);
  });

  it("works again after a solve at scale 0", () => {
    const { bones, aim, ik } = createSpine();
    const wanted = new Vector3(0.6, 0.48, 0.64);
    bones[0].parent!.scale.setScalar(0);
    ik.solve(new Vector3(0, 0, 1), wanted);
    bones[0].parent!.scale.setScalar(1);
    ik.solve(aim(), wanted);
    expectVector(aim(), wanted);
  });

  it("shares the turn by the curve", () => {
    const { bones, ik } = createSpine();
    const before = bones.map((bone) => bone.quaternion.clone());
    ik.curve = [1, 2, 5];
    ik.solve(new Vector3(0, 0, 1), new Vector3(0.8, 0, 0.6));
    const total = Math.acos(0.6);
    bones.forEach((bone, index) => {
      expect(bone.quaternion.angleTo(before[index])).toBeCloseTo((total * ik.curve[index]) / 8);
    });
  });

  it("shares the turn evenly for a curve of zeros", () => {
    const { aim, ik } = createSpine();
    ik.curve = [0, 0, 0];
    ik.solve(aim(), new Vector3(1, 0, 0));
    expectVector(aim(), new Vector3(1, 0, 0), 1e-3);
  });

  it("takes over a move of the parent made since the last scene update", () => {
    const { bones, aim, ik } = createSpine();
    const before = aim();
    bones[0].parent!.rotation.y = 1;
    const wanted = new Vector3(1, 0, 0);
    ik.solve(before.applyAxisAngle(new Vector3(0, 1, 0), 1), wanted);
    expectVector(aim(), wanted, 1e-3);
  });

  it("ignores a direction of no length", () => {
    const { aim, ik } = createSpine();
    const before = aim();
    ik.solve(before, new Vector3());
    ik.solve(new Vector3(), before);
    expectVector(aim(), before, 1e-9);
  });

  it("turns to the opposite direction", () => {
    const bone = new Bone();
    new AimChainIK([bone]).solve(new Vector3(0, 0, 1), new Vector3(0, 0, -1));
    expectVector(worldAxis(bone, 0, 0, 1), new Vector3(0, 0, -1), 1e-3);
  });

  it("turns by at most maxAngle and in full before its soft range", () => {
    const random = createRandom();
    for (let i = 0; i < 100; i++) {
      const { aim, ik } = createSpine();
      ik.maxAngle = 0.5;
      ik.angleSoftness = 0.2;
      const before = aim();
      const wanted = before.clone().applyEuler(new Euler(random(-1, 1), random(-1, 1), 0));
      const needed = before.angleTo(wanted);
      ik.solve(before, wanted);
      const turned = before.angleTo(aim());
      expect(turned).toBeLessThan(Math.min(0.5, needed) + 1e-4);
      if (needed < 0.3) {
        expect(turned).toBeCloseTo(needed, 3);
      }
    }
  });

  it("turns half way at weight 0.5 and not at all at 0", () => {
    const half = createSpine();
    const before = half.aim();
    half.ik.weight = 0.5;
    half.ik.solve(before, new Vector3(1, 0, 0));
    expect(before.angleTo(half.aim())).toBeCloseTo(before.angleTo(new Vector3(1, 0, 0)) / 2, 3);

    const off = createSpine();
    off.ik.weight = 0;
    off.ik.solve(before, new Vector3(1, 0, 0));
    expectVector(off.aim(), before, 1e-9);
  });

  it("rejects an empty chain and a curve of the wrong length", () => {
    expect(() => new AimChainIK([])).toThrow();
    const { ik } = createSpine();
    ik.curve = [1, 1];
    expect(() => ik.solve(new Vector3(0, 0, 1), new Vector3(1, 0, 0))).toThrow();
  });
});

describe("AimChainIK.solveToPoint", () => {
  it.each([0.9, 50])("passes the ray through a point %d away, call after call", (distance) => {
    const random = createRandom();
    const { bones, gun, aim, ik } = createSpine(1);
    const pose = bones.map((bone) => bone.quaternion.clone());
    for (let i = 0; i < 50; i++) {
      bones.forEach((bone, index) => bone.quaternion.copy(pose[index]));
      const target = aim()
        .applyEuler(new Euler(random(-0.9, 0.9), random(-0.9, 0.9), 0))
        .multiplyScalar(distance)
        .add(worldPosition(bones[2]));
      ik.curve = [1, 2, 3];
      ik.solveToPoint(worldPosition(gun), aim(), target);
      expect(aim().angleTo(target.sub(worldPosition(gun)))).toBeLessThan(1e-3);
    }
  });

  it("takes over a move of the parent made since the last scene update", () => {
    const { bones, gun, aim, ik } = createSpine();
    const target = worldPosition(gun).add(new Vector3(1, 0.5, 2));
    const origin = worldPosition(gun);
    const direction = aim();
    bones[0].parent!.position.x += 3;
    ik.solveToPoint(origin.setX(origin.x + 3), direction, target);
    expect(aim().angleTo(target.sub(worldPosition(gun)))).toBeLessThan(1e-3);
  });

  it("only turns the start of the ray toward a target closer than it", () => {
    const bone = new Bone();
    const muzzle = new Object3D();
    muzzle.position.z = 1;
    bone.add(muzzle);
    new AimChainIK([bone]).solveToPoint(
      new Vector3(0, 0, 1),
      new Vector3(1, 0, 0),
      new Vector3(0, 0.3, 0.3),
    );
    expectVector(worldPosition(muzzle), new Vector3(0, Math.SQRT1_2, Math.SQRT1_2), 1e-3);
  });
});
