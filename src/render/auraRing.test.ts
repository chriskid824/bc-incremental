import { Graphics } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { drawAuraRing, plasmaPieces } from './auraRing';

const COLORS = { deep: 0x802000, main: 0xff7a2f, light: 0xffd27a };

describe('drawAuraRing (slice pass 2: a burning ring for wide fire zones)', () => {
  it('strokes a band, two plasma rims and two dashed rings', () => {
    const g = new Graphics();
    drawAuraRing(g, 0, 0, 120, 0, 1, COLORS, 0);
    expect(g.context.instructions.filter((i) => i.action === 'stroke')).toHaveLength(5);
  });

  it('draws its plasma rims in more pieces as the ring grows, within a floor and a ceiling', () => {
    expect(plasmaPieces(40)).toBe(28);
    expect(plasmaPieces(200)).toBe(50);
    expect(plasmaPieces(2000)).toBe(72);
  });

  it('wavers and turns with the clock', () => {
    const at = (timeMs: number): string => {
      const g = new Graphics();
      drawAuraRing(g, 0, 0, 120, 0, 1, COLORS, timeMs);
      const b = g.getLocalBounds();
      return [b.minX, b.minY, b.maxX, b.maxY].map((v) => v.toFixed(3)).join(',');
    };
    expect(at(0)).not.toBe(at(500));
  });
});
