import { Texture } from 'pixi.js';
import { describe, expect, it } from 'vitest';
import { TAG } from '../data/tags';
import type { PayloadView, ShotPoolState } from '../sim';
import { PROJECTILE_CAP } from '../sim/caps';
import { MOTION_HOMING, MOTION_LOB, MOTION_STRAIGHT } from '../sim/systems/shots';
import { LOOK_COLORS, LOOK_FIRE, LOOK_ICE, SourceLooks } from './effectLooks';
import type { LookColors } from './effectLooks';
import { LightLines } from './lightLines';
import { LightRamps } from './lightRamp';
import { CONSTRUCT_COLORS } from './palette';
import { HOMING, PoolShotLayer, SHOT_SLOTS, SHOT_TRAIL_TICKS, ShotTrails } from './poolShots';
import { frameOf } from './testing';
import type { DrawnLine } from './testing';

interface Shot {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly motion?: number;
  /** Its payload's tags and source (V2); no payload without tags. */
  readonly tags?: number;
  readonly source?: number;
}

/** A shot pool holding `shots` in its first slots, in order; homing unless they say otherwise. */
function pool(shots: readonly Shot[]): ShotPoolState {
  const n = Math.max(1, shots.length);
  const payload = new Array<PayloadView | null>(n).fill(null);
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
    state.id[s] = shot.id;
    state.motion[s] = shot.motion ?? MOTION_HOMING;
    state.x[s] = shot.x;
    state.y[s] = shot.y;
    if (shot.tags !== undefined) payload[s] = { tags: shot.tags, source: shot.source ?? 0 };
  });
  return state;
}

/** The sample's shots as [id, prevX, prevY, x, y]. */
function rows(trails: ShotTrails): number[][] {
  return Array.from({ length: trails.size }, (_, k) => [
    trails.id(k),
    trails.prevX(k),
    trails.prevY(k),
    trails.x(k),
    trails.y(k),
  ]);
}

function sample(trails: ShotTrails, tick: number, shots: readonly Shot[]): void {
  trails.sample(pool(shots), shots.length, tick);
}

describe('ShotTrails', () => {
  it('reads the pool’s homing shots as the sim numbers them', () => {
    expect([HOMING, SHOT_SLOTS]).toEqual([MOTION_HOMING, PROJECTILE_CAP]);
  });

  it('keeps each homing shot’s last-tick position by id; a new shot is drawn where it is', () => {
    const trails = new ShotTrails();
    sample(trails, 10, [
      { id: 3, x: 100, y: 100 },
      { id: 5, x: 200, y: 200 },
      { id: 8, x: 300, y: 300 },
    ]);
    expect(rows(trails)).toEqual([
      [3, 100, 100, 100, 100],
      [5, 200, 200, 200, 200],
      [8, 300, 300, 300, 300],
    ]);
    // 3 ended and 9 is new; the others moved.
    sample(trails, 11, [
      { id: 5, x: 210, y: 195 },
      { id: 8, x: 290, y: 310 },
      { id: 9, x: 50, y: 60 },
    ]);
    expect(rows(trails)).toEqual([
      [5, 200, 200, 210, 195],
      [8, 300, 300, 290, 310],
      [9, 50, 60, 50, 60],
    ]);
  });

  it('samples once a sim tick: frames that show the same tick change nothing', () => {
    const trails = new ShotTrails();
    sample(trails, 1, [{ id: 1, x: 0, y: 0 }]);
    sample(trails, 2, [{ id: 1, x: 10, y: 0 }]);
    sample(trails, 2, [{ id: 1, x: 99, y: 99 }]);
    expect(rows(trails)).toEqual([[1, 0, 0, 10, 0]]);
  });

  it('puts a shot a tick back along the line from its last position when a frame skipped ticks', () => {
    const trails = new ShotTrails();
    sample(trails, 20, [{ id: 4, x: 0, y: 0 }]);
    // Four ticks later (4×): 40 right, so a tick back is 30 right.
    sample(trails, 24, [{ id: 4, x: 40, y: 8 }]);
    expect(rows(trails)).toEqual([[4, 30, 6, 40, 8]]);
  });

  it('keeps the way each shot has flown, SHOT_TRAIL_TICKS back at most, bends and skipped ticks too', () => {
    const trails = new ShotTrails();
    /** Shot `id`'s positions at the ticks before, newest first. */
    const back = (id: number): number[][] => {
      const k = Array.from({ length: trails.size }, (_, i) => trails.id(i)).indexOf(id);
      return Array.from({ length: trails.trailLength(k) }, (_, age) => [
        trails.backX(k, age),
        trails.backY(k, age),
      ]);
    };
    sample(trails, 1, [
      { id: 1, x: 0, y: 0 },
      { id: 2, x: 500, y: 500 },
    ]);
    expect(back(2)).toEqual([]);
    sample(trails, 2, [
      { id: 1, x: 10, y: 0 },
      { id: 2, x: 500, y: 510 },
    ]);
    // 1 has ended, so 2 moves down a slot; it turned, and the frame skipped a tick.
    sample(trails, 4, [{ id: 2, x: 520, y: 510 }]);
    expect(back(2)).toEqual([
      [510, 510],
      [500, 510],
      [500, 500],
    ]);
    for (let tick = 5; tick < 20; tick++) sample(trails, tick, [{ id: 2, x: tick, y: 0 }]);
    expect(back(2)).toEqual(Array.from({ length: SHOT_TRAIL_TICKS }, (_, age) => [18 - age, 0]));
    // A frame that skipped more ticks than it keeps: all along the last line.
    sample(trails, 39, [{ id: 2, x: 219, y: 0 }]);
    expect(back(2)).toEqual(
      Array.from({ length: SHOT_TRAIL_TICKS }, (_, age) => [209 - 10 * age, 0]),
    );
  });

  it('draws only the homing shots, and starts over on a tick back in time and when cleared', () => {
    const trails = new ShotTrails();
    sample(trails, 5, [
      { id: 1, x: 1, y: 1, motion: MOTION_STRAIGHT },
      { id: 2, x: 2, y: 2 },
      { id: 3, x: 3, y: 3, motion: MOTION_LOB },
    ]);
    expect(rows(trails)).toEqual([[2, 2, 2, 2, 2]]);
    // A new run: its ids start again, its clock too.
    sample(trails, 1, [{ id: 2, x: 7, y: 7 }]);
    expect(rows(trails)).toEqual([[2, 7, 7, 7, 7]]);
    trails.clear();
    expect(trails.size).toBe(0);
    sample(trails, 9, [{ id: 2, x: 8, y: 8 }]);
    expect(rows(trails)).toEqual([[2, 8, 8, 8, 8]]);
  });

  it('never writes the pool, and holds a full pool of homing shots', () => {
    const trails = new ShotTrails();
    const shots = Array.from({ length: PROJECTILE_CAP }, (_, s) => ({ id: s + 1, x: s, y: -s }));
    const state = pool(shots);
    const snapshot = (): string =>
      JSON.stringify(Object.values(state).map((array: ArrayLike<number>) => Array.from(array)));
    const before = snapshot();
    trails.sample(state, PROJECTILE_CAP, 1);
    expect(snapshot()).toBe(before);
    for (let s = 0; s < PROJECTILE_CAP; s++) state.x[s] = (state.x[s] as number) + 1;
    const moved = snapshot();
    trails.sample(state, PROJECTILE_CAP, 2);
    expect(snapshot()).toBe(moved);
    expect(trails.size).toBe(PROJECTILE_CAP);
    expect(rows(trails)[PROJECTILE_CAP - 1]).toEqual([
      PROJECTILE_CAP,
      PROJECTILE_CAP - 1,
      1 - PROJECTILE_CAP,
      PROJECTILE_CAP,
      1 - PROJECTILE_CAP,
    ]);
  });
});

describe('PoolShotLayer', () => {
  /** The layer draws with the effect sheet's glow; any texture stands in for it. */
  const textures = { glow: Texture.WHITE };
  const ramps = new LightRamps();
  function setup(looks?: SourceLooks) {
    const ribbons = new LightLines(ramps, 'test');
    const layer = new PoolShotLayer(textures, ribbons, looks);
    const update = (...args: Parameters<PoolShotLayer['update']>): DrawnLine[] =>
      frameOf(ribbons, () => layer.update(...args));
    /** Its sprites as [x, y]. */
    const drawn = (): number[][] => layer.view.particleChildren.map(({ x, y }) => [x, y]);
    return { layer, update, drawn };
  }
  /** Where a ribbon's points lie, its dark ends left out. */
  const along = (ribbon: DrawnLine | undefined): number[][] =>
    (ribbon?.points.slice(1, -1) ?? []).map(({ x, y }) => [x, y]);

  it('draws each homing shot between its last two ticks by alpha: a halo and a head, on a ribbon back the way it flew', () => {
    const { update, drawn } = setup();
    // New this tick: a halo and a head where it is, and no ribbon.
    expect(update(pool([{ id: 1, x: 100, y: 100 }]), 1, 10, 0.25)).toEqual([]);
    expect(drawn()).toEqual([
      [100, 100],
      [100, 100],
    ]);
    // A tick later it is 10 right; the straight shot beside it is the projectile layer's.
    const moved = pool([
      { id: 1, x: 110, y: 100 },
      { id: 2, x: 5, y: 5, motion: MOTION_STRAIGHT },
    ]);
    const straight = update(moved, 2, 11, 0.25);
    expect(drawn()).toEqual([
      [102.5, 100],
      [102.5, 100],
    ]);
    expect(straight.map(along)).toEqual([
      [
        [102.5, 100],
        [100, 100],
      ],
    ]);
    // Up and left the next tick: the ribbon bends where it turned, cooling and thinning.
    const [bent] = update(pool([{ id: 1, x: 100, y: 90 }]), 1, 12, 1);
    expect(drawn()).toEqual([
      [100, 90],
      [100, 90],
    ]);
    expect(along(bent)).toEqual([
      [100, 90],
      [110, 100],
      [100, 100],
    ]);
    const lit = (bent as DrawnLine).points.slice(1, -1);
    expect(lit[0]?.heat).toBe(1);
    expect(lit.map((p) => p.heat)).toEqual(lit.map((p) => p.heat).sort((a, b) => b - a));
    // Gone from the pool: nothing drawn.
    expect(update(pool([]), 0, 13, 0.5)).toEqual([]);
    expect(drawn()).toEqual([]);
  });

  it('draws each shot in its look with source looks (V2), in the hive’s green without', () => {
    // 熔核's 餘燼彈 (the center's), and a cold shot of the fire outer: two new shots, a halo and a
    // head each.
    const shots = pool([
      { id: 1, x: 100, y: 100, tags: TAG.hit | TAG.projectile, source: 0 },
      { id: 2, x: 200, y: 200, tags: TAG.hit | TAG.projectile | TAG.cold, source: 1 },
    ]);
    const sources = ['center', 'outer.fire'];
    const rgbOf = (packed: number): number =>
      ((packed & 0xff) << 16) | (packed & 0xff00) | ((packed >> 16) & 0xff);
    const tints = (layer: PoolShotLayer): number[] =>
      layer.view.particleChildren.map((particle) => rgbOf(particle.color));
    const fire = LOOK_COLORS[LOOK_FIRE] as LookColors;
    const ice = LOOK_COLORS[LOOK_ICE] as LookColors;
    const looks = setup(new SourceLooks('magmaCore'));
    looks.update(shots, 2, 10, 1, sources);
    expect(tints(looks.layer)).toEqual([fire.main, fire.light, ice.main, ice.light]);
    const hive = setup();
    hive.update(shots, 2, 10, 1, sources);
    const green = CONSTRUCT_COLORS.hive;
    expect(tints(hive.layer)).toEqual([green.main, green.cellCenter, green.main, green.cellCenter]);
  });

  it('forgets every shot at reset: the next frame draws a shot where it is', () => {
    const { layer, update, drawn } = setup();
    update(pool([{ id: 4, x: 0, y: 0 }]), 1, 30, 0.5);
    expect(update(pool([{ id: 4, x: 20, y: 0 }]), 1, 31, 0.5)).toHaveLength(1);
    layer.reset();
    expect(drawn()).toEqual([]);
    expect(update(pool([{ id: 4, x: 40, y: 0 }]), 1, 32, 0.5)).toEqual([]);
    expect(drawn()).toEqual([
      [40, 0],
      [40, 0],
    ]);
  });
});
