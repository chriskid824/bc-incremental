/**
 * Expanding rings, redrawn into one additive Graphics each frame: kill shockwaves (a bright
 * ring that thins as it grows), pandemic fire novas (a translucent disc with a hot edge), drone
 * impacts (a hive-green ring over the splash, docs/v3 C5 design §13.2) and 雷塔's discharge
 * landings (a crackling violet ring where the signature bolt strikes). Impacts and landings are
 * living rings since Hoshi's 2026-12-17 「三個角色一起補」: a wavering plasma rim and dashes turning
 * inside (src/render/auraRing.ts), as 熔核's fire rings. Pooled and capped per style: past the cap
 * new shockwaves are dropped, once a few full novas burn at once further ones draw only their
 * rim, so a cascade of spreading burns reads as a ripple of fire rings instead of flooding the
 * screen orange, and a new impact or landing replaces the oldest one.
 */

import { Graphics } from 'pixi.js';
import { dashes, plasma, plasmaPieces } from './auraRing';
import { COLORS, CONSTRUCT_COLORS, mixColor } from './palette';
import { ageStep } from './timing';

const STYLE_SHOCK = 0;
const STYLE_NOVA = 1;
/** A nova drawn as its rim only. */
const STYLE_RIM = 2;
const STYLE_IMPACT = 3;
const STYLE_CHARGE = 4;

/** Live rings allowed per style. */
const CAPS = [40, 3, 10, 24, 16];
const NOVA_MS = 520;
/** A full nova's turn over its life (radians), and its inner dashes: count and gap inside. */
const NOVA_TURN = 2.4;
const NOVA_DASHES = 16;
const NOVA_DASH_GAP = 14;
/** A nova wider than this wavers more, in step with its size. */
const NOVA_SWELL_RADIUS = 150;
const IMPACT_MS = 300;
/** An impact's rim: its waves and how far it wavers; its dashes inside, at this share of it. */
const IMPACT_WAVES = 6;
const IMPACT_AMP = 2;
const IMPACT_WHITE_WAVES = 9;
const IMPACT_DASHES = 8;
const IMPACT_DASH_AT = 0.7;
/** A discharge landing: its life, the waves on its two rims and the dashes inside. */
const CHARGE_MS = 420;
const CHARGE_WAVES = 13;
const CHARGE_WHITE_WAVES = 17;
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
  width: number;
  ageMs: number;
  lifeMs: number;
  /** Added since the last update (see src/render/timing.ts). */
  fresh: boolean;
}

export class RingLayer {
  readonly view = new Graphics({ label: 'rings' });
  private readonly rings: Ring[] = [];
  private readonly pool: Ring[] = [];
  private readonly counts = [0, 0, 0, 0, 0];

  constructor() {
    this.view.blendMode = 'add';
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
    this.view.clear();
  }

  update(dtMs: number): void {
    const g = this.view;
    g.clear();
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
      if (ring.style === STYLE_SHOCK) drawShock(g, ring, t);
      else if (ring.style === STYLE_IMPACT) drawImpact(g, ring, t);
      else if (ring.style === STYLE_CHARGE) drawCharge(g, ring, t);
      else drawNova(g, ring, t, ring.style === STYLE_NOVA);
    }
    this.rings.length = kept;
  }

  private push(
    style: number,
    x: number,
    y: number,
    radius: number,
    color: number,
    width: number,
    lifeMs: number,
  ): void {
    const ring = this.pool.pop() ?? {
      style,
      x,
      y,
      radius,
      color,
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

/** Fast out, slow settle. */
function easeOut(t: number): number {
  const u = 1 - t;
  return 1 - u * u * u;
}

function drawShock(g: Graphics, ring: Ring, t: number): void {
  const r = ring.radius * easeOut(t);
  const fade = (1 - t) * (1 - t);
  g.circle(ring.x, ring.y, r).stroke({
    width: ring.width * (1 - t) + 1,
    color: ring.color,
    alpha: 0.85 * fade,
  });
}

function drawNova(g: Graphics, ring: Ring, t: number, full: boolean): void {
  // Races out to the spread radius in the first ~40% of its life, then burns off in place.
  const grow = Math.min(1, t / 0.4);
  const r = ring.radius * easeOut(grow);
  const fade = 1 - t;
  if (full) {
    const band = Math.min(r, 40);
    g.circle(ring.x, ring.y, r).fill({ color: COLORS.burnDeep, alpha: 0.18 * fade });
    // A wall of fire just inside the edge, then the hot rim.
    g.circle(ring.x, ring.y, r - band / 2).stroke({
      width: band,
      color: COLORS.burn,
      alpha: 0.32 * fade,
    });
  }
  if (full) {
    // The hot rim wavers and the inner dashes turn (slice pass 2, Gemini's 「光環邊緣動態化」):
    // the same burning ring as a wide fire zone's (src/render/auraRing.ts), for the nova's life.
    const phase = (ring.x + ring.y) * 0.01 + t * NOVA_TURN;
    const swell = Math.max(1, r / NOVA_SWELL_RADIUS);
    plasma(g, ring.x, ring.y, r, 6, (3 + 6 * (1 - grow)) * swell, phase, plasmaPieces(r));
    g.stroke({ width: 5 + 10 * (1 - grow), color: COLORS.burnHot, alpha: fade });
    plasma(g, ring.x, ring.y, r + 1, 9, 2.5 * swell, -phase * 1.4, plasmaPieces(r));
    g.stroke({ width: 2.5, color: 0xffffff, alpha: 0.55 * fade * fade });
    if (r > NOVA_DASH_GAP * 2) {
      dashes(g, ring.x, ring.y, r - NOVA_DASH_GAP, NOVA_DASHES, 0.18, -phase);
      g.stroke({ width: 3, color: COLORS.burnHot, alpha: 0.5 * fade });
    }
    return;
  }
  g.circle(ring.x, ring.y, r).stroke({
    width: 5 + 10 * (1 - grow),
    color: COLORS.burnHot,
    alpha: 0.7 * fade,
  });
  g.circle(ring.x, ring.y, r).stroke({ width: 2.5, color: 0xffffff, alpha: 0.55 * fade * fade });
}

function drawImpact(g: Graphics, ring: Ring, t: number): void {
  // Snaps out to the splash radius in the first third of its life, then fades in place: its rim
  // wavering, a thin white rim wavering against it and its dashes turning the other way.
  const grow = Math.min(1, t / 0.35);
  const r = ring.radius * easeOut(grow);
  // Holds its light, then goes out.
  const fade = 1 - t * t;
  const pieces = plasmaPieces(r);
  const phase = (ring.x + ring.y) * 0.013 + t * 4;
  g.circle(ring.x, ring.y, r).fill({ color: ring.color, alpha: 0.14 * fade });
  plasma(g, ring.x, ring.y, r, IMPACT_WAVES, IMPACT_AMP + 2 * (1 - grow), phase, pieces);
  g.stroke({ width: 2 + 3 * (1 - grow), color: ring.color, alpha: 0.95 * fade });
  plasma(g, ring.x, ring.y, r + 1, IMPACT_WHITE_WAVES, 1.5, -phase * 1.4, pieces);
  g.stroke({ width: 1.2, color: 0xffffff, alpha: 0.6 * fade * fade });
  if (r > MIN_DASH_RADIUS) {
    dashes(g, ring.x, ring.y, r * IMPACT_DASH_AT, IMPACT_DASHES, 0.32, -phase);
    g.stroke({
      width: 2.5,
      color: mixColor(ring.color, 0xffffff, 0.5),
      alpha: 0.75 * fade,
    });
  }
}

function drawCharge(g: Graphics, ring: Ring, t: number): void {
  // Cracks out to its radius in the first quarter of its life, then crackles in place as it
  // fades: its rims snap to a new shape CHARGE_SNAPS times, like an arc's bolt.
  const grow = Math.min(1, t / 0.25);
  const r = ring.radius * easeOut(grow);
  const fade = 1 - t * t;
  const pieces = plasmaPieces(r);
  const phase = (ring.x - ring.y) * 0.013 + Math.floor(t * CHARGE_SNAPS) * 1.7;
  g.circle(ring.x, ring.y, r).fill({ color: ring.color, alpha: 0.2 * fade });
  plasma(g, ring.x, ring.y, r, CHARGE_WAVES, 2 + 4 * (1 - t), phase, pieces);
  g.stroke({ width: 2.5 + 3.5 * (1 - grow), color: ring.color, alpha: fade });
  plasma(g, ring.x, ring.y, r, CHARGE_WHITE_WAVES, 2.5, -phase * 1.3, pieces);
  g.stroke({ width: 1.5, color: 0xffffff, alpha: 0.85 * fade * fade });
  if (r > MIN_DASH_RADIUS) {
    dashes(g, ring.x, ring.y, r * 0.62, CHARGE_DASHES, 0.22, t * 3 - phase * 0.5);
    g.stroke({ width: 2.5, color: CONSTRUCT_COLORS.teslaTower.charge, alpha: 0.7 * fade });
  }
}
