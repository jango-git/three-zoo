import type { Texture } from "three";
import { HemisphereLight } from "three";

import type { HDRColor, HDRPixel } from "./hdrData.js";
import { forEachHDRPixel, setFromHDRColor } from "./hdrData.js";

const SKY_SAMPLE_THRESHOLD = 0.25;
const GROUND_SAMPLE_THRESHOLD = 0.75;

export interface SkyLightOptions {
  /** Top N pixels by luminance. Default: 100. */
  skySampleCount?: number;
  /** Bottom N pixels by luminance. Default: 100. */
  groundSampleCount?: number;
}

/**
 * Hemisphere light with HDR environment map support for automatic sky/ground color extraction.
 */
export class SkyLight extends HemisphereLight {
  /** @param texture - Must have float or half float RGBA image data. */
  public setColorsFromHDRTexture(texture: Texture, options: SkyLightOptions = {}): void {
    const { skySampleCount = 100, groundSampleCount = 100 } = options;

    const skyPixels: HDRPixel[] = [];
    const groundPixels: HDRPixel[] = [];

    forEachHDRPixel(texture, (pixel) => {
      if (pixel.v < SKY_SAMPLE_THRESHOLD) {
        this.insertSorted(skyPixels, { ...pixel }, skySampleCount, true);
      } else if (pixel.v > GROUND_SAMPLE_THRESHOLD) {
        this.insertSorted(groundPixels, { ...pixel }, groundSampleCount, false);
      }
    });

    setFromHDRColor(this.color, this.averagePixels(skyPixels));
    setFromHDRColor(this.groundColor, this.averagePixels(groundPixels));
  }

  private insertSorted(
    array: HDRPixel[],
    pixel: HDRPixel,
    maxSize: number,
    sortDescending: boolean,
  ): void {
    if (array.length < maxSize) {
      array.push(pixel);
      array.sort((a, b) =>
        sortDescending ? b.luminance - a.luminance : a.luminance - b.luminance,
      );
    } else {
      const threshold = array[array.length - 1].luminance;
      const shouldInsert = sortDescending
        ? pixel.luminance > threshold
        : pixel.luminance < threshold;

      if (shouldInsert) {
        array.pop();
        array.push(pixel);
        array.sort((a, b) =>
          sortDescending ? b.luminance - a.luminance : a.luminance - b.luminance,
        );
      }
    }
  }

  private averagePixels(pixels: HDRPixel[]): HDRColor {
    if (pixels.length === 0) {
      return { r: 0.5, g: 0.5, b: 0.5 };
    }

    let totalR = 0;
    let totalG = 0;
    let totalB = 0;

    for (const pixel of pixels) {
      totalR += pixel.r;
      totalG += pixel.g;
      totalB += pixel.b;
    }

    return {
      r: totalR / pixels.length,
      g: totalG / pixels.length,
      b: totalB / pixels.length,
    };
  }
}
