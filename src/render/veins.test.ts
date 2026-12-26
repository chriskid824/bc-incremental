import { describe, expect, it } from 'vitest';
import { CURRENT, growCracks, growFern, LAVA, newVeins } from './veins';
import type { Vein, VeinShape } from './veins';

/** A fixed stream. */
function stream(seed = 0): () => number {
  let n = seed;
  return () => (((n++ * 0.37 + 0.11) % 1) + 1) % 1;
}

const veinsOf = (shape: VeinShape): readonly Vein[] => shape.veins.slice(0, shape.count);
/** A vein's points as [x, y, how far out]. */
const pointsOf = (vein: Vein): number[][] =>
  Array.from({ length: vein.points.length / 3 }, (_, k) => vein.points.slice(k * 3, k * 3 + 3));

describe('growCracks', () => {
  it('runs its arms out from the middle, some past the blast’s edge', () => {
    const shape = newVeins();
    growCracks(shape, 300, 200, 60, LAVA, stream());
    const arms = veinsOf(shape).slice(0, LAVA.arms);
    for (const arm of arms) {
      const points = pointsOf(arm);
      expect(points).toHaveLength(LAVA.pieces + 1);
      expect((points[0] as number[])[2]).toBeCloseTo(0.06, 9);
      expect((points[points.length - 1] as number[])[2]).toBeGreaterThan(0.45);
    }
    const ends = arms.map((arm) => arm.points[arm.points.length - 1] as number);
    expect(Math.max(...ends)).toBeGreaterThan(1);
    expect(Math.max(...ends)).toBeLessThan(1.6);
  });

  it('forks off its arms and joins some of them, each part starting on an arm', () => {
    const shape = newVeins();
    growCracks(shape, 0, 0, 60, LAVA, stream());
    const veins = veinsOf(shape);
    const joints = new Set(
      veins.slice(0, LAVA.arms).flatMap((arm) => pointsOf(arm).map(([x, y]) => `${x},${y}`)),
    );
    const parts = veins.slice(LAVA.arms);
    expect(parts.length).toBeGreaterThanOrEqual(LAVA.arms * LAVA.forks);
    for (const part of parts) {
      const [x, y] = pointsOf(part)[0] as number[];
      expect(joints.has(`${x},${y}`)).toBe(true);
      expect(part.width).toBeLessThan(1);
    }
    // A joining crack ends on the next arm as well.
    const joined = parts.filter((part) => {
      const [x, y] = pointsOf(part)[2] as number[];
      return joints.has(`${x},${y}`);
    });
    expect(joined.length).toBeGreaterThan(0);
  });

  it('joins none of a current’s arms', () => {
    const shape = newVeins();
    growCracks(shape, 0, 0, 60, CURRENT, stream());
    expect(shape.count).toBe(CURRENT.arms * (1 + CURRENT.forks));
  });

  it('says how far out each point lies', () => {
    const shape = newVeins();
    growCracks(shape, 40, 70, 50, LAVA, stream(5));
    for (const vein of veinsOf(shape)) {
      for (const [x, y, u] of pointsOf(vein)) {
        expect(u).toBeCloseTo(Math.hypot((x as number) - 40, (y as number) - 70) / 50, 9);
      }
    }
  });
});

describe('growFern', () => {
  it('grows six arms from the middle with a pair of needles at each of its joints', () => {
    const shape = newVeins();
    growFern(shape, 100, 100, 72, stream());
    // 72 units: three pairs an arm.
    expect(shape.count).toBe(6 * (1 + 2 * 3));
    for (const vein of veinsOf(shape)) {
      for (const [, , u] of pointsOf(vein)) expect(u).toBeLessThanOrEqual(1.03);
    }
  });

  it('grows more needles the wider it is, up to a limit', () => {
    const needles = (radius: number): number => {
      const shape = newVeins();
      growFern(shape, 0, 0, radius, stream());
      return (shape.count / 6 - 1) / 2;
    };
    expect([20, 120, 1000].map(needles)).toEqual([3, 5, 7]);
  });
});

describe('newVeins', () => {
  it('reuses a shape’s lines when it is grown again', () => {
    const shape = newVeins();
    growFern(shape, 0, 0, 200, stream());
    const [first] = shape.veins;
    const held = shape.veins.length;
    growCracks(shape, 0, 0, 60, CURRENT, stream());
    expect(shape.veins[0]).toBe(first);
    expect(shape.veins).toHaveLength(held);
    expect(shape.count).toBeLessThan(held);
  });
});
