import type { MeshPhysicalMaterial } from "three";

/** Properties a physical material has on top of a standard one. */
export interface PhysicalLayerOptions {
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  transmission: number;
  ior: number;
}

/** Leaves the defaults of three for the options that are not given. */
export function applyPhysicalLayers(
  target: MeshPhysicalMaterial,
  options: Partial<PhysicalLayerOptions>,
): void {
  target.clearcoat = options.clearcoat ?? target.clearcoat;
  target.clearcoatRoughness = options.clearcoatRoughness ?? target.clearcoatRoughness;
  target.sheen = options.sheen ?? target.sheen;
  target.transmission = options.transmission ?? target.transmission;
  target.ior = options.ior ?? target.ior;
}
