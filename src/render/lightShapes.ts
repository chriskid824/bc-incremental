/**
 * Shapes drawn as lines of light (src/render/lightLines.ts): a whole ring, brighter on one side; one
 * that wavers like a flame's edge or crackles like an arc; a soft haze round one; dashes along one;
 * and the streak behind a shot. src/render/rings.ts and src/render/auraRing.ts build their rings
 * from them. Each adds its line or lines to the frame `lines` is drawing.
 */

import { hash01 } from './constructs/shared';
import type { LightLines } from './lightLines';

const TAU = Math.PI * 2;
/** Points round a ring: more the wider it is, so its sides never show. */
const MIN_POINTS = 20;
const MAX_POINTS = 72;
/** Points a wave of a wavering ring needs to look round. */
const POINTS_PER_WAVE = 5;
/** Points along a dash: one for each this many units of it, from 2 to 4. */
const DASH_STEP = 14;
const MAX_DASH_POINTS = 4;

/** Points round a ring of radius `r`. */
export function ringPoints(r: number): number {
  return Math.round(Math.min(MAX_POINTS, Math.max(MIN_POINTS, 4.4 * Math.sqrt(r))));
}

/**
 * A ring of radius `r` round (x, y), `width` across from dark to dark; the side it is `lit` from
 * (radians) is at `heat`, the far one that much (0 to 1) cooler and a little thinner.
 */
export function lightRing(
  lines: LightLines,
  color: number,
  x: number,
  y: number,
  r: number,
  width: number,
  heat: number,
  lit = 0,
  side = 0,
): void {
  const n = ringPoints(r);
  lines.start(color);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const glow = 1 - lit * (0.5 - 0.5 * Math.cos(a - side));
    lines.to(x + Math.cos(a) * r, y + Math.sin(a) * r, width * (0.55 + 0.45 * glow), heat * glow);
  }
  lines.close();
}

/** A ring of radius `r` round (x, y) wavering by `amp` in `waves` waves, turned by `phase`. */
export function waverRing(
  lines: LightLines,
  color: number,
  x: number,
  y: number,
  r: number,
  width: number,
  heat: number,
  waves: number,
  amp: number,
  phase: number,
): void {
  const n = Math.max(ringPoints(r), waves * POINTS_PER_WAVE);
  lines.start(color);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const wave = Math.sin(waves * a + phase);
    const d = r + amp * wave + amp * 0.5 * Math.sin(3 * a - phase * 1.7);
    // The crests burn a little hotter than the troughs.
    lines.to(x + Math.cos(a) * d, y + Math.sin(a) * d, width, heat * (0.88 + 0.12 * wave));
  }
  lines.close();
}

/** A ring of radius `r` round (x, y) as an arc closed on itself, kinked by up to `amp` by `seed`. */
export function crackleRing(
  lines: LightLines,
  color: number,
  x: number,
  y: number,
  r: number,
  width: number,
  heat: number,
  amp: number,
  seed: number,
): void {
  const n = ringPoints(r);
  lines.start(color);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const d = r + amp * (hash01(seed, i) * 2 - 1);
    lines.to(x + Math.cos(a) * d, y + Math.sin(a) * d, width, heat);
  }
  lines.close();
}

/**
 * The haze of a ring of radius `r` round (x, y), `width` across, never past its middle; `patchy` (0
 * to 1) thins it here and there, by `phase`.
 */
export function hazeRing(
  lines: LightLines,
  color: number,
  x: number,
  y: number,
  r: number,
  width: number,
  heat: number,
  patchy = 0,
  phase = 0,
): void {
  const n = Math.max(MIN_POINTS, Math.round(ringPoints(r) / 2));
  const wide = Math.min(width, r * 2);
  lines.start(color, true);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const thin = 0.5 + 0.3 * Math.sin(3 * a + phase) + 0.2 * Math.sin(5 * a - phase * 2.3);
    lines.to(x + Math.cos(a) * r, y + Math.sin(a) * r, wide, heat * (1 - patchy * thin));
  }
  lines.close();
}

/** `count` dashes `span` radians long along a ring of radius `r` round (x, y), turned by `turn`. */
export function dashRing(
  lines: LightLines,
  color: number,
  x: number,
  y: number,
  r: number,
  width: number,
  heat: number,
  count: number,
  span: number,
  turn: number,
): void {
  const n = Math.min(MAX_DASH_POINTS, 1 + Math.max(1, Math.ceil((span * r) / DASH_STEP)));
  for (let j = 0; j < count; j++) {
    const from = turn + (j / count) * TAU;
    lines.start(color);
    for (let i = 0; i < n; i++) {
      const a = from + (span * i) / (n - 1);
      lines.to(x + Math.cos(a) * r, y + Math.sin(a) * r, width, heat);
    }
    lines.stop();
  }
}

/** Pieces a streak is drawn in, and how much thinner it is at its end. */
const STREAK_PIECES = 3;
const STREAK_TAPER = 0.75;

/**
 * The streak behind a shot at (x, y) flying at `angle`: `length` long, `width` across from dark to
 * dark and at `heat` at its head, thinning and cooling to nothing; or the haze round one.
 */
export function streak(
  lines: LightLines,
  color: number,
  x: number,
  y: number,
  angle: number,
  length: number,
  width: number,
  heat: number,
  haze = false,
): void {
  const cos = Math.cos(angle) * length;
  const sin = Math.sin(angle) * length;
  lines.start(color, haze);
  for (let i = 0; i <= STREAK_PIECES; i++) {
    const u = i / STREAK_PIECES;
    lines.to(x - cos * u, y - sin * u, width * (1 - STREAK_TAPER * u), heat * (1 - u) ** 1.4);
  }
  lines.stop();
}
