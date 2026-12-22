import type { MeshBasicMaterial } from "three";
import { Color, MeshPhysicalMaterial } from "three";

import type { ConverterOptions } from "./ConverterOptions.js";
import { copyCommonProperties } from "./copyCommonProperties.js";
import { copyBaseMaps } from "./copyTextureMaps.js";
import type { PhysicalLayerOptions } from "./physicalLayers.js";
import { applyPhysicalLayers } from "./physicalLayers.js";

export interface BasicToPhysicalConverterOptions extends ConverterOptions, PhysicalLayerOptions {
  metalness: number;
  roughness: number;
  emissive: Color | string | number;
  emissiveIntensity: number;
}

type BasicToPhysicalConverterConfig = Partial<BasicToPhysicalConverterOptions> &
  Pick<BasicToPhysicalConverterOptions, "preserveName" | "copyUserData" | "disposeOriginal">;

export class BasicToPhysicalConverter {
  public static convert(
    material: MeshBasicMaterial,
    options: Partial<BasicToPhysicalConverterOptions> = {},
  ): MeshPhysicalMaterial {
    const config: BasicToPhysicalConverterConfig = {
      preserveName: true,
      copyUserData: true,
      disposeOriginal: false,
      ...options,
    };

    const physicalMaterial = new MeshPhysicalMaterial();

    copyCommonProperties(material, physicalMaterial, config);
    this.convertColorAndPBRProperties(material, physicalMaterial, config);
    this.convertTextureMaps(material, physicalMaterial);
    applyPhysicalLayers(physicalMaterial, config);

    if (config.disposeOriginal) {
      material.dispose();
    }

    physicalMaterial.needsUpdate = true;
    return physicalMaterial;
  }

  private static convertColorAndPBRProperties(
    source: MeshBasicMaterial,
    target: MeshPhysicalMaterial,
    config: BasicToPhysicalConverterConfig,
  ): void {
    target.color = source.color.clone();

    if (config.emissive !== undefined) {
      if (config.emissive instanceof Color) {
        target.emissive.copy(config.emissive);
      } else {
        target.emissive.set(config.emissive);
      }
    }

    if (config.emissiveIntensity !== undefined) {
      target.emissiveIntensity = config.emissiveIntensity;
    }

    if (config.metalness !== undefined) {
      target.metalness = config.metalness;
    }

    if (config.roughness !== undefined) {
      target.roughness = config.roughness;
    }
  }

  private static convertTextureMaps(source: MeshBasicMaterial, target: MeshPhysicalMaterial): void {
    copyBaseMaps(source, target);
    target.envMap = source.envMap;
  }
}
