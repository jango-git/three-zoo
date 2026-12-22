import { clampFov, verticalFovFromHorizontal } from "./fovMath.js";
import { FovPolicyFit } from "./FovPolicyFit.js";

/**
 * Keeps the target frustum visible like {@link FovPolicyFit}, but never opens either FOV past its
 * maximum. Where a maximum takes over, the view crops the target rect.
 */
export class FovPolicyFitLimited extends FovPolicyFit {
  private maximumFovHorizontalInternal: number;
  private maximumFovVerticalInternal: number;

  /**
   * @param fovHorizontal - Target horizontal FOV. Clamped to 1-179 degrees.
   * @param fovVertical - Target vertical FOV. Clamped to 1-179 degrees.
   * @param maximumFovHorizontal - Upper limit of the horizontal FOV. Clamped to 1-179 degrees.
   * @param maximumFovVertical - Upper limit of the vertical FOV. Clamped to 1-179 degrees.
   */
  constructor(
    fovHorizontal: number,
    fovVertical: number,
    maximumFovHorizontal: number,
    maximumFovVertical: number,
  ) {
    super(fovHorizontal, fovVertical);
    this.maximumFovHorizontalInternal = clampFov(maximumFovHorizontal);
    this.maximumFovVerticalInternal = clampFov(maximumFovVertical);
  }

  /** Upper limit of the horizontal FOV. */
  public get maximumFovHorizontal(): number {
    return this.maximumFovHorizontalInternal;
  }

  /** Upper limit of the vertical FOV. */
  public get maximumFovVertical(): number {
    return this.maximumFovVerticalInternal;
  }

  /** Clamped to 1-179 degrees. */
  public set maximumFovHorizontal(value: number) {
    this.maximumFovHorizontalInternal = clampFov(value);
  }

  /** Clamped to 1-179 degrees. */
  public set maximumFovVertical(value: number) {
    this.maximumFovVerticalInternal = clampFov(value);
  }

  public override calculateFov(aspect: number): number {
    return Math.min(
      super.calculateFov(aspect),
      this.maximumFovVerticalInternal,
      verticalFovFromHorizontal(this.maximumFovHorizontalInternal, aspect),
    );
  }

  public override clone(): FovPolicyFitLimited {
    return new FovPolicyFitLimited(
      this.fovHorizontal,
      this.fovVertical,
      this.maximumFovHorizontalInternal,
      this.maximumFovVerticalInternal,
    );
  }
}
