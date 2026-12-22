import { Vector3 } from "three";
import { describe, expect, it } from "vitest";

import type { FootGround } from "../../src/index.js";
import { Character, FLOOR } from "../helpers/character.js";
import { expectVector, worldAxis, worldPosition } from "../helpers/world.js";

/** World z of the toes of a character that has not moved */
const TOES = 3.12;

const FLAT = { heightAt: (): number => FLOOR };

/** Ground lower by `depth` under the left foot. */
function createStep(depth: number) {
  return { heightAt: (x: number): number => (x < 2 ? FLOOR - depth : FLOOR) };
}

/** Slope that rises along z by `angle` and has the height of the floor under the toes. */
function createSlope(angle: number): FootGround {
  return {
    heightAt: (_x, z) => FLOOR + (z - TOES) * Math.tan(angle),
    normalAt: (_x, _z, target) => target.copy(slopeNormal(angle)),
  };
}

function slopeNormal(angle: number): Vector3 {
  return new Vector3(0, Math.cos(angle), -Math.sin(angle));
}

/** Difference of two headings, from -PI to PI. */
function turnBetween(from: number, to: number): number {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

describe.each([
  { name: "automatic matrices", frozen: false },
  { name: "matrixAutoUpdate off", frozen: true },
])("FootGroundingIK with $name", ({ frozen }) => {
  it("lowers the hips and bends the higher leg on a step", () => {
    const character = new Character(createStep(0.2), frozen);
    const hips = worldPosition(character.hips);
    const { left, right } = character;
    const height = worldPosition(left.foot).y;
    character.run(200);
    expect(worldPosition(character.hips).y).toBeCloseTo(hips.y - 0.2, 2);
    expect(worldPosition(left.foot).y).toBeCloseTo(height - 0.2, 2);
    expect(worldPosition(right.foot).y).toBeCloseTo(height, 2);
    expect(worldPosition(right.lowerLeg).z).toBeGreaterThan(hips.z + 0.05);
  });

  it("holds the spot and heading of locked feet", () => {
    const character = new Character(FLAT, frozen);
    character.lockFeet();
    character.run();
    const before = character.feet;
    character.root.position.z += 0.1;
    character.run(60, 0.4);
    character.feet.forEach(({ position, yaw }, index) => {
      expectVector(position, before[index].position, 5e-3);
      expect(yaw).toBeCloseTo(before[index].yaw, 2);
    });
  });
});

describe("FootGroundingIK", () => {
  it("changes nothing on a flat floor", () => {
    const character = new Character(FLAT);
    const hips = worldPosition(character.hips);
    const foot = worldPosition(character.left.foot);
    character.run(100);
    expectVector(worldPosition(character.hips), hips, 1e-3);
    expectVector(worldPosition(character.left.foot), foot, 2e-3);
  });

  it("tilts the feet with the slope around the toes", () => {
    const character = new Character(createSlope(0.3));
    character.run(200);
    const { foot, toe } = character.left;
    expectVector(worldAxis(foot, 0, 1, 0), slopeNormal(0.3), 1e-3);
    expect(worldPosition(toe).y).toBeCloseTo(FLOOR, 2);
    expect(worldPosition(toe).z).toBeCloseTo(TOES, 2);
  });

  it("moves the feet and hips by at most maxHeightOffset", () => {
    const character = new Character(createStep(6));
    const hips = worldPosition(character.hips);
    character.run(200);
    expect(worldPosition(character.hips).y).toBeCloseTo(hips.y - 0.5, 2);
  });

  it("tilts the feet by at most maxTilt", () => {
    const character = new Character(createSlope(1));
    character.grounding.maxTilt = 0.2;
    character.run(100);
    expectVector(worldAxis(character.left.foot, 0, 1, 0), slopeNormal(0.2), 1e-3);
  });

  it.each([
    { name: "a leg", legWeight: 0.5, weight: 1 },
    { name: "the grounding", legWeight: 1, weight: 0.5 },
  ])("lowers and tilts the feet by the weight of $name", ({ legWeight, weight }) => {
    const lowered = new Character({ heightAt: () => FLOOR - 0.2 });
    const tilted = new Character(createSlope(0.3));
    const height = worldPosition(lowered.left.foot).y;
    for (const character of [lowered, tilted]) {
      character.grounding.weight = weight;
      for (const leg of character.grounding.legs) {
        leg.groundWeight = legWeight;
      }
      character.run(300);
    }
    expect(worldPosition(lowered.left.foot).y).toBeCloseTo(height - 0.1, 3);
    expectVector(worldAxis(tilted.left.foot, 0, 1, 0), slopeNormal(0.15), 2e-3);
  });

  it("keeps the foot on the floor when the leg must stay bent", () => {
    const character = new Character(FLAT);
    const height = worldPosition(character.left.foot).y;
    for (const leg of character.grounding.legs) {
      leg.ik.maxExtension = 0.95;
    }
    character.run(300);
    expect(worldPosition(character.left.foot).y).toBeCloseTo(height, 3);
  });

  it("keeps a swinging foot at its animated place under lowered hips", () => {
    const character = new Character(createStep(0.2));
    const foot = worldPosition(character.right.foot);
    character.grounding.legs[1].groundWeight = 0;
    character.run(200);
    expectVector(worldPosition(character.right.foot), foot, 3e-3);
  });

  it("has no effect at weight 0", () => {
    const character = new Character(createStep(0.2));
    const hips = worldPosition(character.hips);
    character.run(100);
    character.grounding.weight = 0;
    character.run();
    expectVector(worldPosition(character.hips), hips);
  });
});

describe("FootGroundingIK steps of locked feet", () => {
  /** Turns the body for 10 seconds and follows the feet. */
  function turnAround(character: Character) {
    character.lockFeet();
    character.run();
    const result = { steps: [0, 0], bothLifted: 0, turn: 0, move: 0, rise: 0, lift: 0, lag: 0 };
    let last = character.feet;
    let wasLifted = [false, false];
    for (let frame = 1; frame <= 600; frame++) {
      const bodyYaw = frame * 0.01;
      character.run(1, bodyYaw);
      const feet = character.feet;
      const lifted = feet.map(({ position }) => position.y > FLOOR + 0.003);
      feet.forEach(({ position, yaw }, index) => {
        result.steps[index] += lifted[index] && !wasLifted[index] ? 1 : 0;
        result.turn = Math.max(result.turn, Math.abs(turnBetween(last[index].yaw, yaw)));
        result.move = Math.max(result.move, position.distanceTo(last[index].position));
        const rise = Math.abs(position.y - last[index].position.y);
        result.rise = Math.max(result.rise, rise);
        result.lift = Math.max(result.lift, position.y - FLOOR);
        result.lag = Math.max(result.lag, Math.abs(turnBetween(yaw, bodyYaw)));
      });
      result.bothLifted += lifted.every(Boolean) ? 1 : 0;
      wasLifted = lifted;
      last = feet;
    }
    return result;
  }

  it("follow a turning body one at a time and without jumps", () => {
    const character = new Character(FLAT);
    const { steps, bothLifted, turn, move, rise, lift, lag } = turnAround(character);
    expect(Math.min(...steps)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...steps)).toBeLessThanOrEqual(14);
    expect(bothLifted).toBe(0);
    expect(turn).toBeLessThan(0.12);
    expect(move).toBeLessThan(0.05);
    expect(rise).toBeLessThan(0.015);
    expect(lift).toBeCloseTo(character.grounding.stepHeight, 2);
    expect(lag).toBeLessThan(character.grounding.maxLockAngle * 1.5);
  });

  it("slide at stepHeight 0", () => {
    const character = new Character(FLAT);
    character.grounding.stepHeight = 0;
    expect(turnAround(character).lift).toBeLessThan(2e-3);
  });

  it("follow a body that moves away", () => {
    const character = new Character(FLAT);
    const { grounding, root } = character;
    character.lockFeet();
    character.run();
    const before = character.feet;
    root.position.z += 0.2;
    character.run(60);
    character.feet.forEach(({ position }, index) => {
      expect(position.z).toBeCloseTo(before[index].position.z, 2);
    });
    root.position.z += 0.2;
    character.run();
    expect(grounding.legs.filter(({ isLifted }) => isLifted)).toHaveLength(1);
    character.run(60);
    for (const { position } of character.feet) {
      expect(position.z).toBeCloseTo(root.position.z + 0.12, 2);
      expect(position.y).toBeCloseTo(FLOOR, 3);
    }
  });

  it.each([
    { name: "left", index: 0 },
    { name: "right", index: 1 },
  ])("start with the $name foot when it is farther from its spot", ({ name, index }) => {
    const character = new Character(FLAT);
    character.lockFeet();
    character.run();
    const leg = name === "left" ? character.left : character.right;
    leg.upperLeg.rotation.y = 0.2;
    character.capturePose();
    character.run(1, 0.65);
    expect(character.grounding.legs.map(({ isLifted }) => isLifted)).toEqual([
      index === 0,
      index === 1,
    ]);
  });

  it("happen together when the body has turned far past the limit", () => {
    const character = new Character(FLAT);
    character.lockFeet();
    character.run();
    character.run(1, character.grounding.maxLockAngle * 1.6);
    expect(character.grounding.legs.every(({ isLifted }) => isLifted)).toBe(true);
  });

  it("wait while the animation has the other foot in the air", () => {
    const character = new Character(FLAT);
    const [left, right] = character.grounding.legs;
    character.lockFeet();
    character.run();
    left.groundWeight = 0;
    character.run(5, character.grounding.maxLockAngle * 1.2);
    expect(right.isLifted).toBe(false);
    left.groundWeight = 1;
    character.run();
    expect(right.isLifted).toBe(true);
  });

  it("happen once per foot while the body sways at the limit", () => {
    const character = new Character(FLAT);
    character.lockFeet();
    character.run();
    const steps = [0, 0];
    let wasLifted = [false, false];
    for (let frame = 0; frame < 600; frame++) {
      character.run(1, character.grounding.maxLockAngle + 0.02 * Math.sin(frame));
      const lifted = character.grounding.legs.map(({ isLifted }) => isLifted);
      lifted.forEach((isLifted, index) => {
        steps[index] += isLifted && !wasLifted[index] ? 1 : 0;
      });
      wasLifted = lifted;
    }
    expect(steps).toEqual([1, 1]);
  });

  it("do not happen when the lock is released, which fades out level", () => {
    const character = new Character(FLAT);
    character.lockFeet();
    character.run();
    character.run(1, 0.4);
    let last = character.feet;
    expect(last[0].yaw).toBeCloseTo(0, 2);

    character.lockFeet(0);
    for (let frame = 0; frame < 30; frame++) {
      character.run();
      const feet = character.feet;
      feet.forEach(({ position, yaw }, index) => {
        expect(Math.abs(turnBetween(last[index].yaw, yaw))).toBeLessThan(0.12);
        expect(position.y).toBeLessThan(FLOOR + 2e-3);
      });
      last = feet;
    }
    expect(last[0].yaw).toBeCloseTo(0.4, 2);
  });

  it("are not triggered by the roll of the foot from heel to toe", () => {
    const character = new Character(FLAT);
    character.lockFeet();
    character.run(2);
    character.left.foot.rotation.x = 0.4;
    character.capturePose();
    character.run(2);
    expectVector(worldAxis(character.left.foot, 1, 0, 0), new Vector3(1, 0, 0), 1e-3);
  });

  it("are not needed for a foot the animation has lifted since", () => {
    const character = new Character(FLAT);
    const [left] = character.grounding.legs;
    character.lockFeet();
    character.run();
    left.groundWeight = 0;
    character.run(1, 0.4);
    left.groundWeight = 1;
    character.run();
    expect(character.feet[0].yaw).toBeCloseTo(0.4, 2);
    expect(character.feet[1].yaw).toBeCloseTo(0, 2);
  });

  it("follow every move with limits of 0", () => {
    const character = new Character(FLAT);
    character.lockFeet();
    character.grounding.maxLockDistance = 0;
    character.grounding.maxLockAngle = 0;
    character.run(20);
    character.run(60, 0.5);
    for (const { yaw } of character.feet) {
      expect(yaw).toBeCloseTo(0.5, 2);
    }
  });
});

describe("FootGroundingIK.reset", () => {
  it("forgets the spots of the feet and the height of the hips", () => {
    const character = new Character(createStep(0.2));
    const hips = worldPosition(character.hips);
    character.lockFeet();
    character.run(200);
    character.run(1, 0.2);
    character.grounding.reset();
    character.run(1, 0.4);
    expect(Math.abs(character.feet[0].yaw - 0.4)).toBeLessThan(0.02);
    expect(worldPosition(character.hips).y).toBeGreaterThan(hips.y - 0.05);
  });

  it("happens by itself while the weight is 0", () => {
    const character = new Character(FLAT);
    character.lockFeet();
    character.run();
    character.grounding.weight = 0;
    character.run(1, 0.4);
    character.grounding.weight = 1;
    character.run();
    expect(character.feet[0].yaw).toBeCloseTo(0.4, 2);
  });
});
