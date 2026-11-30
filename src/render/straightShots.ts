/**
 * The shot pool's straight shots on every character run (V2; Hoshi 2026-11-30: 「彈幕…也都沒
 * 特效」), drawn between their last two ticks' positions as additive particles on the effect
 * sprite sheet, rebuilt each frame:
 *
 * - A fan's cones (霜晶's signature, gd §1.3: ShotPoolState.round from 1): ice shards with a
 *   frost trail, pointing where they fly; a round of one cone (冰柱's 400% cone, 稜鏡's piercing
 *   one) is drawn twice as big, with a halo.
 * - The barrage rider's small shots (彈幕, gd §4.11: its source outer.barrage), its ring's and its
 *   split children: amber bullets, a white-hot core in a halo, with a streak behind.
 * - Every other straight shot (a projectiles effect's): a small bolt in its look
 *   (src/render/effectLooks.ts: its element's, else its source's).
 *
 * A straight shot moves (vx, vy) a tick (src/sim/systems/shots.ts), so it is drawn at its
 * position less (1 − alpha) of a tick's move, and its trail is never longer than the way it has
 * flown since its launch tick (ShotPoolState.launched). The round sizes are read the first frame
 * a round's cones are seen, all of them in flight (fireRound spawns a round's cones together); so
 * is the way the newest round flies (newRoundAngle), for 霜晶's attack pose, since the fan raises
 * no event. Reads the simulation state and never writes it.
 */

import type { ParticleContainer, Texture } from 'pixi.js';
import type { ShotPoolState } from '../sim';
import { LOOK_BARRAGE, LOOK_COLORS, LOOK_ICE, shotLook } from './effectLooks';
import type { LookColors, SourceLooks } from './effectLooks';
import { packColor } from './fx';
import { shotSourceAt, shotTagsAt } from './simViews';
import { SpriteBatch } from './spriteBatch';

/** ShotPoolState.motion of a straight shot (MOTION_STRAIGHT, src/sim/systems/shots.ts). */
export const STRAIGHT = 0;
/** Shots the pool holds at most (PROJECTILE_CAP, src/sim/caps.ts), and sprites a shot draws. */
const SHOT_SLOTS = 512;
const SPRITES_PER_SHOT = 4;

/** Texture sizes in pixels (src/render/fxTextures.ts). */
const GLOW_SIZE = 64;
const STREAK_LENGTH = 64;
const STREAK_HEIGHT = 16;
const SHARD_WIDTH = 16;
const SHARD_HEIGHT = 28;

/** A cone: its shard's length and width, its trail's, and its white core. */
const CONE_LENGTH = 30;
const CONE_WIDTH = 12;
const CONE_TRAIL = 60;
const CONE_TRAIL_WIDTH = 10;
const CONE_CORE = 12;
/** A round of one cone (冰柱, 稜鏡) is this much bigger, in a halo of CONE_HALO. */
export const BIG_CONE_SCALE = 2;
const CONE_HALO = 46;

/** A barrage bullet: its trail, its halo and its core. */
const BULLET_TRAIL = 34;
const BULLET_TRAIL_WIDTH = 7;
const BULLET_HALO = 20;
const BULLET_CORE = 9;

/** Any other small shot. */
const BOLT_TRAIL = 28;
const BOLT_TRAIL_WIDTH = 6;
const BOLT_HALO = 16;
const BOLT_CORE = 7;

/** Fan rounds the layer remembers the size of: a power of 2, far above the rounds in flight. */
const ROUND_SLOTS = 256;
const ROUND_MASK = ROUND_SLOTS - 1;

/** The effect sheet's frames the layer draws with (FxTextures, src/render/fxTextures.ts). */
export interface StraightShotTextures {
  readonly glow: Texture;
  readonly streak: Texture;
  readonly shard: Texture;
}

export class StraightShotLayer {
  private readonly batch: SpriteBatch;
  /** Each remembered round's serial, and its cones when it was first seen. */
  private readonly roundSerial = new Int32Array(ROUND_SLOTS);
  private readonly roundSize = new Int32Array(ROUND_SLOTS);
  private freshAngle = Number.NaN;

  constructor(
    private readonly tex: StraightShotTextures,
    private readonly looks: SourceLooks,
  ) {
    this.batch = new SpriteBatch('straight-shots', tex.glow, 'add', SHOT_SLOTS * SPRITES_PER_SHOT);
  }

  get view(): ParticleContainer {
    return this.batch.view;
  }

  /** Forgets every shot, as at the start of a run. */
  reset(): void {
    this.roundSerial.fill(0);
    this.roundSize.fill(0);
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

  /** Cones of fan round `round` when it was first seen; 0 for a round never seen. */
  roundCones(round: number): number {
    const at = round & ROUND_MASK;
    return this.roundSerial[at] === round ? (this.roundSize[at] as number) : 0;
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
    this.countRounds(shots, count);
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
      const round = shots.round[s] as number;
      if (round > 0) {
        this.cone(x, y, angle, way, this.roundCones(round) === 1);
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
   * Counts the cones of each fan round first seen this frame (a round's cones lie together), and
   * notes the way the newest of them flies.
   */
  private countRounds(shots: Readonly<ShotPoolState>, count: number): void {
    this.freshAngle = Number.NaN;
    let newest = 0;
    let s = 0;
    while (s < count) {
      const round = shots.round[s] as number;
      let end = s + 1;
      while (end < count && shots.round[end] === round) end++;
      if (round > 0) {
        const at = round & ROUND_MASK;
        if (this.roundSerial[at] !== round) {
          this.roundSerial[at] = round;
          let cones = 0;
          let sx = 0;
          let sy = 0;
          for (let i = s; i < end; i++) {
            if (shots.motion[i] !== STRAIGHT) continue;
            cones++;
            sx += shots.vx[i] as number;
            sy += shots.vy[i] as number;
          }
          this.roundSize[at] = cones;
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
      batch.add(
        this.tex.streak,
        1,
        x,
        y,
        angle,
        trail / STREAK_LENGTH,
        (CONE_TRAIL_WIDTH * k) / STREAK_HEIGHT,
        packColor(c.main, 0.55),
      );
    }
    if (big) {
      const halo = CONE_HALO / GLOW_SIZE;
      batch.add(this.tex.glow, 0.5, x, y, 0, halo, halo, packColor(c.main, 0.6));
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
  }

  /** A small shot in colours `c`: a streak behind, a halo and a core. */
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
    if (trail > 1) {
      batch.add(
        this.tex.streak,
        1,
        x,
        y,
        angle,
        trail / STREAK_LENGTH,
        trailWidth / STREAK_HEIGHT,
        packColor(c.main, 0.7),
      );
    }
    const halo = haloSize / GLOW_SIZE;
    batch.add(this.tex.glow, 0.5, x, y, 0, halo, halo, packColor(c.main, 0.6));
    const core = coreSize / GLOW_SIZE;
    batch.add(this.tex.glow, 0.5, x, y, 0, core, core, packColor(c.light, 1));
  }
}
