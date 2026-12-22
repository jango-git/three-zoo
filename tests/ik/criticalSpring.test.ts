import { describe, expect, it } from "vitest";

import { CriticalSpring } from "../../src/ik/CriticalSpring.js";

const RATE = 10;

function follow(spring: CriticalSpring, target: number, frames: number, deltaTime: number): number {
  for (let i = 0; i < frames; i++) {
    spring.approach(target, RATE, deltaTime);
  }
  return spring.value;
}

describe("CriticalSpring", () => {
  it("follows the curve of critical damping at any frame rate", () => {
    const expected = 1 - (1 + RATE * 0.2) * Math.exp(-RATE * 0.2);
    expect(follow(new CriticalSpring(), 1, 1, 0.2)).toBeCloseTo(expected, 9);
    expect(follow(new CriticalSpring(), 1, 20, 0.01)).toBeCloseTo(expected, 9);
  });

  it("keeps its velocity when the target changes", () => {
    const spring = new CriticalSpring();
    const before = follow(spring, 1, 10, 0.01);
    expect(follow(spring, before, 1, 0.01)).toBeGreaterThan(before + 0.01);
  });

  it("comes to rest exactly on the target, without a visible jump", () => {
    const spring = new CriticalSpring();
    let last = 0;
    for (let i = 0; i < 300; i++) {
      const value = follow(spring, 1, 1, 0.01);
      expect(value).toBeGreaterThanOrEqual(last);
      expect(value - last).toBeLessThan(0.05);
      last = value;
    }
    expect(last).toBe(1);
  });

  it("starts from rest at 0 after a reset", () => {
    const spring = new CriticalSpring();
    follow(spring, 1, 10, 0.01);
    spring.reset();
    expect(follow(spring, 0, 1, 0.01)).toBe(0);
  });
});
