import { Bone, Euler, Group, Quaternion, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { TwoBoneIK } from "../../src/index.js";
import {
  createRandom,
  expectRotation,
  expectVector,
  freezeMatrices,
  worldAxis,
  worldPosition,
  worldRotation,
} from "../helpers/world.js";

const UPPER = 1;
const LOWER = 0.8;
const LENGTH = UPPER + LOWER;

/** Limb under a moved and turned parent, with the hinge of its middle joint along local x. */
function createLimb({ frozen = false, scale = 1, bend = 0.9 } = {}) {
  const parent = new Group();
  parent.position.set(1, 2, 3);
  parent.rotation.set(0.3, 0.5, -0.2);
  parent.scale.setScalar(scale);
  const root = new Bone();
  const middle = new Bone();
  const end = new Bone();
  middle.position.y = UPPER;
  end.position.y = LOWER;
  root.rotation.set(0.3, 0.2, 0);
  middle.rotation.x = bend;
  parent.add(root);
  root.add(middle);
  middle.add(end);
  parent.updateMatrixWorld(true);
  if (frozen) {
    freezeMatrices(parent);
  }
  return { parent, root, middle, end, ik: new TwoBoneIK(root, middle, end) };
}

type Limb = ReturnType<typeof createLimb>;

function bendNormal({ root, middle, end }: Limb): Vector3 {
  const upper = worldPosition(middle).sub(worldPosition(root));
  const lower = worldPosition(end).sub(worldPosition(middle));
  return upper.cross(lower).normalize();
}

/** Unit direction across the line from the root to the end in which `point` lies. */
function sideOf({ root, end }: Limb, point: Vector3): Vector3 {
  const origin = worldPosition(root);
  const axis = worldPosition(end).sub(origin).normalize();
  return point.clone().sub(origin).projectOnPlane(axis).normalize();
}

describe.each([
  { name: "automatic matrices", frozen: false },
  { name: "matrixAutoUpdate off", frozen: true },
])("TwoBoneIK with $name", ({ frozen }) => {
  it("reaches targets and keeps the hinge", () => {
    const random = createRandom();
    for (let i = 0; i < 200; i++) {
      const limb = createLimb({ frozen, bend: random(0.1, 2) });
      const position = new Vector3(random(-1, 1), random(-1, 1), random(-1, 1))
        .normalize()
        .multiplyScalar(random(0.4, 1.7))
        .add(worldPosition(limb.root));
      const given = position.clone();
      limb.ik.solve({ position });

      expect(position.equals(given)).toBe(true);
      expectVector(worldPosition(limb.end), position, 2e-3);
      expect(worldAxis(limb.root, 1, 0, 0).dot(bendNormal(limb))).toBeCloseTo(1, 3);
      expect(worldAxis(limb.middle, 1, 0, 0).dot(bendNormal(limb))).toBeCloseTo(1, 3);
    }
  });

  it("leaves matrices a plain scene update draws correctly", () => {
    const limb = createLimb({ frozen });
    const position = worldPosition(limb.root).add(new Vector3(0.5, 0.6, 0.7));
    limb.ik.solve({ position });
    limb.parent.updateMatrixWorld();
    expectVector(new Vector3().setFromMatrixPosition(limb.end.matrixWorld), position, 2e-3);
  });
});

describe("TwoBoneIK", () => {
  it("reaches the position and rotation in a mirrored skeleton", () => {
    const limb = createLimb();
    limb.parent.scale.x = -1;
    const position = worldPosition(limb.root).add(new Vector3(0.5, 0.6, 0.7));
    const rotation = new Quaternion().setFromEuler(new Euler(0.3, 0.8, -0.4));
    limb.ik.solve({ position, rotation });
    expectVector(worldPosition(limb.end), position);
    expectRotation(worldRotation(limb.end), rotation);
  });

  it("works again after a solve at scale 0", () => {
    const limb = createLimb({ scale: 0 });
    limb.ik.rotationWeight = 0.5;
    const rotation = new Quaternion();
    limb.ik.solve({ position: new Vector3(), rotation });
    limb.parent.scale.setScalar(1);
    const position = worldPosition(limb.root).add(new Vector3(0.5, 0.6, 0.7));
    limb.ik.solve({ position, rotation });
    expectVector(worldPosition(limb.end), position);
    expect(worldRotation(limb.end).length()).toBeCloseTo(1);
  });

  it("does not change a pose that is already at the target", () => {
    const limb = createLimb();
    const root = limb.root.quaternion.clone();
    const middle = limb.middle.quaternion.clone();
    limb.ik.solve({ position: worldPosition(limb.end) });
    expectRotation(limb.root.quaternion, root);
    expectRotation(limb.middle.quaternion, middle);
  });

  it("carries the bend of the pose along with the chain", () => {
    const random = createRandom();
    for (let i = 0; i < 50; i++) {
      const limb = createLimb();
      const origin = worldPosition(limb.root);
      const side = sideOf(limb, worldPosition(limb.middle));
      const before = worldPosition(limb.end).sub(origin).normalize();
      const after = new Vector3(random(-1, 1), random(-1, 1), random(-1, 1)).normalize();
      limb.ik.solve({ position: origin.addScaledVector(after, 1.2) });
      side.applyQuaternion(new Quaternion().setFromUnitVectors(before, after));
      expectVector(sideOf(limb, worldPosition(limb.middle)), side, 5e-3);
    }
  });

  it("takes over a move of the parent made since the last scene update", () => {
    const limb = createLimb();
    limb.parent.position.set(-4, 5, 6);
    const position = new Vector3(-3.5, 5.6, 6.7);
    limb.ik.solve({ position });
    expectVector(worldPosition(limb.end), position, 2e-3);
  });

  it("bends the middle joint toward the pole", () => {
    const random = createRandom();
    for (let i = 0; i < 100; i++) {
      const limb = createLimb();
      const origin = worldPosition(limb.root);
      const position = origin.clone().add(new Vector3(random(-1, 1), 0.7, random(-1, 1)));
      const pole = origin.clone().add(new Vector3(random(-3, 3), random(-3, 0), 3));
      limb.ik.solve({ position, pole });
      expect(sideOf(limb, worldPosition(limb.middle)).dot(sideOf(limb, pole))).toBeCloseTo(1, 3);
    }
  });

  it("reaches the target in a skeleton of a tiny scale", () => {
    const scale = 0.001;
    const limb = createLimb({ scale });
    const position = worldPosition(limb.root).add(new Vector3(0.5, 0.6, 0.7).multiplyScalar(scale));
    limb.ik.solve({ position });
    expectVector(worldPosition(limb.end), position, 1e-3 * scale);
  });

  it.each([1, 0.95])("stretches toward a target out of reach up to maxExtension %d", (share) => {
    const limb = createLimb();
    limb.ik.maxExtension = share;
    const origin = worldPosition(limb.root);
    const direction = new Vector3(1, 0.5, 0.2).normalize();
    limb.ik.solve({ position: origin.clone().addScaledVector(direction, 5) });
    expectVector(worldPosition(limb.end), origin.addScaledVector(direction, LENGTH * share), 1e-3);
  });

  it("eases into maxExtension without a jump", () => {
    const reachAt = (distance: number): number => {
      const limb = createLimb();
      limb.ik.maxExtension = 0.95;
      limb.ik.extensionSoftness = 0.1;
      const origin = worldPosition(limb.root);
      limb.ik.solve({ position: origin.clone().add(new Vector3(0, 0, distance)) });
      return worldPosition(limb.end).distanceTo(origin);
    };
    let last = reachAt(1.2);
    expect(last).toBeCloseTo(1.2, 3);
    for (let distance = 1.21; distance < 3; distance += 0.01) {
      const reach = reachAt(distance);
      expect(reach).toBeGreaterThan(last - 1e-4);
      expect(reach).toBeLessThan(last + 0.0101);
      last = reach;
    }
    expect(last).toBeCloseTo(LENGTH * 0.95, 2);
  });

  it("turns the end bone to the rotation of the goal", () => {
    const limb = createLimb();
    const rotation = new Quaternion().setFromEuler(new Euler(0.4, -0.8, 1.1));
    limb.ik.solve({ position: worldPosition(limb.root).add(new Vector3(0.5, 0.6, 0.7)), rotation });
    expectRotation(worldRotation(limb.end), rotation);
  });

  it("keeps the world rotation of the end bone at rotationWeight 0", () => {
    const limb = createLimb();
    const before = worldRotation(limb.end);
    limb.ik.rotationWeight = 0;
    limb.ik.solve({
      position: worldPosition(limb.root).add(new Vector3(0.5, 0.6, 0.7)),
      rotation: new Quaternion(),
    });
    expectRotation(worldRotation(limb.end), before);
  });

  it("has no effect at weight 0 and a small one just above it", () => {
    const solveAt = (weight: number): Vector3 => {
      const limb = createLimb();
      limb.ik.weight = weight;
      limb.ik.solve({ position: worldPosition(limb.root).add(new Vector3(0.5, 0.6, 0.7)) });
      return worldPosition(limb.end);
    };
    const { end } = createLimb();
    expectVector(solveAt(0), worldPosition(end), 1e-9);
    expectVector(solveAt(1e-3), worldPosition(end), 5e-3);
  });

  it("goes half of the way at weight 0.5", () => {
    const position = worldPosition(createLimb().root).add(new Vector3(0.5, 0.6, 0.7));
    const solveAt = (weight: number): Quaternion[] => {
      const { root, middle, ik } = createLimb();
      ik.weight = weight;
      ik.solve({ position });
      return [root.quaternion, middle.quaternion];
    };
    const pose = solveAt(0);
    const solved = solveAt(1);
    solveAt(0.5).forEach((rotation, index) => {
      expectRotation(rotation, pose[index].clone().slerp(solved[index], 0.5));
    });
  });

  it("reaches the target from a straight pose without being told a direction", () => {
    for (const tilt of [0, 0.7, Math.PI / 2]) {
      const limb = createLimb({ bend: 0 });
      limb.parent.rotation.set(0, 0, tilt);
      limb.root.rotation.set(0, 0, 0);
      const position = worldPosition(limb.root).add(new Vector3(0, 1.3, 0));
      limb.ik.solve({ position });
      expectVector(worldPosition(limb.end), position, 2e-3);
    }
  });

  it("bends a straight chain in the direction it is told", () => {
    const limb = createLimb({ bend: 0 });
    limb.parent.rotation.set(0, 0, 0);
    limb.root.rotation.set(0, 0, 0);
    const direction = new Vector3(-1, 0, 1).normalize();
    limb.ik.setBendDirection(direction);
    limb.ik.solve({ position: worldPosition(limb.root).add(new Vector3(0, 1.3, 0)) });
    expectVector(sideOf(limb, worldPosition(limb.middle)), direction, 1e-2);
  });

  it("remembers the bend while the pose is close to straight", () => {
    const limb = createLimb();
    limb.ik.solve({ position: worldPosition(limb.end) });
    limb.middle.rotation.set(0, 0, 0.01);
    const position = worldPosition(limb.root).add(new Vector3(0, 1.3, 0));
    limb.ik.solve({ position });
    expectVector(worldPosition(limb.end), position, 2e-3);
    expect(worldAxis(limb.middle, 1, 0, 0).dot(bendNormal(limb))).toBeCloseTo(1, 3);
  });

  it("follows a clear bend of a later pose, even a smaller one", () => {
    const limb = createLimb({ bend: 1.5 });
    limb.ik.solve({ position: worldPosition(limb.end) });
    limb.middle.rotation.set(0, 0, 0.3);
    limb.ik.solve({ position: worldPosition(limb.root).add(new Vector3(0, 1.3, 0)) });
    expect(worldAxis(limb.middle, 0, 0, 1).dot(bendNormal(limb))).toBeCloseTo(1, 3);
  });

  it("folds as far as the bones allow for a target on the root", () => {
    const limb = createLimb();
    const origin = worldPosition(limb.root);
    limb.ik.solve({ position: origin });
    expect(worldPosition(limb.end).distanceTo(origin)).toBeCloseTo(UPPER - LOWER, 3);
  });

  it("leaves a chain with a bone of no length in its pose", () => {
    const limb = createLimb();
    limb.end.position.set(0, 0, 0);
    const pose = limb.root.quaternion.clone();
    limb.ik.solve({ position: new Vector3() });
    expectRotation(limb.root.quaternion, pose, 1e-6);
  });
});
