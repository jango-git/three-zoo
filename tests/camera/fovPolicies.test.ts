import { MathUtils } from "three";
import { describe, expect, it } from "vitest";

import type { FovPolicy } from "../../src/index.js";
import {
  FovPolicyCover,
  FovPolicyFit,
  FovPolicyFitLimited,
  FovPolicyFixedHorizontal,
  FovPolicyFixedVertical,
  FovPolicyHybrid,
  FovPolicyHybridInverted,
} from "../../src/index.js";

const ASPECTS = [0.3, 0.5, 1, 1.8, 2.5, 4];

function horizontalFov(verticalFov: number, aspect: number): number {
  const half = Math.atan(Math.tan(MathUtils.degToRad(verticalFov) / 2) * aspect);
  return MathUtils.radToDeg(half * 2);
}

function viewOf(policy: FovPolicy, aspect: number) {
  const vertical = policy.calculateFov(aspect);
  return { vertical, horizontal: horizontalFov(vertical, aspect) };
}

describe("fixed policies", () => {
  it("keep their FOV at any aspect", () => {
    for (const aspect of ASPECTS) {
      expect(viewOf(new FovPolicyFixedVertical(40), aspect).vertical).toBe(40);
      expect(viewOf(new FovPolicyFixedHorizontal(40), aspect).horizontal).toBeCloseTo(40);
    }
  });
});

describe("FovPolicyFit", () => {
  it("shows the whole target rect, with one side exact", () => {
    for (const aspect of ASPECTS) {
      const { vertical, horizontal } = viewOf(new FovPolicyFit(60, 50), aspect);
      expect(Math.min(vertical - 50, horizontal - 60)).toBeCloseTo(0);
    }
  });
});

describe("FovPolicyCover", () => {
  it("shows nothing past the target rect, with one side exact", () => {
    for (const aspect of ASPECTS) {
      const { vertical, horizontal } = viewOf(new FovPolicyCover(60, 50), aspect);
      expect(Math.max(vertical - 50, horizontal - 60)).toBeCloseTo(0);
    }
  });
});

describe("FovPolicyFitLimited", () => {
  it("equals FovPolicyFit while neither limit is reached", () => {
    const limited = new FovPolicyFitLimited(60, 50, 170, 170);
    for (const aspect of [0.5, 1, 1.8]) {
      expect(limited.calculateFov(aspect)).toBe(new FovPolicyFit(60, 50).calculateFov(aspect));
    }
  });

  it("stops at the maximum of each side", () => {
    const limited = new FovPolicyFitLimited(60, 50, 80, 90);
    expect(viewOf(limited, 0.3).vertical).toBeCloseTo(90);
    expect(viewOf(limited, 4).horizontal).toBeCloseTo(80);
  });
});

describe("hybrid policies", () => {
  it("choose the preserved side by the orientation", () => {
    const hybrid = new FovPolicyHybrid(60, 50);
    expect(viewOf(hybrid, 2).horizontal).toBeCloseTo(60);
    expect(viewOf(hybrid, 0.5).vertical).toBe(50);

    const inverted = new FovPolicyHybridInverted(60, 50);
    expect(viewOf(inverted, 2).vertical).toBe(50);
    expect(viewOf(inverted, 0.5).horizontal).toBeCloseTo(60);
  });
});

describe("every policy", () => {
  it.each([
    new FovPolicyFixedVertical(40),
    new FovPolicyFixedHorizontal(40),
    new FovPolicyFit(60, 50),
    new FovPolicyCover(60, 50),
    new FovPolicyHybrid(60, 50),
    new FovPolicyHybridInverted(60, 50),
    new FovPolicyFitLimited(60, 50, 80, 90),
  ])("$constructor.name clones into an equal policy of its type", (policy) => {
    const clone = policy.clone();
    expect(clone).not.toBe(policy);
    expect(clone).toBeInstanceOf(policy.constructor);
    for (const aspect of ASPECTS) {
      expect(clone.calculateFov(aspect)).toBe(policy.calculateFov(aspect));
    }
  });

  it("clamps its angles to 1-179 degrees", () => {
    const policy = new FovPolicyFitLimited(0, 500, 0, 500);
    expect([policy.fovHorizontal, policy.fovVertical]).toEqual([1, 179]);
    expect([policy.maximumFovHorizontal, policy.maximumFovVertical]).toEqual([1, 179]);
    policy.fovHorizontal = 200;
    policy.fovVertical = -5;
    policy.maximumFovHorizontal = 200;
    policy.maximumFovVertical = -5;
    expect([policy.fovHorizontal, policy.fovVertical]).toEqual([179, 1]);
    expect([policy.maximumFovHorizontal, policy.maximumFovVertical]).toEqual([179, 1]);

    const horizontal = new FovPolicyFixedHorizontal(0);
    const vertical = new FovPolicyFixedVertical(0);
    expect([horizontal.fovHorizontal, vertical.fovVertical]).toEqual([1, 1]);
    horizontal.fovHorizontal = 200;
    vertical.fovVertical = 200;
    expect([horizontal.fovHorizontal, vertical.fovVertical]).toEqual([179, 179]);
  });
});
