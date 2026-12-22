import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  PerspectiveCamera,
  Skeleton,
  SkinnedMesh,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";

import {
  EnhancedPerspectiveCamera,
  FovPolicyFixedHorizontal,
  FovPolicyFixedVertical,
} from "../../src/index.js";
import { expectVector, worldPosition } from "../helpers/world.js";

describe("EnhancedPerspectiveCamera", () => {
  it("takes the FOV from the policy on a projection update", () => {
    const camera = new EnhancedPerspectiveCamera(new FovPolicyFixedHorizontal(90), 1);
    expect(camera.fov).toBeCloseTo(90);
    camera.aspect = 2;
    camera.updateProjectionMatrix();
    expect(camera.fov).toBeCloseTo((2 * Math.atan(0.5) * 180) / Math.PI);
  });

  it("applies a new policy at once", () => {
    const camera = new EnhancedPerspectiveCamera(new FovPolicyFixedVertical(30));
    const before = camera.projectionMatrix.clone();
    camera.fovPolicy = new FovPolicyFixedVertical(60);
    expect(camera.fov).toBe(60);
    expect(camera.projectionMatrix.equals(before)).toBe(false);
  });

  it("clones with its settings and a policy of its own", () => {
    const camera = new EnhancedPerspectiveCamera(new FovPolicyFixedVertical(30), 1.5, 0.2, 50);
    camera.position.x = 4;
    const clone = camera.clone();
    expect(clone).toBeInstanceOf(EnhancedPerspectiveCamera);
    expect([clone.fov, clone.aspect, clone.near, clone.far]).toEqual([30, 1.5, 0.2, 50]);
    expect(clone.position.x).toBe(4);
    expect(clone.projectionMatrix.equals(camera.projectionMatrix)).toBe(true);
    expect(clone.fovPolicy).not.toBe(camera.fovPolicy);
  });

  it("copies the policy of the source", () => {
    const camera = new EnhancedPerspectiveCamera(new FovPolicyFixedVertical(30));
    camera.copy(new EnhancedPerspectiveCamera(new FovPolicyFixedVertical(60)));
    camera.updateProjectionMatrix();
    expect(camera.fov).toBe(60);
  });

  it("keeps its own policy when it copies a plain camera", () => {
    const camera = new EnhancedPerspectiveCamera(new FovPolicyFixedVertical(30));
    camera.copy(new PerspectiveCamera(70, 2) as EnhancedPerspectiveCamera);
    camera.updateProjectionMatrix();
    expect(camera.fov).toBe(30);
    expect(camera.aspect).toBe(2);
  });

  it("looks at the centroid of the skinned vertices", () => {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array([1, 0, 0, 3, 0, 0]), 3));
    geometry.setAttribute("skinIndex", new BufferAttribute(new Uint16Array(8), 4));
    geometry.setAttribute(
      "skinWeight",
      new BufferAttribute(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0]), 4),
    );
    const bone = new Bone();
    const mesh = new SkinnedMesh(geometry);
    mesh.add(bone);
    mesh.updateMatrixWorld(true);
    mesh.bind(new Skeleton([bone]));
    bone.position.y = 5;
    mesh.position.x = 1;

    const camera = new EnhancedPerspectiveCamera(new FovPolicyFixedVertical(30));
    camera.position.set(0, 0, 10);
    camera.lookAtMeshCenterOfMass(mesh);
    const wanted = new Vector3(3, 5, 0).sub(worldPosition(camera)).normalize();
    expectVector(camera.getWorldDirection(new Vector3()), wanted);
  });
});
