import { Texture } from 'pixi.js';
import type { ParticleContainer } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import type { ShotPoolState, ZonePoolState } from '../sim';
import { LOB_VOLCANO } from '../sim/emitters/lob';
import type { LobSpec } from '../sim/emitters/types';
import { magmaBomb } from '../sim/rules/magmaBomb';
import { MOTION_HOMING, MOTION_LOB } from '../sim/systems/shots';
import { FloorLight, MARK_CRACK } from './floorLight';
import { FX_BUBBLE, FX_FLASH, FxParticles } from './fx';
import {
  arcHeight,
  BOMB_FLIGHT_TICKS,
  bombPose,
  bombProgress,
  LOBBED,
  MagmaLayer,
  SCORCH_CAP,
  VOLCANO_FORM,
  zoneFade,
} from './magma';
import type { MagmaTextures } from './magma';
import { LightLines } from './lightLines';
import { LightRamps } from './lightRamp';
import { MAGMA_COLORS } from './palette';
import { RingLayer } from './rings';
import { frameOf, hottest, widest } from './testing';
import type { DrawnLine } from './testing';

const tex = Texture.WHITE;
const TEXTURES: MagmaTextures = { glow: tex, streak: tex, flame: tex, bubble: tex };

interface Bomb {
  readonly fromX: number;
  readonly fromY: number;
  readonly x: number;
  readonly y: number;
  readonly until: number;
  readonly form?: number;
  readonly motion?: number;
}

function shotPool(bombs: readonly Bomb[]): ShotPoolState {
  const n = Math.max(1, bombs.length);
  const state: ShotPoolState = {
    id: new Int32Array(n),
    motion: new Uint8Array(n),
    x: new Float64Array(n),
    y: new Float64Array(n),
    vx: new Float64Array(n),
    vy: new Float64Array(n),
    until: new Int32Array(n),
    launched: new Int32Array(n),
    form: new Uint8Array(n),
    round: new Int32Array(n).fill(-1),
    payload: new Array<null>(n).fill(null),
  };
  bombs.forEach((bomb, s) => {
    state.id[s] = s + 1;
    state.motion[s] = bomb.motion ?? MOTION_LOB;
    state.x[s] = bomb.x;
    state.y[s] = bomb.y;
    state.vx[s] = bomb.fromX;
    state.vy[s] = bomb.fromY;
    state.until[s] = bomb.until;
    state.form[s] = bomb.form ?? 0;
  });
  return state;
}

interface Zone {
  readonly id: number;
  readonly radius: number;
  readonly created: number;
  readonly expiresAt: number;
  readonly signature?: boolean;
}

function zonePool(zones: readonly Zone[]): ZonePoolState {
  const n = Math.max(1, zones.length);
  const state: ZonePoolState = {
    id: new Int32Array(n),
    x: new Float64Array(n),
    y: new Float64Array(n),
    radiusSq: new Float64Array(n),
    created: new Int32Array(n),
    expiresAt: new Int32Array(n),
    signature: new Uint8Array(n),
    record: new Uint8Array(n),
    slow: new Float64Array(n),
    source: new Int16Array(n),
    frost: new Float64Array(n),
    ailment: new Int8Array(n).fill(-1),
    scale: new Float64Array(n),
    payload: [],
  };
  zones.forEach((zone, i) => {
    state.id[i] = zone.id;
    state.x[i] = 500;
    state.y[i] = 400;
    state.radiusSq[i] = zone.radius * zone.radius;
    state.created[i] = zone.created;
    state.expiresAt[i] = zone.expiresAt;
    state.signature[i] = zone.signature === false ? 0 : 1;
  });
  return state;
}

const NO_SHOTS = shotPool([]);
const NO_ZONES = zonePool([]);

function setup(frost = false) {
  const fx = new FxParticles({ glow: tex });
  const rings = new RingLayer(new LightRamps());
  const floor = new FloorLight(new LightRamps());
  const trails = new LightLines(new LightRamps(), 'test');
  const shock = vi.spyOn(rings, 'shock');
  const blast = vi.spyOn(rings, 'blast');
  const crack = vi.spyOn(floor, 'crack');
  const hold = vi.spyOn(floor, 'hold');
  let n = 0;
  // A fixed stream: the layer's draws are the test's to know.
  const random = (): number => (((n++ * 0.37) % 1) + 1) % 1;
  const looks = { frost, poison: 0x3fd08a };
  const magma = new MagmaLayer(TEXTURES, fx, rings, floor, trails, looks, random);
  return { fx, rings, floor, trails, shock, blast, crack, hold, magma };
}

const sprites = (view: ParticleContainer): number => view.particleChildren.length;

describe('the bomb’s flight (gd §1.2, §11.4: a parabola with a shadow)', () => {
  it('reads the sim’s lobbed shots and magmaBomb’s flight time', () => {
    const spec = magmaBomb.emitter({} as never) as LobSpec;
    expect([LOBBED, VOLCANO_FORM, BOMB_FLIGHT_TICKS]).toEqual([
      MOTION_LOB,
      LOB_VOLCANO,
      spec.flightTicks,
    ]);
  });

  it('leaves the launch point, peaks halfway at its arc height and lands on its point', () => {
    const start = bombPose(960, 540, 1260, 540, 0);
    expect(start).toEqual({ groundX: 960, groundY: 540, height: 0 });
    const mid = bombPose(960, 540, 1260, 540, 0.5);
    expect([mid.groundX, mid.groundY]).toEqual([1110, 540]);
    expect(mid.height).toBeCloseTo(arcHeight(300), 9);
    const end = bombPose(960, 540, 1260, 540, 1);
    expect(end).toEqual({ groundX: 1260, groundY: 540, height: 0 });
    // Short throws still arc; long ones do not leave the screen.
    expect(arcHeight(10)).toBeGreaterThanOrEqual(60);
    expect(arcHeight(5000)).toBeLessThanOrEqual(210);
  });

  it('flies from the launch tick to the landing tick, interpolated by alpha', () => {
    // Launched on tick 100: until = 124, drawn after tick 100 at alpha 1.
    expect(bombProgress(124, 100, 1)).toBe(0);
    expect(bombProgress(124, 112, 1)).toBeCloseTo(0.5, 9);
    expect(bombProgress(124, 113, 0)).toBeCloseTo(0.5, 9);
    expect(bombProgress(124, 113, 0.5)).toBeCloseTo(12.5 / 24, 9);
    expect(bombProgress(124, 124, 1)).toBe(1);
    expect(bombProgress(124, 140, 1)).toBe(1);
  });

  it('draws a shadow, three glows and a tail of light a lobbed shot, none for the other shots', () => {
    const { magma, trails } = setup();
    const [, , , , shadows] = magma.groundViews as ParticleContainer[];
    const shots = shotPool([
      { fromX: 960, fromY: 540, x: 1200, y: 400, until: 124 },
      { fromX: 0, fromY: 0, x: 300, y: 300, until: 999, motion: MOTION_HOMING },
      { fromX: 960, fromY: 540, x: 700, y: 700, until: 130, form: VOLCANO_FORM },
    ]);
    const tails = frameOf(trails, () => magma.update(shots, 3, NO_ZONES, 0, 112, 1, 16));
    expect(sprites(shadows as ParticleContainer)).toBe(2);
    expect(sprites(magma.airView)).toBe(6);
    const halo = (k: number): number => magma.airView.particleChildren[k]?.scaleX ?? 0;
    // The giant bomb's halo and tail are bigger than the other's.
    expect(halo(3)).toBeGreaterThan(halo(0) * 2);
    expect(tails.map((tail) => tail.haze)).toEqual([true, false, true, false]);
    const [haze, tail, , giant] = tails as [DrawnLine, DrawnLine, DrawnLine, DrawnLine];
    expect(widest(haze)).toBeGreaterThan(widest(tail));
    expect(widest(giant)).toBeGreaterThan(widest(tail) * 2);
    // Gone once they leave the pool.
    expect(frameOf(trails, () => magma.update(NO_SHOTS, 0, NO_ZONES, 0, 131, 1, 16))).toEqual([]);
    expect(sprites(magma.airView)).toBe(0);
  });

  it('trails its light back along the arc it flew, white-hot at the ball, never past its launch', () => {
    const { magma, trails } = setup();
    const shots = shotPool([{ fromX: 960, fromY: 540, x: 1260, y: 540, until: 124 }]);
    const tailAt = (tick: number): DrawnLine | undefined =>
      frameOf(trails, () => magma.update(shots, 1, NO_ZONES, 0, tick, 1, 16))[1];
    // Just launched: no way flown yet.
    expect(tailAt(100)).toBeUndefined();
    const young = tailAt(104)?.points.slice(1, -1) ?? [];
    expect(young.length).toBeGreaterThan(2);
    expect(Math.min(...young.map((p) => p.x))).toBeGreaterThanOrEqual(960);
    const tail = tailAt(118) as DrawnLine;
    const points = tail.points.slice(1, -1);
    const ball = bombPose(960, 540, 1260, 540, 18 / 24);
    expect([points[0]?.x, points[0]?.y]).toEqual([
      expect.closeTo(ball.groundX, 2),
      expect.closeTo(ball.groundY - ball.height, 2),
    ]);
    expect(points[0]?.heat).toBe(1);
    expect(hottest(tail)).toBe(1);
    for (const p of points) {
      const on = bombPose(960, 540, 1260, 540, (p.x - 960) / 300);
      expect(p.y).toBeCloseTo(on.groundY - on.height, 1);
    }
    expect(points.at(-1)?.heat).toBe(0);
  });
});

describe('the fire zone (火地)', () => {
  it('fades in, holds and fades out by its expiry', () => {
    expect(zoneFade(100, 190, 99)).toBe(0);
    expect(zoneFade(100, 190, 101)).toBeGreaterThan(0);
    expect(zoneFade(100, 190, 101)).toBeLessThan(1);
    expect(zoneFade(100, 190, 140)).toBe(1);
    expect(zoneFade(100, 190, 185)).toBeLessThan(0.3);
    expect(zoneFade(100, 190, 190)).toBe(0);
  });

  it('draws three glows a signature zone and none an effect zone (the zone layer’s), none once it has ended', () => {
    const { magma } = setup();
    const [, , glows] = magma.groundViews as ParticleContainer[];
    const zones = zonePool([
      { id: 1, radius: 60, created: 100, expiresAt: 190 },
      { id: 2, radius: 80, created: 100, expiresAt: 220, signature: false },
    ]);
    magma.update(NO_SHOTS, 0, zones, 2, 140, 1, 16);
    expect(sprites(glows as ParticleContainer)).toBe(3);
    magma.update(NO_SHOTS, 0, zones, 2, 200, 1, 16);
    expect(sprites(glows as ParticleContainer)).toBe(0);
  });

  it('keeps the ground split under it, and burns in a ring of light if it is wide', () => {
    const { magma, floor, hold } = setup();
    const zones = zonePool([
      { id: 1, radius: 60, created: 100, expiresAt: 190 },
      { id: 2, radius: 90, created: 100, expiresAt: 190 },
      { id: 3, radius: 90, created: 100, expiresAt: 220, signature: false },
    ]);
    const frame = (count: number): number => {
      floor.begin();
      magma.update(NO_SHOTS, 0, zones, count, 140, 1, 16);
      return floor.lines.size;
    };
    expect(frame(1)).toBe(0);
    expect(hold.mock.calls.map((call) => call.slice(0, 6))).toEqual([
      [MARK_CRACK, 1, 500, 400, 60, 0xff7a2f],
    ]);
    expect(frame(2)).toBeGreaterThan(200);
    hold.mockClear();
    frame(3);
    expect(hold.mock.calls.map((call) => call[1])).toEqual([1, 2]);
  });

  it('flares on a pulse that hit something', () => {
    const { magma } = setup();
    const [, , glows] = magma.groundViews as ParticleContainer[];
    const zones = zonePool([{ id: 7, radius: 60, created: 100, expiresAt: 190 }]);
    const alphaOf = (): number =>
      ((glows as ParticleContainer).particleChildren[1]?.color ?? 0) >>> 24;
    magma.update(NO_SHOTS, 0, zones, 1, 140, 1, 0);
    const calm = alphaOf();
    magma.zonePulse(7);
    magma.update(NO_SHOTS, 0, zones, 1, 140, 1, 0);
    expect(alphaOf()).toBeGreaterThan(calm);
  });
});

describe('the explosion', () => {
  it('flashes, rings out to its radius in the character orange, splits the ground and leaves a scorch mark', () => {
    const { fx, shock, blast, crack, magma } = setup();
    magma.explosion(800, 400, 60);
    magma.flushTick();
    expect(fx.count(FX_FLASH)).toBeGreaterThanOrEqual(2);
    expect(blast).toHaveBeenCalledTimes(1);
    expect(blast.mock.calls[0]?.slice(0, 5)).toEqual([800, 400, 66, 0xff7a2f, 0xc2340f]);
    expect(shock).not.toHaveBeenCalled();
    expect(crack.mock.calls).toEqual([[800, 400, 60, 0xff7a2f]]);
    expect(magma.scorchMarks).toBe(1);
  });

  it('keeps at most SCORCH_CAP scorch marks, until the wave is cleared', () => {
    const { magma } = setup();
    for (let i = 0; i < SCORCH_CAP + 5; i++) magma.explosion(100 + i, 400, 60);
    expect(magma.scorchMarks).toBe(SCORCH_CAP);
    magma.waveCleared();
    magma.update(NO_SHOTS, 0, NO_ZONES, 0, 10, 1, 500);
    expect(magma.scorchMarks).toBe(SCORCH_CAP);
    magma.update(NO_SHOTS, 0, NO_ZONES, 0, 10, 1, 500);
    expect(magma.scorchMarks).toBe(0);
  });

  it('draws 連環爆’s small blasts without a scorch mark or cracks', () => {
    const { blast, crack, magma } = setup();
    magma.smallBlast(800, 400, 40);
    expect(blast).toHaveBeenCalledTimes(1);
    expect(crack).not.toHaveBeenCalled();
    expect(magma.scorchMarks).toBe(0);
  });

  it('adds 霜焰’s white-blue frost ring outside the orange ones', () => {
    const { shock, blast, magma } = setup(true);
    magma.explosion(800, 400, 60);
    expect(shock).toHaveBeenCalledTimes(1);
    const [frost] = shock.mock.calls;
    expect(frost?.[3]).toBe(MAGMA_COLORS.frostRim);
    expect(frost?.[2]).toBeGreaterThan(blast.mock.calls[0]?.[2] ?? Infinity);
  });
});

describe('瘟爆 (火毒): an explosion that poisons bubbles', () => {
  it('bubbles over an explosion that poisoned an enemy inside it in the same tick', () => {
    const { fx, magma } = setup();
    magma.explosion(800, 400, 60);
    magma.poisoned(830, 410);
    magma.flushTick();
    expect(fx.count(FX_BUBBLE)).toBeGreaterThanOrEqual(5);
  });

  it('gives a poisoned enemy outside every explosion one bubble, and an unpoisoned one none', () => {
    const { fx, magma } = setup();
    magma.explosion(800, 400, 60);
    magma.flushTick();
    expect(fx.count(FX_BUBBLE)).toBe(0);
    magma.poisoned(100, 100);
    magma.flushTick();
    expect(fx.count(FX_BUBBLE)).toBe(1);
  });

  it('pops a green ring for a poison spread that reached someone', () => {
    const { shock, magma } = setup();
    magma.poisonSpread(500, 500, 90, 0);
    expect(shock).not.toHaveBeenCalled();
    magma.poisonSpread(500, 500, 90, 2);
    expect(shock.mock.calls[0]?.slice(0, 4)).toEqual([500, 500, 90, 0x3fd08a]);
  });
});

describe('火環', () => {
  it('rings out from the player to the nova’s radius, forced past the shock cap', () => {
    const { shock, magma } = setup();
    magma.thresholdNova(960, 540, 300);
    expect(shock.mock.calls[0]).toEqual([960, 540, 300, 0xff7a2f, 16, 640, true]);
  });
});

describe('reset', () => {
  it('forgets the scorch marks and every sprite', () => {
    const { magma } = setup();
    magma.explosion(800, 400, 60);
    const shots = shotPool([{ fromX: 960, fromY: 540, x: 1200, y: 400, until: 124 }]);
    magma.update(shots, 1, NO_ZONES, 0, 112, 1, 16);
    magma.reset();
    expect(magma.scorchMarks).toBe(0);
    expect(sprites(magma.airView)).toBe(0);
  });
});
