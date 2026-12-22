import type { MeshStandardMaterial } from "three";
import { MeshPhysicalMaterial } from "three";

import type { ConverterOptions } from "./ConverterOptions.js";
import { copyCommonProperties } from "./copyCommonProperties.js";
import { copySurfaceMaps } from "./copyTextureMaps.js";
import type { PhysicalLayerOptions } from "./physicalLayers.js";
import { applyPhysicalLayers } from "./physicalLayers.js";

export interface StandardToPhysicalConverterOptions
  extends ConverterOptions, PhysicalLayerOptions {}

export class StandardToPhysicalConverter {
  public static convert(
    material: MeshStandardMaterial,
    options: Partial<StandardToPhysicalConverterOptions> = {},
  ): MeshPhysicalMaterial {
    const config = {
      preserveName: true,
      copyUserData: true,
      disposeOriginal: false,
      ...options,
    };

    const physicalMaterial = new MeshPhysicalMaterial();

    copyCommonProperties(material, physicalMaterial, config);
    physicalMaterial.flatShading = material.flatShading;
    this.copyStandardProperties(material, physicalMaterial);
    this.convertTextureMaps(material, physicalMaterial);
    applyPhysicalLayers(physicalMaterial, config);

    if (config.disposeOriginal) {
      material.dispose();
    }

    physicalMaterial.needsUpdate = true;
    return physicalMaterial;
  }

  private static copyStandardProperties(
    source: MeshStandardMaterial,
    target: MeshPhysicalMaterial,
  ): void {
    target.color = source.color.clone();
    target.emissive = source.emissive.clone();
    target.emissiveIntensity = source.emissiveIntensity;

    target.metalness = source.metalness;
    target.roughness = source.roughness;

    target.envMapIntensity = source.envMapIntensity;
  }

  private static convertTextureMaps(
    source: MeshStandardMaterial,
    target: MeshPhysicalMaterial,
  ): void {
    copySurfaceMaps(source, target);
    target.roughnessMap = source.roughnessMap;
    target.metalnessMap = source.metalnessMap;
    target.envMap = source.envMap;
  }
}
