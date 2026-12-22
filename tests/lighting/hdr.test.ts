import { FloatType, HalfFloatType } from "three";
import { describe, expect, it } from "vitest";

import { SkyLight, Sun } from "../../src/index.js";
import { createHDRTexture } from "../helpers/hdr.js";

describe.each([
  { name: "float", type: FloatType },
  { name: "half float", type: HalfFloatType },
] as const)("lights from a $name map", ({ type }) => {
  it("Sun takes direction, color and intensity of the brightest pixel", () => {
    const width = 32;
    const height = 16;
    for (const [column, row] of [
      [0, 3],
      [13, 7],
      [31, 12],
    ]) {
      const texture = createHDRTexture(
        width,
        height,
        (x, y) => (x === column && y === row ? [8, 4, 2] : [0.1, 0.1, 0.1]),
        type,
      );
      const sun = new Sun();
      sun.setFromHDRTexture(texture, 2, 3);

      /* The lookup three does for a direction in an equirectangular map, with rows from the top */
      const { x, y, z } = sun.position.clone().normalize();
      expect(Math.atan2(z, x) / (2 * Math.PI) + 0.5).toBeCloseTo((column + 0.5) / width, 5);
      expect(0.5 - Math.asin(y) / Math.PI).toBeCloseTo((row + 0.5) / height, 5);
      expect(sun.distance).toBeCloseTo(3);
      expect(sun.intensity).toBeCloseTo(2 * (8 * 0.2126 + 4 * 0.7152 + 2 * 0.0722), 3);
      expect(sun.color.toArray()).toEqual([1, 0.5, 0.25]);
    }
  });

  it("Sun takes each of them alone", () => {
    const texture = createHDRTexture(8, 4, (x) => (x === 6 ? [8, 4, 2] : [0, 0, 0]), type);
    const all = new Sun();
    all.setFromHDRTexture(texture, 2, 3);

    const sun = new Sun();
    const { x, y, z } = sun.position.clone();
    sun.setColorFromHDRTexture(texture);
    expect(sun.color.equals(all.color)).toBe(true);
    expect(sun.intensity).toBe(1);
    sun.setIntensityFromHDRTexture(texture, 2);
    expect(sun.intensity).toBe(all.intensity);
    expect(sun.position.toArray()).toEqual([x, y, z]);
    sun.setDirectionFromHDRTexture(texture, 3);
    expect(sun.position.equals(all.position)).toBe(true);
  });
});

describe("SkyLight", () => {
  it("takes the linear colors of the top and the bottom, scaled down to 1", () => {
    const texture = createHDRTexture(8, 8, (_x, y) => {
      if (y < 2) {
        return [0.125, 0.25, 0.5];
      }
      return y < 6 ? [100, 100, 100] : [4, 2, 1];
    });
    const light = new SkyLight();
    light.setColorsFromHDRTexture(texture);
    expect(light.color.toArray()).toEqual([0.125, 0.25, 0.5]);
    expect(light.groundColor.toArray()).toEqual([1, 0.5, 0.25]);
  });

  it("averages the brightest pixels of the sky and the darkest of the ground", () => {
    const values = [0.3, 0.1, 0.9, 0.2, 0.7, 0.4, 0.8, 0.6];
    const texture = createHDRTexture(8, 8, (x, y) => {
      const value = y === 0 || y === 7 ? values[x] : 0.5;
      return y < 4 ? [value, 0, 0] : [0, value, 0];
    });
    const light = new SkyLight();
    light.setColorsFromHDRTexture(texture, { skySampleCount: 3, groundSampleCount: 3 });
    expect(light.color.r).toBeCloseTo((0.9 + 0.8 + 0.7) / 3);
    expect(light.groundColor.g).toBeCloseTo((0.1 + 0.2 + 0.3) / 3);
  });
});
