import { describe, expect, it } from 'vitest';
import { DASHES_UP_TO, drawAuraRing } from './auraRing';
import { LightLines } from './lightLines';
import { LightRamps } from './lightRamp';
import { drawnLines, reach, widest } from './testing';
import type { DrawnLine } from './testing';

const COLORS = { deep: 0x802000, main: 0xff7a2f, light: 0xffd27a };

describe('drawAuraRing (slice pass 2: a burning ring for wide fire zones)', () => {
  const draw = (timeMs: number, rad = 120): DrawnLine[] => {
    const lines = new LightLines(new LightRamps(), 'test');
    lines.begin();
    drawAuraRing(lines, 0, 0, rad, 0, 1, COLORS, timeMs);
    lines.end();
    return drawnLines(lines.view);
  };

  it('draws a wide haze, two plasma rims and a ring of dashes inside and out', () => {
    const [haze, main, light, ...dashes] = draw(0) as [DrawnLine, DrawnLine, DrawnLine];
    expect([haze.haze, main.haze, light.haze]).toEqual([true, false, false]);
    expect(widest(haze)).toBeGreaterThan(widest(main) * 3);
    expect(widest(light)).toBeLessThan(widest(main));
    for (const rim of [main, light]) {
      const { min, max } = reach(rim, 0, 0);
      expect(min).toBeGreaterThan(110);
      expect(max).toBeLessThan(130);
      expect(max - min).toBeGreaterThan(4);
    }
    const inside = (dashes as DrawnLine[]).filter((dash) => reach(dash, 0, 0).max < 120);
    expect([inside.length, dashes.length - inside.length]).toEqual([18, 28]);
  });

  it('wavers and turns with the clock', () => {
    expect(draw(0)).not.toEqual(draw(500));
  });

  it('goes without its dashes in a frame already full of light', () => {
    const lines = new LightLines(new LightRamps(), 'test', 20000);
    lines.begin();
    let rings = 0;
    while (lines.size <= DASHES_UP_TO) {
      drawAuraRing(lines, 0, 0, 120, 0, 1, COLORS, 0);
      rings++;
    }
    lines.end();
    const before = drawnLines(lines.view).length;
    lines.begin();
    for (let i = 0; i <= rings; i++) drawAuraRing(lines, 0, 0, 120, 0, 1, COLORS, 0);
    lines.end();
    expect(drawnLines(lines.view)).toHaveLength(before + 3);
  });
});
