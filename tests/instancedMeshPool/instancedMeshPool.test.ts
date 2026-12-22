import type { InstancedMesh } from "three";
import {
  BoxGeometry,
  DynamicDrawUsage,
  Group,
  InstancedMesh as SourceMesh,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  Vector3,
} from "three";
import { describe, expect, it, vi } from "vitest";

import { InstancedMeshGroup, InstancedMeshInstance, InstancedMeshPool } from "../../src/index.js";
import type { InstancedMeshPoolOptions } from "../../src/instancedMeshPool/InstancedMeshPool.js";

const geometry = new BoxGeometry();
const material = new MeshBasicMaterial();

function createPool(options?: InstancedMeshPoolOptions) {
  const parent = new Group();
  const pool = new InstancedMeshPool(parent, options);
  const create = (x = 0, tag = ""): InstancedMeshInstance =>
    new InstancedMeshInstance(pool, geometry, material, tag).setPosition3f(x, 0, 0, true);
  const meshes = (): InstancedMesh[] => parent.children as InstancedMesh[];
  return { parent, pool, create, meshes };
}

/** x of each instance in the order they are drawn. */
function readX(mesh: InstancedMesh): number[] {
  const matrix = new Matrix4();
  return Array.from({ length: mesh.count }, (_, index) => {
    mesh.getMatrixAt(index, matrix);
    return matrix.elements[12];
  });
}

describe("InstancedMeshPool", () => {
  it.each([
    { options: { initialCapacity: 0 }, capacity: 32 },
    { options: { initialCapacity: 2, capacityStep: 3 }, capacity: 20 },
  ])("grows in the same mesh from $options to $capacity", ({ options, capacity }) => {
    const { create, meshes } = createPool(options);
    create(0);
    const mesh = meshes()[0];
    mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    const freeBuffers = vi.fn();
    mesh.addEventListener("dispose", freeBuffers);
    for (let x = 1; x < 20; x++) {
      create(x);
    }
    expect(meshes()).toEqual([mesh]);
    expect(readX(mesh)).toEqual(Array.from({ length: 20 }, (_, index) => index));
    expect(mesh.instanceMatrix.count).toBe(capacity);
    expect(mesh.instanceMatrix.usage).toBe(DynamicDrawUsage);
    expect(freeBuffers).toHaveBeenCalled();
    expect(mesh.frustumCulled).toBe(false);
  });

  it("has every change of the instances uploaded", () => {
    const { pool, create, meshes } = createPool();
    const instances = [create(2), create(1)];
    const { instanceMatrix } = meshes()[0];
    const expectUpload = (change: () => void): void => {
      const { version } = instanceMatrix;
      change();
      expect(instanceMatrix.version).toBeGreaterThan(version);
    };
    expectUpload(() => new InstancedMeshInstance(pool, geometry, material));
    expectUpload(() => instances[0].setPosition3f(3, 0, 0, true));
    expectUpload(() => {
      pool.sortInstances((a, b) => a.elements[12] - b.elements[12]);
    });
    expectUpload(() => {
      instances[0].destroy();
    });
  });

  it("draws a new instance untransformed, in a place used before too", () => {
    const { pool, create, meshes } = createPool();
    create(5).destroy();
    new InstancedMeshInstance(pool, geometry, material);
    expect(readX(meshes()[0])).toEqual([0]);
  });

  it("draws every tag in a mesh of its own and configures each once", () => {
    const configureMesh = vi.fn((mesh: InstancedMesh, tag: string) => {
      mesh.name = tag;
      mesh.castShadow = true;
    });
    const { create, meshes } = createPool({ initialCapacity: 1, configureMesh });
    create(0, "near");
    create(1, "near");
    create(2, "far");
    expect(meshes().map(({ name, count }) => [name, count])).toEqual([
      ["near", 2],
      ["far", 1],
    ]);
    expect(meshes().every(({ castShadow }) => castShadow)).toBe(true);
    expect(configureMesh).toHaveBeenCalledTimes(2);
  });

  it("keeps the other instances valid when some are destroyed", () => {
    const { create, meshes } = createPool();
    const instances = [0, 1, 2, 3, 4].map((x) => create(x));
    const expectDrawn = (...expected: number[]): void => {
      expect(readX(meshes()[0]).sort((a, b) => a - b)).toEqual(expected);
    };
    instances[1].destroy();
    instances[1].destroy();
    expect(instances[1].isAlive).toBe(false);
    expectDrawn(0, 2, 3, 4);
    instances[2].destroy();
    expectDrawn(0, 3, 4);
    instances[0].destroy();
    expectDrawn(3, 4);
    instances[4].setPosition3f(40, 0, 0, true);
    instances[3].setPosition3f(30, 0, 0, true);
    expectDrawn(30, 40);
  });

  it("sorts instances and keeps them valid through later removals", () => {
    const { pool, create, meshes } = createPool();
    const instances = [2, 0, 1].map((x) => create(x));
    pool.sortInstances((a, b) => a.elements[12] - b.elements[12]);
    expect(readX(meshes()[0])).toEqual([0, 1, 2]);
    instances[1].destroy();
    instances[0].setPosition3f(20, 0, 0, true);
    expect(readX(meshes()[0])).toEqual([20, 1]);
    instances[2].setPosition3f(10, 0, 0, true);
    expect(readX(meshes()[0])).toEqual([20, 10]);
  });

  it("orders the meshes for rendering", () => {
    const { pool, create, meshes } = createPool();
    create(0, "b");
    create(0, "a");
    pool.sortMeshes(5, (_a, aTag, _b, bTag) => aTag.localeCompare(bTag));
    expect(meshes().map(({ renderOrder }) => renderOrder)).toEqual([6, 5]);
  });

  it("takes its meshes away on destroy", () => {
    const { parent, pool, create, meshes } = createPool();
    const instance = create();
    const listener = vi.fn();
    meshes()[0].addEventListener("dispose", listener);
    pool.destroy();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(parent.children).toHaveLength(0);
    expect(instance.isAlive).toBe(false);
    expect(() => instance.setPosition3f(1, 0, 0, true)).not.toThrow();
  });
});

describe("InstancedMeshInstance", () => {
  function readMatrix(mesh: InstancedMesh): Matrix4 {
    const matrix = new Matrix4();
    mesh.getMatrixAt(0, matrix);
    return matrix;
  }

  it("writes the transform on a flush only", () => {
    const { create, meshes } = createPool();
    const instance = create();
    instance.setPosition(new Vector3(5, 0, 0));
    expect(readX(meshes()[0])).toEqual([0]);
    instance.flushTransform();
    expect(readX(meshes()[0])).toEqual([5]);
  });

  it("writes earlier changes with a setter that changes nothing itself", () => {
    const { create, meshes } = createPool();
    create().setPosition3f(5, 0, 0).setScale3f(1, 1, 1, true);
    expect(readX(meshes()[0])).toEqual([5]);
  });

  it("writes a change of any component of the transform", () => {
    const { create, meshes } = createPool();
    const instance = create();
    const position = new Vector3();
    const rotation = new Quaternion();
    const scale = new Vector3(1, 1, 1);
    const expectWritten = (): void => {
      const expected = new Matrix4().compose(position, rotation, scale);
      readMatrix(meshes()[0]).elements.forEach((value, index) => {
        expect(value).toBeCloseTo(expected.elements[index]);
      });
    };
    for (const axis of ["x", "y", "z"] as const) {
      position[axis] = 5;
      instance.setPosition(position, true);
      expectWritten();
      scale[axis] = 2;
      instance.setScale(scale, true);
      expectWritten();
      const direction = new Vector3();
      direction[axis] = 1;
      for (const angle of [1, -1]) {
        rotation.setFromAxisAngle(direction, angle);
        instance.setQuaternion(rotation, true);
        expectWritten();
      }
    }
  });

  it("changes one component of a whole matrix and keeps the others", () => {
    const position = new Vector3(1, 2, 3);
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 1);
    const scale = new Vector3(2, 2, 2);
    const matrix = new Matrix4().compose(position, rotation, scale);
    const other = new Vector3(4, 5, 6);
    const turned = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), 1);
    for (const { change, expected } of [
      { change: () => undefined, expected: matrix },
      {
        change: (instance: InstancedMeshInstance) => instance.setPosition(other),
        expected: new Matrix4().compose(other, rotation, scale),
      },
      {
        change: (instance: InstancedMeshInstance) => instance.setQuaternion(turned),
        expected: new Matrix4().compose(position, turned, scale),
      },
      {
        change: (instance: InstancedMeshInstance) => instance.setScale(other),
        expected: new Matrix4().compose(position, rotation, other),
      },
    ]) {
      const { create, meshes } = createPool();
      const instance = create().setPosition3f(9, 9, 9).setTransform(matrix);
      change(instance);
      instance.flushTransform();
      readMatrix(meshes()[0]).elements.forEach((value, index) => {
        expect(value).toBeCloseTo(expected.elements[index]);
      });
    }
  });

  it("takes over the instances of a mesh", () => {
    const { pool, meshes } = createPool();
    const source = new SourceMesh(geometry, material, 2);
    source.setMatrixAt(0, new Matrix4().makeTranslation(1, 0, 0));
    source.setMatrixAt(1, new Matrix4().makeTranslation(2, 0, 0));
    expect(InstancedMeshInstance.fromInstancedMesh(pool, source)).toHaveLength(2);
    expect(readX(meshes()[0])).toEqual([1, 2]);
  });
});

describe("InstancedMeshGroup", () => {
  it("moves its instances with it and destroys them", () => {
    const { create, meshes } = createPool();
    const instances = [create(), create()];
    const group = new InstancedMeshGroup(instances);
    group.position.x = 7;
    group.flushTransform();
    expect(readX(meshes()[0])).toEqual([7, 7]);
    group.destroy();
    expect(instances.some(({ isAlive }) => isAlive)).toBe(false);
  });
});
