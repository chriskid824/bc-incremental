import { describe, expect, it } from 'vitest';
import { LightLines } from './lightLines';
import { LightRamps } from './lightRamp';
import { drawnLines, hottest, reach } from './testing';

const ORANGE = 0xff7a2f;
const VIOLET = 0xb48cff;

const ramps = new LightRamps();
const newLines = (capacity?: number): LightLines => new LightLines(ramps, 'test', capacity);

describe('LightLines', () => {
  it('draws each line through its points, as wide and as hot as asked, running out into the dark', () => {
    const lines = newLines();
    lines.begin();
    lines.start(ORANGE);
    lines.to(100, 50, 20, 1);
    lines.to(200, 50, 10, 0.5);
    lines.stop();
    lines.start(VIOLET, true);
    lines.to(0, 0, 40, 0.8);
    lines.to(0, 90, 40, 0.8);
    lines.stop();
    lines.end();
    const [first, second, ...rest] = drawnLines(lines.view);
    expect(rest).toHaveLength(0);
    expect([first?.row, first?.haze]).toEqual([Math.fround(ramps.row(ORANGE)), false]);
    expect([second?.row, second?.haze]).toEqual([Math.fround(ramps.row(VIOLET)), true]);
    const points = first?.points ?? [];
    expect(points).toHaveLength(4);
    expect(points[1]).toEqual({ x: 100, y: 50, width: 20, heat: 1 });
    expect(points[2]).toEqual({ x: 200, y: 50, width: 10, heat: 0.5 });
    // The caps: a little past each end, dark.
    expect(points[0]?.x).toBeLessThan(100);
    expect(points[3]?.x).toBeGreaterThan(200);
    expect([points[0]?.heat, points[3]?.heat]).toEqual([0, 0]);
  });

  it('closes a ring where it began, without ends', () => {
    const lines = newLines();
    lines.begin();
    lines.start(ORANGE);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      lines.to(300 + Math.cos(a) * 50, 200 + Math.sin(a) * 50, 12, 0.9);
    }
    lines.close();
    lines.end();
    const [ring] = drawnLines(lines.view);
    if (ring === undefined) throw new Error('no ring');
    expect(ring.points).toHaveLength(25);
    expect(ring.points[24]).toEqual(ring.points[0]);
    const { min, max } = reach(ring, 300, 200);
    expect(min).toBeCloseTo(50, 2);
    expect(max).toBeCloseTo(50, 2);
    expect(Math.min(...ring.points.map((p) => p.heat))).toBe(hottest(ring));
  });

  it('leaves out a line of one point, points on the spot before, and whole lines past its capacity', () => {
    const lines = newLines(8);
    const line = (y: number, points: number): void => {
      lines.start(ORANGE);
      for (let i = 0; i < points; i++) lines.to(i * 10, y, 8, 1);
      lines.stop();
    };
    lines.begin();
    line(0, 1);
    lines.start(ORANGE);
    lines.to(5, 5, 8, 1);
    lines.to(5, 5, 8, 1);
    lines.stop();
    expect(lines.size).toBe(0);
    line(1, 3);
    expect(lines.size).toBe(5);
    expect([lines.fits(3), lines.fits(4)]).toEqual([true, false]);
    line(2, 3);
    lines.end();
    expect(drawnLines(lines.view).map((l) => l.points[0]?.y)).toEqual([1]);
  });

  it('draws nothing at all while it holds no line', () => {
    const lines = newLines();
    expect(lines.view.renderable).toBe(false);
    lines.begin();
    lines.start(ORANGE);
    lines.to(0, 0, 8, 1);
    lines.to(9, 0, 8, 1);
    lines.stop();
    lines.end();
    expect(lines.view.renderable).toBe(true);
    lines.clear();
    expect(lines.view.renderable).toBe(false);
    expect(drawnLines(lines.view)).toEqual([]);
  });

  it('grows no spike at a sharp kink, nor on a line that turns straight back', () => {
    const lines = newLines();
    lines.begin();
    lines.start(ORANGE);
    lines.to(0, 0, 10, 1);
    lines.to(100, 0, 10, 1);
    lines.to(2, 5, 10, 1);
    lines.to(100, 5, 10, 1);
    lines.stop();
    lines.start(ORANGE);
    lines.to(0, 0, 10, 1);
    lines.to(50, 0, 10, 1);
    lines.to(0, 0, 10, 1);
    lines.stop();
    lines.end();
    for (const line of drawnLines(lines.view)) {
      for (const p of line.points) {
        expect(p.width).toBeGreaterThan(9);
        expect(p.width).toBeLessThan(20);
      }
    }
  });
});
