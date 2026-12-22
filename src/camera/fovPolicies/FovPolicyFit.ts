import { verticalFovFromHorizontal } from "./fovMath.js";
import { FovPolicyRect } from "./FovPolicyRect.js";

/**
 * Keeps the target frustum fully visible at any aspect ratio, like CSS object-fit: contain.
 *
 * Takes the wider of the two vertical FOVs implied by the horizontal and vertical targets, so
 * both target angles are always contained (the view may show more than the target rect).
 */
export class FovPolicyFit extends FovPolicyRect {
  public calculateFov(aspect: number): number {
    return Math.max(this.fovVertical, verticalFovFromHorizontal(this.fovHorizontal, aspect));
  }

  public clone(): FovPolicyFit {
    return new FovPolicyFit(this.fovHorizontal, this.fovVertical);
  }
}
