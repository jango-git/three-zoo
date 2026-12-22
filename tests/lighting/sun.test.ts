import type { Camera } from "three";
import { Box3, OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { Sun } from "../../src/index.js";
import type { SunCameraShadowOptions } from "../../src/lighting/Sun.js";
import { expectVector, worldAxis, worldPosition } from "../helpers/world.js";

const SIGNS = [-1, 1];

function createSun(): Sun {
  const sun = new Sun();
  sun.setPosition(0.8, 0.5, 10);
  return sun;
}

function createCamera(far = 1000): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, 1.7, 0.1, far);
  camera.position.set(3, 4, 5);
  camera.lookAt(0, 0, 0);
  return camera;
}

function shadowWidth(
  camera: PerspectiveCamera | OrthographicCamera,
  options?: SunCameraShadowOptions,
): number {
  const sun = createSun();
  sun.configureShadowsForCamera(camera, options);
  return sun.shadow.camera.right - sun.shadow.camera.left;
}

/** Expects the shadow map to take in the whole view, seen along the light. */
function expectViewCovered(sun: Sun, camera: Camera): void {
  const { camera: shadowCamera } = sun.shadow;
  const direction = worldPosition(sun.target).sub(worldPosition(sun)).normalize();
  expectVector(worldAxis(sun, 0, 0, -1), direction);

  const toLight = sun.matrixWorld.clone().invert();
  camera.updateMatrixWorld();
  for (const x of SIGNS) {
    for (const y of SIGNS) {
      for (const z of SIGNS) {
        const corner = new Vector3(x, y, z).unproject(camera).applyMatrix4(toLight);
        corner.applyMatrix4(shadowCamera.projectionMatrix);
        expect(Math.max(...corner.toArray().map(Math.abs))).toBeLessThan(1 + 1e-3);
      }
    }
  }
}

describe("Sun position", () => {
  it("is read and set by elevation, azimuth and distance", () => {
    const sun = createSun();
    const expectPosition = (elevation: number, azimuth: number, distance: number): void => {
      const expected = new Vector3().setFromSphericalCoords(distance, elevation, azimuth);
      expectVector(sun.position, expected);
      expect(sun.elevation).toBeCloseTo(elevation);
      expect(sun.azimuth).toBeCloseTo(azimuth);
      expect(sun.distance).toBeCloseTo(distance);
    };
    expectPosition(0.8, 0.5, 10);
    for (const [elevation, azimuth, distance] of [
      [1.1, -0.4, 3],
      [0.6, 2, 7],
    ]) {
      sun.position.setFromSphericalCoords(5, 1, 1);
      sun.distance = distance;
      expectPosition(1, 1, distance);
      sun.position.setFromSphericalCoords(5, 1, 1);
      sun.elevation = elevation;
      expectPosition(elevation, 1, 5);
      sun.position.setFromSphericalCoords(5, 1, 1);
      sun.azimuth = azimuth;
      expectPosition(1, azimuth, 5);
    }
  });
});

describe("Sun.configureShadowsForCamera", () => {
  it("covers the view of a perspective camera, zoom and view offset included", () => {
    const camera = createCamera(50);
    const sun = createSun();
    sun.target.position.set(20, 0, -10);
    sun.configureShadowsForCamera(camera);
    expectViewCovered(sun, camera);

    camera.position.x += 5;
    camera.zoom = 3;
    camera.updateProjectionMatrix();
    sun.configureShadowsForCamera(camera);
    expectViewCovered(sun, camera);

    camera.setViewOffset(100, 100, 0, 0, 20, 20);
    sun.configureShadowsForCamera(camera);
    expectViewCovered(sun, camera);
  });

  it("covers the view of an orthographic camera and follows its zoom", () => {
    const camera = new OrthographicCamera(-2, 2, 1, -1, 0.1, 20);
    const sun = createSun();
    sun.configureShadowsForCamera(camera);
    expectViewCovered(sun, camera);
    const width = shadowWidth(camera);
    camera.zoom = 2;
    camera.updateProjectionMatrix();
    expect(shadowWidth(camera)).toBeLessThan(width);
  });

  it("covers the view up to maxDistance like a camera with that far plane", () => {
    expect(shadowWidth(createCamera(), { maxDistance: 50 })).toBeCloseTo(
      shadowWidth(createCamera(50)),
      2,
    );
  });

  it("moves the near plane toward the sun by casterDistance", () => {
    const sun = createSun();
    sun.configureShadowsForCamera(createCamera(50));
    const { near, far } = sun.shadow.camera;
    sun.configureShadowsForCamera(createCamera(50), { casterDistance: 30 });
    expect(sun.shadow.camera.near).toBeCloseTo(near - 30);
    expect(sun.shadow.camera.far).toBeCloseTo(far);
  });
});

describe("Sun.configureShadowsForBoundingBox", () => {
  it("fits the shadow camera to the box", () => {
    const sun = new Sun();
    sun.setPosition(Math.PI / 2, 0, 10);
    sun.configureShadowsForBoundingBox(new Box3(new Vector3(-1, -2, -3), new Vector3(1, 2, 3)));
    const { left, right, bottom, top, near, far } = sun.shadow.camera;
    [left, right, bottom, top, near, far].forEach((value, index) => {
      expect(value).toBeCloseTo([-1, 1, -2, 2, 7, 13][index]);
    });
  });
});
