import type { Material, Object3D } from "three";
import { Mesh } from "three";

/** Abstract constructor type, used for `instanceof` filtering. */
export type Constructor<T> = abstract new (...args: never[]) => T;

/** All methods use depth-first traversal. */
export class SceneTraversal {
  /**
   * @param name - Case-sensitive.
   * @param type - Only an object of this type counts; others with the name are skipped.
   */
  public static getObjectByName<T extends Object3D = Object3D>(
    object: Object3D,
    name: string,
    type?: Constructor<T>,
  ): T | undefined {
    if (object.name === name && (type === undefined || object instanceof type)) {
      return object as T;
    }

    for (const child of object.children) {
      const result = SceneTraversal.getObjectByName(child, name, type);
      if (result) {
        return result;
      }
    }

    return undefined;
  }

  /** @param name - Case-sensitive. */
  public static getMaterialByName(object: Object3D, name: string): Material | undefined {
    const own = getMaterials(object).find((material) => material.name === name);
    if (own) {
      return own;
    }

    for (const child of object.children) {
      const material = SceneTraversal.getMaterialByName(child, name);
      if (material) {
        return material;
      }
    }

    return undefined;
  }

  public static enumerateObjectsByType<T extends Object3D>(
    object: Object3D,
    type: Constructor<T>,
    callback: (instance: T) => void,
  ): void {
    if (object instanceof type) {
      callback(object);
    }

    for (const child of object.children) {
      SceneTraversal.enumerateObjectsByType(child, type, callback);
    }
  }

  /** Only visits materials on `Mesh` nodes. */
  public static enumerateMaterialsByType<T extends Material>(
    object: Object3D,
    type: Constructor<T>,
    callback: (material: T) => void,
  ): void {
    SceneTraversal.enumerateObjects(object, (node) => {
      for (const material of getMaterials(node)) {
        if (material instanceof type) {
          callback(material);
        }
      }
    });
  }

  public static enumerateObjects(object: Object3D, callback: (object: Object3D) => void): void {
    callback(object);

    for (const child of object.children) {
      SceneTraversal.enumerateObjects(child, callback);
    }
  }

  /**
   * Only visits materials on `Mesh` nodes.
   * Returning a material from the callback replaces the original.
   */
  public static enumerateMaterials(
    object: Object3D,
    callback: (material: Material, mesh: Mesh) => Material | undefined,
  ): void {
    if (object instanceof Mesh) {
      if (Array.isArray(object.material)) {
        for (let i = 0; i < object.material.length; i++) {
          object.material[i] = callback(object.material[i], object) ?? object.material[i];
        }
      } else {
        object.material = callback(object.material, object) ?? object.material;
      }
    }

    for (const child of object.children) {
      SceneTraversal.enumerateMaterials(child, callback);
    }
  }

  /**
   * Deduplicates materials before invoking the callback.
   * Replacements returned by the callback are applied after all callbacks complete.
   */
  public static enumerateMaterialsUnique(
    object: Object3D,
    callback: (material: Material, owners: Mesh[]) => Material | undefined,
  ): void {
    const materialOwners = new Map<Material, Set<Mesh>>();

    SceneTraversal.enumerateObjectsByType(object, Mesh, (mesh) => {
      for (const material of getMaterials(mesh)) {
        let owners = materialOwners.get(material);
        if (!owners) {
          owners = new Set<Mesh>();
          materialOwners.set(material, owners);
        }
        owners.add(mesh);
      }
    });

    if (materialOwners.size === 0) {
      return;
    }

    const replacements = new Map<Material, Material>();

    for (const [material, ownersSet] of materialOwners) {
      const owners = Array.from(ownersSet);
      const replacement = callback(material, owners);

      if (replacement && replacement !== material) {
        replacements.set(material, replacement);
      }
    }

    if (replacements.size > 0) {
      SceneTraversal.replaceMaterials(object, replacements);
    }
  }

  /** @param filter - RegExp tested against `object.name`, or a predicate. */
  public static filterObjects(
    object: Object3D,
    filter: RegExp | ((object: Object3D) => boolean),
  ): Object3D[] {
    const matches =
      typeof filter === "function"
        ? filter
        : ({ name }: Object3D): boolean => name !== "" && testName(filter, name);

    const result: Object3D[] = [];
    SceneTraversal.enumerateObjects(object, (node) => {
      if (matches(node)) {
        result.push(node);
      }
    });
    return result;
  }

  /** @param filter - RegExp tested against `material.name`, or a predicate. */
  public static filterMaterials(
    object: Object3D,
    filter: RegExp | ((object: Material) => boolean),
  ): Material[] {
    const matches =
      typeof filter === "function"
        ? filter
        : ({ name }: Material): boolean => testName(filter, name);

    const result: Material[] = [];
    SceneTraversal.enumerateObjects(object, (node) => {
      result.push(...getMaterials(node).filter((material) => matches(material)));
    });
    return result;
  }

  public static findMaterialUsers(object: Object3D, materials: Material[]): Mesh[] {
    const result: Mesh[] = [];
    SceneTraversal.enumerateObjectsByType(object, Mesh, (mesh) => {
      if (getMaterials(mesh).some((material) => materials.includes(material))) {
        result.push(mesh);
      }
    });
    return result;
  }

  /**
   * Replaces all instances of the named material in the hierarchy with the clone.
   *
   * @param name - Case-sensitive.
   */
  public static cloneMaterialByName(object: Object3D, name: string): Material | undefined {
    const originalMaterial = SceneTraversal.getMaterialByName(object, name);

    if (!originalMaterial) {
      return undefined;
    }

    const clonedMaterial = originalMaterial.clone();

    SceneTraversal.replaceMaterials(object, new Map([[originalMaterial, clonedMaterial]]));

    return clonedMaterial;
  }

  private static replaceMaterials(
    object: Object3D,
    replacements: ReadonlyMap<Material, Material>,
  ): void {
    SceneTraversal.enumerateObjectsByType(object, Mesh, (mesh) => {
      const owner: { material: Material | Material[] } = mesh;
      owner.material = Array.isArray(owner.material)
        ? owner.material.map((material) => replacements.get(material) ?? material)
        : (replacements.get(owner.material) ?? owner.material);
    });
  }
}

/** Materials of a mesh, none for other objects. */
function getMaterials(object: Object3D): readonly Material[] {
  if (!(object instanceof Mesh)) {
    return [];
  }
  const material = object.material as Material | Material[];
  return Array.isArray(material) ? material : [material];
}

/** Tests a name from the start of it: a global or sticky RegExp would resume at `lastIndex`. */
function testName(filter: RegExp, name: string): boolean {
  filter.lastIndex = 0;
  return filter.test(name);
}
