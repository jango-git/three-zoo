import {
  AnimationClip,
  Bone,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  QuaternionKeyframeTrack,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";

import { SkinnedMeshBaker } from "../../src/index.js";
import { expectRotation, expectVector } from "../helpers/world.js";

const BENT = new Quaternion().setFromAxisAngle(new Vector3(1, 2, 3).normalize(), 1);

/**
 * Cylinder that blends from its lower to its upper bone, which a clip of 1 second bends to `BENT`.
 * Each bone takes two of the four influences of a vertex.
 */
function createTube() {
  const geometry = new CylinderGeometry(0.3, 0.5, 2, 12, 6);
  const position = geometry.attributes["position"];
  const indices: number[] = [];
  const weights: number[] = [];
  for (let i = 0; i < position.count; i++) {
    const share = (position.getY(i) + 1) / 2;
    indices.push(0, 1, 0, 1);
    weights.push((1 - share) * 0.6, share * 0.7, (1 - share) * 0.4, share * 0.3);
  }
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(indices, 4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(weights, 4));

  const lower = new Bone();
  const upper = new Bone();
  lower.position.y = -1;
  upper.position.y = 1;
  upper.name = "upper";
  lower.add(upper);

  const root = new Group();
  const mesh = new SkinnedMesh(geometry, new MeshBasicMaterial());
  mesh.name = "tube";
  mesh.position.set(5, 1, 0);
  mesh.rotation.y = 0.4;
  mesh.scale.set(1, 2, 3);
  mesh.add(lower);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new Skeleton([lower, upper]));

  const values = [0, 0, 0, 1, ...BENT.toArray()];
  const clip = new AnimationClip("bend", 1, [
    new QuaternionKeyframeTrack("upper.quaternion", [0, 1], values),
  ]);
  return { root, mesh, upper, clip };
}

type Tube = ReturnType<typeof createTube>;

/** Expects the vertices of `baked` where three's own skinning has them in the current pose. */
function expectSkinned(baked: Mesh, { root, mesh }: Tube): void {
  root.updateMatrixWorld(true);
  const source = mesh.geometry.attributes["position"];
  const result = baked.geometry.attributes["position"];
  for (let i = 0; i < source.count; i++) {
    const expected = new Vector3().fromBufferAttribute(source as Float32BufferAttribute, i);
    mesh.applyBoneTransform(i, expected);
    expectVector(new Vector3().fromBufferAttribute(result as Float32BufferAttribute, i), expected);
  }
}

describe("SkinnedMeshBaker", () => {
  it("bakes the current pose with the transform of the source", () => {
    const tube = createTube();
    tube.upper.quaternion.copy(BENT);
    tube.mesh.skeleton.bones[0].position.set(1, 2, 3);
    tube.mesh.rotation.order = "ZYX";
    tube.root.updateMatrixWorld(true);
    const baked = SkinnedMeshBaker.bakePose(tube.mesh);
    expectSkinned(baked, tube);
    expectVector(baked.position, tube.mesh.position);
    expectRotation(baked.quaternion, tube.mesh.quaternion);
    expectVector(baked.scale, tube.mesh.scale);
    expect(baked.name).toBe("tube");
    expect(baked.rotation.order).toBe("ZYX");
    expect(baked.geometry.hasAttribute("skinIndex")).toBe(false);
    expect(baked.geometry.hasAttribute("skinWeight")).toBe(false);
  });

  it("keeps the matrix of a source with matrixAutoUpdate off", () => {
    const { root, mesh } = createTube();
    mesh.matrixAutoUpdate = false;
    mesh.matrix.makeTranslation(1, 2, 3);
    root.updateMatrixWorld(true);
    const baked = SkinnedMeshBaker.bakePose(mesh);
    expect(baked.matrixAutoUpdate).toBe(false);
    expect(baked.matrix.equals(mesh.matrix)).toBe(true);
  });

  it("turns the normals and tangents with the bones", () => {
    const tube = createTube();
    const { geometry } = tube.mesh;
    const count = geometry.attributes["position"].count;
    const tangents = Array.from({ length: count }, (_, i) => [0, 0.6, 0.8, i % 2 ? 1 : -1]).flat();
    geometry.setAttribute("tangent", new Float32BufferAttribute(tangents, 4));
    tube.mesh.skeleton.bones[0].quaternion.copy(BENT);
    tube.root.updateMatrixWorld(true);
    const baked = SkinnedMeshBaker.bakePose(tube.mesh).geometry;
    for (const name of ["normal", "tangent"]) {
      const source = geometry.attributes[name] as Float32BufferAttribute;
      const result = baked.attributes[name] as Float32BufferAttribute;
      for (let i = 0; i < count; i++) {
        const expected = new Vector3().fromBufferAttribute(source, i).applyQuaternion(BENT);
        expectVector(new Vector3().fromBufferAttribute(result, i), expected);
      }
    }
    expect(baked.attributes["tangent"].getW(0)).toBe(-1);
    expect(baked.attributes["tangent"].getW(1)).toBe(1);
  });

  it("computes normals for a source without them", () => {
    const { mesh } = createTube();
    mesh.geometry.deleteAttribute("normal");
    const { normal } = SkinnedMeshBaker.bakePose(mesh).geometry.attributes;
    expect(Math.hypot(normal.getX(0), normal.getY(0), normal.getZ(0))).toBeCloseTo(1);
  });

  it("drops the bounds of the bind pose", () => {
    const { mesh } = createTube();
    mesh.geometry.computeBoundingBox();
    mesh.geometry.computeBoundingSphere();
    const { geometry } = SkinnedMeshBaker.bakePose(mesh);
    expect([geometry.boundingBox, geometry.boundingSphere]).toEqual([null, null]);
  });

  it.each([
    { time: 0.5, share: 0.5 },
    { time: 1, share: 1 },
  ])("bakes the clip at $time s", ({ time, share }) => {
    const tube = createTube();
    const baked = SkinnedMeshBaker.bakeAnimationFrame(tube.root, tube.mesh, time, tube.clip);
    tube.upper.quaternion.identity().slerp(BENT, share);
    expectSkinned(baked, tube);
  });

  it("takes over a move of the armature made since the last scene update", () => {
    const tube = createTube();
    tube.root.position.set(1, 2, 3);
    tube.mesh.rotation.x = 0.5;
    const baked = SkinnedMeshBaker.bakeAnimationFrame(tube.root, tube.mesh, 1, tube.clip);
    tube.upper.quaternion.copy(BENT);
    expectSkinned(baked, tube);
  });

  it("returns the armature to the pose it had", () => {
    const { root, mesh, upper, clip } = createTube();
    upper.rotation.x = 0.2;
    const before = upper.quaternion.clone();
    SkinnedMeshBaker.bakeAnimationFrame(root, mesh, 0.5, clip);
    expectRotation(upper.quaternion, before, 1e-6);
    const matrix = new Matrix4().compose(upper.position, before, upper.scale);
    const expected = matrix.premultiply(upper.parent!.matrixWorld);
    upper.matrixWorld.elements.forEach((value, index) => {
      expect(value).toBeCloseTo(expected.elements[index]);
    });
  });
});
