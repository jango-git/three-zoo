import { clampFov } from "./fovMath.js";
import { FovPolicy } from "./FovPolicy.js";

/** Base class for FOV policies with a target angle along each side of the view. */
export abstract class FovPolicyRect extends FovPolicy {
  private fovHorizontalInternal: number;
  private fovVerticalInternal: number;

  /**
   * @param fovHorizontal - Target horizontal FOV. Clamped to 1-179 degrees.
   * @param fovVertical - Target vertical FOV. Clamped to 1-179 degrees.
   */
  constructor(fovHorizontal: number, fovVertical: number) {
    super();
    this.fovHorizontalInternal = clampFov(fovHorizontal);
    this.fovVerticalInternal = clampFov(fovVertical);
  }

  /** Target horizontal FOV. */
  public get fovHorizontal(): number {
    return this.fovHorizontalInternal;
  }

  /** Target vertical FOV. */
  public get fovVertical(): number {
    return this.fovVerticalInternal;
  }

  /** Clamped to 1-179 degrees. */
  public set fovHorizontal(value: number) {
    this.fovHorizontalInternal = clampFov(value);
  }

  /** Clamped to 1-179 degrees. */
  public set fovVertical(value: number) {
    this.fovVerticalInternal = clampFov(value);
  }
}
