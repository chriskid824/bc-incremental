/**
 * The ground zones on every character run (V2; Hoshi 2026-11-30: 「地面留下脈衝或是燃燒等等 都沒有
 * 特效 暴風雪…也都沒特效」): each effect zone of the zone pool (SimState.zones) in its look
 * (src/render/effectLooks.ts), from its fade-in to its expiry (zoneFade), and a pulse wave on each
 * of its pulses, so a zone's ticking reads on the floor:
 *
 * - Frost ground (凍土, a zone that adds frost or hits cold): a pale patch with a frosted rim,
 *   crystal ticks and glints. One that hits and is STORM_RADIUS wide or wider (暴風雪) is a
 *   blizzard: a living rim (src/render/auraRing.ts) round faint concentric rings, wind bands
 *   curling in toward its middle and snow streaking round it over the crowd (2026-12-12, the
 *   slice image's 「同心圈更清楚、旋轉雪痕」: streaks more than dots, so it reads as a vortex
 *   rather than confetti). The floor under either is frozen: a fern of frost over it, for as long
 *   as it lasts (src/render/floorLight.ts).
 * - Burning ground (焦痕, a burn zone, the fire outer's): an ember-red patch that flickers, with
 *   flames licking up from it under the crowd and embers rising, the ground under it split and
 *   aglow; one BURN_RING_RADIUS wide or wider burns in a ring (plasma rims, counter-turning
 *   dashes, embers off its rim).
 * - A poison cloud (毒雲): green puffs drifting round its center and bubbles rising.
 * - A slow field (a zone that only slows, 灼熱地帶): no patch, a ring at its edge with ticks
 *   turning round it, held while the field is laid again each second. On fire it burns: a warm
 *   wash, two wavering plasma rims, dashed rings turning opposite ways and rising embers.
 * - Any other look: a patch in its colour and a rim.
 *
 * A zone that hits (焦痕, 暴風雪) sends a wave out on each of its pulses, the ticks t ≡ id (mod
 * PULSE_TICKS) after its creation (src/sim/systems/zones.ts), whether or not the pulse hits
 * anything, so the wave is read from the tick (pulseAge); a pulse that hit something ('pulse' of
 * kind 'zone', zonePulse) flares the zone and its wave. A zone that only applies its terms (凍土,
 * 毒雲) sends no wave, so a floor of clouds stays calm: it beats on each pulse instead, its rim
 * brightening and settling over BEAT_TICKS, 毒雲 letting most of its bubbles out. Signature
 * zones are the signature attack's (熔核's 火地, src/render/magma.ts) and are skipped where
 * MagmaLayer draws them.
 *
 * The sprites come from batches allocated up to their caps and reused every frame; the flames,
 * embers and bubbles go through the renderer's capped FX pools. The floor's patches blend
 * normally, tinting the floor: where many zones overlap (a blizzard lands on the densest spot,
 * where 焦痕 and 毒雲 gather too) each keeps its colour instead of the glows adding up to white.
 * The lines and the air over the crowd add light. The many short ticks of frost ground and slow
 * fields are stroked flat-ended: round caps cost Pixi's per-frame triangulation about 5.6 ms at
 * ~208 lines (the lead's ruling L1, src/render/segmentLines.ts), and on lines 2–3 px wide they
 * look the same.
 */

import { Graphics } from 'pixi.js';
import type { ParticleContainer, Texture } from 'pixi.js';
import type { ZonePoolState } from '../sim';
import { PULSE_TICKS } from '../sim/caps';
import { hash01 } from './constructs/shared';
import {
  LOOK_BLEED,
  LOOK_COLORS,
  LOOK_FIRE,
  LOOK_ICE,
  LOOK_LIGHTNING,
  LOOK_POISON,
  zoneLook,
} from './effectLooks';
import type { LookColors, SourceLooks } from './effectLooks';
import { drawAuraRing } from './auraRing';
import { MARK_CRACK, MARK_FROST } from './floorLight';
import type { FloorLight } from './floorLight';
import { FX_BUBBLE, FX_FLAME, FX_SPARK, packColor } from './fx';
import type { FxParticles } from './fx';
import { dashRing, hazeRing, lightRing } from './lightShapes';
import { zoneFade } from './magma';
import { mixColor } from './palette';
import { defaultRandom } from './random';
import type { RenderRandom } from './random';
import {
  zoneAilmentAt,
  zoneFrostAt,
  zoneScaleAt,
  zoneSlowAt,
  zoneSourceAt,
  zoneTagsAt,
} from './simViews';
import { SpriteBatch } from './spriteBatch';

const TAU = Math.PI * 2;
/** Texture sizes in pixels (src/render/fxTextures.ts). */
const GLOW_SIZE = 64;
const STREAK_LENGTH = 64;
const STREAK_HEIGHT = 16;
const BUBBLE_SIZE = 32;
const FLAME_HEIGHT = 60;

/** Zones the pool holds at most (ZONE_CAP + SIGNATURE_ZONE_CAP, src/sim/caps.ts). */
const MAX_ZONES = 80;
/** Patch sprites a zone draws at most (a blizzard's), and air sprites (snow, glints) in all. */
const PATCH_SPRITES = 8;
const AIR_SPRITES = 640;

/**
 * A frost zone that hits and is this wide or wider is a blizzard (暴風雪: 200, scaled by the
 * build's area). 凍土 only adds frost: it stays frost ground however wide area bonuses make it.
 */
export const STORM_RADIUS = 100;
/** A blizzard's living rim: the ice look's blue band under white-blue rims and white dashes. */
const STORM_RING = {
  deep: (LOOK_COLORS[LOOK_ICE] as LookColors).main,
  main: (LOOK_COLORS[LOOK_ICE] as LookColors).light,
  light: 0xffffff,
} as const;
/** A blizzard's snowflakes, its wind bands, and the fog glows turning round its middle. */
const STORM_FLAKES = 44;
const STORM_BANDS = 3;
const STORM_FOG = 6;
/** Its faint concentric rings inside the rim, as shares of its radius. */
const STORM_RINGS = [0.66, 0.36] as const;
/**
 * A wind band's arc: how far round it sweeps (radians), the share of its radius it curls in by
 * over that sweep, and the pieces it is drawn in.
 */
const STORM_SWEEP = 1.7;
const STORM_CURL = 0.3;
const STORM_SWEEP_PIECES = 12;
/** How hot frost ground, a blizzard and burning ground keep the marks under them (FloorLight). */
const FROST_HEAT = 0.5;
const STORM_FROST_HEAT = 0.55;
const BURN_HEAT = 0.55;
/** Glints a small frost zone twinkles with, and its rim's crystal ticks. */
const GLINTS = 4;
const FROST_TICKS = 12;
/** Puffs of a poison cloud. */
const PUFFS = 4;
/** Ticks turning round a slow field's ring. */
const FIELD_TICKS = 18;

/** A pulse's wave runs out from the zone's middle to its edge over this many ticks. */
export const WAVE_TICKS = 12;
/** A term-only zone's rim brightens on each pulse and settles over this many ticks. */
export const BEAT_TICKS = 5;
/** A pulse that hit something flares its zone, decaying over this. */
const FLARE_MS = 220;
const MAX_FLARES = 32;

/** Flames a second a burning zone sends up per 40 units of radius, embers and bubbles. */
const FLAMES_PER_SEC = 12;
const EMBERS_PER_SEC = 4;
const BUBBLES_PER_SEC = 5;
/**
 * A poison cloud lets its bubbles out mostly on its pulses: this much of the rate while it beats
 * (BEAT_TICKS of every PULSE_TICKS, a third), the rest between, the same on average.
 */
const BEAT_BUBBLES = 2.4;
const CALM_BUBBLES = 0.3;
/** Embers a burning ring sends up a second off its rim, per 200 units of radius. */
const FIRE_RING_EMBERS_PER_SEC = 16;
/** 焦痕 this wide or wider burns in a ring (fireRing); a smaller one keeps its plain rim. */
export const BURN_RING_RADIUS = 100;

/**
 * Ticks since the last pulse of zone `id` created at tick `created`, at the shown tick `shown`
 * (SimState.tick − 1 + alpha): its pulses fall on the ticks t ≡ id (mod PULSE_TICKS) after its
 * creation (src/sim/systems/zones.ts); −1 before its first.
 */
export function pulseAge(id: number, created: number, shown: number): number {
  const tick = Math.floor(shown);
  const since = (((tick - id) % PULSE_TICKS) + PULSE_TICKS) % PULSE_TICKS;
  const last = tick - since;
  if (last <= created) return -1;
  return shown - last;
}

/** A term-only zone's beat `age` ticks after its last pulse (pulseAge): 1 on it, settling to 0. */
export function pulseBeat(age: number): number {
  return age >= 0 && age < BEAT_TICKS ? 1 - age / BEAT_TICKS : 0;
}

/**
 * A slow field's brightness: whole from a tick before its creation to its expiry. It is laid
 * again on the tick the last one ends (灼熱地帶, every second), and a frame drawn between that
 * tick and the one before shows the new one's creation still ahead: a fade would blink it.
 */
export function fieldFade(created: number, expiresAt: number, shown: number): number {
  return shown >= created - 1 && shown <= expiresAt ? 1 : 0;
}

/** The effect sheet's frames the layer draws with (FxTextures, src/render/fxTextures.ts). */
export interface ZoneTextures {
  readonly glow: Texture;
  readonly streak: Texture;
  readonly flame: Texture;
  readonly bubble: Texture;
}

export interface ZoneLayerOptions {
  /** Signature zones are drawn elsewhere (熔核's 火地 by MagmaLayer): skip them. */
  readonly skipSignature: boolean;
}

/**
 * The effect zones' looks. `groundViews` go over the backdrop and under the crowd (patches,
 * rims, waves); `airView` over the crowd (a blizzard's snow, glints).
 */
export class ZoneLayer {
  private readonly patches: SpriteBatch;
  private readonly air: SpriteBatch;
  /** Rims, ticks, wind bands and pulse waves: thin lines redrawn each frame. */
  readonly lines = new Graphics({ label: 'zone-lines' });
  private timeMs = 0;
  /** Zone flares: the zone ids and their remaining ms, a ring buffer. */
  private readonly flareIds = new Int32Array(MAX_FLARES).fill(-1);
  private readonly flareMs = new Float64Array(MAX_FLARES);
  private flareNext = 0;

  constructor(
    private readonly tex: ZoneTextures,
    /** Embers and bubbles, over the crowd. */
    private readonly fx: FxParticles,
    /** Flames, under the crowd (the renderer's burning-enemy flames). */
    private readonly flames: FxParticles,
    private readonly looks: SourceLooks,
    private readonly options: ZoneLayerOptions,
    /** The ground a zone keeps frozen or split under it (src/render/floorLight.ts). */
    private readonly floor: FloorLight,
    private readonly random: RenderRandom = defaultRandom,
  ) {
    // Normal blending: overlapping patches keep their colours rather than adding up to white.
    this.patches = new SpriteBatch('zone-patches', tex.glow, 'normal', MAX_ZONES * PATCH_SPRITES);
    this.air = new SpriteBatch('zone-air', tex.glow, 'add', AIR_SPRITES);
    this.lines.blendMode = 'add';
  }

  /** Under the crowd, bottom first: the patches, then their lines. */
  get groundViews(): readonly (ParticleContainer | Graphics)[] {
    return [this.patches.view, this.lines];
  }

  /** Over the crowd: a blizzard's snow and the frost glints. */
  get airView(): ParticleContainer {
    return this.air.view;
  }

  /** Forgets every effect, as at the start of a run. */
  reset(): void {
    this.flareIds.fill(-1);
    this.flareMs.fill(0);
    this.flareNext = 0;
    this.patches.clear();
    this.air.clear();
    this.lines.clear();
  }

  /** The animation clock back at zero, as a new layer has it (Renderer.restart). */
  rewind(): void {
    this.timeMs = 0;
  }

  /** A pulse of zone `id` hit something: the zone flares. */
  zonePulse(id: number): void {
    for (let i = 0; i < MAX_FLARES; i++) {
      if (this.flareIds[i] === id) {
        this.flareMs[i] = FLARE_MS;
        return;
      }
    }
    this.flareIds[this.flareNext] = id;
    this.flareMs[this.flareNext] = FLARE_MS;
    this.flareNext = (this.flareNext + 1) % MAX_FLARES;
  }

  /**
   * Draws the first `count` zones of `zones` at `alpha` between the sim's last two ticks (`tick`
   * the newer), `dtMs` after the last frame; `sources` names their sources (SimState.sources).
   */
  update(
    zones: Readonly<ZonePoolState>,
    count: number,
    tick: number,
    alpha: number,
    dtMs: number,
    sources: readonly string[],
  ): void {
    this.timeMs += dtMs;
    for (let i = 0; i < MAX_FLARES; i++) {
      if ((this.flareMs[i] as number) > 0) {
        this.flareMs[i] = Math.max(0, (this.flareMs[i] as number) - dtMs);
      }
    }
    const shown = tick - 1 + alpha;
    const g = this.lines;
    g.clear();
    this.patches.begin();
    this.air.begin();
    for (let s = 0; s < count; s++) {
      if (this.options.skipSignature && zones.signature[s] === 1) continue;
      const id = zones.id[s] as number;
      const created = zones.created[s] as number;
      const expiresAt = zones.expiresAt[s] as number;
      const x = zones.x[s] as number;
      const y = zones.y[s] as number;
      const r = Math.sqrt(zones.radiusSq[s] as number);
      const scale = zoneScaleAt(zones, s);
      const frost = zoneFrostAt(zones, s);
      const ailment = zoneAilmentAt(zones, s);
      const own = this.looks.of(sources, zoneSourceAt(zones, s));
      const look = zoneLook(ailment, frost, zoneTagsAt(zones, s), own);
      const colors = LOOK_COLORS[look] as LookColors;
      // A zone that only slows: a field, laid again as it ends.
      const field = scale === 0 && frost === 0 && ailment < 0 && zoneSlowAt(zones, s) > 0;
      const fade = field
        ? fieldFade(created, expiresAt, shown)
        : zoneFade(created, expiresAt, shown);
      if (fade <= 0) continue;
      const flare = this.flareOf(id);
      if (field) {
        this.field(x, y, r, fade, colors, look, dtMs);
        continue;
      }
      const age = pulseAge(id, created, shown);
      // A zone that only applies its terms beats on its pulses instead of sending a wave.
      const beat = scale > 0 ? 0 : pulseBeat(age);
      if (look === LOOK_ICE) {
        if (scale > 0 && r >= STORM_RADIUS) this.storm(g, x, y, r, id, fade, flare, colors);
        else this.frostGround(g, x, y, r, id, fade, flare, beat, colors);
      } else if (look === LOOK_FIRE) {
        this.burning(g, x, y, r, id, fade, flare, beat, colors, dtMs);
      } else if (look === LOOK_POISON) {
        this.cloud(g, x, y, r, id, fade, flare, beat, colors, dtMs);
      } else {
        this.patch(g, x, y, r, id, fade, flare, beat, colors, look);
      }
      // A zone that hits sends its wave out; one that only applies its terms does not, so a
      // floor of clouds stays calm.
      if (scale > 0 && age >= 0 && age < WAVE_TICKS) {
        this.wave(g, x, y, r, age / WAVE_TICKS, fade, flare, colors);
      }
    }
    this.patches.end();
    this.air.end();
  }

  /**
   * 凍土: a pale patch, a frosted rim with crystal ticks, and glints twinkling over it; the rim
   * and its ticks brighten on each pulse (`beat`).
   */
  private frostGround(
    g: Graphics,
    x: number,
    y: number,
    r: number,
    id: number,
    fade: number,
    flare: number,
    beat: number,
    c: LookColors,
  ): void {
    const k = fade * (1 + 0.6 * flare);
    this.floor.hold(MARK_FROST, id, x, y, r * 0.94, c.main, FROST_HEAT * k * (1 + 0.5 * beat));
    this.glow(this.patches, x, y, r * 2.6, c.main, 0.3 * k);
    this.glow(this.patches, x, y, r * 1.5, c.light, 0.22 * k);
    g.circle(x, y, r).stroke({
      width: 2.5 + 1.5 * beat,
      color: c.light,
      alpha: (0.6 + 0.4 * beat) * fade,
    });
    const turn = hash01(id, 11) * TAU;
    for (let j = 0; j < FROST_TICKS; j++) {
      const a = turn + (j / FROST_TICKS) * TAU;
      const len = 5 + 7 * hash01(id * 31 + j, 5);
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      g.moveTo(x + cos * (r - 4), y + sin * (r - 4)).lineTo(
        x + cos * (r + len),
        y + sin * (r + len),
      );
    }
    g.stroke({ width: 2, color: c.main, alpha: (0.75 + 0.25 * beat) * fade });
    for (let j = 0; j < GLINTS; j++) {
      const a = hash01(id, 20 + j) * TAU;
      const d = Math.sqrt(hash01(id, 30 + j)) * r * 0.8;
      const twinkle = 0.5 + 0.5 * Math.sin(this.timeMs * 0.006 + hash01(id, 40 + j) * TAU);
      this.glow(
        this.air,
        x + Math.cos(a) * d,
        y + Math.sin(a) * d,
        12,
        0xffffff,
        0.8 * twinkle * fade,
      );
    }
  }

  /**
   * 暴風雪: a cold glow over its whole width, wind bands sweeping round its edge, and snow
   * streaking round it over the crowd, faster toward the middle.
   */
  private storm(
    g: Graphics,
    x: number,
    y: number,
    r: number,
    id: number,
    fade: number,
    flare: number,
    c: LookColors,
  ): void {
    const k = fade * (1 + 0.5 * flare);
    const t = this.timeMs / 1000;
    this.floor.hold(MARK_FROST, id, x, y, r * 0.94, c.main, STORM_FROST_HEAT * k);
    // Fog over its whole width: a deep glow, and a ring of pale ones turning slowly round it.
    this.glow(this.patches, x, y, r * 2.5, c.deep, 0.55 * k);
    for (let j = 0; j < STORM_FOG; j++) {
      const a = (j / STORM_FOG) * TAU + t * 0.6;
      const d = r * 0.55;
      this.glow(this.patches, x + Math.cos(a) * d, y + Math.sin(a) * d, r * 1.3, c.main, 0.2 * k);
    }
    this.glow(this.patches, x, y, r * 1.2, c.light, 0.22 * k);
    // The rim: a living ring in ice (src/render/auraRing.ts, 2026-12-17, 熔核's 火地 ring carried
    // over): a soft band of the ice blue, two white-blue rims wavering against each other and
    // dashes turning opposite ways, so the edge glows and moves.
    const { lines } = this.floor;
    drawAuraRing(lines, x, y, r, hash01(id, 19) * TAU, Math.min(1, k), STORM_RING, this.timeMs);
    for (const ring of STORM_RINGS) {
      g.circle(x, y, r * ring);
    }
    g.stroke({ width: 2, color: c.main, alpha: 0.28 * k });
    // Wind bands: two arcs a band, each band turning at its own speed and curling in toward the
    // middle as it sweeps round, a vortex.
    for (let b = 0; b < STORM_BANDS; b++) {
      const rad = r * (0.35 + 0.28 * b);
      const spin = (2.2 - 0.4 * b) * t + hash01(id, 60 + b) * TAU;
      for (let half = 0; half < 2; half++) {
        const a0 = spin + half * Math.PI;
        g.moveTo(x + Math.cos(a0) * rad, y + Math.sin(a0) * rad);
        for (let p = 1; p <= STORM_SWEEP_PIECES; p++) {
          const u = p / STORM_SWEEP_PIECES;
          const a = a0 + STORM_SWEEP * u;
          const d = rad * (1 - STORM_CURL * u);
          g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
        }
      }
      g.stroke({
        width: 5 - 1.2 * b,
        color: c.light,
        alpha: (0.6 - 0.1 * b) * fade,
        cap: 'round',
      });
    }
    // Snow: each flake circles the middle, drifting in and out, a white dot with a streak along
    // its path.
    for (let j = 0; j < STORM_FLAKES; j++) {
      const drift = (hash01(id, 100 + j) + t * (0.15 + 0.12 * hash01(id, 200 + j))) % 1;
      const d = r * (0.1 + 0.9 * Math.sqrt(drift));
      const speed = (2.4 + 1.8 * hash01(id, 300 + j)) * (1.2 - (0.5 * d) / r);
      const a = hash01(id, 400 + j) * TAU + speed * t;
      const sx = x + Math.cos(a) * d;
      const sy = y + Math.sin(a) * d;
      // Fade a flake in and out over its drift so none pops at the edge.
      const life = Math.sin(drift * Math.PI) * fade;
      const length = 20 + speed * 9;
      this.air.add(
        this.tex.streak,
        1,
        sx,
        sy,
        a + Math.PI / 2,
        length / STREAK_LENGTH,
        4.5 / STREAK_HEIGHT,
        packColor(c.light, 0.8 * life),
      );
      const flake = (4 + 3 * hash01(id, 500 + j)) / GLOW_SIZE;
      this.air.add(this.tex.glow, 0.5, sx, sy, 0, flake, flake, packColor(0xffffff, 0.6 * life));
    }
  }

  /** 焦痕: an ember-red patch that flickers, flames licking up from it and embers rising. */
  private burning(
    g: Graphics,
    x: number,
    y: number,
    r: number,
    id: number,
    fade: number,
    flare: number,
    beat: number,
    c: LookColors,
    dtMs: number,
  ): void {
    const flicker = 0.85 + 0.15 * Math.sin(this.timeMs * 0.013 + hash01(id, 7) * TAU);
    const k = fade * (flicker + 0.6 * flare);
    this.floor.hold(MARK_CRACK, id, x, y, r * 0.9, c.main, BURN_HEAT * k);
    this.glow(this.patches, x, y, r * 3, c.deep, 0.7 * k);
    this.glow(this.patches, x, y, r * 1.9, c.main, 0.6 * k);
    const drift = hash01(id, 3) * TAU + this.timeMs * 0.0016;
    this.glow(
      this.patches,
      x + Math.cos(drift) * r * 0.25,
      y + Math.sin(drift) * r * 0.25,
      r * 0.9,
      c.light,
      0.45 * k,
    );
    if (r >= BURN_RING_RADIUS) {
      this.fireRing(x, y, r, hash01(id, 19) * TAU, fade * (0.8 + 0.2 * k), c, dtMs);
    } else {
      g.circle(x, y, r).stroke({
        width: 2.5 + 1.5 * beat,
        color: c.main,
        alpha: (0.55 + 0.35 * beat) * fade,
      });
    }
    const area = Math.max(1, r / 40);
    if (this.chance(FLAMES_PER_SEC * area * fade, dtMs)) this.lick(x, y, r, c);
    if (this.chance(EMBERS_PER_SEC * area * fade, dtMs)) this.ember(x, y, r, c);
  }

  /**
   * 毒雲: green puffs drifting round its middle, and bubbles rising out of it, most of them as its
   * rim brightens on a pulse (`beat`).
   */
  private cloud(
    g: Graphics,
    x: number,
    y: number,
    r: number,
    id: number,
    fade: number,
    flare: number,
    beat: number,
    c: LookColors,
    dtMs: number,
  ): void {
    const k = fade * (1 + 0.6 * flare);
    this.glow(this.patches, x, y, r * 2.6, c.deep, 0.5 * k);
    const t = this.timeMs / 1000;
    for (let j = 0; j < PUFFS; j++) {
      const a = hash01(id, 50 + j) * TAU + t * (0.5 + 0.3 * hash01(id, 70 + j));
      const d = r * (0.3 + 0.25 * hash01(id, 90 + j));
      const size = r * (1.3 + 0.4 * Math.sin(t * 1.7 + j));
      this.glow(this.patches, x + Math.cos(a) * d, y + Math.sin(a) * d, size, c.main, 0.3 * k);
    }
    g.circle(x, y, r).stroke({
      width: 2 + 1.5 * beat,
      color: c.main,
      alpha: (0.4 + 0.4 * beat) * fade,
    });
    const bubbles = BUBBLES_PER_SEC * (beat > 0 ? BEAT_BUBBLES : CALM_BUBBLES);
    if (this.chance(bubbles * Math.max(1, r / 60) * fade, dtMs)) this.bubble(x, y, r, c);
  }

  /** Any other look: a patch in its colour and a rim, beating on its pulses; a shock zone crackles. */
  private patch(
    g: Graphics,
    x: number,
    y: number,
    r: number,
    id: number,
    fade: number,
    flare: number,
    beat: number,
    c: LookColors,
    look: number,
  ): void {
    const k = fade * (1 + 0.6 * flare);
    const deep = look === LOOK_BLEED ? 0.55 : 0.3;
    this.glow(this.patches, x, y, r * 2.4, c.deep, deep * k);
    this.glow(this.patches, x, y, r * 1.4, c.main, 0.25 * k);
    g.circle(x, y, r).stroke({
      width: 2 + 1.5 * beat,
      color: c.main,
      alpha: (0.45 + 0.4 * beat) * fade,
    });
    if (look !== LOOK_LIGHTNING) return;
    // Crackle: a few jagged sparks from the middle out, redrawn every 80 ms.
    const frame = Math.floor(this.timeMs / 80);
    for (let j = 0; j < 3; j++) {
      const seed = frame * 7 + j;
      let px = x;
      let py = y;
      const a = hash01(id + seed, 13) * TAU;
      g.moveTo(px, py);
      for (let step = 1; step <= 4; step++) {
        const d = (r * step) / 4;
        const off = (hash01(id + seed * 5 + step, 17) - 0.5) * r * 0.3;
        px = x + Math.cos(a) * d - Math.sin(a) * off;
        py = y + Math.sin(a) * d + Math.cos(a) * off;
        g.lineTo(px, py);
      }
    }
    g.stroke({ width: 1.5, color: c.light, alpha: 0.7 * fade });
  }

  /**
   * A slow field (灼熱地帶): a ring at its edge, ticks turning round it, and embers (or frost) shed
   * along it. A fire field burns (slice pass 2, Gemini's 「光環像在沸騰」): a warm wash inside, two
   * plasma rims wavering against each other, dashed rings turning opposite ways inside and out,
   * and embers rising off the ring.
   */
  private field(
    x: number,
    y: number,
    r: number,
    fade: number,
    c: LookColors,
    look: number,
    dtMs: number,
  ): void {
    const wobble = 1 + 0.012 * Math.sin(this.timeMs * 0.004);
    const rad = r * wobble;
    if (look === LOOK_FIRE) {
      this.fireField(x, y, rad, fade, c, dtMs);
      return;
    }
    const { lines } = this.floor;
    hazeRing(lines, c.deep, x, y, rad, 34, 0.4 * fade);
    lightRing(lines, c.main, x, y, rad, 9, 0.6 * fade);
    // Laid again each second with a new id: the ticks turn with the clock alone.
    const turn = this.timeMs * 0.0004;
    dashRing(lines, c.light, x, y, rad - 8, 9, 0.45 * fade, FIELD_TICKS, 0.12, turn);
  }

  /** 灼熱地帶 on fire: a warm wash under its burning ring (fireRing). */
  private fireField(
    x: number,
    y: number,
    rad: number,
    fade: number,
    c: LookColors,
    dtMs: number,
  ): void {
    const breath = 0.85 + 0.15 * Math.sin(this.timeMs * 0.003);
    this.glow(this.patches, x, y, rad * 2.3, c.deep, 0.22 * fade * breath);
    this.fireRing(x, y, rad, 0, fade, c, dtMs);
  }

  /** A burning ring (src/render/auraRing.ts) and embers rising off its rim. */
  private fireRing(
    x: number,
    y: number,
    rad: number,
    phase: number,
    fade: number,
    c: LookColors,
    dtMs: number,
  ): void {
    drawAuraRing(this.floor.lines, x, y, rad, phase, fade, c, this.timeMs);
    const embers = FIRE_RING_EMBERS_PER_SEC * Math.max(1, rad / 200) * fade;
    if (this.chance(embers, dtMs)) {
      const a = this.random() * TAU;
      this.ember(x + Math.cos(a) * rad, y + Math.sin(a) * rad, 6, c);
    }
  }

  /**
   * A pulse's wave at `u` in [0, 1) of its run: a ring from the zone's middle to its edge, fading
   * as it goes; brighter when the pulse hit something.
   */
  private wave(
    g: Graphics,
    x: number,
    y: number,
    r: number,
    u: number,
    fade: number,
    flare: number,
    c: LookColors,
  ): void {
    const ease = 1 - (1 - u) * (1 - u);
    const rad = r * (0.2 + 0.8 * ease);
    const strength = (1 - u) * fade * (0.45 + 0.55 * Math.min(1, flare * 1.5));
    const width = r >= STORM_RADIUS ? 5 : 3;
    g.circle(x, y, rad).stroke({ width, color: c.light, alpha: 0.6 * strength });
  }

  /** A flame tongue rising from a random spot within `r` of (x, y), under the crowd. */
  private lick(x: number, y: number, r: number, c: LookColors): void {
    const p = this.flames.spawn(FX_FLAME, this.tex.flame, x, y, this.rand(360, 520));
    if (p === null) return;
    const a = this.random() * TAU;
    const d = Math.sqrt(this.random()) * r * 0.85;
    p.sprite.x += Math.cos(a) * d;
    p.sprite.y += Math.sin(a) * d;
    p.vy = -this.rand(30, 70);
    p.gravity = -60;
    const s = (Math.min(Math.max(r, 50), 80) * this.rand(0.7, 1)) / FLAME_HEIGHT;
    p.scale0 = s;
    p.scale1 = s * 0.3;
    p.color0 = mixColor(c.main, c.light, 0.5);
    p.color1 = c.deep;
    p.alpha0 = 0.75;
    p.fadeFrom = 0.35;
  }

  /** An ember rising from a random spot within `r` of (x, y), over the crowd. */
  private ember(x: number, y: number, r: number, c: LookColors): void {
    const p = this.fx.spawn(FX_SPARK, this.tex.streak, x, y, this.rand(500, 800));
    if (p === null) return;
    const a = this.random() * TAU;
    const d = Math.sqrt(this.random()) * r;
    p.sprite.x += Math.cos(a) * d;
    p.sprite.y += Math.sin(a) * d;
    p.vx = this.rand(-20, 20);
    p.vy = -this.rand(50, 110);
    p.drag = 0.6;
    p.orient = true;
    p.scale0 = 0.18;
    p.scale1 = 0.08;
    p.stretch = 0.002;
    p.color0 = c.light;
    p.color1 = c.main;
    p.fadeFrom = 0.4;
  }

  /** A bubble rising from a random spot within `r` of (x, y), over the crowd. */
  private bubble(x: number, y: number, r: number, c: LookColors): void {
    const p = this.fx.spawn(FX_BUBBLE, this.tex.bubble, x, y, this.rand(520, 820));
    if (p === null) return;
    const a = this.random() * TAU;
    const d = Math.sqrt(this.random()) * r * 0.8;
    p.sprite.x += Math.cos(a) * d;
    p.sprite.y += Math.sin(a) * d;
    p.vx = this.rand(-14, 14);
    p.vy = -this.rand(30, 70);
    p.drag = 0.8;
    const s = this.rand(12, 22) / BUBBLE_SIZE;
    p.scale0 = s * 0.6;
    p.scale1 = s * 1.2;
    p.color0 = c.light;
    p.color1 = c.main;
    p.alpha0 = 0.85;
    p.fadeFrom = 0.6;
  }

  /** A glow sprite of `diameter` arena units on `batch`. */
  private glow(
    batch: SpriteBatch,
    x: number,
    y: number,
    diameter: number,
    color: number,
    alpha: number,
  ): void {
    const s = diameter / GLOW_SIZE;
    batch.add(this.tex.glow, 0.5, x, y, 0, s, s, packColor(color, Math.min(1, alpha)));
  }

  private flareOf(id: number): number {
    for (let i = 0; i < MAX_FLARES; i++) {
      if (this.flareIds[i] === id) return (this.flareMs[i] as number) / FLARE_MS;
    }
    return 0;
  }

  /** Whether an event at `perSec` a second happens in a frame of `dtMs`. */
  private chance(perSec: number, dtMs: number): boolean {
    return this.random() < (perSec * dtMs) / 1000;
  }

  private rand(min: number, max: number): number {
    return min + this.random() * (max - min);
  }
}
