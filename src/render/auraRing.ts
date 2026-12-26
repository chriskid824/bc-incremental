/**
 * A living ring (slice pass 2, 2026-12-16, Gemini's 「多層反向旋轉的環＋上升火星」 for 熔核's
 * battle screen, then every character's on Hoshi's 2026-12-17 「三個角色一起補」), in lines of light
 * since 2026-12-26: a patchy haze, two plasma rims wavering against each other and dashed rings
 * turning opposite ways inside and out, in a look's colours. On fire: 熔核's 火地
 * (src/render/magma.ts), wide 焦痕 and 灼熱地帶 (src/render/zones.ts), each layer sending its own
 * embers up off the rim; on ice: 霜晶's 暴風雪's rim (zones.ts).
 */

import type { LightLines } from './lightLines';
import { dashRing, hazeRing, waverRing } from './lightShapes';

/** Dashes on the inner and the outer ring, and their lengths in radians. */
const INNER_DASHES = 18;
const INNER_SPAN = 0.2;
const OUTER_DASHES = 28;
const OUTER_SPAN = 0.07;
/** Points a frame's lines may hold before its rings go without their dashes. */
export const DASHES_UP_TO = 6000;

/** The ring's colours: its deep haze, its main rim and its light rim and dashes. */
export interface AuraRingColors {
  readonly deep: number;
  readonly main: number;
  readonly light: number;
}

/**
 * The ring of radius `rad` round (x, y) at `timeMs`, at `fade` in [0, 1], into `lines`' frame;
 * `phase` keeps rings laid side by side out of step.
 */
export function drawAuraRing(
  lines: LightLines,
  x: number,
  y: number,
  rad: number,
  phase: number,
  fade: number,
  c: AuraRingColors,
  timeMs: number,
): void {
  const turn = phase + timeMs * 0.0012;
  hazeRing(lines, c.deep, x, y, rad, 44 + rad * 0.16, 0.5 * fade, 0.6, turn);
  waverRing(lines, c.main, x, y, rad, 15, 0.74 * fade, 6, 4.5, phase + timeMs * 0.0021);
  waverRing(lines, c.light, x, y, rad + 1, 8, 0.72 * fade, 9, 3, phase * 2 - timeMs * 0.0029);
  if (lines.size > DASHES_UP_TO) return;
  const inner = phase + timeMs * 0.0005;
  dashRing(lines, c.light, x, y, rad - 14, 9, 0.5 * fade, INNER_DASHES, INNER_SPAN, inner);
  const outer = phase - timeMs * 0.0007;
  dashRing(lines, c.main, x, y, rad + 12, 7, 0.55 * fade, OUTER_DASHES, OUTER_SPAN, outer);
}
