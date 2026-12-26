/**
 * The shot pool's straight shots on every character run (V2; Hoshi 2026-11-30: 「彈幕…也都沒
 * 特效」), drawn between their last two ticks' positions as additive particles on the effect
 * sprite sheet, each on a streak of light in the renderer's trails (src/render/lightShapes.ts),
 * rebuilt each frame:
 *
 * - A fan's cones (霜晶's signature, gd §1.3: ShotPoolState.round from 1): each a cluster of ice
 *   shards in a halo with a frost trail, pointing where they fly, so a volley reads as a bundle of
 *   crystals (2026-12-12, the slice image's 「一整束冰晶」), and frost glints sparkling behind it
 *   (2026-12-17); the one cone of 冰柱's round (its 400% cone) or 稜鏡's (its piercing one), which
 *   the sim marks in ShotPoolState.form, is drawn twice as big, with two more shards round it.
 * - The barrage rider's small shots (彈幕, gd §4.11: its source outer.barrage), its ring's and its
 *   split children: amber bullets, a white-hot core in a halo, with a streak behind.
 * - Every other straight shot (a projectiles effect's): a small bolt in its look
 *   (src/render/effectLooks.ts: its element's, else its source's).
 *
 * A straight shot moves (vx, vy) a tick (src/sim/systems/shots.ts), so it is drawn at its
 * position less (1 − alpha) of a tick's move, and its trail is never longer than the way it has
 * flown since its launch tick (ShotPoolState.launched). The way the newest round flies
 * (newRoundAngle), for 霜晶's attack pose since the fan raises no event, is read the first frame
 * a round's cones are seen (fireRound spawns a round's cones together). Reads the simulation
 * state and never writes it.
 */

import type { ParticleContainer, Texture } from 'pixi.js';
import type { ShotPoolState } from '../sim';
import { LOOK_BARRAGE, LOOK_COLORS, LOOK_ICE, shotLook } from './effectLooks';
import type { LookColors, SourceLooks } from './effectLooks';
import { packColor } from './fx';
import type { LightLines } from './lightLines';
import { streak } from './lightShapes';
import { mixColor } from './palette';
import { shotSourceAt, shotTagsAt } from './simViews';
import { SpriteBatch } from './spriteBatch';

/** ShotPoolState.motion of a straight shot (MOTION_STRAIGHT, src/sim/systems/shots.ts). */
export const STRAIGHT = 0;
/** ShotPoolState.form of 冰柱's or 稜鏡's one cone (FAN_FORM_SINGLE, src/sim/emitters/fan.ts). */
export const SINGLE_CONE_FORM = 1;
/** Shots the pool holds at most (PROJECTILE_CAP, src/sim/caps.ts), and sprites a shot draws. */
const SHOT_SLOTS = 512;
/** The most a shot draws: 冰柱's or 稜鏡's one cone, 7 sprites and its tail's 4 glints. */
const SPRITES_PER_SHOT = 11;

/** Texture sizes in pixels (src/render/fxTextures.ts). */
const GLOW_SIZE = 64;
const STAR_SIZE = 64;
const SHARD_WIDTH = 16;
const SHARD_HEIGHT = 28;

/** A cone: its shard's length and width, its streak of light's and the haze's, its white core. */
const CONE_LENGTH = 34;
const CONE_WIDTH = 13;
const CONE_TRAIL = 150;
const CONE_TRAIL_WIDTH = 30;
const CONE_HAZE_WIDTH = 86;
const CONE_HAZE_HEAT = 0.42;
const CONE_CORE = 12;
/** 冰柱's or 稜鏡's one cone is this much bigger, in a halo of CONE_HALO. */
export const BIG_CONE_SCALE = 2;
const CONE_HALO = 46;
/** Every other cone's halo, fainter. */
const CONE_SMALL_HALO = 30;
const CONE_SMALL_HALO_ALPHA = 0.4;
/**
 * The smaller shards round a cone's own, in its frame (along the flight, then across it, in
 * units of a cone; turned outward by `turn` radians), with their share of the cone's size and
 * their alpha. A cone has the first two, 冰柱's or 稜鏡's one cone all four.
 */
export const CONE_FLANKS = [
  { back: 10, side: 6.5, turn: 0.22, size: 0.72, alpha: 0.85 },
  { back: 10, side: -6.5, turn: -0.22, size: 0.72, alpha: 0.85 },
  { back: 22, side: 11.5, turn: 0.34, size: 0.52, alpha: 0.7 },
  { back: 22, side: -11.5, turn: -0.34, size: 0.52, alpha: 0.7 },
] as const;
const SMALL_CONE_FLANKS = 2;

/**
 * A cone's frost tail (2026-12-17, 熔核's bomb tail carried over): four-point glints back along its
 * flight, at these shares of TAIL_REACH (sizes are shares of the cone's halo), each smaller and
 * dimmer, fading from white-blue to the ice blue, every other one turned an eighth so they
 * sparkle. Never past where it was launched.
 */
const CONE_TAIL = [
  { back: 0.25, size: 0.8, alpha: 0.85 },
  { back: 0.5, size: 0.62, alpha: 0.62 },
  { back: 0.75, size: 0.46, alpha: 0.42 },
  { back: 1, size: 0.32, alpha: 0.25 },
] as const;
/** The tail's reach, in arena units (twice that for the one big cone). */
const TAIL_REACH = 96;

/** A barrage bullet: its streak of light, its halo and its core. */
const BULLET_TRAIL = 62;
const BULLET_TRAIL_WIDTH = 15;
const BULLET_HALO = 20;
const BULLET_CORE = 9;

/** Any other small shot. */
const BOLT_TRAIL = 52;
const BOLT_TRAIL_WIDTH = 13;
const BOLT_HALO = 16;
const BOLT_CORE = 7;

/** Fan rounds the layer remembers seeing: a power of 2, far above the rounds in flight. */
const ROUND_SLOTS = 256;
const ROUND_MASK = ROUND_SLOTS - 1;

/** The effect sheet's frames the layer draws with (FxTextures, src/render/fxTextures.ts). */
export interface StraightShotTextures {
  readonly glow: Texture;
  readonly shard: Texture;
  readonly star: Texture;
}

export class StraightShotLayer {
  private readonly batch: SpriteBatch;
  /** Each remembered round's serial. */
  private readonly seenRound = new Int32Array(ROUND_SLOTS);
  private freshAngle = Number.NaN;

  constructor(
    private readonly tex: StraightShotTextures,
    /** Takes the streaks of light, in the frame it has open at update. */
    private readonly trails: LightLines,
    private readonly looks: SourceLooks,
  ) {
    this.batch = new SpriteBatch('straight-shots', tex.glow, 'add', SHOT_SLOTS * SPRITES_PER_SHOT);
  }

  get view(): ParticleContainer {
    return this.batch.view;
  }

  /** Forgets every shot, as at the start of a run. */
  reset(): void {
    this.seenRound.fill(0);
    this.freshAngle = Number.NaN;
    this.batch.clear();
  }

  /**
   * The way the newest fan round the last update saw first flies (radians; 0 = +x, y down): the
   * sum of its cones' velocities, so the middle of its fan. NaN when that update saw none.
   */
  get newRoundAngle(): number {
    return this.freshAngle;
  }

  /** Whether an update has seen fan round `round` (serial 1 and up). */
  seen(round: number): boolean {
    return this.seenRound[round & ROUND_MASK] === round;
  }

  /**
   * Draws the straight shots of the first `count` slots of `shots` at `alpha` between the sim's
   * last two ticks (`tick` the newer); `sources` names their sources (SimState.sources).
   */
  update(
    shots: Readonly<ShotPoolState>,
    count: number,
    tick: number,
    alpha: number,
    sources: readonly string[],
  ): void {
    this.noteRounds(shots, count);
    const batch = this.batch;
    batch.begin();
    for (let s = 0; s < count; s++) {
      if (shots.motion[s] !== STRAIGHT) continue;
      const vx = shots.vx[s] as number;
      const vy = shots.vy[s] as number;
      // A shot launched on the newest tick is drawn where it starts; any other a tick's move
      // back by 1 − alpha, having flown that much less than the ticks since its launch.
      const launched = shots.launched[s] as number;
      const fresh = launched >= tick;
      const back = fresh ? 0 : alpha - 1;
      const flown = fresh ? 0 : tick - launched + back;
      const x = (shots.x[s] as number) + vx * back;
      const y = (shots.y[s] as number) + vy * back;
      const speed = Math.sqrt(vx * vx + vy * vy);
      const angle = Math.atan2(vy, vx);
      const way = speed * flown;
      if ((shots.round[s] as number) > 0) {
        this.cone(x, y, angle, way, shots.form[s] === SINGLE_CONE_FORM);
        continue;
      }
      const look = shotLook(shotTagsAt(shots, s), this.looks.of(sources, shotSourceAt(shots, s)));
      if (look === LOOK_BARRAGE) {
        this.small(
          x,
          y,
          angle,
          way,
          LOOK_COLORS[look] as LookColors,
          BULLET_TRAIL,
          BULLET_TRAIL_WIDTH,
          BULLET_HALO,
          BULLET_CORE,
        );
      } else {
        this.small(
          x,
          y,
          angle,
          way,
          LOOK_COLORS[look] as LookColors,
          BOLT_TRAIL,
          BOLT_TRAIL_WIDTH,
          BOLT_HALO,
          BOLT_CORE,
        );
      }
    }
    batch.end();
  }

  /**
   * Remembers each fan round first seen this frame (a round's cones lie together), and notes the
   * way the newest of them flies.
   */
  private noteRounds(shots: Readonly<ShotPoolState>, count: number): void {
    this.freshAngle = Number.NaN;
    let newest = 0;
    let s = 0;
    while (s < count) {
      const round = shots.round[s] as number;
      let end = s + 1;
      while (end < count && shots.round[end] === round) end++;
      if (round > 0) {
        const at = round & ROUND_MASK;
        if (this.seenRound[at] !== round) {
          this.seenRound[at] = round;
          let cones = 0;
          let sx = 0;
          let sy = 0;
          for (let i = s; i < end; i++) {
            if (shots.motion[i] !== STRAIGHT) continue;
            cones++;
            sx += shots.vx[i] as number;
            sy += shots.vy[i] as number;
          }
          if (cones > 0 && round > newest) {
            newest = round;
            this.freshAngle = Math.atan2(sy, sx);
          }
        }
      }
      s = end;
    }
  }

  /** An ice cone at (x, y) flying at `angle`, `way` units from where it was launched. */
  private cone(x: number, y: number, angle: number, way: number, big: boolean): void {
    const c = LOOK_COLORS[LOOK_ICE] as LookColors;
    const k = big ? BIG_CONE_SCALE : 1;
    const batch = this.batch;
    const trail = Math.min(CONE_TRAIL * k, way);
    if (trail > 1) {
      const { trails } = this;
      streak(trails, c.main, x, y, angle, trail, CONE_HAZE_WIDTH * k, CONE_HAZE_HEAT, true);
      streak(trails, c.main, x, y, angle, trail, CONE_TRAIL_WIDTH * k, 1);
    }
    const haloSize = big ? CONE_HALO : CONE_SMALL_HALO;
    const halo = haloSize / GLOW_SIZE;
    batch.add(
      this.tex.glow,
      0.5,
      x,
      y,
      0,
      halo,
      halo,
      packColor(c.main, big ? 0.6 : CONE_SMALL_HALO_ALPHA),
    );
    // The smaller shards behind it, either side, turned a little outward.
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const flanks = big ? CONE_FLANKS.length : SMALL_CONE_FLANKS;
    for (let f = 0; f < flanks; f++) {
      const flank = CONE_FLANKS[f] as (typeof CONE_FLANKS)[number];
      const back = flank.back * k;
      const side = flank.side * k;
      batch.add(
        this.tex.shard,
        0.5,
        x - cos * back - sin * side,
        y - sin * back + cos * side,
        angle + flank.turn + Math.PI / 2,
        (CONE_WIDTH * k * flank.size) / SHARD_WIDTH,
        (CONE_LENGTH * k * flank.size) / SHARD_HEIGHT,
        packColor(c.main, flank.alpha),
      );
    }
    // The shard's long axis is its texture's y: turned a quarter past the flight.
    batch.add(
      this.tex.shard,
      0.5,
      x,
      y,
      angle + Math.PI / 2,
      (CONE_WIDTH * k) / SHARD_WIDTH,
      (CONE_LENGTH * k) / SHARD_HEIGHT,
      packColor(c.main, 1),
    );
    const core = (CONE_CORE * k) / GLOW_SIZE;
    batch.add(this.tex.glow, 0.5, x, y, 0, core, core, packColor(0xffffff, 0.9));
    // The frost tail last: the batch adds light, so the order it is drawn in does not show.
    const tailLength = Math.min(TAIL_REACH * k, way);
    for (let i = 0; i < CONE_TAIL.length; i++) {
      const glint = CONE_TAIL[i] as (typeof CONE_TAIL)[number];
      const back = tailLength * glint.back;
      if (back < 2) break;
      const size = (haloSize * glint.size) / STAR_SIZE;
      batch.add(
        this.tex.star,
        0.5,
        x - cos * back,
        y - sin * back,
        angle + (i % 2) * (Math.PI / 4),
        size,
        size,
        packColor(mixColor(c.light, c.main, glint.back), glint.alpha),
      );
    }
  }

  /** A small shot in colours `c`: a streak of light behind, a halo and a core. */
  private small(
    x: number,
    y: number,
    angle: number,
    way: number,
    c: LookColors,
    trailLength: number,
    trailWidth: number,
    haloSize: number,
    coreSize: number,
  ): void {
    const batch = this.batch;
    const trail = Math.min(trailLength, way);
    if (trail > 1) streak(this.trails, c.main, x, y, angle, trail, trailWidth, 1);
    const halo = haloSize / GLOW_SIZE;
    batch.add(this.tex.glow, 0.5, x, y, 0, halo, halo, packColor(c.main, 0.6));
    const core = coreSize / GLOW_SIZE;
    batch.add(this.tex.glow, 0.5, x, y, 0, core, core, packColor(c.light, 1));
  }
}
