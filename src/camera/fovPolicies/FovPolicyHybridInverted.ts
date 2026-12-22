import { verticalFovFromHorizontal } from "./fovMath.js";
import { FovPolicyRect } from "./FovPolicyRect.js";

/**
 * Preserves the vertical FOV in landscape (aspect > 1) and the horizontal FOV in portrait.
 * At aspect 1 both FOVs are the same angle, so the FOV changes smoothly across a square view
 * only when `fovHorizontal` equals `fovVertical`; otherwise it jumps between them there.
 */
export class FovPolicyHybridInverted extends FovPolicyRect {
  public calculateFov(aspect: number): number {
    return aspect > 1 ? this.fovVertical : verticalFovFromHorizontal(this.fovHorizontal, aspect);
  }

  public clone(): FovPolicyHybridInverted {
    return new FovPolicyHybridInverted(this.fovHorizontal, this.fovVertical);
  }
}
