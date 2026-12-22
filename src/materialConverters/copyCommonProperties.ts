import type { Color, Material, Plane } from "three";

import type { ConverterOptions } from "./ConverterOptions.js";

/** Properties the mesh materials of three share on top of `Material` */
interface MeshMaterial extends Material {
  fog: boolean;
  wireframe: boolean;
  wireframeLinewidth: number;
  wireframeLinecap: string;
  wireframeLinejoin: string;
}

/** Constant blending of the three versions that have it */
interface ConstantBlending {
  blendColor: Color;
  blendAlpha: number;
}

/** Copies everything that does not depend on the shading model: visibility, blending, depth, stencil, clipping, wireframe */
export function copyCommonProperties(
  source: MeshMaterial,
  target: MeshMaterial,
  options: Pick<ConverterOptions, "preserveName" | "copyUserData">,
): void {
  if (options.preserveName) {
    target.name = source.name;
  }
  if (options.copyUserData) {
    target.userData = { ...source.userData };
  }

  target.visible = source.visible;
  target.side = source.side;
  target.shadowSide = source.shadowSide;
  target.forceSinglePass = source.forceSinglePass;
  target.vertexColors = source.vertexColors;
  target.fog = source.fog;
  target.toneMapped = source.toneMapped;
  target.dithering = source.dithering;
  target.precision = source.precision;

  target.wireframe = source.wireframe;
  target.wireframeLinewidth = source.wireframeLinewidth;
  target.wireframeLinecap = source.wireframeLinecap;
  target.wireframeLinejoin = source.wireframeLinejoin;

  target.transparent = source.transparent;
  target.opacity = source.opacity;
  target.alphaTest = source.alphaTest;
  target.alphaHash = source.alphaHash;
  target.alphaToCoverage = source.alphaToCoverage;
  target.premultipliedAlpha = source.premultipliedAlpha;

  copyBlending(source, target);

  target.colorWrite = source.colorWrite;
  target.depthTest = source.depthTest;
  target.depthWrite = source.depthWrite;
  target.depthFunc = source.depthFunc;
  target.polygonOffset = source.polygonOffset;
  target.polygonOffsetFactor = source.polygonOffsetFactor;
  target.polygonOffsetUnits = source.polygonOffsetUnits;

  target.stencilWrite = source.stencilWrite;
  target.stencilFunc = source.stencilFunc;
  target.stencilRef = source.stencilRef;
  target.stencilWriteMask = source.stencilWriteMask;
  target.stencilFuncMask = source.stencilFuncMask;
  target.stencilFail = source.stencilFail;
  target.stencilZFail = source.stencilZFail;
  target.stencilZPass = source.stencilZPass;

  copyClipping(source, target);
}

function copyBlending(
  source: Material & Partial<ConstantBlending>,
  target: Material & Partial<ConstantBlending>,
): void {
  target.blending = source.blending;
  target.blendSrc = source.blendSrc;
  target.blendDst = source.blendDst;
  target.blendEquation = source.blendEquation;
  target.blendSrcAlpha = source.blendSrcAlpha;
  target.blendDstAlpha = source.blendDstAlpha;
  target.blendEquationAlpha = source.blendEquationAlpha;
  if (source.blendColor !== undefined) {
    target.blendColor?.copy(source.blendColor);
    target.blendAlpha = source.blendAlpha;
  }
}

function copyClipping(source: Material, target: Material): void {
  const planes = source.clippingPlanes as Plane[] | null;
  if (planes !== null) {
    target.clippingPlanes = planes.map((plane) => plane.clone());
  }
  target.clipIntersection = source.clipIntersection;
  target.clipShadows = source.clipShadows;
}
