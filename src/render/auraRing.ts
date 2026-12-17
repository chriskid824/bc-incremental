/**
 * A living ring (slice pass 2, 2026-12-16, Gemini's 「多層反向旋轉的環＋上升火星」 for 熔核's
 * battle screen, then every character's on Hoshi's 2026-12-17 「三個角色一起補」): a deep band, two
 * plasma rims wavering against each other and dashed rings turning opposite ways inside and out,
 * stroked into an additive Graphics in a look's colours. On fire: 熔核's 火地
 * (src/render/magma.ts), wide 焦痕 and 灼熱地帶 (src/render/zones.ts), each layer sending its own
 * embers up off the rim; on ice: 霜晶's 暴風雪's rim (zones.ts). A full burn-spread nova, 雷塔's
 * discharge ring and 蜂巢's drone impacts (src/render/rings.ts) borrow its plasma rim and dashes.
 */

import type { Graphics } from 'pixi.js';

const TAU = Math.PI * 2;
/** Pieces a plasma rim is drawn in: one per this many units of radius, within [MIN, MAX]. */
const UNITS_PER_PIECE = 4;
const MIN_PIECES = 28;
const MAX_PIECES = 72;
/** Dashes on the inner and the outer ring, and their lengths in radians. */
const INNER_DASHES = 18;
const INNER_SPAN = 0.2;
const OUTER_DASHES = 28;
const OUTER_SPAN = 0.07;

/** The ring's colours: its deep band, its main rim and its light rim and dashes. */
export interface AuraRingColors {
  readonly deep: number;
  readonly main: number;
  readonly light: number;
}

/** Plasma pieces for a ring of radius `rad`. */
export function plasmaPieces(rad: number): number {
  return Math.round(Math.min(MAX_PIECES, Math.max(MIN_PIECES, rad / UNITS_PER_PIECE)));
}

/**
 * The ring of radius `rad` round (x, y) at `timeMs`, at `fade` in [0, 1]; `phase` keeps rings laid
 * side by side out of step.
 */
export function drawAuraRing(
  g: Graphics,
  x: number,
  y: number,
  rad: number,
  phase: number,
  fade: number,
  c: AuraRingColors,
  timeMs: number,
): void {
  const pieces = plasmaPieces(rad);
  g.circle(x, y, rad).stroke({ width: 16, color: c.deep, alpha: 0.26 * fade });
  plasma(g, x, y, rad, 6, 4.5, phase + timeMs * 0.0021, pieces);
  g.stroke({ width: 4, color: c.main, alpha: 0.75 * fade });
  plasma(g, x, y, rad + 1, 9, 3, phase * 2 - timeMs * 0.0029, pieces);
  g.stroke({ width: 2, color: c.light, alpha: 0.7 * fade });
  dashes(g, x, y, rad - 13, INNER_DASHES, INNER_SPAN, phase + timeMs * 0.0005);
  g.stroke({ width: 3, color: c.light, alpha: 0.45 * fade });
  dashes(g, x, y, rad + 11, OUTER_DASHES, OUTER_SPAN, phase - timeMs * 0.0007);
  g.stroke({ width: 2, color: c.main, alpha: 0.5 * fade });
}

/** A closed ring of radius `rad` wavering by `amp` in `waves` waves, turned by `phase`. */
export function plasma(
  g: Graphics,
  x: number,
  y: number,
  rad: number,
  waves: number,
  amp: number,
  phase: number,
  pieces: number,
): void {
  for (let j = 0; j <= pieces; j++) {
    const a = (j / pieces) * TAU;
    const d = rad + amp * Math.sin(waves * a + phase) + amp * 0.5 * Math.sin(3 * a - phase * 1.7);
    const px = x + Math.cos(a) * d;
    const py = y + Math.sin(a) * d;
    if (j === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
}

/** `count` arcs `span` radians long round a ring of radius `rad`, turned by `turn`. */
export function dashes(
  g: Graphics,
  x: number,
  y: number,
  rad: number,
  count: number,
  span: number,
  turn: number,
): void {
  for (let j = 0; j < count; j++) {
    const a = turn + (j / count) * TAU;
    g.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    g.arc(x, y, rad, a, a + span);
  }
}
