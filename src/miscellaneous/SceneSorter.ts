import type { Object3D } from "three";
import { Box3, Mesh, Vector3 } from "three";

import { SceneTraversal } from "./SceneTraversal.js";

const TEMP_VECTOR = new Vector3();
const TEMP_BOX3 = new Box3();

export class SceneSorter {
  /**
   * Assigns sequential `renderOrder` values to all meshes in the hierarchy,
   * sorted by distance from their bounding-box center to `point`.
   * Calls `updateWorldMatrix` on the whole hierarchy before sorting.
   *
   * @param reverseOrder - Closer objects get higher `renderOrder` (back-to-front, for transparent meshes).
   */
  public static sortByDistanceToPoint(
    object: Object3D,
    point: Vector3,
    baseRenderOrder: number,
    reverseOrder = false,
  ): void {
    object.updateWorldMatrix(true, true);

    const entries: { mesh: Mesh; distance: number }[] = [];
    SceneTraversal.enumerateObjectsByType(object, Mesh, (mesh) => {
      const center = TEMP_BOX3.setFromObject(mesh).getCenter(TEMP_VECTOR);
      entries.push({ mesh, distance: center.distanceToSquared(point) });
    });

    entries.sort((a, b) => (reverseOrder ? b.distance - a.distance : a.distance - b.distance));

    for (let i = 0; i < entries.length; i++) {
      entries[i].mesh.renderOrder = baseRenderOrder + i;
    }
  }
}
