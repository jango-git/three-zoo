# three-zoo

[![npm](https://img.shields.io/npm/v/three-zoo.svg)](https://www.npmjs.com/package/three-zoo)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Reusable Three.js utilities. WebGL 1 compatible.

## API

- **IK**: `TwoBoneIK` (arm or leg), `ShoulderArmIK` (arm with a clavicle), `AimChainIK` (aim of a spine or head), `FootGroundingIK` (feet on uneven ground). See [Inverse kinematics](#inverse-kinematics).
- **Instanced Mesh Pool**: `InstancedMeshPool`, `InstancedMeshInstance`, `InstancedMeshGroup`. One mesh per geometry, material and tag, auto-grows capacity.
- **Lighting**: `Sun` (DirectionalLight with spherical positioning, shadow camera fitted to a bounding box or a camera view, direction and color from HDR), `SkyLight` (HemisphereLight that samples sky/ground from HDR).
- **Material Converters**: Standard to Basic/Lambert/Phong/Toon/Physical, Basic to Physical. Single static `convert()` call each.
- **EnhancedPerspectiveCamera**: PerspectiveCamera whose vertical FOV is derived from a `FovPolicy` and the current aspect ratio. Policies: `FovPolicyFixedVertical`, `FovPolicyFixedHorizontal`, `FovPolicyHybrid`, `FovPolicyHybridInverted`, `FovPolicyCover`, `FovPolicyFit`, `FovPolicyFitLimited`.
- **SceneTraversal**: static helpers for finding/filtering objects and materials by name, regex, or predicate.
- **SceneSorter**: assigns `renderOrder` by distance to a point (front-to-back or back-to-front).
- **SkinnedMeshBaker**: bakes a SkinnedMesh to static geometry at current pose or a specific animation frame.

## Install

```
npm install three-zoo
```

Peer dep: `three` >=0.157.0 <0.188.0

### Private members

The published code prefixes class members outside the API with `_private_`. A minifier shortens
them when given the prefix: terser `mangle: { properties: { regex: /^_private_/ } }`, esbuild
`--mangle-props=^_private_`.

## Inverse kinematics

The solvers correct the pose of an animated skeleton. They run after `AnimationMixer.update()` and
before rendering, from the hips outward: feet, which may lower the hips, then the aim of the spine, then hands. Positions,
directions and rotations are in world space.

```ts
import { AimChainIK, FootGroundingIK, PoseSnapshot, ShoulderArmIK } from "three-zoo";

const pose = new PoseSnapshot(skeleton.bones);
const spine = new AimChainIK([spine0, spine1, spine2]);
const arm = new ShoulderArmIK(clavicle, upperArm, forearm, hand);
const feet = new FootGroundingIK(
  hips,
  [
    { upperLeg: leftUpLeg, lowerLeg: leftLeg, foot: leftFoot, toe: leftToe },
    { upperLeg: rightUpLeg, lowerLeg: rightLeg, foot: rightFoot, toe: rightToe },
  ],
  { heightAt: (x, z) => terrain.heightAt(x, z) },
);

function update(deltaTime: number): void {
  pose.restore();
  mixer.update(deltaTime);
  pose.capture();

  feet.solve(character.position.y, deltaTime);
  spine.solveToPoint(muzzlePosition, barrelDirection, targetPosition);
  arm.solve({ position: gripPosition, rotation: gripRotation });
}
```

- `PoseSnapshot` is needed when a clip can pause or hold its last frame. The mixer does not rewrite
  unchanged bones, so the solvers would add to their own result every frame.
- Sample inputs that hang on the skeleton, such as `muzzlePosition` and `gripPosition`, right before
  the solver that uses them. An earlier solver may have moved them.
- An elbow or knee bends the way it does in the animation. Pass `pole` to direct it. For a limb that is
  straight in its first pose, call `setBendDirection()` once.
- In `FootGroundingIK` set `groundWeight` of each leg to 0 while its foot swings, and `lockWeight` to 1
  while the foot must not slide. By default all feet count as standing and none is locked. When the body
  moves or turns too far over locked feet, they step after it one at a time.
- Every solver has a `weight` for blending it in and out.
- With `matrixAutoUpdate` off, update the local matrices after `pose.capture()`, and call
  `updateMatrixWorld(true)` on the skeleton after the last solver.

## Development

```bash
npm install
npm run build
npm test
npm run lint
```

## License

MIT
