import { verticalFovFromHorizontal } from "./fovMath.js";
import { FovPolicyRect } from "./FovPolicyRect.js";

/**
 * Preserves the horizontal FOV in landscape (aspect > 1) and the vertical FOV in portrait.
 * At aspect 1 both FOVs are the same angle, so the FOV changes smoothly across a square view
 * only when `fovHorizontal` equals `fovVertical`; otherwise it jumps between them there.
 */
export class FovPolicyHybrid extends FovPolicyRect {
  public calculateFov(aspect: number): number {
    return aspect > 1 ? verticalFovFromHorizontal(this.fovHorizontal, aspect) : this.fovVertical;
  }

  public clone(): FovPolicyHybrid {
    return new FovPolicyHybrid(this.fovHorizontal, this.fovVertical);
  }
}
