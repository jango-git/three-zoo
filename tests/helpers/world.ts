import type { Object3D } from "three";
import { Quaternion, Vector3 } from "three";
import { expect } from "vitest";

/** Brings the whole tree `object` hangs in up to date, as a render does. */
function updateTree(object: Object3D): void {
  let top = object;
  while (top.parent !== null) {
    top = top.parent;
  }
  top.updateMatrixWorld(true);
}

export function worldPosition(object: Object3D): Vector3 {
  updateTree(object);
  return new Vector3().setFromMatrixPosition(object.matrixWorld);
}

export function worldRotation(object: Object3D): Quaternion {
  updateTree(object);
  const rotation = new Quaternion();
  object.matrixWorld.decompose(new Vector3(), rotation, new Vector3());
  return rotation;
}

/** World direction of a local axis of `object`. */
export function worldAxis(object: Object3D, x: number, y: number, z: number): Vector3 {
  return new Vector3(x, y, z).applyQuaternion(worldRotation(object));
}

/** Has the tree take its local matrices from the code alone, as games do for static or driven parts. */
export function freezeMatrices(root: Object3D): void {
  root.traverse((object) => {
    object.updateMatrix();
    object.matrixAutoUpdate = false;
  });
}

export function expectVector(actual: Vector3, expected: Vector3, tolerance = 1e-4): void {
  expect(
    actual.distanceTo(expected),
    `${actual.toArray().join(", ")} is not ${expected.toArray().join(", ")}`,
  ).toBeLessThan(tolerance);
}

export function expectRotation(actual: Quaternion, expected: Quaternion, tolerance = 1e-3): void {
  expect(actual.angleTo(expected)).toBeLessThan(tolerance);
}

/** Repeatable random numbers between two bounds. */
export function createRandom(seed = 7): (minimum: number, maximum: number) => number {
  let state = seed;
  return (minimum, maximum) => {
    state = (state * 16807) % 2147483647;
    return minimum + ((maximum - minimum) * state) / 2147483647;
  };
}
