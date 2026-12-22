# Changelog

Notable changes to three-zoo from 0.17.0 on. Versions follow semver; while the major is 0, a minor
release may break the API. Breaking changes are marked.

## 0.18.0 - 2026-12-22

### Changed

- `private` class members and members marked `@internal` are emitted with a `_private_` prefix,
  so that a minifier can shorten them. Add a property mangling rule for the prefix to the
  minifier of the app (terser `mangle: { properties: { regex: /^_private_/ } }`, esbuild
  `--mangle-props=^_private_`). Without the rule the minified code is larger than before. Code
  that reached into such members by name stops working.

- **Breaking:** `TwoBoneIK` takes its goal in `solve({ position, pole, rotation })` as world-space
  vectors and a quaternion. The constructor parameters `pole` and `target` and the property `target`
  are removed. Pass world positions of the objects that were used there.
- `TwoBoneIK` needs no pole. Without one the middle joint bends the way it does in the animated pose.
- **Breaking:** `TwoBoneIK` keeps the roll of the bones relative to the bend of the pose, so Mixamo
  rigs work without setup. `rootPoleTwist`, `rootPoleAxis`, `middlePoleTwist` and `middlePoleAxis` are
  removed, delete code that sets them.
- **Breaking:** `TwoBoneIK.epsilon` and `AimChainIK.epsilon` are removed.
- `TwoBoneIK.solve` takes less CPU time, more so the deeper the chain sits in the skeleton.
- **Breaking:** `SkyLight.setColorsFromHDRTexture` keeps the linear colors of the map. It used to
  gamma-encode them, which made the light brighter and paler than the map. The options `applyGamma`
  and `gamma` are removed.
- **Breaking:** `InstancedMeshPool` draws instances with different tags in separate meshes. Before,
  the tag of the first instance applied to all with the same geometry and material. Each tag
  costs a draw call.
- `InstancedMeshPool` doubles the capacity of a full mesh unless `capacityStep` is given. The
  default used to be a step of 8.
- `InstancedMeshPool` accepts any `Object3D` as the parent of its meshes, not only a `Scene`.
- **Breaking:** `SkinnedMeshBaker` gives the baked mesh the local transform of the source. Add it to
  the parent of the source and drop code that copied the transform. A baked mesh added to the source
  itself gets the transform twice.
- **Breaking:** `Sun.configureShadowsForCamera` reads the projection matrix of the camera. After
  changing `fov`, `aspect` or other projection settings, call `updateProjectionMatrix()` first.

### Added

- `FovPolicyFitLimited` keeps the target rect visible like `FovPolicyFit`, with upper limits for the
  horizontal and vertical FOV.
- `InstancedMeshPool` option `configureMesh` sets up each mesh the pool creates, e.g. its shadows and
  layers.
- `Sun.configureShadowsForCamera` options: `maxDistance` limits how far from the camera shadows
  reach, which sharpens them for a camera with a large `far`, and `casterDistance` keeps the shadows
  of objects between the sun and the view.
- `TwoBoneIK` turns the end bone to the `rotation` of the goal, with its own `rotationWeight`.
- `TwoBoneIK.maxExtension` keeps the middle joint from straightening, and `extensionSoftness` eases the
  chain into that limit.
- `TwoBoneIK.setBendDirection` tells which way a chain that starts out straight bends.
- `AimChainIK.solveToPoint` aims a ray carried by the chain, e.g. a gun barrel, at a point. `solve`
  misses near points, since the start of the ray moves as the chain turns.
- `AimChainIK.maxAngle` and `angleSoftness` limit the turn of the chain, e.g. for a head that looks at a
  target.
- `FootGroundingIK` stands the feet of a character on uneven ground: moves and tilts the feet,
  lowers the hips when a leg would not reach, and keeps standing feet from sliding and turning until
  they have to step after the body.
- `ShoulderArmIK` solves an arm and turns the clavicle toward targets the arm does not reach alone.
- `PoseSnapshot` holds the animated pose of bones, so that solvers do not build up on their own result
  while a clip is paused or held.
- `BoneTransform` sets and turns bones in world space.
- The IK solvers work with bones that have `matrixAutoUpdate` off, given their local matrices are up to
  date before a solve.
- `SceneTraversal.getObjectByName` takes an optional type and then skips objects of other types
  with the name.

### Fixed

- `TwoBoneIK` and `AimChainIK` work in a skeleton mirrored with a negative scale. Before, the bones
  turned the wrong way.
- `AimChainIK` no longer writes `NaN` rotations while the skeleton is scaled to 0.
- `TwoBoneIK` solves skeletons of any scale. Limbs shorter than about 3 mm in world units used to
  stay in their pose.
- `InstancedMeshInstance` setters with `flushTransform` write out earlier changes even when the value
  they set is the current one. Before, those changes stayed unwritten.
- `EnhancedPerspectiveCamera.lookAtMeshCenterOfMass` and `SkinnedMeshBaker.bakeAnimationFrame` work
  for a mesh that was moved since the last scene update. The camera looked past such a mesh, and the
  baked vertices were shifted.
- `SkinnedMeshBaker.bakeAnimationFrame` bakes the last frame for a time at or past the end of the
  clip. It used to start over from the first frame.
- `EnhancedPerspectiveCamera.copy` takes over the FOV policy of the source.
- `Sun` takes its direction from the center of the brightest HDR pixel instead of its corner.
- `StandardToLambertConverter` carries over bump and displacement maps, and it and
  `StandardToPhongConverter` the type of the normal map.
- `SceneTraversal.enumerateMaterialsUnique` replaces each material once. A mesh with two materials
  could get the replacement of a replacement.
- `InstancedMeshPool` keeps the properties set on a mesh when it grows. Before, everything but
  `renderOrder` was reset.
- `Sun.configureShadowsForCamera` takes `zoom` and `setViewOffset` of the camera into account.
- `SkinnedMeshBaker` keeps the normals and tangents of the model, turned with the pose. Before, it
  computed new normals, which changed hard and smooth edges.
- `SkinnedMeshBaker.bakeAnimationFrame` returns the skeleton to the pose it had.
- The material converters carry over `polygonOffset`, `toneMapped`, `alphaHash`, `shadowSide`,
  `colorWrite`, `premultipliedAlpha`, blend factors, stencil, clipping planes and the other settings
  that do not depend on the shading model.
- `SceneSorter.sortByDistanceToPoint` measures each mesh once, which makes sorting many meshes
  faster.
- `InstancedMeshInstance.isAlive` is false once its pool is destroyed. Before, the instance
  reported itself alive and its calls did nothing.
- `SceneResolver.resolveMeshByName` returns the first mesh with the name and skips other objects
  with that name. Before, it threw when the first object with the name was not a mesh.
- `SceneTraversal.filterObjects` and `filterMaterials` match every name with a global or sticky
  RegExp. Before, such a RegExp resumed at its `lastIndex` and skipped matches.

## 0.17.0 - 2026-11-16

### Added

- `TwoBoneIK.weight` blends the solved rotations of `root` and `middle` with their pose before
  `solve()`, as `AimChainIK.weight` does for its chain.

### Changed

- **Breaking:** `FovPolicyCover` and `FovPolicyFit` swap behavior to match CSS `object-fit` and
  laymur. `FovPolicyCover` now fills the view and crops the target rect, `FovPolicyFit` keeps the
  whole target rect visible. Code that used `FovPolicyCover` to show the whole target switches to
  `FovPolicyFit`, and the other way round.
- **Breaking:** `FovPolicy.calculateFov` is part of the published typings. A custom policy without
  it no longer compiles. Before, it compiled and the camera threw on creation.
- `Sun` and `SkyLight` decode half float HDR data, the default output of three's `RGBELoader`.
  They used to read the raw 16-bit codes, so a pixel of 1.0 gave an intensity of 15360. An
  `intensityScale` picked to compensate for that has to be reset. Float data reads as before, and
  8-bit RGBE data is still not supported.
- The `three` peer range is `>=0.157.0 <0.188.0`, up from `<0.180.0`. The library typechecks
  against the typings of three 0.181 and later, where `Texture.image` is `unknown`.
- `TwoBoneIK` warns about a pole axis parallel to the bone once per solver instead of on every
  `solve()`. The JSDoc of `rootPoleAxis` and `middlePoleAxis` explains the setup for Mixamo rigs,
  whose local Y runs along every bone.

### Fixed

- A new `InstancedMeshInstance` starts at the identity transform. It used to take the matrix of a
  removed instance whose slot it reused, and setting it to the origin had no effect.
- `InstancedMeshPool.sortInstances` reorders instances given in exactly reverse order. It used to
  leave them as they were.
