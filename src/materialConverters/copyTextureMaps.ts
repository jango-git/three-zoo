import type { MeshStandardMaterial, Texture, Vector2 } from "three";

/** Maps every lit and unlit mesh material of three has */
interface BaseMaps {
  map: Texture | null;
  alphaMap: Texture | null;
  lightMap: Texture | null;
  lightMapIntensity: number;
  aoMap: Texture | null;
  aoMapIntensity: number;
}

/** Maps every lit mesh material of three has on top of them */
interface SurfaceMaps extends BaseMaps {
  emissiveMap: Texture | null;
  normalMap: Texture | null;
  normalMapType: MeshStandardMaterial["normalMapType"];
  normalScale: Vector2;
  bumpMap: Texture | null;
  bumpScale: number;
  displacementMap: Texture | null;
  displacementScale: number;
  displacementBias: number;
}

export function copyBaseMaps(source: BaseMaps, target: BaseMaps): void {
  target.map = source.map;
  target.alphaMap = source.alphaMap;
  target.lightMap = source.lightMap;
  target.lightMapIntensity = source.lightMapIntensity;
  target.aoMap = source.aoMap;
  target.aoMapIntensity = source.aoMapIntensity;
}

export function copySurfaceMaps(source: SurfaceMaps, target: SurfaceMaps): void {
  copyBaseMaps(source, target);
  target.emissiveMap = source.emissiveMap;
  target.normalMap = source.normalMap;
  target.normalMapType = source.normalMapType;
  target.normalScale.copy(source.normalScale);
  target.bumpMap = source.bumpMap;
  target.bumpScale = source.bumpScale;
  target.displacementMap = source.displacementMap;
  target.displacementScale = source.displacementScale;
  target.displacementBias = source.displacementBias;
}
