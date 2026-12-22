import { Bone, Group, MathUtils, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { ShoulderArmIK } from "../../src/index.js";
import { expectRotation, expectVector, worldPosition, worldRotation } from "../helpers/world.js";

const ARM_LENGTH = 0.6;
const SHOULDER = new Vector3(0.15, 0, 0);

function createArm() {
  const chest = new Group();
  const clavicle = new Bone();
  const upperArm = new Bone();
  const forearm = new Bone();
  const hand = new Bone();
  chest.add(clavicle);
  clavicle.add(upperArm);
  upperArm.add(forearm);
  forearm.add(hand);
  upperArm.position.copy(SHOULDER);
  forearm.position.x = ARM_LENGTH / 2;
  hand.position.x = ARM_LENGTH / 2;
  forearm.rotation.y = -0.5;
  chest.updateMatrixWorld(true);
  const ik = new ShoulderArmIK(clavicle, upperArm, forearm, hand);
  const clavicleAngle = (): number => clavicle.quaternion.angleTo(new Quaternion());
  return { chest, hand, ik, clavicleAngle };
}

describe("ShoulderArmIK", () => {
  it("leaves the clavicle alone for a target within reach, wherever the body is", () => {
    const { chest, hand, ik, clavicleAngle } = createArm();
    chest.position.set(4, 5, 6);
    const position = new Vector3(4.2, 5.1, 6.4);
    ik.solve({ position });
    expect(clavicleAngle()).toBeLessThan(1e-6);
    expectVector(worldPosition(hand), position, 2e-3);
  });

  it("leaves the clavicle alone for a target straight past the shoulder", () => {
    const { hand, ik, clavicleAngle } = createArm();
    ik.solve({ position: new Vector3(3, 0, 0) });
    expect(clavicleAngle()).toBe(0);
    expectVector(worldPosition(hand), new Vector3(SHOULDER.x + ARM_LENGTH, 0, 0), 2e-3);
  });

  it("reaches a target the arm alone does not, wherever the body is", () => {
    const position = new Vector3(4.15, 5, 6.62);
    const alone = createArm();
    alone.chest.position.set(4, 5, 6);
    alone.ik.arm.solve({ position });
    expect(worldPosition(alone.hand).distanceTo(position)).toBeGreaterThan(0.01);

    const helped = createArm();
    helped.chest.position.set(4, 5, 6);
    helped.ik.solve({ position });
    expectVector(worldPosition(helped.hand), position, 2e-3);
  });

  it("reaches the same target in a mirrored skeleton", () => {
    const { chest, hand, ik } = createArm();
    chest.scale.x = -1;
    const position = new Vector3(-0.15, 0, 0.62);
    ik.solve({ position });
    expectVector(worldPosition(hand), position, 2e-3);
  });

  it("starts to help at reachExtension", () => {
    const angleAt = (share: number): number => {
      const { ik, clavicleAngle } = createArm();
      ik.solve({ position: SHOULDER.clone().add(new Vector3(0, 0, ARM_LENGTH * share)) });
      return clavicleAngle();
    };
    expect(angleAt(0.94)).toBeLessThan(1e-6);
    expect(angleAt(0.97)).toBeGreaterThan(0.01);
  });

  it.each([
    { maxExtension: 0.85, extensionSoftness: 0 },
    { maxExtension: 1, extensionSoftness: 0.15 },
  ])(
    "brings the shoulder closer for an arm limited by $maxExtension, $extensionSoftness",
    (limits) => {
      const { hand, ik } = createArm();
      Object.assign(ik.arm, limits);
      const position = SHOULDER.clone().add(new Vector3(0, 0, ARM_LENGTH * 0.9));
      ik.solve({ position });
      expectVector(worldPosition(hand), position, 2e-3);
    },
  );

  it("turns the clavicle within its limit and without jumps", () => {
    let last = 0;
    for (let distance = 0.3; distance < 1; distance += 0.005) {
      const { ik, clavicleAngle } = createArm();
      ik.solve({ position: new Vector3(0.1, 0.1, 1).normalize().multiplyScalar(distance) });
      expect(clavicleAngle()).toBeLessThan(MathUtils.degToRad(30) + 1e-4);
      expect(Math.abs(clavicleAngle() - last)).toBeLessThan(0.12);
      last = clavicleAngle();
    }
    expect(last).toBeGreaterThan(0.4);
  });

  it("turns the hand to the goal, or keeps its rotation at rotationWeight 0", () => {
    const position = new Vector3(0.15, 0, 0.62);
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1);
    const turned = createArm();
    turned.ik.solve({ position, rotation });
    expectRotation(worldRotation(turned.hand), rotation);

    const kept = createArm();
    const before = worldRotation(kept.hand);
    kept.ik.arm.rotationWeight = 0;
    kept.ik.solve({ position, rotation });
    expectRotation(worldRotation(kept.hand), before);
  });

  it("turns the clavicle half of the way at weight 0.5", () => {
    const angleAt = (weight: number): number => {
      const { ik, clavicleAngle } = createArm();
      ik.weight = weight;
      ik.solve({ position: new Vector3(0.15, 0, 0.62) });
      return clavicleAngle();
    };
    expect(angleAt(0.5)).toBeCloseTo(angleAt(1) / 2);
  });

  it("has no effect at weight 0", () => {
    const { hand, ik, clavicleAngle } = createArm();
    const before = worldPosition(hand);
    ik.weight = 0;
    ik.solve({ position: new Vector3(0.15, 0, 0.62) });
    expect(clavicleAngle()).toBe(0);
    expectVector(worldPosition(hand), before, 1e-9);
  });
});
