import type { Color, Texture } from "three";
import { DataUtils, HalfFloatType, RGBAFormat } from "three";

const RGBA_CHANNEL_COUNT = 4;
const RGB_CHANNEL_COUNT = 3;

/** ITU-R BT.709 */
const LUMINANCE_R = 0.2126;
/** ITU-R BT.709 */
const LUMINANCE_G = 0.7152;
/** ITU-R BT.709 */
const LUMINANCE_B = 0.0722;

/** Image data of an HDR texture as loaded by `RGBELoader` or built with `DataTexture`. */
interface HDRImage {
  data: ArrayLike<number>;
  width: number;
  height: number;
}

/** Linear color, unbounded. */
export interface HDRColor {
  r: number;
  g: number;
  b: number;
}

/** Linear color of a pixel and the place of its center in the image, 0 to 1 from the first column and row. */
export interface HDRPixel extends HDRColor {
  luminance: number;
  u: number;
  v: number;
}

/**
 * Calls back for every pixel, row by row. The callback gets the same object each time.
 *
 * Half float data holds raw 16-bit codes and is decoded; float data is read as is.
 */
export function forEachHDRPixel(texture: Texture, callback: (pixel: HDRPixel) => void): void {
  /* `Texture.image` is typed `any` before three 0.181 and `unknown` from it on */
  const { data, width, height } = texture.image as HDRImage;
  const step = texture.format === RGBAFormat ? RGBA_CHANNEL_COUNT : RGB_CHANNEL_COUNT;
  const read =
    texture.type === HalfFloatType
      ? (index: number): number => DataUtils.fromHalfFloat(data[index])
      : (index: number): number => data[index];

  const pixel: HDRPixel = { r: 0, g: 0, b: 0, luminance: 0, u: 0, v: 0 };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = (y * width + x) * step;
      pixel.r = read(index);
      pixel.g = read(index + 1);
      pixel.b = read(index + 2);
      pixel.luminance = LUMINANCE_R * pixel.r + LUMINANCE_G * pixel.g + LUMINANCE_B * pixel.b;
      pixel.u = (x + 0.5) / width;
      pixel.v = (y + 0.5) / height;
      callback(pixel);
    }
  }
}

/** Sets `target` to the hue of `source`, scaled down to channels of at most 1. */
export function setFromHDRColor(target: Color, { r, g, b }: Readonly<HDRColor>): void {
  const scale = Math.max(r, g, b, 1);
  target.setRGB(r / scale, g / scale, b / scale);
}
