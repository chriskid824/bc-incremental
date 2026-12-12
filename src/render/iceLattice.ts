/**
 * 霜晶's floor lattice near the crystal (docs/v3/game-design-v3.md §11.5; 2026-12-12, the slice
 * image's 「格線越靠近水晶越亮」): pure geometry, no Pixi and no DOM, so the tests reach it; the
 * arena backdrop draws it (src/render/backdrop.ts) over the whole lattice, brighter.
 */

/** The triangle lattice's spacing between parallel lines. */
export const LATTICE_STEP = 72;
/**
 * The lit lattice: the lines out to LIT_RADIUS from the crystal, in LIT_BANDS rings of falling
 * alpha, cut into LIT_PIECE-long pieces so each piece takes the ring its middle falls in.
 */
export const LIT_RADIUS = 520;
export const LIT_BANDS = 8;
const LIT_PIECE = 12;
const LIT_ALPHA = 0.75;

/** A piece of a lattice line, from (x0, y0) to (x1, y1). */
export interface LitPiece {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/**
 * The lattice's lines within LIT_RADIUS of (cx, cy), the crystal, cut into pieces: one list per
 * ring, innermost first, each piece in the ring its middle falls in. The lattice is three
 * families of parallel lines, 60° apart, LATTICE_STEP apart, one of each through the center.
 */
export function litPieces(cx: number, cy: number): LitPiece[][] {
  const bands: LitPiece[][] = Array.from({ length: LIT_BANDS }, () => []);
  const steps = Math.floor(LIT_RADIUS / LATTICE_STEP);
  for (let family = 0; family < 3; family++) {
    const angle = (family * Math.PI) / 3;
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    for (let k = -steps; k <= steps; k++) {
      const offset = k * LATTICE_STEP;
      // The line's foot nearest the crystal, and half its chord inside the lit circle.
      const fx = cx - dy * offset;
      const fy = cy + dx * offset;
      const half = Math.sqrt(LIT_RADIUS ** 2 - offset ** 2);
      for (let t = -half; t < half; t += LIT_PIECE) {
        const end = Math.min(half, t + LIT_PIECE);
        const distance = Math.hypot(offset, (t + end) / 2);
        const band = Math.min(LIT_BANDS - 1, Math.floor((distance / LIT_RADIUS) * LIT_BANDS));
        (bands[band] as LitPiece[]).push({
          x0: fx + dx * t,
          y0: fy + dy * t,
          x1: fx + dx * end,
          y1: fy + dy * end,
        });
      }
    }
  }
  return bands;
}

/** The alpha ring `band` of the lit lattice is drawn at: brightest by the crystal, then falling. */
export function litAlpha(band: number): number {
  const fall = 1 - (band + 0.5) / LIT_BANDS;
  return LIT_ALPHA * fall * fall;
}
