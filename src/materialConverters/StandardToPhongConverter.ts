import type { MeshStandardMaterial } from "three";
import { Color, MeshPhongMaterial } from "three";

import type { ConverterOptions } from "./ConverterOptions.js";
import { copyCommonProperties } from "./copyCommonProperties.js";
import { copySurfaceMaps } from "./copyTextureMaps.js";
import { convertMetallicColor, convertReflection } from "./legacyShading.js";

const MAX_SHININESS = 100;

export interface StandardToPhongConverterOptions extends ConverterOptions {
  maxShininess: number;
  specularIntensity: number;
}

export class StandardToPhongConverter {
  public static convert(
    material: MeshStandardMaterial,
    options: Partial<StandardToPhongConverterOptions> = {},
  ): MeshPhongMaterial {
    const config = {
      preserveName: true,
      copyUserData: true,
      disposeOriginal: false,
      maxShininess: MAX_SHININESS,
      specularIntensity: 0.5,
      ...options,
    };

    const phongMaterial = new MeshPhongMaterial();

    copyCommonProperties(material, phongMaterial, config);
    phongMaterial.flatShading = material.flatShading;
    this.convertColorProperties(material, phongMaterial, config);
    this.convertTextureMaps(material, phongMaterial);

    if (config.disposeOriginal) {
      material.dispose();
    }

    phongMaterial.needsUpdate = true;
    return phongMaterial;
  }

  private static convertColorProperties(
    source: MeshStandardMaterial,
    target: MeshPhongMaterial,
    config: Required<StandardToPhongConverterOptions>,
  ): void {
    convertMetallicColor(source, target);

    target.shininess = (1 - source.roughness) * config.maxShininess;

    if (source.metalness > 0) {
      target.specular = source.color
        .clone()
        .multiplyScalar(source.metalness * config.specularIntensity);
    } else {
      const specularValue = config.specularIntensity * (1 - source.roughness);
      target.specular = new Color(specularValue, specularValue, specularValue);
    }

    target.emissive = source.emissive.clone();
    target.emissiveIntensity = source.emissiveIntensity;
  }

  private static convertTextureMaps(source: MeshStandardMaterial, target: MeshPhongMaterial): void {
    copySurfaceMaps(source, target);
    convertReflection(source, target);

    if (source.metalnessMap) {
      target.specularMap = source.metalnessMap;
    }
  }
}
