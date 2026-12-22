import type { BufferGeometry, Material, Object3D } from "three";
import { InstancedBufferAttribute, InstancedMesh, Matrix4 } from "three";

const DEFAULT_INITIAL_CAPACITY = 16;
const MATRIX_SIZE = 16;

export interface InstancedMeshPoolOptions {
  /** Instances a new mesh has room for. Default: 16. */
  initialCapacity?: number;
  /** Instances a full mesh gains room for. By default a full mesh doubles its capacity. */
  capacityStep?: number;
  /**
   * Sets up each mesh the pool creates, e.g. its shadows and layers. Runs once per mesh, before the
   * mesh is added to the parent. Frustum culling is off by default.
   */
  configureMesh?: (mesh: InstancedMesh, tag: string) => void;
}

interface InstanceDescriptor {
  entry: InstancedMeshPoolEntry;
  index: number;
}

interface InstancedMeshPoolEntry {
  mesh: InstancedMesh;
  tag: string;
  capacity: number;
  count: number;
  handlers: number[];
}

const TEMP_MATRIX_A = new Matrix4();
const TEMP_MATRIX_B = new Matrix4();
const IDENTITY_MATRIX = new Matrix4();

/**
 * Draws instances in one `InstancedMesh` per combination of geometry, material and tag. A mesh
 * stays the same object for the life of the pool.
 */
export class InstancedMeshPool {
  private readonly initialCapacity: number;
  private readonly capacityStep?: number;
  private readonly configureMesh?: (mesh: InstancedMesh, tag: string) => void;

  private readonly entries: Map<string, InstancedMeshPoolEntry> = new Map();
  private readonly descriptors: Map<number, InstanceDescriptor> = new Map();
  private nextHandler = 1;

  /** @param parent - Object the meshes are added to. Instance transforms are in its local space. */
  constructor(
    private readonly parent: Object3D,
    options: InstancedMeshPoolOptions = {},
  ) {
    this.initialCapacity = options.initialCapacity ?? DEFAULT_INITIAL_CAPACITY;
    this.capacityStep = options.capacityStep;
    this.configureMesh = options.configureMesh;
  }

  public isValidHandler(handler: number): boolean {
    return this.descriptors.has(handler);
  }

  public sortMeshes(
    baseRenderOrder: number,
    compare: (a: InstancedMesh, aTag: string, b: InstancedMesh, bTag: string) => number,
  ): void {
    const sorted: InstancedMeshPoolEntry[] = [];
    for (const entry of this.entries.values()) {
      sorted.push(entry);
    }
    sorted.sort((a, b) => compare(a.mesh, a.tag, b.mesh, b.tag));

    let currentRenderOrder = baseRenderOrder;
    for (const entry of sorted) {
      entry.mesh.renderOrder = currentRenderOrder++;
    }
  }

  public sortInstances(compare: (matrixA: Matrix4, matrixB: Matrix4, tag: string) => number): void {
    for (const entry of this.entries.values()) {
      this.sortEntryInstances(entry, compare);
    }
  }

  public destroy(): void {
    for (const entry of this.entries.values()) {
      this.parent.remove(entry.mesh);
      entry.mesh.dispose();
    }
    this.entries.clear();
    this.descriptors.clear();
  }

  /** @internal */
  public allocate(geometry: BufferGeometry, material: Material, tag: string): number {
    const entry = this.getOrCreateEntry(geometry, material, tag);

    if (entry.count === entry.capacity) {
      this.growEntry(entry);
    }

    const index = entry.count;
    const handler = this.nextHandler++;

    entry.handlers[index] = handler;
    entry.count++;
    entry.mesh.count = entry.count;

    entry.mesh.setMatrixAt(index, IDENTITY_MATRIX);
    entry.mesh.instanceMatrix.needsUpdate = true;

    this.descriptors.set(handler, { entry, index });

    return handler;
  }

  /** @internal */
  public deallocate(handler: number): void {
    const descriptor = this.descriptors.get(handler);
    if (descriptor === undefined) {
      return;
    }

    const { entry, index: removedIndex } = descriptor;
    const lastIndex = entry.count - 1;

    this.descriptors.delete(handler);

    if (removedIndex !== lastIndex) {
      const lastHandler = entry.handlers[lastIndex];
      const lastDescriptor = this.descriptors.get(lastHandler);

      if (lastDescriptor !== undefined) {
        entry.mesh.getMatrixAt(lastIndex, TEMP_MATRIX_A);
        entry.mesh.setMatrixAt(removedIndex, TEMP_MATRIX_A);

        lastDescriptor.index = removedIndex;
        entry.handlers[removedIndex] = lastHandler;
      }
    }

    entry.count--;
    entry.mesh.count = entry.count;
    entry.mesh.instanceMatrix.needsUpdate = true;
  }

  /** @internal */
  public setTransformMatrix(handler: number, matrix: Matrix4): void {
    const descriptor = this.descriptors.get(handler);
    if (descriptor === undefined) {
      return;
    }

    descriptor.entry.mesh.setMatrixAt(descriptor.index, matrix);
    descriptor.entry.mesh.instanceMatrix.needsUpdate = true;
  }

  private getOrCreateEntry(
    geometry: BufferGeometry,
    material: Material,
    tag: string,
  ): InstancedMeshPoolEntry {
    const key = `${geometry.uuid}:${material.uuid}:${tag}`;
    let entry = this.entries.get(key);

    if (entry === undefined) {
      const mesh = new InstancedMesh(geometry, material, this.initialCapacity);
      mesh.count = 0;
      mesh.frustumCulled = false;
      this.configureMesh?.(mesh, tag);
      this.parent.add(mesh);

      entry = {
        mesh,
        tag,
        capacity: this.initialCapacity,
        count: 0,
        handlers: [],
      };
      this.entries.set(key, entry);
    }

    return entry;
  }

  private growEntry(entry: InstancedMeshPoolEntry): void {
    const { mesh, capacity } = entry;
    const step = Math.max(1, this.capacityStep ?? capacity);
    const matrices = new Float32Array((capacity + step) * MATRIX_SIZE);
    matrices.set(mesh.instanceMatrix.array);

    const instanceMatrix = new InstancedBufferAttribute(matrices, MATRIX_SIZE);
    instanceMatrix.setUsage(mesh.instanceMatrix.usage);

    /* Frees the GPU buffer of the replaced matrices, the mesh itself stays usable */
    mesh.dispose();
    mesh.instanceMatrix = instanceMatrix;
    entry.capacity = capacity + step;
  }

  private sortEntryInstances(
    entry: InstancedMeshPoolEntry,
    compare: (matrixA: Matrix4, matrixB: Matrix4, tag: string) => number,
  ): void {
    if (entry.count <= 1) {
      return;
    }

    const items: { originalIndex: number; handler: number }[] = [];
    for (let i = 0; i < entry.count; i++) {
      items.push({ originalIndex: i, handler: entry.handlers[i] });
    }

    items.sort((a, b) => {
      entry.mesh.getMatrixAt(a.originalIndex, TEMP_MATRIX_A);
      entry.mesh.getMatrixAt(b.originalIndex, TEMP_MATRIX_B);
      return compare(TEMP_MATRIX_A, TEMP_MATRIX_B, entry.tag);
    });

    let needsReorder = false;
    for (let i = 0; i < items.length; i++) {
      if (items[i].originalIndex !== i) {
        needsReorder = true;
        break;
      }
    }

    if (!needsReorder) {
      return;
    }

    const matricesData = new Float32Array(entry.count * MATRIX_SIZE);
    for (let i = 0; i < items.length; i++) {
      entry.mesh.getMatrixAt(items[i].originalIndex, TEMP_MATRIX_A);
      matricesData.set(TEMP_MATRIX_A.elements, i * MATRIX_SIZE);
    }

    for (let i = 0; i < entry.count; i++) {
      TEMP_MATRIX_A.fromArray(matricesData, i * MATRIX_SIZE);
      entry.mesh.setMatrixAt(i, TEMP_MATRIX_A);
    }

    for (let i = 0; i < items.length; i++) {
      const handler = items[i].handler;
      entry.handlers[i] = handler;

      const descriptor = this.descriptors.get(handler);
      if (descriptor !== undefined) {
        descriptor.index = i;
      }
    }

    entry.mesh.instanceMatrix.needsUpdate = true;
  }
}
