import { DataTexture, DataUtils, FloatType, HalfFloatType, RGBAFormat } from "three";

type Color = readonly [red: number, green: number, blue: number];

/** Equirectangular map with its first row at the zenith. */
export function createHDRTexture(
  width: number,
  height: number,
  colorAt: (x: number, y: number) => Color,
  type: typeof FloatType | typeof HalfFloatType = FloatType,
): DataTexture {
  const values: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      values.push(...colorAt(x, y), 1);
    }
  }
  const data =
    type === HalfFloatType
      ? new Uint16Array(values.map((value) => DataUtils.toHalfFloat(value)))
      : new Float32Array(values);
  return new DataTexture(data, width, height, RGBAFormat, type);
}
