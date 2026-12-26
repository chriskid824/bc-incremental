import { Texture } from 'pixi.js';
import type { Graphics, ParticleContainer, Renderer } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import {
  DRONE_DASH,
  DRONE_DOCKED,
  DRONE_FIXED,
  DRONE_GUARD,
  DRONE_HOVER,
  DRONE_KIND_DRONE,
  DRONE_KIND_TURRET,
  DRONE_RETURN,
} from '../sim';
import type { DroneViewState, SimState } from '../sim';
import {
  DroneLayer,
  DroneTracks,
  HEADING_HOLD_PX,
  TRAIL_TICKS,
  TrailRing,
  chasedTargets,
  dockedFraction,
  dockedHeading,
  moveHeading,
} from './drones';
import type { DroneFrame, EnemyLocator, EnemySpot } from './drones';
import { LightLines } from './lightLines';
import { LightRamps } from './lightRamp';
import { frameOf, hottest, widest } from './testing';
import type { DrawnLine } from './testing';

interface Slot {
  readonly kind?: number;
  readonly mode?: number;
  readonly x?: number;
  readonly y?: number;
  readonly prevX?: number;
  readonly prevY?: number;
  readonly targetId?: number;
  readonly size?: number;
}

/** A drone pool holding `slots` in order, ids 1 up; unset fields as a docked drone at 0, 0. */
function pool(slots: readonly Slot[]): DroneViewState {
  const n = slots.length;
  const ds: DroneViewState = {
    id: new Int32Array(n),
    kind: new Uint8Array(n),
    mode: new Uint8Array(n),
    x: new Float64Array(n),
    y: new Float64Array(n),
    prevX: new Float64Array(n),
    prevY: new Float64Array(n),
    targetId: new Int32Array(n),
    owner: new Int16Array(n),
    seat: new Int16Array(n),
    size: new Float64Array(n),
  };
  slots.forEach((slot, s) => {
    ds.id[s] = s + 1;
    ds.kind[s] = slot.kind ?? DRONE_KIND_DRONE;
    ds.mode[s] = slot.mode ?? DRONE_DOCKED;
    ds.x[s] = slot.x ?? 0;
    ds.y[s] = slot.y ?? 0;
    ds.prevX[s] = slot.prevX ?? slot.x ?? 0;
    ds.prevY[s] = slot.prevY ?? slot.y ?? 0;
    ds.targetId[s] = slot.targetId ?? -1;
    ds.seat[s] = s;
    ds.size[s] = slot.size ?? 1;
  });
  return ds;
}

const CENTER = { x: 960, y: 540 };
const DOCK = 43;

function frame(tick: number, slots: readonly Slot[]): DroneFrame {
  return {
    tick,
    player: { x: CENTER.x, y: CENTER.y, life: 100, maxLife: 100, shield: 0 },
    drones: pool(slots),
    droneCount: slots.length,
  };
}

/** The ring's x or y positions, newest first. */
function points(ring: TrailRing, axis: 'x' | 'y'): number[] {
  return Array.from({ length: ring.size }, (_, age) => ring[axis](age));
}

function expectNear(actual: readonly number[], expected: readonly number[]): void {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((value, i) => expect(value).toBeCloseTo(expected[i] as number, 9));
}

/** The same direction: equal up to a whole turn. */
function expectAngle(actual: number, expected: number): void {
  expect(Math.cos(actual)).toBeCloseTo(Math.cos(expected), 12);
  expect(Math.sin(actual)).toBeCloseTo(Math.sin(expected), 12);
}

describe('drone heading', () => {
  it('points along the move between the last two ticks, which the drawn kite moves along', () => {
    expectAngle(moveHeading(0, 0, 3, 0, 1), 0);
    expectAngle(moveHeading(5, 5, 5, 9, 1), Math.PI / 2);
    expectAngle(moveHeading(5, 5, 4, 4, 1), (-3 * Math.PI) / 4);
    // The drawn position, prev + (cur − prev) × alpha, moves the same way at every alpha.
    expectAngle(moveHeading(100, 100, 100.5, 99.5, 0), -Math.PI / 4);
  });

  it('holds the last heading below 0.01 px, as for a drone held in place (prev = current)', () => {
    expect(HEADING_HOLD_PX).toBe(0.01);
    expect(moveHeading(7, 7, 7, 7, 1.25)).toBe(1.25);
    expect(moveHeading(0, 0, 0.0099, 0, 1.25)).toBe(1.25);
    expect(moveHeading(0, 0, 0.007, -0.007, 1.25)).toBe(1.25);
    expectAngle(moveHeading(0, 0, 0.0101, 0, 1.25), 0);
    expectAngle(moveHeading(0, 0, 0, -0.0101, 1.25), -Math.PI / 2);
  });

  it('points a docked drone nose outward from the core (F20)', () => {
    for (const degrees of [0, 120, 240]) {
      const a = (degrees * Math.PI) / 180;
      const x = CENTER.x + DOCK * Math.cos(a);
      const y = CENTER.y + DOCK * Math.sin(a);
      expectAngle(dockedHeading(x, y, CENTER.x, CENTER.y), a);
    }
  });
});

describe('dockedFraction', () => {
  it('is the share of the drones docked, turrets left out, and 1 with no drone', () => {
    const docked = { mode: DRONE_DOCKED };
    const turret = { kind: DRONE_KIND_TURRET, mode: DRONE_FIXED };
    const three = [docked, { mode: DRONE_DASH }, { mode: DRONE_RETURN }];
    expect(dockedFraction(pool(three), 3)).toBeCloseTo(1 / 3, 12);
    expect(dockedFraction(pool([...three, turret, turret]), 5)).toBeCloseTo(1 / 3, 12);
    expect(dockedFraction(pool([docked, { mode: DRONE_HOVER }, docked]), 3)).toBeCloseTo(2 / 3, 12);
    expect(dockedFraction(pool([docked, docked, docked]), 3)).toBe(1);
    expect(dockedFraction(pool([{ mode: DRONE_DASH }, { mode: DRONE_DASH }]), 2)).toBe(0);
    // Only the first `count` slots.
    expect(dockedFraction(pool([docked, { mode: DRONE_DASH }, docked]), 2)).toBe(0.5);
    expect(dockedFraction(pool([]), 0)).toBe(1);
    expect(dockedFraction(pool([turret]), 1)).toBe(1);
  });
});

describe('chasedTargets', () => {
  it('lists each enemy a dashing drone chases once, never one a drone flies home from', () => {
    const ds = pool([
      { mode: DRONE_DASH, targetId: 7 },
      { mode: DRONE_RETURN, targetId: 9 },
      { mode: DRONE_DASH, targetId: 7 },
      { mode: DRONE_HOVER },
      { mode: DRONE_DOCKED },
      { kind: DRONE_KIND_TURRET, mode: DRONE_FIXED, targetId: 12 },
      { mode: DRONE_DASH, targetId: 3 },
    ]);
    const out = new Int32Array(8);
    expect(chasedTargets(ds, 7, out)).toBe(2);
    expect([...out.subarray(0, 2)]).toEqual([7, 3]);
    // Only the first `count` slots.
    expect(chasedTargets(ds, 2, out)).toBe(1);
    expect(out[0]).toBe(7);
  });
});

describe('TrailRing', () => {
  it('fills once per sim tick, not once per frame', () => {
    const ring = new TrailRing();
    ring.sample(10, 1, 2);
    ring.sample(10, 50, 50);
    expect(ring.size).toBe(1);
    expect([ring.x(0), ring.y(0)]).toEqual([1, 2]);
    ring.sample(11, 3, 4);
    ring.sample(11, 60, 60);
    expect(ring.size).toBe(2);
    expect([ring.x(0), ring.y(0), ring.x(1), ring.y(1)]).toEqual([3, 4, 1, 2]);
  });

  it('keeps the newest K positions, newest first, as it wraps', () => {
    const ring = new TrailRing();
    for (let tick = 1; tick <= 3 * TRAIL_TICKS - 2; tick++) {
      ring.sample(tick, tick, -tick);
      const held = Math.min(tick, TRAIL_TICKS);
      expect(ring.size).toBe(held);
      for (let age = 0; age < held; age++) {
        expect(ring.x(age)).toBe(tick - age);
        expect(ring.y(age)).toBe(age - tick);
      }
    }
  });

  it('fills the ticks a frame skipped along the line, keeping the newest K', () => {
    const ring = new TrailRing();
    ring.sample(0, 0, 0);
    ring.sample(3, 30, -30);
    expect(ring.size).toBe(4);
    expectNear(points(ring, 'x'), [30, 20, 10, 0]);
    expectNear(points(ring, 'y'), [-30, -20, -10, 0]);
    ring.sample(20, 200, 0);
    expect(ring.size).toBe(TRAIL_TICKS);
    expectNear(
      points(ring, 'x'),
      Array.from({ length: TRAIL_TICKS }, (_, age) => 200 - 10 * age),
    );
  });

  it('starts over on a tick back in time, as in a new run, and when cleared', () => {
    const ring = new TrailRing();
    for (let tick = 40; tick < 50; tick++) ring.sample(tick, tick, 0);
    ring.sample(3, 7, 8);
    expect(ring.size).toBe(1);
    expect([ring.x(0), ring.y(0)]).toEqual([7, 8]);
    ring.clear();
    expect(ring.size).toBe(0);
    ring.sample(3, 1, 1);
    expect(ring.size).toBe(1);
  });
});

describe('DroneTracks', () => {
  const dockA = { x: CENTER.x + DOCK, y: CENTER.y };

  it("samples each drone's trail at the sim tick: frames that show one tick add one point", () => {
    const tracks = new DroneTracks();
    const out = { mode: DRONE_DASH, x: 1010, y: 540, prevX: 1006, prevY: 540, targetId: 4 };
    tracks.follow(frame(100, [out]));
    tracks.follow(frame(100, [out]));
    tracks.follow(frame(100, [out]));
    expect(tracks.get(1)?.trail.size).toBe(1);
    expect(tracks.get(1)?.trail.x(0)).toBe(1006);
    tracks.follow(frame(101, [{ ...out, x: 1014, prevX: 1010 }]));
    expect(tracks.get(1)?.trail.size).toBe(2);
    expect(tracks.get(1)?.trail.x(0)).toBe(1010);
  });

  it('heads along the move, holds it while the drone stands still, and points out when docked', () => {
    const tracks = new DroneTracks();
    tracks.follow(frame(1, [{ mode: DRONE_DOCKED, ...dockA }]));
    expectAngle(tracks.get(1)?.heading ?? NaN, 0);
    // Launched straight down.
    tracks.follow(frame(2, [{ mode: DRONE_DASH, ...dockA, prevY: dockA.y - 10 }]));
    expectAngle(tracks.get(1)?.heading ?? NaN, Math.PI / 2);
    // Held in place (m ≤ 0, prev = current) or sitting on a target that stands still.
    tracks.follow(frame(3, [{ mode: DRONE_DASH, ...dockA }]));
    expectAngle(tracks.get(1)?.heading ?? NaN, Math.PI / 2);
    tracks.follow(frame(4, [{ mode: DRONE_DASH, ...dockA, prevX: dockA.x + 0.005 }]));
    expectAngle(tracks.get(1)?.heading ?? NaN, Math.PI / 2);
    // Flying home toward the core, then docked: nose out again.
    tracks.follow(frame(5, [{ mode: DRONE_RETURN, ...dockA, prevX: dockA.x + 20 }]));
    expectAngle(tracks.get(1)?.heading ?? NaN, Math.PI);
    tracks.follow(frame(6, [{ mode: DRONE_DOCKED, ...dockA, prevX: dockA.x + 5 }]));
    expectAngle(tracks.get(1)?.heading ?? NaN, 0);
  });

  it('keeps one track per drone, leaves turrets out and drops drones gone from the state', () => {
    const tracks = new DroneTracks();
    const turret = { kind: DRONE_KIND_TURRET, mode: DRONE_FIXED, x: 1050, y: 540 };
    tracks.follow(frame(1, [{ mode: DRONE_DOCKED, ...dockA }, turret, { mode: DRONE_DASH }]));
    expect(tracks.size).toBe(2);
    expect(tracks.get(2)).toBeUndefined();
    tracks.follow(frame(2, [{ mode: DRONE_DOCKED, ...dockA }]));
    expect(tracks.size).toBe(1);
    expect(tracks.get(3)).toBeUndefined();
    tracks.clear();
    expect(tracks.size).toBe(0);
  });
});

describe('DroneLayer', () => {
  /** The layer bakes its kite through generateTexture only; any texture stands in for it. */
  const renderer = { generateTexture: () => Texture.WHITE } as unknown as Renderer;
  const noEnemies: EnemyLocator = { positionOf: () => null };

  const ramps = new LightRamps();
  /** A layer, its brackets and kites, and an update that gives the ribbons it drew. */
  function setup(): {
    layer: DroneLayer;
    brackets: Graphics;
    kites: ParticleContainer;
    update: (...frame: Parameters<DroneLayer['update']>) => DrawnLine[];
  } {
    const trails = new LightLines(ramps, 'test');
    const layer = new DroneLayer(renderer, trails);
    const [brackets, kites] = layer.view.children as [Graphics, ParticleContainer];
    const update = (...args: Parameters<DroneLayer['update']>): DrawnLine[] =>
      frameOf(trails, () => layer.update(...args));
    return { layer, brackets, kites, update };
  }
  /** Points a ribbon goes through behind its kite: all but the head and its two dark ends. */
  const behind = (ribbon: DrawnLine | undefined): number => (ribbon?.points.length ?? 3) - 3;

  /** DroneLayer.update reads only the DroneFrame part of the run's state. */
  const sim = (tick: number, slots: readonly Slot[]): SimState =>
    frame(tick, slots) as unknown as SimState;

  it('draws each kite between its last two ticks by alpha, nose along that move', () => {
    const { kites, update } = setup();
    const dash = { mode: DRONE_DASH, prevX: 1000, prevY: 540, x: 1010, y: 530, targetId: 7 };
    for (const alpha of [0, 0.25, 1]) {
      update(sim(10, [dash]), alpha, noEnemies);
      expect(kites.particleChildren).toHaveLength(1);
      const kite = kites.particleChildren[0];
      expect(kite?.x).toBeCloseTo(1000 + 10 * alpha, 9);
      expect(kite?.y).toBeCloseTo(540 - 10 * alpha, 9);
      expectAngle(kite?.rotation ?? NaN, -Math.PI / 4);
    }
  });

  it('draws each kite at its row size about its centre, its trail as wide, and uploads a changed size (E4)', () => {
    const { kites, update } = setup();
    const uploads = vi.spyOn(kites, 'update');
    const big = { mode: DRONE_DASH, prevX: 1000, prevY: 540, x: 1010, y: 540, size: 1.8 };
    const plain = { mode: DRONE_DASH, prevX: 900, prevY: 540, x: 910, y: 540 };
    const ribbons = update(sim(1, [big, plain]), 0.5, noEnemies);
    const [a, b] = kites.particleChildren;
    expect([a?.scaleX, a?.scaleY, b?.scaleX, b?.scaleY]).toEqual([1.8, 1.8, 1, 1]);
    // Its anchor, the kite's centre, stays where it is drawn: the size grows the kite about it.
    expect([a?.x, a?.y, a?.anchorX, a?.anchorY]).toEqual([1005, 540, b?.anchorX, b?.anchorY]);
    expect(ribbons.map((ribbon) => ribbon.haze)).toEqual([true, false, true, false]);
    const [bigHaze, bigCore, plainHaze, plainCore] = ribbons.map(widest);
    expect([bigHaze, bigCore]).toEqual([plainHaze, plainCore]);
    // The same sizes a tick on upload nothing; the kites swapped, each sprite's size changes.
    uploads.mockClear();
    const on = (slot: typeof big | typeof plain): Slot => ({
      ...slot,
      prevX: slot.x,
      x: slot.x + 10,
    });
    update(sim(2, [on(big), on(plain)]), 0.5, noEnemies);
    expect(uploads).not.toHaveBeenCalled();
    update(sim(3, [plain, big]), 0.5, noEnemies);
    expect(uploads).toHaveBeenCalledTimes(1);
    expect(kites.particleChildren.map((kite) => kite.scaleX)).toEqual([1, 1.8]);
  });

  it('points docked kites outward, draws no turret among the kites, and drops the kite of a drone gone', () => {
    const { layer, kites, update } = setup();
    const docked = [0, 120, 240].map((degrees) => {
      const a = (degrees * Math.PI) / 180;
      const x = CENTER.x + DOCK * Math.cos(a);
      const y = CENTER.y + DOCK * Math.sin(a);
      return { mode: DRONE_DOCKED, x, y };
    });
    const [a, b, c] = docked as [Slot, Slot, Slot];
    const turret = { kind: DRONE_KIND_TURRET, mode: DRONE_FIXED, x: CENTER.x + 90, y: CENTER.y };
    update(sim(1, [a, b, c, turret]), 0.5, noEnemies);
    expect(kites.particleChildren).toHaveLength(3);
    [0, 120, 240].forEach((degrees, i) =>
      expectAngle(kites.particleChildren[i]?.rotation ?? NaN, (degrees * Math.PI) / 180),
    );
    expect(layer.dockedShare).toBe(1);
    // One of the three out: the share HiveCoreView's comb follows.
    update(sim(2, [a, { ...b, mode: DRONE_DASH }, c, turret]), 0.5, noEnemies);
    expect(layer.dockedShare).toBeCloseTo(2 / 3, 12);
    update(sim(3, [a, c]), 0.5, noEnemies);
    expect(kites.particleChildren).toHaveLength(2);
  });

  it('brackets each enemy a drone dashes at, where the enemy layer drew it, and no other', () => {
    const { brackets, update } = setup();
    const spots = new Map<number, EnemySpot>([
      [7, { x: 1200, y: 600, radius: 10 }],
      [9, { x: 300, y: 300, radius: 20 }],
    ]);
    const enemies: EnemyLocator = { positionOf: (id) => spots.get(id) ?? null };
    // Dashing at 7; flying home from 9; dashing at 8, which has no view (gone, or not drawn yet).
    const toSeven = { mode: DRONE_DASH, targetId: 7, x: 1000, y: 540 };
    const home = { mode: DRONE_RETURN, targetId: 9, x: 980, y: 540 };
    const toGone = { mode: DRONE_DASH, targetId: 8, x: 990, y: 540 };
    update(sim(5, [toSeven, home, toGone]), 1, enemies);
    expect(brackets.context.instructions).toHaveLength(1);
    const box = brackets.getLocalBounds();
    expect((box.minX + box.maxX) / 2).toBeCloseTo(1200, 6);
    expect((box.minY + box.maxY) / 2).toBeCloseTo(600, 6);
    // Corners 5 px outside the radius, the stroke's width around them.
    expect(box.width).toBeGreaterThanOrEqual(2 * (10 + 5));
    expect(box.width).toBeLessThanOrEqual(2 * (10 + 5) + 4);
    // None once no drone dashes at an enemy that has a view.
    update(sim(6, [{ ...toSeven, mode: DRONE_RETURN }, home, toGone]), 1, enemies);
    expect(brackets.context.instructions).toHaveLength(0);
  });

  it('adds one trail point per sim tick at any speed, and starts over after reset (a new run)', () => {
    const { layer, brackets, kites, update } = setup();
    /** A drone dashing +10 px a tick along x, as of sim tick `tick`. */
    const at = (tick: number): Slot => ({
      mode: DRONE_DASH,
      prevX: 1000 + 10 * (tick - 1),
      x: 1000 + 10 * tick,
      y: 540,
      targetId: 7,
    });
    const enemies: EnemyLocator = { positionOf: () => ({ x: 1300, y: 540, radius: 10 }) };
    /** The points behind the kite in its haze and in its ribbon, as of `tick` at `alpha`. */
    const points = (tick: number, alpha: number): number[] =>
      update(sim(tick, [at(tick)]), alpha, enemies).map(behind);
    expect(points(1, 0.5)).toEqual([1, 1]);
    // Another frame of the same tick (1×) adds nothing.
    expect(points(1, 0.9)).toEqual([1, 1]);
    // A frame four ticks on (4×): the ticks it skipped fill in; K points at most.
    expect(points(5, 0.5)).toEqual([5, 5]);
    expect(points(40, 0.5)).toEqual([TRAIL_TICKS, TRAIL_TICKS]);
    expect(brackets.context.instructions).toHaveLength(1);
    layer.reset();
    expect(kites.particleChildren).toHaveLength(0);
    expect(brackets.context.instructions).toHaveLength(0);
    expect(layer.dockedShare).toBe(1);
    // The next run's drone 1, from tick 1 again: one point.
    expect(points(1, 0.5)).toEqual([1, 1]);
  });

  it('draws the ribbon from the kite back through its last ticks, thinning and cooling, in a wider haze', () => {
    const { update } = setup();
    let ribbons: DrawnLine[] = [];
    for (let tick = 1; tick <= TRAIL_TICKS + 2; tick++) {
      const x = 1000 + 10 * tick;
      const slot = { mode: DRONE_DASH, x, y: 540, prevX: x - 10, prevY: 540 };
      ribbons = update(sim(tick, [slot]), 0.5, noEnemies);
    }
    const [haze, core] = ribbons as [DrawnLine, DrawnLine];
    expect([haze.haze, core.haze]).toEqual([true, false]);
    expect(widest(haze)).toBeGreaterThan(widest(core));
    // The newest piece starts at the drawn kite, halfway past the last tick's position.
    const points = core.points.slice(1, -1);
    expect([points[0]?.x, points[0]?.y]).toEqual([1155, 540]);
    expect(points[0]?.heat).toBe(1);
    expect(points.at(-1)?.heat).toBe(0);
    for (let i = 1; i < points.length; i++) {
      const [newer, older] = [points[i - 1], points[i]] as [
        (typeof points)[number],
        (typeof points)[number],
      ];
      expect(older.x).toBeLessThan(newer.x);
      expect(older.heat).toBeLessThan(newer.heat);
      expect(older.width).toBeLessThan(newer.width);
    }
  });

  it('draws no ribbon behind a drone at rest, a faint one behind a short move, and goes out within a dash', () => {
    const { update } = setup();
    const still = { mode: DRONE_HOVER, x: 1000, y: 540 };
    expect(update(sim(1, [still]), 0.5, noEnemies)).toEqual([]);
    // 12 px so far.
    const slow = { mode: DRONE_DASH, prevX: 1000, prevY: 540, x: 1012, y: 540 };
    const [, faint] = update(sim(2, [slow]), 1, noEnemies) as [DrawnLine, DrawnLine];
    expect(hottest(faint)).toBeCloseTo(0.3, 2);
    // 100 px a tick: dark by some 320 px back, not 14 ticks.
    let fast: DrawnLine[] = [];
    for (let tick = 3; tick <= 20; tick++) {
      const x = 1000 + 100 * tick;
      fast = update(sim(tick, [{ mode: DRONE_DASH, prevX: x - 100, x, y: 540 }]), 1, noEnemies);
    }
    const lit = (fast[1] as DrawnLine).points.filter((p) => p.heat > 0.05).map((p) => p.x);
    expect(Math.max(...lit) - Math.min(...lit)).toBeLessThanOrEqual(320);
  });
});

describe('a guard on its orbit (攔截守衛, DRONE_GUARD, E5)', () => {
  const renderer = { generateTexture: () => Texture.WHITE } as unknown as Renderer;
  const noEnemies: EnemyLocator = { positionOf: () => null };
  const sim = (tick: number, slots: readonly Slot[]): SimState =>
    frame(tick, slots) as unknown as SimState;
  /** A point on the guards' ring, 120 from the core, at angle `a`. */
  const ring = (a: number): { x: number; y: number } => ({
    x: CENTER.x + 120 * Math.cos(a),
    y: CENTER.y + 120 * Math.sin(a),
  });
  /** A guard that rode from angle a0 to a1 on its orbit over the last tick. */
  const guard = (a0: number, a1: number): Slot => {
    const [from, to] = [ring(a0), ring(a1)];
    return { mode: DRONE_GUARD, prevX: from.x, prevY: from.y, x: to.x, y: to.y };
  };

  it('counts a guard on its orbit out of the comb: dockedFraction counts DRONE_DOCKED alone', () => {
    // The hive's comb holds the docked drones; a guard orbits 120 out, its cell empty.
    const docked = { mode: DRONE_DOCKED };
    expect(dockedFraction(pool([docked, { mode: DRONE_GUARD }, { mode: DRONE_GUARD }]), 3)).toBe(
      1 / 3,
    );
    expect(dockedFraction(pool([{ mode: DRONE_GUARD }]), 1)).toBe(0);
  });

  it('draws a guard’s kite at its position on its orbit, between its last two ticks, nose along the orbit, not at a dock', () => {
    const layer = new DroneLayer(renderer, new LightLines(new LightRamps(), 'test'));
    const kites = layer.view.getChildByLabel('drone-kites') as ParticleContainer;
    const a0 = 0.3;
    const a1 = 0.3 + Math.PI / 60;
    const docked = { mode: DRONE_DOCKED, x: CENTER.x + DOCK, y: CENTER.y };
    for (const alpha of [0, 0.5, 1]) {
      layer.update(sim(10, [docked, guard(a0, a1)]), alpha, noEnemies);
      expect(kites.particleChildren).toHaveLength(2);
      const kite = kites.particleChildren[1];
      const [from, to] = [ring(a0), ring(a1)];
      expect(kite?.x).toBeCloseTo(from.x + (to.x - from.x) * alpha, 9);
      expect(kite?.y).toBeCloseTo(from.y + (to.y - from.y) * alpha, 9);
      // Along the chord of its last tick: a quarter turn on from its angle, give or take half
      // the tick's turn.
      expectAngle(kite?.rotation ?? NaN, Math.atan2(to.y - from.y, to.x - from.x));
      expect(Math.cos((kite?.rotation ?? NaN) - (a0 + a1) / 2 - Math.PI / 2)).toBeCloseTo(1, 12);
    }
    expect(layer.dockedShare).toBe(0.5);
  });

  it('heads a guard’s track along its move, never outward as a docked drone’s', () => {
    const tracks = new DroneTracks();
    tracks.follow(frame(1, [guard(0, Math.PI / 60)]));
    tracks.follow(frame(2, [guard(Math.PI / 60, Math.PI / 30)]));
    const heading = tracks.get(1)?.heading ?? NaN;
    expectAngle(heading, Math.PI / 40 + Math.PI / 2);
  });
});
