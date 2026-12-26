import { describe, expect, it } from 'vitest';
import { createRng } from '../core/rng';
import { crackle, growBolt, MAX_LIMBS, newBolt } from './bolt';
import type { BoltShape, Limb } from './bolt';

const seeded = (seed: number): (() => number) => {
  const rng = createRng(seed);
  return () => rng.next();
};
const ends = ({ points }: Limb): number[] => [...points.slice(0, 2), ...points.slice(-2)];
const used = (bolt: BoltShape): Limb[] => bolt.limbs.slice(0, bolt.count);

/** How far (x, y) lies from the straight way (0, 0) to (length, 0), beside it. */
const strays = (points: readonly number[]): number =>
  Math.max(...points.filter((_, i) => i % 2 === 1).map(Math.abs));

describe('crackle: a jagged way between two points', () => {
  it('keeps its ends and strays to its sides, in more pieces the longer it is', () => {
    const [short, long]: [number[], number[]] = [[], []];
    crackle(short, 0, 0, 40, 0, 0.17, seeded(1));
    crackle(long, 0, 0, 600, 0, 0.17, seeded(1));
    expect(short.slice(0, 2)).toEqual([0, 0]);
    expect(long.slice(-2)).toEqual([600, 0]);
    expect(long.length).toBeGreaterThan(short.length);
    expect(strays(long)).toBeGreaterThan(5);
    expect(strays(long)).toBeLessThan(200);
  });
});

describe('growBolt', () => {
  it('runs from end to end, with a strand woven round it, branches and splashes where it lands', () => {
    const bolt = newBolt();
    growBolt(bolt, 0, 0, 500, 0, 1, seeded(3));
    const [main, strand, ...loose] = used(bolt) as [Limb, Limb, ...Limb[]];
    for (const limb of [main, strand]) {
      expect(ends(limb)).toEqual([0, 0, 500, 0]);
      expect(limb.loose).toBe(false);
    }
    expect(strand.width).toBeLessThan(main.width);
    expect(loose.length).toBeGreaterThan(6);
    for (const limb of loose) {
      expect(limb.loose).toBe(true);
      expect(limb.width).toBeLessThan(main.width);
      expect(limb.heat).toBeLessThan(main.heat);
    }
    // Branches leave the bolt to both its sides.
    const sides = loose.map(({ points }) => Math.sign((points.at(-1) ?? 0) - (points[1] ?? 0)));
    expect(new Set(sides)).toEqual(new Set([-1, 1]));
    // The last ones start where it lands.
    expect(loose.at(-1)?.points.slice(0, 2)).toEqual([500, 0]);
  });

  it('is its bare way without detail or on a short jump, and never more than MAX_LIMBS', () => {
    const bolt = newBolt();
    growBolt(bolt, 0, 0, 500, 0, 0, seeded(3));
    expect(bolt.count).toBe(1);
    growBolt(bolt, 0, 0, 40, 0, 1, seeded(3));
    expect(bolt.count).toBe(1);
    for (let seed = 1; seed <= 20; seed++) {
      growBolt(bolt, 0, 0, 1800, 400, 1, seeded(seed));
      expect(bolt.count).toBeLessThanOrEqual(MAX_LIMBS);
    }
  });

  it('rolls a new shape into the arrays it has', () => {
    const bolt = newBolt();
    growBolt(bolt, 0, 0, 500, 0, 1, seeded(3));
    const main = bolt.limbs[0] as Limb;
    const before = [...main.points];
    growBolt(bolt, 0, 0, 500, 0, 1, seeded(4));
    expect(bolt.limbs[0]).toBe(main);
    expect(main.points).not.toEqual(before);
  });
});
