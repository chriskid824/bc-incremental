import { describe, expect, it } from 'vitest';
import { LATTICE_STEP, LIT_BANDS, LIT_RADIUS, litAlpha, litPieces } from './iceLattice';

describe('霜晶’s lattice lit by the crystal (the slice image’s cold light, 2026-12-12)', () => {
  it('cuts the lattice near the crystal into rings by distance, none past the lit radius', () => {
    const [cx, cy] = [960, 540];
    const bands = litPieces(cx, cy);
    expect(bands).toHaveLength(LIT_BANDS);
    bands.forEach((pieces, band) => {
      expect(pieces.length, `ring ${band}`).toBeGreaterThan(0);
      const inner = (band / LIT_BANDS) * LIT_RADIUS;
      const outer = ((band + 1) / LIT_BANDS) * LIT_RADIUS;
      for (const p of pieces) {
        const middle = Math.hypot((p.x0 + p.x1) / 2 - cx, (p.y0 + p.y1) / 2 - cy);
        expect(middle).toBeGreaterThanOrEqual(inner - 1e-9);
        expect(middle).toBeLessThanOrEqual(outer + 1e-9);
        for (const [x, y] of [
          [p.x0, p.y0],
          [p.x1, p.y1],
        ] as const) {
          expect(Math.hypot(x - cx, y - cy)).toBeLessThanOrEqual(LIT_RADIUS + 1e-9);
        }
      }
    });
  });

  it('lies on the lattice: each piece on a line of the three families through the center', () => {
    const [cx, cy] = [960, 540];
    for (const p of litPieces(cx, cy).flat()) {
      const angle = Math.atan2(p.y1 - p.y0, p.x1 - p.x0);
      // The family: 0°, 60° or 120° (either way along the line).
      const family = Math.round(((angle + Math.PI) % Math.PI) / (Math.PI / 3)) % 3;
      const a = (family * Math.PI) / 3;
      expect(Math.abs(Math.sin(angle - a))).toBeLessThan(1e-9);
      // Its offset from the center along the family's normal is a whole number of steps.
      const offset = -(p.x0 - cx) * Math.sin(a) + (p.y0 - cy) * Math.cos(a);
      expect(Math.abs(offset / LATTICE_STEP - Math.round(offset / LATTICE_STEP))).toBeLessThan(
        1e-9,
      );
    }
  });

  it('draws the rings brightest by the crystal, fading out', () => {
    for (let band = 1; band < LIT_BANDS; band++) {
      expect(litAlpha(band)).toBeLessThan(litAlpha(band - 1));
      expect(litAlpha(band)).toBeGreaterThan(0);
    }
  });
});
