import type { MeshStandardMaterial } from "three";
import { MeshLambertMaterial } from "three";

import type { ConverterOptions } from "./ConverterOptions.js";
import { copyCommonProperties } from "./copyCommonProperties.js";
import { copySurfaceMaps } from "./copyTextureMaps.js";
import { convertMetallicColor, convertReflection } from "./legacyShading.js";

const ROUGHNESS_THRESHOLD = 0.5;
const ROUGHNESS_COLOR_ADJUSTMENT = 0.2;

export interface StandardToLambertConverterOptions extends ConverterOptions {
  roughnessColorFactor: number;
}

export class StandardToLambertConverter {
  public static convert(
    material: MeshStandardMaterial,
    options: Partial<StandardToLambertConverterOptions> = {},
  ): MeshLambertMaterial {
    const config = {
      preserveName: true,
      copyUserData: true,
      disposeOriginal: false,
      roughnessColorFactor: 0.8,
      ...options,
    };

    const lambertMaterial = new MeshLambertMaterial();

    copyCommonProperties(material, lambertMaterial, config);
    lambertMaterial.flatShading = material.flatShading;
    this.convertColorProperties(material, lambertMaterial, config);
    this.convertTextureMaps(material, lambertMaterial);

    if (config.disposeOriginal) {
      material.dispose();
    }

    lambertMaterial.needsUpdate = true;
    return lambertMaterial;
  }

  private static convertColorProperties(
    source: MeshStandardMaterial,
    target: MeshLambertMaterial,
    config: Required<StandardToLambertConverterOptions>,
  ): void {
    convertMetallicColor(source, target);

    if (source.roughness > ROUGHNESS_THRESHOLD) {
      const roughnessFactor =
        config.roughnessColorFactor + source.roughness * ROUGHNESS_COLOR_ADJUSTMENT;
      target.color.multiplyScalar(roughnessFactor);
    }

    target.emissive = source.emissive.clone();
    target.emissiveIntensity = source.emissiveIntensity;
  }

  private static convertTextureMaps(
    source: MeshStandardMaterial,
    target: MeshLambertMaterial,
  ): void {
    copySurfaceMaps(source, target);
    convertReflection(source, target);
  }
}
