import { describe, expect, it } from 'vitest';
import { LightLines } from './lightLines';
import { LightRamps } from './lightRamp';
import {
  crackleRing,
  dashRing,
  hazeRing,
  lightRing,
  ringPoints,
  streak,
  waverRing,
} from './lightShapes';
import { frameOf, hottest, middle, reach, widest } from './testing';
import type { DrawnLine } from './testing';

const ramps = new LightRamps();

function shown(draw: (lines: LightLines) => void): DrawnLine[] {
  const lines = new LightLines(ramps, 'test');
  return frameOf(lines, () => draw(lines));
}

describe('rings of light', () => {
  it('go round in more points the wider they are, within a floor and a ceiling', () => {
    expect(ringPoints(1)).toBe(20);
    expect(ringPoints(100)).toBe(44);
    expect(ringPoints(5000)).toBe(72);
  });

  it('light one side more than the other, by as much as asked', () => {
    const [even] = shown((g) => lightRing(g, 0xffffff, 10, 20, 100, 12, 0.8)) as [DrawnLine];
    expect(middle(even)).toEqual({ x: 10, y: 20 });
    expect(new Set(even.points.map((p) => p.heat)).size).toBe(1);
    // Lit from below (y grows downward).
    const [lit] = shown((g) => lightRing(g, 0xffffff, 10, 20, 100, 12, 0.8, 0.5, Math.PI / 2)) as [
      DrawnLine,
    ];
    const near = lit.points.reduce((a, b) => (b.y > a.y ? b : a));
    const far = lit.points.reduce((a, b) => (b.y < a.y ? b : a));
    expect(near.heat).toBeCloseTo(0.8, 2);
    expect(far.heat).toBeCloseTo(0.4, 2);
    expect(far.width).toBeLessThan(near.width);
  });

  it('waver and crackle round their radius, by no more than asked', () => {
    const [waver] = shown((g) => waverRing(g, 0xffffff, 0, 0, 100, 9, 1, 6, 4, 0)) as [DrawnLine];
    const [crackle] = shown((g) => crackleRing(g, 0xffffff, 0, 0, 100, 9, 1, 5, 3)) as [DrawnLine];
    for (const [line, amp] of [
      [waver, 6],
      [crackle, 5],
    ] as const) {
      const { min, max } = reach(line, 0, 0);
      expect(max - min).toBeGreaterThan(amp);
      expect(min).toBeGreaterThanOrEqual(100 - amp);
      expect(max).toBeLessThanOrEqual(100 + amp);
    }
    // Another seed, another shape.
    const [other] = shown((g) => crackleRing(g, 0xffffff, 0, 0, 100, 9, 1, 5, 4)) as [DrawnLine];
    expect(other.points).not.toEqual(crackle.points);
  });

  it('haze never past their middle, thinned in patches when asked', () => {
    const [haze] = shown((g) => hazeRing(g, 0xffffff, 0, 0, 20, 500, 0.8)) as [DrawnLine];
    expect(haze.haze).toBe(true);
    // Two radii wide: its inner edge meets in the middle. Its corners are mitered a little wider.
    expect(widest(haze)).toBeLessThan(42);
    const heats = shown((g) => hazeRing(g, 0xffffff, 0, 0, 90, 60, 0.8, 0.8))[0]?.points.map(
      (p) => p.heat,
    ) as number[];
    expect(Math.min(...heats)).toBeLessThan(0.5 * Math.max(...heats));
  });

  it('break into dashes along their radius', () => {
    const dashes = shown((g) => dashRing(g, 0xffffff, 0, 0, 50, 8, 0.7, 6, 0.3, 0));
    expect(dashes).toHaveLength(6);
    for (const dash of dashes) {
      expect(hottest(dash)).toBeCloseTo(0.7, 2);
      // The dash itself; its first and last points are its dark ends.
      const inner = { ...dash, points: dash.points.slice(1, -1) };
      expect(reach(inner, 0, 0).min).toBeCloseTo(50, 1);
      expect(reach(inner, 0, 0).max).toBeCloseTo(50, 1);
    }
  });
});

describe('a streak of light', () => {
  it('runs back from the shot along its flight, hot and wide at its head, thin and dark at its end', () => {
    const angle = Math.atan2(3, 4);
    const [line] = shown((g) => streak(g, 0xffffff, 100, 200, angle, 50, 12, 0.8)) as [DrawnLine];
    const points = line.points.slice(1, -1);
    const [head, end] = [points[0], points.at(-1)];
    expect([head?.x, head?.y, head?.width]).toEqual([100, 200, 12]);
    expect(head?.heat).toBeCloseTo(0.8, 2);
    // 50 back: 40 left and 30 up.
    expect([end?.x, end?.y, end?.heat]).toEqual([60, 170, 0]);
    expect(end?.width).toBeLessThan(12 / 3);
    for (const p of points) expect((p.x - 100) * 3).toBeCloseTo((p.y - 200) * 4, 2);
  });
});
