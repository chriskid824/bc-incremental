import { describe, expect, it } from 'vitest';
import { LightLines } from './lightLines';
import { LightRamps } from './lightRamp';
import { SLASH_CAP, SLASH_MS, SlashLayer, slashAlpha, slashReach } from './slashes';
import { frameOf, hottest, widest } from './testing';
import type { DrawnLine } from './testing';

const ramps = new LightRamps();

function setup() {
  const trails = new LightLines(ramps, 'test');
  const layer = new SlashLayer(trails);
  /** The lines the slashes draw `dtMs` on. */
  const update = (dtMs: number): DrawnLine[] => frameOf(trails, () => layer.update(dtMs));
  return { layer, update };
}

describe('slash lines (gd §4.6: 斬擊線; 火暴「爆斬」)', () => {
  it('snaps out along its line, then fades by SLASH_MS', () => {
    expect(slashReach(0)).toBe(0);
    expect(slashReach(30)).toBeGreaterThan(0.5);
    expect(slashReach(60)).toBe(1);
    expect(slashAlpha(30)).toBe(1);
    expect(slashAlpha(SLASH_MS / 2)).toBeLessThan(1);
    expect(slashAlpha(SLASH_MS)).toBe(0);
  });

  it('draws a blade of light in a haze from the start of the cut to its tip, widest in between', () => {
    const { layer, update } = setup();
    layer.add(100, 100, 400, 100, 24);
    // Its first frame ages it at most one 60 Hz frame (timing.ts): it is still growing.
    const [, growing] = update(16) as [DrawnLine, DrawnLine];
    expect(growing.points.at(-2)?.x).toBeLessThan(300);
    expect(hottest(growing)).toBe(1);
    // Out by the second.
    const [haze, blade] = update(44) as [DrawnLine, DrawnLine];
    expect([haze.haze, blade.haze]).toEqual([true, false]);
    expect(widest(haze)).toBeGreaterThan(widest(blade));
    const points = blade.points.slice(1, -1);
    expect(points.every((p) => p.y === 100)).toBe(true);
    expect([points[0]?.x, points.at(-1)?.x]).toEqual([100, 400]);
    for (const end of [points[0], points.at(-1)]) {
      expect(end?.width).toBeLessThan(widest(blade) / 4);
    }
    // It cools and thins as it fades, and is gone by SLASH_MS.
    const [, fading] = update(120) as [DrawnLine, DrawnLine];
    expect(hottest(fading)).toBeLessThan(hottest(blade));
    expect(widest(fading)).toBeLessThan(widest(blade));
    expect(update(SLASH_MS)).toEqual([]);
    expect(layer.size).toBe(0);
  });

  it('keeps at most SLASH_CAP slashes, the newest replacing the oldest', () => {
    const { layer, update } = setup();
    for (let i = 0; i < SLASH_CAP + 4; i++) layer.add(0, i, 300, i, 24);
    expect(layer.size).toBe(SLASH_CAP);
    const lines = update(16);
    expect(lines).toHaveLength(2 * SLASH_CAP);
    const ys = new Set(lines.map((line) => line.points[1]?.y));
    expect(ys.has(SLASH_CAP + 3)).toBe(true);
    expect(ys.has(0)).toBe(false);
    layer.clear();
    expect(layer.size).toBe(0);
  });
});
