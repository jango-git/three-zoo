import { verticalFovFromHorizontal } from "./fovMath.js";
import { FovPolicyRect } from "./FovPolicyRect.js";

/**
 * Fills the viewport with the target frustum at any aspect ratio, like CSS object-fit: cover.
 *
 * Takes the narrower of the two vertical FOVs implied by the horizontal and vertical targets, so
 * neither target angle is ever exceeded (content outside the target rect is cropped).
 */
export class FovPolicyCover extends FovPolicyRect {
  public calculateFov(aspect: number): number {
    return Math.min(this.fovVertical, verticalFovFromHorizontal(this.fovHorizontal, aspect));
  }

  public clone(): FovPolicyCover {
    return new FovPolicyCover(this.fovHorizontal, this.fovVertical);
  }
}
