import {
  BoxGeometry,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";

import { SceneResolver, SceneSorter, SceneTraversal } from "../../src/index.js";

function named<T extends { name: string }>(object: T, name: string): T {
  object.name = name;
  return object;
}

function createScene() {
  const wood = named(new MeshBasicMaterial(), "wood");
  const steel = named(new MeshStandardMaterial(), "steel");
  const root = named(new Group(), "root");
  const group = named(new Group(), "crate");
  const crate = named(new Mesh(new BoxGeometry(), wood), "crate");
  const barrel = named(new Mesh(new BoxGeometry(), [steel, wood]), "barrel");
  root.add(group, barrel);
  group.add(crate);
  return { root, group, crate, barrel, wood, steel };
}

describe("SceneTraversal search", () => {
  it("finds the first object with a name, or the first of a type", () => {
    const { root, group, crate } = createScene();
    expect(SceneTraversal.getObjectByName(root, "crate")).toBe(group);
    expect(SceneTraversal.getObjectByName(root, "crate", Mesh)).toBe(crate);
    expect(SceneTraversal.getObjectByName(root, "none")).toBeUndefined();
  });

  it("finds materials in single and multi-material meshes", () => {
    const { root, wood, steel } = createScene();
    expect(SceneTraversal.getMaterialByName(root, "wood")).toBe(wood);
    expect(SceneTraversal.getMaterialByName(root, "steel")).toBe(steel);
    expect(SceneTraversal.getMaterialByName(root, "none")).toBeUndefined();
  });

  it("filters by name or predicate, a global RegExp included", () => {
    const { root, group, crate, barrel, wood, steel } = createScene();
    expect(SceneTraversal.filterObjects(root, /cra/g)).toEqual([group, crate]);
    expect(SceneTraversal.filterObjects(root, (object) => object instanceof Mesh)).toEqual([
      crate,
      barrel,
    ]);
    expect(SceneTraversal.filterMaterials(root, /wood/g)).toEqual([wood, wood]);
    expect(SceneTraversal.filterMaterials(root, (material) => material === steel)).toEqual([steel]);
  });

  it("finds the meshes that use a material", () => {
    const { root, crate, barrel, wood, steel } = createScene();
    expect(SceneTraversal.findMaterialUsers(root, [steel])).toEqual([barrel]);
    expect(SceneTraversal.findMaterialUsers(root, [wood])).toEqual([crate, barrel]);
  });

  it("enumerates objects and materials of a type", () => {
    const { root, crate, barrel, steel } = createScene();
    const meshes: Mesh[] = [];
    SceneTraversal.enumerateObjectsByType(root, Mesh, (mesh) => meshes.push(mesh));
    expect(meshes).toEqual([crate, barrel]);
    const materials: Material[] = [];
    SceneTraversal.enumerateMaterialsByType(root, MeshStandardMaterial, (material) =>
      materials.push(material),
    );
    expect(materials).toEqual([steel]);
  });
});

describe("SceneTraversal replacement", () => {
  it("replaces the materials the callback returns another for", () => {
    const { root, crate, barrel, wood, steel } = createScene();
    const paint = new Material();
    SceneTraversal.enumerateMaterials(root, (material) => (material === wood ? paint : undefined));
    expect(crate.material).toBe(paint);
    expect(barrel.material).toEqual([steel, paint]);
  });

  it("calls back once per material with all its owners", () => {
    const { root, crate, barrel, wood, steel } = createScene();
    const calls: [Material, Mesh[]][] = [];
    SceneTraversal.enumerateMaterialsUnique(root, (material, owners) => {
      calls.push([material, owners]);
      return undefined;
    });
    expect(calls).toEqual([
      [wood, [crate, barrel]],
      [steel, [barrel]],
    ]);
  });

  it("replaces each material once when materials trade places", () => {
    const { root, crate, barrel, wood, steel } = createScene();
    SceneTraversal.enumerateMaterialsUnique(root, (material) => (material === wood ? steel : wood));
    expect(crate.material).toBe(steel);
    expect((barrel.material as Material[])[0]).toBe(wood);
    expect((barrel.material as Material[])[1]).toBe(steel);
  });

  it("clones a named material for all its users", () => {
    const { root, crate, barrel, wood } = createScene();
    const clone = SceneTraversal.cloneMaterialByName(root, "wood");
    expect(clone).not.toBe(wood);
    expect(crate.material).toBe(clone);
    expect((barrel.material as Material[])[1]).toBe(clone);
    expect(SceneTraversal.cloneMaterialByName(root, "none")).toBeUndefined();
  });
});

describe("SceneResolver", () => {
  it("returns what it finds and throws for what it does not", () => {
    const { root, group, crate, wood } = createScene();
    expect(SceneResolver.resolveObject3DByName(root, "crate")).toBe(group);
    expect(SceneResolver.resolveMeshByName(root, "crate")).toBe(crate);
    expect(SceneResolver.resolveMaterialByName(root, "wood")).toBe(wood);
    expect(() => SceneResolver.resolveObject3DByName(root, "none")).toThrow("none");
    expect(() => SceneResolver.resolveMeshByName(root, "root")).toThrow("root");
    expect(() => SceneResolver.resolveMaterialByName(root, "none")).toThrow("none");
  });
});

describe("SceneSorter", () => {
  it("orders meshes by distance, nearest or farthest first", () => {
    const root = new Group();
    for (const x of [3, 1, 2]) {
      const mesh = new Mesh(new BoxGeometry());
      mesh.position.x = x;
      root.add(mesh);
    }
    root.position.x = -10;
    const orders = (): number[] => root.children.map(({ renderOrder }) => renderOrder);
    SceneSorter.sortByDistanceToPoint(root, new Vector3(-7.2, 0, 0), 10);
    expect(orders()).toEqual([10, 12, 11]);
    SceneSorter.sortByDistanceToPoint(root, new Vector3(-7.2, 0, 0), 10, true);
    expect(orders()).toEqual([12, 10, 11]);
  });
});
