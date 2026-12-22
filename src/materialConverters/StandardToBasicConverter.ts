import type { MeshStandardMaterial } from "three";
import { MeshBasicMaterial } from "three";

import type { ConverterOptions } from "./ConverterOptions.js";
import { copyCommonProperties } from "./copyCommonProperties.js";
import { copyBaseMaps } from "./copyTextureMaps.js";

const METALNESS_BRIGHTNESS_FACTOR = 0.3;
const EMISSIVE_CONTRIBUTION_FACTOR = 0.5;

export interface StandardToBasicConverterOptions extends ConverterOptions {
  combineEmissive: boolean;
  /**
   * Multiplies the color to stand in for the missing lighting. Channels are clamped to 1 after it.
   * Default: 1.3. Pass 1 to keep the color.
   */
  brightnessFactor: number;
}

export class StandardToBasicConverter {
  public static convert(
    standardMaterial: MeshStandardMaterial,
    options: Partial<StandardToBasicConverterOptions> = {},
  ): MeshBasicMaterial {
    const config = {
      preserveName: true,
      copyUserData: true,
      disposeOriginal: false,
      combineEmissive: true,
      brightnessFactor: 1.3,
      ...options,
    };

    const basicMaterial = new MeshBasicMaterial();

    copyCommonProperties(standardMaterial, basicMaterial, config);
    this.convertColorProperties(standardMaterial, basicMaterial, config);
    this.convertTextureMaps(standardMaterial, basicMaterial);

    if (config.disposeOriginal) {
      standardMaterial.dispose();
    }

    basicMaterial.needsUpdate = true;
    return basicMaterial;
  }

  private static convertColorProperties(
    source: MeshStandardMaterial,
    target: MeshBasicMaterial,
    config: Required<StandardToBasicConverterOptions>,
  ): void {
    target.color = source.color.clone();
    target.color.multiplyScalar(config.brightnessFactor);

    if (source.metalness > 0) {
      const metalnessBrightness = 1 + source.metalness * METALNESS_BRIGHTNESS_FACTOR;
      target.color.multiplyScalar(metalnessBrightness);
    }

    if (config.combineEmissive) {
      const emissiveContribution = source.emissive
        .clone()
        .multiplyScalar(source.emissiveIntensity * EMISSIVE_CONTRIBUTION_FACTOR);
      target.color.add(emissiveContribution);
    }

    target.color.r = Math.min(target.color.r, 1.0);
    target.color.g = Math.min(target.color.g, 1.0);
    target.color.b = Math.min(target.color.b, 1.0);
  }

  private static convertTextureMaps(source: MeshStandardMaterial, target: MeshBasicMaterial): void {
    copyBaseMaps(source, target);

    if (source.envMap) {
      target.envMap = source.envMap;
      target.reflectivity = source.metalness;
    }

    if (source.metalnessMap) {
      target.specularMap = source.metalnessMap;
    }
  }
}
