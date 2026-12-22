import type {
  AnimationClip,
  BufferAttribute,
  BufferGeometry,
  InterleavedBufferAttribute,
  Object3D,
  SkinnedMesh,
} from "three";
import { AnimationMixer, Float32BufferAttribute, LoopOnce, Matrix4, Mesh, Vector3 } from "three";

type VertexAttribute = BufferAttribute | InterleavedBufferAttribute;

const VECTOR_SIZE = 3;
const TANGENT_SIZE = 4;
const MATRIX_SIZE = 16;

export class SkinnedMeshBaker {
  /**
   * Bakes the current pose into a mesh with the local transform of `skinnedMesh`, to be added to
   * the same parent.
   *
   * Does not update the world matrices of the mesh and its bones, assuming they are already in a
   * state ready for baking. Morph targets are not baked in.
   */
  public static bakePose(skinnedMesh: SkinnedMesh): Mesh {
    const mesh = new Mesh(this.bakeGeometry(skinnedMesh), skinnedMesh.material);
    mesh.name = skinnedMesh.name;

    mesh.position.copy(skinnedMesh.position);
    mesh.rotation.order = skinnedMesh.rotation.order;
    mesh.quaternion.copy(skinnedMesh.quaternion);
    mesh.scale.copy(skinnedMesh.scale);
    mesh.matrix.copy(skinnedMesh.matrix);
    mesh.matrixAutoUpdate = skinnedMesh.matrixAutoUpdate;
    return mesh;
  }

  /**
   * Bakes the pose of a clip like {@link bakePose} and returns the armature to the pose it had.
   *
   * @param armature - AnimationMixer root, typically the skeleton's root object.
   * @param timeOffset - Seconds into the clip. Past its end the last frame is baked.
   */
  public static bakeAnimationFrame(
    armature: Object3D,
    skinnedMesh: SkinnedMesh,
    timeOffset: number,
    clip: AnimationClip,
  ): Mesh {
    const mixer = new AnimationMixer(armature);
    const action = mixer.clipAction(clip).setLoop(LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.setTime(timeOffset);
    this.updatePose(armature, skinnedMesh);

    const mesh = this.bakePose(skinnedMesh);

    /* Stopping the action writes back the values the clip has replaced */
    mixer.stopAllAction();
    mixer.uncacheRoot(armature);
    this.updatePose(armature, skinnedMesh);

    return mesh;
  }

  private static updatePose(armature: Object3D, skinnedMesh: SkinnedMesh): void {
    armature.updateWorldMatrix(true, false);
    armature.updateMatrixWorld(true);
    /* Only `updateMatrixWorld` brings the bind matrix of a skinned mesh up to date */
    skinnedMesh.updateWorldMatrix(true, false);
    skinnedMesh.updateMatrixWorld(true);
    skinnedMesh.skeleton.update();
  }

  private static bakeGeometry(skinnedMesh: SkinnedMesh): BufferGeometry {
    const geometry = skinnedMesh.geometry.clone();
    const position = geometry.attributes["position"];
    const normal = geometry.attributes["normal"] as VertexAttribute | undefined;
    const tangent = geometry.attributes["tangent"] as VertexAttribute | undefined;
    const skinIndex = geometry.attributes["skinIndex"];
    const skinWeight = geometry.attributes["skinWeight"];

    const positions = new Float32Array(position.count * VECTOR_SIZE);
    const normals = normal && new Float32Array(position.count * VECTOR_SIZE);
    const tangents = tangent && new Float32Array(position.count * TANGENT_SIZE);

    const boneMatrices = computeBoneMatrices(skinnedMesh);
    const skinMatrix = new Matrix4();
    const vector = new Vector3();

    for (let i = 0; i < position.count; i++) {
      blendBoneMatrices(boneMatrices, skinIndex, skinWeight, i, skinMatrix);

      applyAffine(vector.fromBufferAttribute(position, i), skinMatrix);
      vector.toArray(positions, i * VECTOR_SIZE);

      if (normal && normals) {
        vector.fromBufferAttribute(normal, i).transformDirection(skinMatrix);
        vector.toArray(normals, i * VECTOR_SIZE);
      }
      if (tangent && tangents) {
        vector.fromBufferAttribute(tangent, i).transformDirection(skinMatrix);
        vector.toArray(tangents, i * TANGENT_SIZE);
        tangents[i * TANGENT_SIZE + VECTOR_SIZE] = tangent.getW(i);
      }
    }

    geometry.setAttribute("position", new Float32BufferAttribute(positions, VECTOR_SIZE));
    if (normals) {
      geometry.setAttribute("normal", new Float32BufferAttribute(normals, VECTOR_SIZE));
    } else {
      geometry.computeVertexNormals();
    }
    if (tangents) {
      geometry.setAttribute("tangent", new Float32BufferAttribute(tangents, TANGENT_SIZE));
    }
    geometry.deleteAttribute("skinIndex");
    geometry.deleteAttribute("skinWeight");

    /* The clone carries the bounds of the bind pose */
    geometry.boundingBox = null;
    geometry.boundingSphere = null;
    return geometry;
  }
}

/** Matrices that take a vertex from the bind pose to the pose of each bone, in the mesh's local space */
function computeBoneMatrices(skinnedMesh: SkinnedMesh): Matrix4[] {
  const { skeleton, bindMatrix, bindMatrixInverse } = skinnedMesh;
  return skeleton.bones.map((bone, index) =>
    new Matrix4()
      .multiplyMatrices(bone.matrixWorld, skeleton.boneInverses[index])
      .premultiply(bindMatrixInverse)
      .multiply(bindMatrix),
  );
}

/** Sum of the matrices of the four bones of a vertex by their weights */
function blendBoneMatrices(
  boneMatrices: readonly Matrix4[],
  skinIndex: VertexAttribute,
  skinWeight: VertexAttribute,
  vertex: number,
  target: Matrix4,
): void {
  target.elements.fill(0);
  addWeighted(target, boneMatrices[skinIndex.getX(vertex)], skinWeight.getX(vertex));
  addWeighted(target, boneMatrices[skinIndex.getY(vertex)], skinWeight.getY(vertex));
  addWeighted(target, boneMatrices[skinIndex.getZ(vertex)], skinWeight.getZ(vertex));
  addWeighted(target, boneMatrices[skinIndex.getW(vertex)], skinWeight.getW(vertex));
}

function addWeighted(target: Matrix4, matrix: Matrix4, weight: number): void {
  if (weight === 0) {
    return;
  }
  for (let i = 0; i < MATRIX_SIZE; i++) {
    target.elements[i] += matrix.elements[i] * weight;
  }
}

/** Transforms a point without the perspective divide, which would undo weights that do not add up to 1 */
function applyAffine(point: Vector3, matrix: Matrix4): void {
  const { x, y, z } = point;
  const e = matrix.elements;
  point.set(
    e[0] * x + e[4] * y + e[8] * z + e[12],
    e[1] * x + e[5] * y + e[9] * z + e[13],
    e[2] * x + e[6] * y + e[10] * z + e[14],
  );
}
