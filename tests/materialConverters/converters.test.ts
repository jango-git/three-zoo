import type { Material } from "three";
import {
  AlwaysDepth,
  Color,
  CustomBlending,
  DoubleSide,
  EqualStencilFunc,
  InvertStencilOp,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MeshToonMaterial,
  ObjectSpaceNormalMap,
  OneFactor,
  Plane,
  ReplaceStencilOp,
  SubtractEquation,
  Texture,
  ZeroFactor,
  ZeroStencilOp,
} from "three";
import { describe, expect, it, vi } from "vitest";

import {
  BasicToPhysicalConverter,
  StandardToBasicConverter,
  StandardToLambertConverter,
  StandardToPhongConverter,
  StandardToPhysicalConverter,
  StandardToToonConverter,
} from "../../src/index.js";

/** Settings of a material that do not depend on its shading, none at its default */
const COMMON = {
  name: "surface",
  visible: false,
  side: DoubleSide,
  shadowSide: DoubleSide,
  forceSinglePass: true,
  vertexColors: true,
  dithering: true,
  precision: "mediump",
  transparent: true,
  opacity: 0.5,
  alphaTest: 0.25,
  alphaHash: true,
  alphaToCoverage: true,
  premultipliedAlpha: true,
  toneMapped: false,
  colorWrite: false,
  depthTest: false,
  depthWrite: false,
  depthFunc: AlwaysDepth,
  polygonOffset: true,
  polygonOffsetFactor: 2,
  polygonOffsetUnits: 3,
  stencilWrite: true,
  stencilFunc: EqualStencilFunc,
  stencilRef: 7,
  stencilWriteMask: 1,
  stencilFuncMask: 2,
  stencilFail: ReplaceStencilOp,
  stencilZFail: InvertStencilOp,
  stencilZPass: ZeroStencilOp,
  clipIntersection: true,
  clipShadows: true,
  blending: CustomBlending,
  blendSrc: OneFactor,
  blendDst: ZeroFactor,
  blendEquation: SubtractEquation,
  blendSrcAlpha: ZeroFactor,
  blendDstAlpha: OneFactor,
  blendEquationAlpha: SubtractEquation,
  wireframe: true,
  wireframeLinewidth: 4,
  wireframeLinecap: "square",
  wireframeLinejoin: "bevel",
  fog: false,
} as const;

const BASE_SCALES = { lightMapIntensity: 0.6, aoMapIntensity: 0.7 };
const SURFACE_SCALES = { bumpScale: 3, displacementScale: 5, displacementBias: 0.2 };

const BASE_MAPS = ["map", "alphaMap", "lightMap", "aoMap"] as const;
const SURFACE_MAPS = [
  ...BASE_MAPS,
  "emissiveMap",
  "normalMap",
  "bumpMap",
  "displacementMap",
] as const;

function readProperty(material: Material, key: string): unknown {
  return (material as unknown as Record<string, unknown>)[key];
}

function createStandard(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({
    ...COMMON,
    color: new Color(0.4, 0.5, 0.6),
    emissive: new Color(0.1, 0.2, 0.3),
    emissiveIntensity: 2,
    metalness: 0.5,
    roughness: 0.75,
    flatShading: true,
    normalMapType: ObjectSpaceNormalMap,
    envMapIntensity: 0.4,
    ...BASE_SCALES,
    ...SURFACE_SCALES,
    clippingPlanes: [new Plane()],
  });
  material.normalScale.set(0.3, 0.4);
  for (const key of [...SURFACE_MAPS, "envMap", "metalnessMap", "roughnessMap"] as const) {
    material[key] = new Texture();
  }
  material.userData = { layer: 3 };
  return material;
}

function createBasic(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({
    ...COMMON,
    ...BASE_SCALES,
    color: new Color(0.4, 0.5, 0.6),
  });
  for (const key of [...BASE_MAPS, "envMap"] as const) {
    material[key] = new Texture();
  }
  material.userData = { layer: 3 };
  material.clippingPlanes = [new Plane()];
  return material;
}

interface CommonOptions {
  preserveName?: boolean;
  copyUserData?: boolean;
  disposeOriginal?: boolean;
}

function createCase<S extends Material>(
  name: string,
  create: () => S,
  convert: (source: S, options?: CommonOptions) => Material,
  type: new () => Material,
) {
  return {
    name,
    type,
    run: (options?: CommonOptions, listen?: (source: Material) => void) => {
      const source = create();
      listen?.(source);
      return { source: source as Material, target: convert(source, options) };
    },
  };
}

describe.each([
  createCase(
    "StandardToBasic",
    createStandard,
    (source, options) => StandardToBasicConverter.convert(source, options),
    MeshBasicMaterial,
  ),
  createCase(
    "StandardToLambert",
    createStandard,
    (source, options) => StandardToLambertConverter.convert(source, options),
    MeshLambertMaterial,
  ),
  createCase(
    "StandardToPhong",
    createStandard,
    (source, options) => StandardToPhongConverter.convert(source, options),
    MeshPhongMaterial,
  ),
  createCase(
    "StandardToToon",
    createStandard,
    (source, options) => StandardToToonConverter.convert(source, options),
    MeshToonMaterial,
  ),
  createCase(
    "StandardToPhysical",
    createStandard,
    (source, options) => StandardToPhysicalConverter.convert(source, options),
    MeshPhysicalMaterial,
  ),
  createCase(
    "BasicToPhysical",
    createBasic,
    (source, options) => BasicToPhysicalConverter.convert(source, options),
    MeshPhysicalMaterial,
  ),
])("$name", ({ type, run }) => {
  it("carries over the settings that do not depend on shading, and the base maps", () => {
    const { source, target } = run();
    expect(target).toBeInstanceOf(type);
    for (const [key, value] of Object.entries({ ...COMMON, ...BASE_SCALES })) {
      expect(readProperty(target, key), key).toBe(value);
    }
    for (const key of BASE_MAPS) {
      expect(readProperty(target, key), key).toBe(readProperty(source, key));
    }
    expect(target.userData).toEqual({ layer: 3 });
    expect(target.userData).not.toBe(source.userData);
    const planes = target.clippingPlanes as Plane[];
    expect(planes).toHaveLength(1);
    expect(planes[0]).not.toBe((source.clippingPlanes as Plane[])[0]);
  });

  it("follows the options for the name, user data and disposal", () => {
    const listener = vi.fn();
    const { target } = run(
      { preserveName: false, copyUserData: false, disposeOriginal: true },
      (source) => {
        source.addEventListener("dispose", listener);
      },
    );
    expect(target.name).toBe("");
    expect(target.userData).toEqual({});
    expect(listener).toHaveBeenCalledTimes(1);

    const kept = vi.fn();
    run(undefined, (source) => {
      source.addEventListener("dispose", kept);
    });
    expect(kept).not.toHaveBeenCalled();
  });
});

describe("converters with a three that has constant blending", () => {
  it.runIf("blendColor" in new MeshBasicMaterial())("carry over its color and alpha", () => {
    const source = createStandard();
    Object.assign(source, { blendColor: new Color(1, 0.5, 0), blendAlpha: 0.3 });
    const target = StandardToBasicConverter.convert(source);
    expect((readProperty(target, "blendColor") as Color).toArray()).toEqual([1, 0.5, 0]);
    expect(readProperty(target, "blendAlpha")).toBe(0.3);
  });
});

describe("converters to lit materials", () => {
  it.each([
    StandardToLambertConverter,
    StandardToPhongConverter,
    StandardToToonConverter,
    StandardToPhysicalConverter,
  ])("$name carries over the surface maps", (converter) => {
    const source = createStandard();
    const target = converter.convert(source);
    for (const key of [...SURFACE_MAPS, ...Object.keys(SURFACE_SCALES), "normalMapType"]) {
      expect(readProperty(target, key), key).toBe(readProperty(source, key));
    }
    expect(target.normalScale.toArray()).toEqual([0.3, 0.4]);
    expect(target.normalScale).not.toBe(source.normalScale);
    expect(target.emissive.equals(source.emissive)).toBe(true);
    expect(target.emissiveIntensity).toBe(2);
  });

  it.each([StandardToLambertConverter, StandardToPhongConverter])(
    "$name darkens metals and reflects by metalness",
    (converter) => {
      const source = createStandard();
      source.roughness = 0.5;
      const target = converter.convert(source);
      expect(target.color.r).toBeCloseTo(source.color.r * 0.85);
      expect(target.envMap).toBe(source.envMap);
      expect(target.reflectivity).toBeCloseTo(0.6);
      expect(target.flatShading).toBe(true);
    },
  );
});

describe("StandardToLambertConverter", () => {
  it("adjusts the color of rough surfaces", () => {
    const source = new MeshStandardMaterial({ color: new Color(0.4, 0.5, 0.6), roughness: 1 });
    const { color } = StandardToLambertConverter.convert(source, { roughnessColorFactor: 0.5 });
    expect(color.r).toBeCloseTo(0.4 * (0.5 + 0.2));
  });
});

describe("StandardToPhongConverter", () => {
  it("shines by the smoothness, with the color of the metal", () => {
    const source = createStandard();
    const metal = StandardToPhongConverter.convert(source, {
      maxShininess: 80,
      specularIntensity: 0.8,
    });
    expect(metal.shininess).toBeCloseTo(0.25 * 80);
    expect(metal.specular.r).toBeCloseTo(source.color.r * 0.5 * 0.8);
    expect(metal.specularMap).toBe(source.metalnessMap);

    source.metalness = 0;
    const plastic = StandardToPhongConverter.convert(source, { specularIntensity: 0.8 });
    expect(plastic.specular.r).toBeCloseTo(0.8 * 0.25);
    expect(plastic.specular.g).toBeCloseTo(0.8 * 0.25);
  });
});

describe("StandardToToonConverter", () => {
  it("keeps the color and takes the gradient from the options", () => {
    const source = createStandard();
    const gradientMap = new Texture();
    const target = StandardToToonConverter.convert(source, { gradientMap });
    expect(target.color.equals(source.color)).toBe(true);
    expect(target.gradientMap).toBe(gradientMap);
  });
});

describe("converters to a physical material", () => {
  it("keep the metal and roughness of a standard one", () => {
    const source = createStandard();
    const target = StandardToPhysicalConverter.convert(source, { clearcoat: 0.5, ior: 1.2 });
    expect(target.color.equals(source.color)).toBe(true);
    expect(target.flatShading).toBe(true);
    expect(target.envMap).toBe(source.envMap);
    expect(target.envMapIntensity).toBe(0.4);
    expect([target.metalness, target.roughness]).toEqual([0.5, 0.75]);
    expect(target.roughnessMap).toBe(source.roughnessMap);
    expect(target.metalnessMap).toBe(source.metalnessMap);
    expect(target.clearcoat).toBe(0.5);
    expect(target.ior).toBeCloseTo(1.2);
    expect(target.transmission).toBe(0);
  });

  it("take what a basic one lacks from the options", () => {
    const source = createBasic();
    const target = BasicToPhysicalConverter.convert(source, {
      metalness: 0.2,
      roughness: 0.3,
      emissive: 0xff0000,
      emissiveIntensity: 3,
      sheen: 0.4,
      transmission: 0.6,
      clearcoatRoughness: 0.7,
    });
    expect(target.color.equals(source.color)).toBe(true);
    expect(target.envMap).toBe(source.envMap);
    expect(target.emissiveIntensity).toBe(3);
    expect([target.transmission, target.clearcoatRoughness]).toEqual([0.6, 0.7]);
    expect([target.metalness, target.roughness, target.sheen]).toEqual([0.2, 0.3, 0.4]);
    expect(target.emissive.getHex()).toBe(0xff0000);
  });
});

describe("StandardToBasicConverter", () => {
  it("stands in for the lighting with a brighter color, up to 1", () => {
    const source = new MeshStandardMaterial({ color: new Color(0.4, 0.5, 0.6), metalness: 0 });
    const convert = (brightnessFactor: number): Color =>
      StandardToBasicConverter.convert(source, { brightnessFactor }).color;
    expect(convert(1).equals(source.color)).toBe(true);
    expect(convert(9).toArray()).toEqual([1, 1, 1]);
    source.metalness = 0.5;
    expect(convert(1).r).toBeCloseTo(0.4 * 1.15);
  });

  it("adds half of the emission unless told not to", () => {
    const source = new MeshStandardMaterial({
      color: new Color(0.1, 0.1, 0.1),
      emissive: new Color(0.1, 0.2, 0.3),
      emissiveIntensity: 3,
      metalness: 0,
    });
    const convert = (combineEmissive: boolean): Color =>
      StandardToBasicConverter.convert(source, { brightnessFactor: 1, combineEmissive }).color;
    expect(convert(true).b).toBeCloseTo(0.1 + 0.3 * 3 * 0.5);
    expect(convert(false).b).toBeCloseTo(0.1);
  });

  it("reflects by the metalness", () => {
    const source = createStandard();
    const target = StandardToBasicConverter.convert(source);
    expect(target.envMap).toBe(source.envMap);
    expect(target.reflectivity).toBe(0.5);
    expect(target.specularMap).toBe(source.metalnessMap);
  });
});
