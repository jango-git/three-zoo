import type { Object3D } from "three";
import { Matrix4, Quaternion, Vector3 } from "three";

/** Weights, sines of angles and shares of a length below this count as zero. */
export const EPSILON = 1e-5;

const axisX = new Vector3();
const axisY = new Vector3();
const axisZ = new Vector3();
const basis = new Matrix4();
const parentRotation = new Quaternion();
const localTurn = new Quaternion();
const fromUp = new Vector3();
const fromSide = new Vector3();
const toSide = new Vector3();
const fromBasis = new Matrix4();
const toBasis = new Matrix4();

/**
 * Brings the world matrices of `object` and everything above it up to date. Stops below `current`,
 * an object above it whose world matrix already is.
 *
 * In three 0.187 `Object3D.updateWorldMatrix` skips an object with `matrixAutoUpdate` off whose parent
 * has moved, and clears the flag that has its descendants follow in the next scene update. This one
 * takes the parent's move over and leaves the flag set.
 */
export function updateWorldMatrices(
  object: Object3D | null,
  current: Object3D | null = null,
): void {
  if (object === null || object === current) {
    return;
  }
  updateWorldMatrices(object.parent, current);
  if (object.matrixAutoUpdate) {
    object.updateMatrix();
  }
  if (object.matrixWorldAutoUpdate) {
    if (object.parent === null) {
      object.matrixWorld.copy(object.matrix);
    } else {
      object.matrixWorld.multiplyMatrices(object.parent.matrixWorld, object.matrix);
    }
  }
}

/**
 * World rotation of `object` from its `matrixWorld`, as it stands. Identity for no object and for one
 * scaled to zero. A mirrored object has its X axis reversed, as in `Matrix4.decompose`.
 */
export function readWorldRotation(object: Object3D | null, target: Quaternion): Quaternion {
  if (object === null) {
    return target.identity();
  }
  const { matrixWorld } = object;
  const handedness = measureHandedness(matrixWorld);
  if (handedness === 0) {
    return target.identity();
  }
  axisX.setFromMatrixColumn(matrixWorld, 0).normalize();
  axisY.setFromMatrixColumn(matrixWorld, 1).normalize();
  axisZ.setFromMatrixColumn(matrixWorld, 2).normalize();
  if (handedness < 0) {
    axisX.negate();
  }
  return target.setFromRotationMatrix(basis.makeBasis(axisX, axisY, axisZ));
}

/**
 * Turns `rotation`, given in the axes `readWorldRotation` finds for `parent`, into the ones the
 * children of `parent` have. They differ under a mirrored parent, by a reflection of X.
 */
export function toChildAxes(rotation: Quaternion, parent: Object3D | null): Quaternion {
  if (parent !== null && measureHandedness(parent.matrixWorld) < 0) {
    rotation.set(rotation.x, -rotation.y, -rotation.z, rotation.w);
  }
  return rotation;
}

/**
 * Triple product `(x cross y) . z` of the axes of `matrix`: below 0 for a mirrored matrix, 0 for one
 * scaled to zero.
 */
function measureHandedness({ elements }: Matrix4): number {
  const xx = elements[0];
  const xy = elements[1];
  const xz = elements[2];
  const yx = elements[4];
  const yy = elements[5];
  const yz = elements[6];
  return (
    (xy * yz - xz * yy) * elements[8] +
    (xz * yx - xx * yz) * elements[9] +
    (xx * yy - xy * yx) * elements[10]
  );
}

/** Gives `bone` the world rotation `rotation`. The world matrix of its parent has to be up to date. */
export function setWorldRotation(bone: Object3D, rotation: Quaternion): void {
  readWorldRotation(bone.parent, parentRotation);
  bone.quaternion.copy(toChildAxes(parentRotation.invert().multiply(rotation), bone.parent));
  bone.updateMatrix();
}

/**
 * Turns `bone` by the world rotation `turn` on top of its pose: by `inverse(parent) * turn * parent` in
 * the space of its parent, whose world matrix has to be up to date.
 */
export function turnInWorld(bone: Object3D, turn: Quaternion): void {
  readWorldRotation(bone.parent, parentRotation);
  localTurn.copy(parentRotation).invert().multiply(turn).multiply(parentRotation);
  bone.quaternion.premultiply(toChildAxes(localTurn, bone.parent));
  bone.updateMatrix();
}

/** Removes from `vector` its part along the unit vector `axis`. */
export function rejectAxis(vector: Vector3, axis: Vector3): Vector3 {
  return vector.addScaledVector(axis, -vector.dot(axis));
}

/** Writes a unit vector across the unit vector `axis` to `target`, the upward one where there is one. */
export function pickPerpendicular(axis: Vector3, target: Vector3): Vector3 {
  rejectAxis(target.set(0, 1, 0), axis);
  if (target.length() < EPSILON) {
    rejectAxis(target.set(1, 0, 0), axis);
  }
  return target.normalize();
}

/**
 * Rotation that takes the unit vector `fromAxis` to `toAxis` and the half-plane `fromNormal` lies in
 * around it to the one of `toNormal`: `B_to * transpose(B_from)`, with the orthonormal bases of both
 * pairs in columns. `toNormal` is a unit vector across `toAxis`. A `fromNormal` along `fromAxis`
 * leaves the shortest rotation between the axes.
 */
export function rotationBetweenFrames(
  fromAxis: Vector3,
  fromNormal: Vector3,
  toAxis: Vector3,
  toNormal: Vector3,
  target: Quaternion,
): Quaternion {
  rejectAxis(fromUp.copy(fromNormal), fromAxis);
  if (fromUp.length() < EPSILON) {
    return target.setFromUnitVectors(fromAxis, toAxis);
  }
  fromUp.normalize();
  fromBasis.makeBasis(fromAxis, fromUp, fromSide.crossVectors(fromAxis, fromUp));
  toBasis.makeBasis(toAxis, toNormal, toSide.crossVectors(toAxis, toNormal));
  return target.setFromRotationMatrix(toBasis.multiply(fromBasis.transpose()));
}

/**
 * Keeps `value` below `limit`. The last `softness` before the limit is approached exponentially:
 * `start + softness * (1 - exp(-(value - start) / softness))` with `start = limit - softness`.
 */
export function limitSoftly(value: number, limit: number, softness: number): number {
  const range = Math.min(Math.max(softness, 0), limit);
  const start = limit - range;
  if (value <= start) {
    return value;
  }
  return range > 0 ? start + range * (1 - Math.exp(-(value - start) / range)) : limit;
}
