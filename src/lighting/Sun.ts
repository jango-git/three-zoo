import type { OrthographicCamera, Texture } from "three";
import { Box3, DirectionalLight, Matrix4, PerspectiveCamera, Spherical, Vector3 } from "three";

import type { HDRPixel } from "./hdrData.js";
import { forEachHDRPixel, setFromHDRColor } from "./hdrData.js";

/** Depth of the clip space that lies in front of the camera with the usual and the reversed depth buffer */
const CLIP_DEPTH = 0.5;

export interface SunCameraShadowOptions {
  /**
   * Distance from the camera, along its view direction, up to which shadows are drawn. The shadow map
   * covers less ground with a shorter distance, so its texels are smaller. Default: the camera's `far`.
   */
  maxDistance?: number;
  /**
   * How far from the covered part of the view toward the sun an object still casts a shadow into
   * it. Default: 0, which drops the shadows of objects outside the bounds of that part.
   */
  casterDistance?: number;
}

/**
 * Directional light with spherical positioning and HDR environment support.
 */
export class Sun extends DirectionalLight {
  private readonly tempTarget = new Vector3();
  private readonly tempInverseMatrix = new Matrix4();
  private readonly tempCorners = Array.from({ length: 8 }, () => new Vector3());
  private readonly tempBox3 = new Box3();
  private readonly tempSpherical = new Spherical();

  public get distance(): number {
    return this.position.length();
  }

  /** Spherical phi in radians: 0 at the zenith, PI / 2 at the horizon. */
  public get elevation(): number {
    return this.tempSpherical.setFromVector3(this.position).phi;
  }

  /** Spherical theta. */
  public get azimuth(): number {
    return this.tempSpherical.setFromVector3(this.position).theta;
  }

  public set distance(value: number) {
    this.tempSpherical.setFromVector3(this.position);
    this.position.setFromSphericalCoords(value, this.tempSpherical.phi, this.tempSpherical.theta);
  }

  /** @param value - Spherical phi in radians: 0 at the zenith, PI / 2 at the horizon. */
  public set elevation(value: number) {
    this.tempSpherical.setFromVector3(this.position);
    this.position.setFromSphericalCoords(
      this.tempSpherical.radius,
      value,
      this.tempSpherical.theta,
    );
  }

  /** @param value - Spherical theta in radians. */
  public set azimuth(value: number) {
    this.tempSpherical.setFromVector3(this.position);
    this.position.setFromSphericalCoords(this.tempSpherical.radius, this.tempSpherical.phi, value);
  }

  /**
   * @param elevation - Spherical phi in radians: 0 at the zenith, PI / 2 at the horizon.
   * @param azimuth - Spherical theta in radians.
   */
  public setPosition(elevation: number, azimuth: number, distance = 1): void {
    this.position.setFromSphericalCoords(distance, elevation, azimuth);
  }

  /** Fits the shadow camera to a box in world space. */
  public configureShadowsForBoundingBox(box3: Box3): void {
    const { min, max } = box3;
    this.tempCorners.forEach((corner, index) => {
      corner.set(
        (index & 1) === 0 ? min.x : max.x,
        (index & 2) === 0 ? min.y : max.y,
        (index & 4) === 0 ? min.z : max.z,
      );
    });
    this.fitShadowCameraToCorners(0);
  }

  /**
   * Fits the shadow camera to the view of a perspective or orthographic camera.
   *
   * Reads the projection matrix of `sceneCamera`, `zoom` and `setViewOffset` included, so call its
   * `updateProjectionMatrix()` before this after changing the projection.
   */
  public configureShadowsForCamera(
    sceneCamera: PerspectiveCamera | OrthographicCamera,
    options: SunCameraShadowOptions = {},
  ): void {
    const { near } = sceneCamera;
    const far = Math.max(near, Math.min(sceneCamera.far, options.maxDistance ?? Infinity));

    sceneCamera.updateWorldMatrix(true, false);
    this.tempCorners.forEach((corner, index) => {
      const depth = (index & 4) === 0 ? near : far;
      corner
        .set((index & 1) === 0 ? -1 : 1, (index & 2) === 0 ? -1 : 1, CLIP_DEPTH)
        .applyMatrix4(sceneCamera.projectionMatrixInverse);
      if (sceneCamera instanceof PerspectiveCamera) {
        corner.multiplyScalar(-depth / corner.z);
      } else {
        corner.z = -depth;
      }
      corner.applyMatrix4(sceneCamera.matrixWorld);
    });
    this.fitShadowCameraToCorners(options.casterDistance ?? 0);
  }

  /**
   * Sets direction, color, and intensity in a single call.
   *
   * @param texture - Must have float or half float RGBA image data.
   * @param intensityScale - Multiplied by pixel luminance.
   */
  public setFromHDRTexture(texture: Texture, intensityScale = 1, distance = 1): void {
    const pixel = findBrightestPixel(texture);
    setFromHDRColor(this.color, pixel);
    this.intensity = pixel.luminance * intensityScale;
    this.setDirectionFromPixel(pixel, distance);
  }

  /** @param texture - Must have float or half float RGBA image data. */
  public setColorFromHDRTexture(texture: Texture): void {
    setFromHDRColor(this.color, findBrightestPixel(texture));
  }

  /**
   * Intensity equals the luminance of the brightest pixel.
   *
   * @param texture - Must have float or half float RGBA image data.
   */
  public setIntensityFromHDRTexture(texture: Texture, scale = 1): void {
    this.intensity = findBrightestPixel(texture).luminance * scale;
  }

  /** @param texture - Must have float or half float RGBA image data. */
  public setDirectionFromHDRTexture(texture: Texture, distance = 1): void {
    this.setDirectionFromPixel(findBrightestPixel(texture), distance);
  }

  /** Follows the equirectangular mapping of three: rows go from the zenith down, columns around it. */
  private setDirectionFromPixel({ u, v }: HDRPixel, distance: number): void {
    this.setPosition(v * Math.PI, -u * Math.PI * 2 - Math.PI / 2, distance);
  }

  /**
   * Turns the light toward its target and bounds `tempCorners`, given in world space, with the
   * shadow camera, its near plane moved toward the light by `casterDistance`.
   */
  private fitShadowCameraToCorners(casterDistance: number): void {
    this.target.updateWorldMatrix(true, false);
    this.lookAt(this.target.getWorldPosition(this.tempTarget));
    this.updateWorldMatrix(true, false);

    this.tempInverseMatrix.copy(this.matrixWorld).invert();
    for (const corner of this.tempCorners) {
      corner.applyMatrix4(this.tempInverseMatrix);
    }
    const { min, max } = this.tempBox3.setFromPoints(this.tempCorners);

    const camera = this.shadow.camera;
    camera.left = min.x;
    camera.right = max.x;
    camera.bottom = min.y;
    camera.top = max.y;
    camera.near = -max.z - casterDistance;
    camera.far = -min.z;

    camera.updateWorldMatrix(true, false);
    camera.updateProjectionMatrix();
  }
}

function findBrightestPixel(texture: Texture): HDRPixel {
  const brightest: HDRPixel = { r: 0, g: 0, b: 0, luminance: -Infinity, u: 0, v: 0 };
  forEachHDRPixel(texture, (pixel) => {
    if (pixel.luminance > brightest.luminance) {
      Object.assign(brightest, pixel);
    }
  });
  return brightest;
}
