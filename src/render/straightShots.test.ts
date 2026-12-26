import { Texture } from 'pixi.js';
import type { Particle } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { TAG } from '../data/tags';
import type { PayloadView, ShotPoolState } from '../sim';
import { PROJECTILE_CAP } from '../sim/caps';
import { FAN_FORM_SINGLE } from '../sim/emitters/fan';
import { MOTION_HOMING, MOTION_LOB, MOTION_STRAIGHT } from '../sim/systems/shots';
import {
  LOOK_BARRAGE,
  LOOK_COLORS,
  LOOK_ICE,
  LOOK_PLAIN,
  LOOK_POISON,
  SourceLooks,
} from './effectLooks';
import type { LookColors } from './effectLooks';
import { LightLines } from './lightLines';
import { LightRamps } from './lightRamp';
import {
  BIG_CONE_SCALE,
  CONE_FLANKS,
  SINGLE_CONE_FORM,
  STRAIGHT,
  StraightShotLayer,
} from './straightShots';
import { drawnLines, widest } from './testing';
import type { DrawnLine, DrawnPoint } from './testing';

const glow = new Texture();
const shard = new Texture();
const star = new Texture();

interface Shot {
  readonly x?: number;
  readonly y?: number;
  readonly vx?: number;
  readonly vy?: number;
  readonly motion?: number;
  readonly round?: number;
  readonly form?: number;
  readonly launched?: number;
  readonly tags?: number;
  readonly source?: number;
  /** A shot that has ended this tick, its payload let go until the pool compacts. */
  readonly ended?: boolean;
}

/** A shot pool holding `shots` in its first slots, in order; straight unless they say otherwise. */
function pool(shots: readonly Shot[]): ShotPoolState {
  const n = Math.max(1, shots.length);
  const payload: (PayloadView | null)[] = [];
  const state: ShotPoolState = {
    id: new Int32Array(n),
    motion: new Uint8Array(n),
    x: new Float64Array(n),
    y: new Float64Array(n),
    vx: new Float64Array(n),
    vy: new Float64Array(n),
    until: new Int32Array(n),
    form: new Uint8Array(n),
    launched: new Int32Array(n),
    round: new Int32Array(n).fill(-1),
    payload,
  };
  shots.forEach((shot, s) => {
    state.id[s] = s + 1;
    state.motion[s] = shot.motion ?? MOTION_STRAIGHT;
    state.x[s] = shot.x ?? 500;
    state.y[s] = shot.y ?? 400;
    state.vx[s] = shot.vx ?? 20;
    state.vy[s] = shot.vy ?? 0;
    state.launched[s] = shot.launched ?? 0;
    state.round[s] = shot.round ?? -1;
    state.form[s] = shot.form ?? 0;
    payload[s] =
      shot.ended === true
        ? null
        : { tags: shot.tags ?? TAG.hit | TAG.projectile, source: shot.source ?? 0 };
  });
  return state;
}

/** The run's sources: the center, the barrage outer, the fire outer and the poison outer. */
const SOURCES = ['center', 'outer.barrage', 'outer.fire', 'outer.poison'];
const BARRAGE = 1;
const FIRE = 2;
const POISON = 3;
/** Tags of a cone's hits, and a barrage bullet's. */
const CONE = TAG.hit | TAG.projectile | TAG.cold;
const BULLET = TAG.hit | TAG.projectile;

const ramps = new LightRamps();

function setup() {
  const trails = new LightLines(ramps, 'test');
  const layer = new StraightShotLayer(
    { glow, shard, star },
    trails,
    new SourceLooks('frostCrystal'),
  );
  /** Draws `shots` after tick `tick` at `alpha`; returns the sprites drawn. */
  const draw = (shots: readonly Shot[], tick = 100, alpha = 1): readonly Particle[] => {
    trails.begin();
    layer.update(pool(shots), shots.length, tick, alpha, SOURCES);
    trails.end();
    return layer.view.particleChildren as Particle[];
  };
  /** The streaks of light of the last draw. */
  const streaks = (): DrawnLine[] => drawnLines(trails.view);
  return { layer, draw, streaks };
}

/** A streak's head, and how far back its light goes. */
const headOf = (streak: DrawnLine | undefined): DrawnPoint => streak?.points[1] as DrawnPoint;
function lengthOf(streak: DrawnLine | undefined): number {
  const [head, end] = [headOf(streak), streak?.points.at(-2) as DrawnPoint];
  return Math.hypot(head.x - end.x, head.y - end.y);
}

/** The colour (0xRRGGBB) of a sprite's packColor tint (BGR, alpha on top). */
const rgbOf = (packed: number): number =>
  ((packed & 0xff) << 16) | (packed & 0xff00) | ((packed >> 16) & 0xff);
const tintsOf = (sprites: readonly Particle[]): number[] => sprites.map((p) => rgbOf(p.color));
const colorsOf = (look: number): LookColors => LOOK_COLORS[look] as LookColors;

describe('StraightShotLayer (V2: cones, barrage bullets and bolts in flight)', () => {
  it('reads the sim’s straight shots and fits a full pool', () => {
    expect([STRAIGHT, SINGLE_CONE_FORM]).toEqual([MOTION_STRAIGHT, FAN_FORM_SINGLE]);
    const { draw } = setup();
    const full: Shot[] = Array.from({ length: PROJECTILE_CAP }, (_, s) => ({
      round: 1,
      x: s,
      tags: CONE,
    }));
    // One round of 512 cones: a halo, two smaller shards, the shard, a core and the tail's four
    // glints each.
    expect(draw(full)).toHaveLength(PROJECTILE_CAP * 9);
  });

  it('draws only the straight shots: the homing and lobbed ones are other layers’', () => {
    const { draw } = setup();
    expect(draw([{ motion: MOTION_HOMING }, { motion: MOTION_LOB }])).toHaveLength(0);
    expect(draw([{ motion: MOTION_HOMING }, {}, { motion: MOTION_LOB }])).toHaveLength(2);
  });

  it('draws a fan’s cone as a cluster of ice shards pointing where it flies, with a frost trail, a halo and a white core', () => {
    const { draw, streaks } = setup();
    const ice = colorsOf(LOOK_ICE);
    const round = [-1, 0, 1].map((k) => ({ round: 4, vx: 20, vy: k * 4, tags: CONE }));
    const sprites = draw(round);
    // Five sprites a cone, then its frost tail's four glints.
    expect(sprites).toHaveLength(27);
    const [halo, left, right, body, core] = sprites as Particle[];
    expect([halo, left, right, body, core].map((p) => p?.texture)).toEqual([
      glow,
      shard,
      shard,
      shard,
      glow,
    ]);
    expect(tintsOf([halo, left, right, body, core] as Particle[])).toEqual([
      ice.main,
      ice.main,
      ice.main,
      ice.main,
      0xffffff,
    ]);
    // The shard's long axis is its texture's y: a quarter turn past the flight, here up −y.
    const flight = Math.atan2(-4, 20);
    expect(body?.rotation).toBeCloseTo(flight + Math.PI / 2, 12);
    // Two streaks of light run back from it along the flight: a wide haze, then its core over it.
    expect(streaks()).toHaveLength(6);
    const [haze, trail] = streaks() as [DrawnLine, DrawnLine];
    for (const line of [haze, trail]) {
      const [head, end] = [headOf(line), line.points.at(-2) as DrawnPoint];
      expect([head.x, head.y]).toEqual([500, 400]);
      expect(Math.atan2(head.y - end.y, head.x - end.x)).toBeCloseTo(flight, 4);
    }
    expect([haze.haze, trail.haze]).toEqual([true, false]);
    expect(widest(haze)).toBeGreaterThan(widest(trail) * 2);
    // The smaller shards sit behind it, one either side, turned a little outward, and smaller.
    for (const [flank, at] of [
      [left, CONE_FLANKS[0]],
      [right, CONE_FLANKS[1]],
    ] as const) {
      const ahead =
        ((flank?.x ?? 0) - 500) * Math.cos(flight) + ((flank?.y ?? 0) - 400) * Math.sin(flight);
      const across =
        -((flank?.x ?? 0) - 500) * Math.sin(flight) + ((flank?.y ?? 0) - 400) * Math.cos(flight);
      expect(ahead).toBeCloseTo(-at.back, 9);
      expect(across).toBeCloseTo(at.side, 9);
      expect(flank?.rotation).toBeCloseTo(flight + at.turn + Math.PI / 2, 12);
      expect(flank?.scaleY).toBeCloseTo((body?.scaleY ?? 0) * at.size, 12);
    }
    // Its frost tail: star glints back along the flight, each further back, smaller and dimmer.
    const tail = sprites.slice(5, 9) as Particle[];
    expect(tail.map((p) => p.texture)).toEqual([star, star, star, star]);
    const behind = tail.map((p) => (p.x - 500) * Math.cos(flight) + (p.y - 400) * Math.sin(flight));
    expect(behind[0]).toBeLessThan(0);
    for (let i = 1; i < tail.length; i++) {
      expect(behind[i]).toBeLessThan(behind[i - 1] as number);
      expect(tail[i]?.scaleX).toBeLessThan(tail[i - 1]?.scaleX ?? 0);
    }
  });

  it('draws 冰柱’s or 稜鏡’s one cone, which the sim marks, bigger and in a halo', () => {
    const { draw, streaks } = setup();
    const fan = draw([
      { round: 7, tags: CONE },
      { round: 7, tags: CONE },
    ]);
    const fanShard = fan[3] as Particle;
    const fanLength = fanShard.scaleY;
    const fanHalo = (fan[0] as Particle).scaleX;
    const fanTrails = streaks().slice(0, 2);
    const icicle = draw([{ round: 8, tags: CONE, form: SINGLE_CONE_FORM }]);
    // A halo, four smaller shards, the shard, its core and the tail's four glints.
    expect(icicle).toHaveLength(11);
    expect(icicle.map((p) => p.texture)).toEqual([
      glow,
      shard,
      shard,
      shard,
      shard,
      shard,
      glow,
      star,
      star,
      star,
      star,
    ]);
    expect((icicle[5] as Particle).scaleY).toBeCloseTo(fanLength * BIG_CONE_SCALE, 12);
    expect((icicle[0] as Particle).scaleX).toBeGreaterThan(fanHalo);
    // Its haze and its core are bigger alike.
    expect(streaks()).toHaveLength(2);
    streaks().forEach((trail, i) => {
      const fanTrail = fanTrails[i] as DrawnLine;
      expect(widest(trail)).toBeCloseTo(widest(fanTrail) * BIG_CONE_SCALE, 2);
      expect(lengthOf(trail)).toBeCloseTo(lengthOf(fanTrail) * BIG_CONE_SCALE, 2);
    });
  });

  it('draws a fan’s last cone at its size, its round’s others ended before a frame saw them', () => {
    // At 2× or 4× speed a frame shows several ticks: a round's cones can hit and end within them.
    const { draw } = setup();
    const last = draw([{ round: 3, tags: CONE }]);
    expect(last.map((p) => p.texture)).toEqual([
      ...[glow, shard, shard, shard, glow],
      ...[star, star, star, star],
    ]);
  });

  it('draws the barrage’s small shots in its amber, whatever they carry', () => {
    const { draw } = setup();
    const amber = colorsOf(LOOK_BARRAGE);
    for (const tags of [BULLET, CONE]) {
      const sprites = draw([{ source: BARRAGE, tags }]);
      expect(sprites.map((p) => p.texture)).toEqual([glow, glow]);
      expect(tintsOf(sprites)).toEqual([amber.main, amber.light]);
    }
  });

  it('draws any other straight shot as a bolt in its element’s look, else its source’s', () => {
    const { draw } = setup();
    // 冰晶哨's cones (a projectiles effect: round −1) carry cold.
    expect(tintsOf(draw([{ source: FIRE, tags: CONE }]))).toEqual([
      colorsOf(LOOK_ICE).main,
      colorsOf(LOOK_ICE).light,
    ]);
    expect(tintsOf(draw([{ source: POISON, tags: BULLET }]))).toEqual([
      colorsOf(LOOK_POISON).main,
      colorsOf(LOOK_POISON).light,
    ]);
    // A shot that ended this tick, its payload let go: plain.
    expect(tintsOf(draw([{ ended: true }]))).toEqual([
      colorsOf(LOOK_PLAIN).main,
      colorsOf(LOOK_PLAIN).light,
    ]);
  });

  it('draws a shot back by the rest of its tick’s move, its trail no longer than its way so far', () => {
    const { draw, streaks } = setup();
    // Launched on tick 100 and drawn after it: where it starts, no trail yet.
    const fresh = draw([{ x: 500, launched: 100, source: BARRAGE }], 100, 0.25);
    expect(fresh.map((p) => p.x)).toEqual([500, 500]);
    expect(streaks()).toEqual([]);
    // A tick on (it moved 20 to 520): at alpha 0.25 it is 15 back, 5 along its way.
    const young = draw([{ x: 520, launched: 100, source: BARRAGE }], 101, 0.25);
    expect(young.map((p) => p.x)).toEqual([505, 505]);
    expect(headOf(streaks()[0]).x).toBe(505);
    expect(lengthOf(streaks()[0])).toBeCloseTo(5, 3);
    // Long in flight: its full trail.
    draw([{ x: 900, launched: 60, source: BARRAGE }], 101, 0.25);
    expect(lengthOf(streaks()[0])).toBeCloseTo(62, 3);
  });

  it('tells which way the newest round flies, once, for 霜晶’s attack pose', () => {
    const { layer, draw } = setup();
    expect(Number.isNaN(layer.newRoundAngle)).toBe(true);
    const fan = [-1, 0, 1].map((k) => ({ round: 11, vx: 0, vy: 20, x: 500 + k * 4 }));
    /** A round of 3 cones fanned 0.2 apart about `angle`. */
    const round = (serial: number, angle: number): Shot[] =>
      [-1, 0, 1].map((k) => ({
        round: serial,
        vx: 20 * Math.cos(angle + k * 0.2),
        vy: 20 * Math.sin(angle + k * 0.2),
      }));
    draw(fan);
    expect(layer.newRoundAngle).toBeCloseTo(Math.PI / 2, 12);
    // Seen before: none new.
    draw(fan);
    expect(Number.isNaN(layer.newRoundAngle)).toBe(true);
    // Two new rounds in one frame, the newer first in the pool: the newer's, its fan's middle.
    draw([...fan, ...round(13, Math.PI), ...round(12, -Math.PI / 2)]);
    expect(Math.abs(layer.newRoundAngle)).toBeCloseTo(Math.PI, 12);
    // A barrage bullet or a bolt is no round.
    draw([{ source: BARRAGE }, { source: FIRE }]);
    expect(Number.isNaN(layer.newRoundAngle)).toBe(true);
  });

  it('forgets its rounds and sprites on reset', () => {
    const { layer, draw } = setup();
    draw([{ round: 5 }]);
    expect([layer.seen(5), layer.seen(6)]).toEqual([true, false]);
    layer.reset();
    expect([layer.seen(5), layer.view.particleChildren.length]).toEqual([false, 0]);
    expect(Number.isNaN(layer.newRoundAngle)).toBe(true);
  });
});
