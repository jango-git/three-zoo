import { EPSILON } from "./ikMath.js";

/** Value that follows a target smoothly and without overshoot, from any velocity. */
export class CriticalSpring {
  public value = 0;

  private velocity = 0;

  public reset(): void {
    this.value = 0;
    this.velocity = 0;
  }

  /**
   * Critically damped spring, solved exactly for the time step:
   * `x = target + (e + (v + rate * e) * t) * exp(-rate * t)` with `e` the distance from the target.
   */
  public approach(target: number, rate: number, deltaTime: number): void {
    const distance = this.value - target;
    const change = (this.velocity + rate * distance) * deltaTime;
    const decay = Math.exp(-rate * deltaTime);
    this.value = target + (distance + change) * decay;
    this.velocity = (this.velocity - rate * change) * decay;
    if (Math.abs(this.value - target) < EPSILON && Math.abs(this.velocity) < EPSILON) {
      this.value = target;
      this.velocity = 0;
    }
  }
}
