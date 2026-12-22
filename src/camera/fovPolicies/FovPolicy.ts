/**
 * Base class for FOV policies that derive a vertical FOV from the current aspect ratio.
 *
 * Changing the angles of a policy already set on a camera takes effect at the camera's next
 * `updateProjectionMatrix()`.
 */
export abstract class FovPolicy {
  /**
   * Vertical FOV in degrees for the given aspect ratio (width / height).
   *
   * The result is not clamped; the camera clamps it to a valid range before use.
   */
  public abstract calculateFov(aspect: number): number;

  public abstract clone(): FovPolicy;
}
