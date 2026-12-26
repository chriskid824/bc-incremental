/**
 * Expanding rings of light, streamed into one additive mesh each frame (src/render/lightLines.ts):
 * kill shockwaves (white-hot at first, brighter on one side, thinning as they grow), blasts (two
 * rings off each other's middle in a patchy haze, 2026-12-26, the red slash rings of the reference
 * Hoshi sent), pandemic fire novas (a burning rim in a wall of haze), drone impacts (a hive-green
 * ring over the splash, docs/v3 C5 design §13.2) and 雷塔's discharge landings (an arc closed on
 * itself where the signature bolt strikes). Impacts and landings are living rings since Hoshi's
 * 2026-12-17 「三個角色一起補」: a wavering rim and dashes turning inside, as 熔核's fire rings. Pooled
 * and capped per style: past the cap new shockwaves are dropped, once a few full novas burn at
 * once further ones draw only their rim, so a cascade of spreading burns reads as a ripple of fire
 * rings instead of flooding the screen orange, and a new blast, impact or landing replaces the
 * oldest one; many blasts at once are one ring each, without their haze.
 */

import type { Mesh } from 'pixi.js';
import { easeOutCubic } from './constructs/shared';
import { LightLines } from './lightLines';
import type { LightRamps } from './lightRamp';
import { crackleRing, dashRing, hazeRing, lightRing, waverRing } from './lightShapes';
import { COLORS, CONSTRUCT_COLORS, mixColor } from './palette';
import { ageStep } from './timing';

const STYLE_SHOCK = 0;
const STYLE_NOVA = 1;
/** A nova drawn as its rim only. */
const STYLE_RIM = 2;
const STYLE_IMPACT = 3;
const STYLE_CHARGE = 4;
const STYLE_BLAST = 5;

/** Live rings allowed per style. */
const CAPS = [40, 3, 10, 24, 16, 16];
/** Points the layer draws in a frame at most: every style at its cap. */
const CAPACITY = 12000;
/** A line of light 1 unit wide from dark to dark reads as a stroke this much thinner. */
const LIGHT = 3.2;

/** A shockwave's heat at its birth, by its width: a thin one never burns white. */
const SHOCK_HEAT = 0.5;
const SHOCK_HEAT_PER_WIDTH = 0.035;
/** How much cooler its far side is. */
const SHOCK_LIT = 0.55;
/** A shockwave at least this wide has a haze, while no more than HAZED_SHOCKS live. */
const HAZED_WIDTH = 7;
const HAZED_SHOCKS = 12;

const BLAST_MS = 440;
/** How far apart a blast's two rings lie, as a share of its radius, and how far their light turns. */
const BLAST_APART = 0.17;
const BLAST_TURN = 1.5;
const BLAST_LIT = 0.6;
/** Up to this many blasts at once have both rings and their haze. */
const FULL_BLASTS = 8;

const NOVA_MS = 520;
/** A full nova's turn over its life (radians), and its inner dashes: count and gap inside. */
const NOVA_TURN = 2.4;
const NOVA_DASHES = 16;
const NOVA_DASH_GAP = 14;
/** The wall of fire inside a full nova's rim: how wide its haze is. */
const NOVA_WALL = 150;
/** A nova wider than this wavers more, in step with its size. */
const NOVA_SWELL_RADIUS = 150;
const IMPACT_MS = 300;
/** An impact's rim: its waves and how far it wavers; its dashes inside, at this share of it. */
const IMPACT_WAVES = 6;
const IMPACT_AMP = 2;
const IMPACT_DASHES = 8;
const IMPACT_DASH_AT = 0.66;
/** A discharge landing: its life, how far its rims kink and the dashes inside. */
const CHARGE_MS = 420;
const CHARGE_AMP = 5;
const CHARGE_DASHES = 10;
/** How often a landing's rims snap to a new shape over its life, so it crackles like an arc. */
const CHARGE_SNAPS = 12;
/** No dashes inside a ring narrower than this: they would be a dot. */
const MIN_DASH_RADIUS = 4;

interface Ring {
  style: number;
  x: number;
  y: number;
  radius: number;
  color: number;
  /** Its haze's colour. */
  deep: number;
  width: number;
  ageMs: number;
  lifeMs: number;
  /** Added since the last update (see src/render/timing.ts). */
  fresh: boolean;
}

export class RingLayer {
  private readonly lines: LightLines;
  private readonly rings: Ring[] = [];
  private readonly pool: Ring[] = [];
  private readonly counts = CAPS.map(() => 0);

  constructor(ramps: LightRamps) {
    this.lines = new LightLines(ramps, 'rings', CAPACITY);
  }

  get view(): Mesh {
    return this.lines.view;
  }

  /**
   * A shockwave growing to `radius` over `lifeMs`. `force` replaces the oldest shockwave when
   * full (elites and bosses); otherwise it is dropped.
   */
  shock(
    x: number,
    y: number,
    radius: number,
    color: number,
    width: number,
    lifeMs: number,
    force = false,
  ): void {
    if (this.isFull(STYLE_SHOCK) && !(force && this.evictOldest(STYLE_SHOCK))) return;
    this.push(STYLE_SHOCK, x, y, radius, color, width, lifeMs);
  }

  /**
   * An explosion over `radius`: two rings of `color`'s light off each other's middle, in a haze of
   * `deep`. Blasts have a cap of their own; a new one past it replaces the oldest.
   */
  blast(x: number, y: number, radius: number, color: number, deep: number, width: number): void {
    if (this.isFull(STYLE_BLAST)) this.evictOldest(STYLE_BLAST);
    this.push(STYLE_BLAST, x, y, radius, color, width, BLAST_MS, deep);
  }

  /**
   * pandemic: a fire nova filling `radius`, the area the burn spreads over. Returns false when
   * enough full novas are burning that this one only draws its rim.
   */
  nova(x: number, y: number, radius: number): boolean {
    const full = !this.isFull(STYLE_NOVA);
    const style = full ? STYLE_NOVA : STYLE_RIM;
    if (this.isFull(style)) this.evictOldest(style);
    this.push(style, x, y, radius, COLORS.burn, 0, NOVA_MS);
    return full;
  }

  /**
   * A drone's impact over its splash `radius`. Impacts have a cap of their own, and a new one
   * past it replaces the oldest impact, so they never take a shockwave's or a nova's place.
   * `color` is hive green unless a fusion skin colours it (src/render/hive.ts).
   */
  impact(x: number, y: number, radius: number, color: number = CONSTRUCT_COLORS.hive.main): void {
    if (this.isFull(STYLE_IMPACT)) this.evictOldest(STYLE_IMPACT);
    this.push(STYLE_IMPACT, x, y, radius, color, 0, IMPACT_MS);
  }

  /**
   * 雷塔's discharge landing at (x, y): a ring cracking out to `radius` and crackling as it fades.
   * Landings have a cap of their own; a new one past it replaces the oldest.
   */
  charge(x: number, y: number, radius: number, color: number = COLORS.chain): void {
    if (this.isFull(STYLE_CHARGE)) this.evictOldest(STYLE_CHARGE);
    this.push(STYLE_CHARGE, x, y, radius, color, 0, CHARGE_MS);
  }

  clear(): void {
    for (const ring of this.rings) this.pool.push(ring);
    this.rings.length = 0;
    this.counts.fill(0);
    this.lines.clear();
  }

  update(dtMs: number): void {
    const { lines } = this;
    lines.begin();
    let kept = 0;
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i] as Ring;
      ring.ageMs += ageStep(dtMs, ring.fresh);
      ring.fresh = false;
      if (ring.ageMs >= ring.lifeMs) {
        this.release(ring);
        continue;
      }
      this.rings[kept++] = ring;
      const t = ring.ageMs / ring.lifeMs;
      if (ring.style === STYLE_SHOCK) {
        drawShock(lines, ring, t, (this.counts[STYLE_SHOCK] ?? 0) <= HAZED_SHOCKS);
      } else if (ring.style === STYLE_BLAST) {
        drawBlast(lines, ring, t, (this.counts[STYLE_BLAST] ?? 0) <= FULL_BLASTS);
      } else if (ring.style === STYLE_IMPACT) drawImpact(lines, ring, t);
      else if (ring.style === STYLE_CHARGE) drawCharge(lines, ring, t);
      else drawNova(lines, ring, t, ring.style === STYLE_NOVA);
    }
    this.rings.length = kept;
    lines.end();
  }

  private push(
    style: number,
    x: number,
    y: number,
    radius: number,
    color: number,
    width: number,
    lifeMs: number,
    deep = color,
  ): void {
    const ring = this.pool.pop() ?? {
      style,
      x,
      y,
      radius,
      color,
      deep,
      width,
      ageMs: 0,
      lifeMs,
      fresh: true,
    };
    ring.style = style;
    ring.x = x;
    ring.y = y;
    ring.radius = radius;
    ring.color = color;
    ring.deep = deep;
    ring.width = width;
    ring.ageMs = 0;
    ring.lifeMs = lifeMs;
    ring.fresh = true;
    this.rings.push(ring);
    this.counts[style] = (this.counts[style] ?? 0) + 1;
  }

  private isFull(style: number): boolean {
    return (this.counts[style] ?? 0) >= (CAPS[style] ?? 0);
  }

  /** Ages out the oldest ring of a style; false if there is none. */
  private evictOldest(style: number): boolean {
    for (let i = 0; i < this.rings.length; i++) {
      const ring = this.rings[i] as Ring;
      if (ring.style === style) {
        ring.ageMs = ring.lifeMs;
        this.counts[style] = (this.counts[style] ?? 1) - 1;
        // Uncounted already: the sweep only pools it.
        ring.style = -1;
        return true;
      }
    }
    return false;
  }

  private release(ring: Ring): void {
    if (ring.style >= 0) this.counts[ring.style] = (this.counts[ring.style] ?? 1) - 1;
    this.pool.push(ring);
  }
}

/** A turn of its own for a ring at (x, y), so rings side by side are out of step. */
const phaseAt = (ring: Ring): number => (ring.x + ring.y) * 0.013;

function drawShock(lines: LightLines, ring: Ring, t: number, hazed: boolean): void {
  // Fast out, slow settle.
  const r = ring.radius * easeOutCubic(t);
  const fade = (1 - t) * (1 - t);
  const width = LIGHT * (ring.width * (1 - 0.7 * t) + 1.5);
  const heat = Math.min(1, SHOCK_HEAT + SHOCK_HEAT_PER_WIDTH * ring.width) * fade;
  if (hazed && ring.width >= HAZED_WIDTH) {
    hazeRing(lines, ring.color, ring.x, ring.y, r, width * 3, 0.55 * fade);
  }
  lightRing(lines, ring.color, ring.x, ring.y, r, width, heat, SHOCK_LIT, phaseAt(ring));
}

function drawBlast(lines: LightLines, ring: Ring, t: number, full: boolean): void {
  // Out in the first third of its life; then it cools in place, its light sweeping round.
  const grow = easeOutCubic(Math.min(1, t / 0.36));
  const r = ring.radius * grow;
  const fade = 1 - t * t;
  const width = LIGHT * ring.width * (1 - 0.55 * t);
  const phase = phaseAt(ring);
  if (!full) {
    const heat = 0.9 * fade;
    lightRing(lines, ring.color, ring.x, ring.y, r, width, heat, BLAST_LIT, phase + t * BLAST_TURN);
    return;
  }
  hazeRing(lines, ring.deep, ring.x, ring.y, r, r * 1.15, 0.95 * fade, 0.8, phase * 3);
  // The pair lies across a line of its own turn, each ring lit from its outer side.
  const dx = Math.cos(phase) * BLAST_APART * r;
  const dy = Math.sin(phase) * BLAST_APART * r;
  for (let k = -1; k <= 1; k += 2) {
    const side = phase + (k < 0 ? Math.PI : 0) + t * BLAST_TURN;
    lightRing(
      lines,
      ring.color,
      ring.x + dx * k,
      ring.y + dy * k,
      r * 0.92,
      width * (k < 0 ? 1 : 0.8),
      fade,
      BLAST_LIT,
      side,
    );
  }
}

function drawNova(lines: LightLines, ring: Ring, t: number, full: boolean): void {
  // Races out to the spread radius in the first ~40% of its life, then burns off in place.
  const { x, y } = ring;
  const grow = Math.min(1, t / 0.4);
  const r = ring.radius * easeOutCubic(grow);
  const fade = 1 - t;
  const width = LIGHT * (5 + 8 * (1 - grow));
  if (!full) {
    lightRing(lines, COLORS.burnHot, x, y, r, width, 0.85 * fade, SHOCK_LIT, phaseAt(ring));
    return;
  }
  // The hot rim wavers and the inner dashes turn (slice pass 2, Gemini's 「光環邊緣動態化」): the
  // same burning ring as a wide fire zone's (src/render/auraRing.ts), for the nova's life.
  const phase = (x + y) * 0.01 + t * NOVA_TURN;
  const swell = Math.max(1, r / NOVA_SWELL_RADIUS);
  hazeRing(lines, COLORS.burnDeep, x, y, r * 0.88, NOVA_WALL * swell, 0.9 * fade, 0.45, phase);
  const amp = (3 + 6 * (1 - grow)) * swell;
  waverRing(lines, COLORS.burn, x, y, r, width, fade, 6, amp, phase);
  waverRing(lines, COLORS.burnHot, x, y, r + 1, 9, 0.8 * fade, 9, 2.5 * swell, -phase * 1.4);
  if (r > NOVA_DASH_GAP * 2) {
    dashRing(
      lines,
      COLORS.burnHot,
      x,
      y,
      r - NOVA_DASH_GAP,
      9,
      0.6 * fade,
      NOVA_DASHES,
      0.18,
      -phase,
    );
  }
}

function drawImpact(lines: LightLines, ring: Ring, t: number): void {
  // Snaps out to the splash radius in the first third of its life, then fades in place: its rim
  // wavering, a thin light one wavering against it and its dashes turning the other way.
  const { x, y, color } = ring;
  const grow = Math.min(1, t / 0.35);
  const r = ring.radius * easeOutCubic(grow);
  // Holds its light, then goes out.
  const fade = 1 - t * t;
  const phase = phaseAt(ring) + t * 4;
  hazeRing(lines, color, x, y, r * 0.8, r * 1.6, 0.5 * fade);
  const width = LIGHT * (2.6 + 3 * (1 - grow));
  waverRing(lines, color, x, y, r, width, 0.9 * fade, IMPACT_WAVES, IMPACT_AMP, phase);
  if (r > MIN_DASH_RADIUS) {
    const light = mixColor(color, 0xffffff, 0.5);
    const at = r * IMPACT_DASH_AT;
    dashRing(lines, light, x, y, at, 8, 0.65 * fade, IMPACT_DASHES, 0.36, -phase);
  }
}

function drawCharge(lines: LightLines, ring: Ring, t: number): void {
  // Cracks out to its radius in the first quarter of its life, then crackles in place as it
  // fades: its rims snap to a new shape CHARGE_SNAPS times, like an arc's bolt.
  const { x, y, color } = ring;
  const grow = Math.min(1, t / 0.25);
  const r = ring.radius * easeOutCubic(grow);
  const fade = 1 - t * t;
  const snap = Math.floor(t * CHARGE_SNAPS);
  const seed = Math.floor(Math.abs(ring.x * 7 + ring.y * 13)) + snap;
  const deep = CONSTRUCT_COLORS.teslaTower.deep;
  hazeRing(lines, deep, x, y, r * 0.8, r * 1.6, 0.8 * fade);
  const amp = CHARGE_AMP * grow;
  crackleRing(lines, color, x, y, r, LIGHT * (3 + 3 * (1 - grow)), 0.95 * fade, amp, seed);
  crackleRing(lines, color, x, y, r * 0.94, 7, 0.75 * fade, amp * 1.4, seed + 7919);
  if (r > MIN_DASH_RADIUS) {
    const { charge } = CONSTRUCT_COLORS.teslaTower;
    const turn = t * 3 - phaseAt(ring);
    dashRing(lines, charge, x, y, r * 0.6, 8, 0.6 * fade, CHARGE_DASHES, 0.24, turn);
  }
}
