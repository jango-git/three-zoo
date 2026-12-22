import type { Color, MeshStandardMaterial, Texture } from "three";

const METALNESS_DARKNESS_FACTOR = 0.3;
const REFLECTIVITY_BOOST = 0.1;

/** What the Lambert and Phong materials of three have in place of metalness */
interface LegacyMaterial {
  color: Color;
  envMap: Texture | null;
  reflectivity: number;
}

/** Copies the color, darker the more metallic `source` is. */
export function convertMetallicColor(source: MeshStandardMaterial, target: LegacyMaterial): void {
  target.color
    .copy(source.color)
    .multiplyScalar(1 - Math.max(source.metalness, 0) * METALNESS_DARKNESS_FACTOR);
}

/** Copies the environment map with a reflectivity that stands in for the metalness. */
export function convertReflection(source: MeshStandardMaterial, target: LegacyMaterial): void {
  if (source.envMap) {
    target.envMap = source.envMap;
    target.reflectivity = Math.min(source.metalness + REFLECTIVITY_BOOST, 1.0);
  }
}
