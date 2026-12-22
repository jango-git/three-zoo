import type { MeshStandardMaterial, Texture } from "three";
import { MeshToonMaterial } from "three";

import type { ConverterOptions } from "./ConverterOptions.js";
import { copyCommonProperties } from "./copyCommonProperties.js";
import { copySurfaceMaps } from "./copyTextureMaps.js";

export interface StandardToToonConverterOptions extends ConverterOptions {
  gradientMap: Texture | null;
}

export class StandardToToonConverter {
  public static convert(
    material: MeshStandardMaterial,
    options: Partial<StandardToToonConverterOptions> = {},
  ): MeshToonMaterial {
    const config = {
      preserveName: true,
      copyUserData: true,
      disposeOriginal: false,
      gradientMap: null,
      ...options,
    };

    const toonMaterial = new MeshToonMaterial();

    copyCommonProperties(material, toonMaterial, config);
    this.convertColorProperties(material, toonMaterial);
    copySurfaceMaps(material, toonMaterial);
    this.applyToonProperties(toonMaterial, config);

    if (config.disposeOriginal) {
      material.dispose();
    }

    toonMaterial.needsUpdate = true;
    return toonMaterial;
  }

  private static convertColorProperties(
    source: MeshStandardMaterial,
    target: MeshToonMaterial,
  ): void {
    target.color = source.color.clone();
    target.emissive = source.emissive.clone();
    target.emissiveIntensity = source.emissiveIntensity;
  }

  private static applyToonProperties(
    target: MeshToonMaterial,
    config: Required<StandardToToonConverterOptions>,
  ): void {
    if (config.gradientMap) {
      target.gradientMap = config.gradientMap;
    }
  }
}
