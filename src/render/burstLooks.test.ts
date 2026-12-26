/**
 * The bursts off 熔核's run (V2): PendingBursts names each burst's look by its first area hit
 * within it, and Bursts draws a look's nova, blast and poison spread. Bursts is loaded as
 * v3Events.test.ts loads it.
 */

import { Texture } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { TAG } from '../data/tags';
import { BURST_HIT_SLACK, MAX_PENDING_BURSTS, PendingBursts, REMEMBERED_LOOKS } from './burstLooks';
import {
  LOOK_COLORS,
  LOOK_FIRE,
  LOOK_ICE,
  LOOK_LIGHTNING,
  LOOK_PLAIN,
  LOOK_SUMMON,
} from './effectLooks';
import type { LookColors } from './effectLooks';
import { FX_BUBBLE, FX_DEBRIS, FX_FLASH, FX_SPARK, FxParticles } from './fx';
import type { FxParticle } from './fx';
import { COLORS } from './palette';
import { LightRamps } from './lightRamp';
import { RingLayer } from './rings';

interface LookBursts {
  lookNova(x: number, y: number, radius: number, c: LookColors, ice: boolean): void;
  lookBlast(x: number, y: number, radius: number, c: LookColors): void;
  poisonSpread(x: number, y: number, radius: number): void;
}

interface BurstsModule {
  readonly Bursts: new (
    fx: FxParticles,
    under: FxParticles,
    textures: Readonly<Record<string, Texture>>,
    rings: RingLayer,
  ) => LookBursts;
}

// A computed path: bursts.ts reads fxTextures.ts' types, which need the DOM the tools' tsconfig
// (the tests') leaves out, as random.test.ts loads it.
const BURSTS = './bursts';
const { Bursts } = (await import(/* @vite-ignore */ BURSTS)) as BurstsModule;

const tex = Texture.WHITE;
const TEXTURES = { glow: tex, star: tex, streak: tex, shard: tex, flame: tex, bubble: tex };
const AREA = TAG.hit | TAG.area | TAG.trigger;

type Drawn = [nova: boolean, x: number, y: number, radius: number, look: number];

function flushed(pending: PendingBursts, fallback: number): Drawn[] {
  const drawn: Drawn[] = [];
  pending.flush((...burst) => drawn.push(burst), fallback);
  return drawn;
}

describe('PendingBursts (a burst’s look from its first hit)', () => {
  it('names each burst by its first area hit within it; one no hit named takes the fallback', () => {
    const pending = new PendingBursts();
    // 冰霜新星 at the player, then the hub's 擊殺爆炸 where an enemy died.
    pending.queue(true, 960, 540, 300);
    pending.queue(false, 1400, 300, 80);
    // The blast's hit, then the nova's: each lies in its own burst only.
    pending.name(1420, 310, AREA, LOOK_SUMMON);
    pending.name(1000, 600, AREA | TAG.cold, LOOK_FIRE);
    // A later hit of the nova names nothing more.
    pending.name(990, 560, AREA | TAG.lightning, LOOK_FIRE);
    expect(flushed(pending, LOOK_PLAIN)).toEqual([
      [true, 960, 540, 300, LOOK_ICE],
      [false, 1400, 300, 80, LOOK_SUMMON],
    ]);
    // Flushed: nothing held. A nova that reached no one takes the fallback.
    expect(pending.size).toBe(0);
    pending.queue(true, 960, 540, 200);
    pending.name(960 + 200 + BURST_HIT_SLACK + 1, 540, AREA | TAG.lightning, LOOK_FIRE);
    expect(flushed(pending, LOOK_FIRE)).toEqual([[true, 960, 540, 200, LOOK_FIRE]]);
  });

  it('gives a hit where bursts overlap to the newest still unnamed', () => {
    const pending = new PendingBursts();
    pending.queue(false, 500, 500, 100);
    pending.queue(false, 520, 500, 100);
    pending.name(510, 500, AREA | TAG.lightning, LOOK_FIRE);
    pending.name(510, 500, AREA, LOOK_SUMMON);
    expect(flushed(pending, LOOK_PLAIN).map((burst) => burst[4])).toEqual([
      LOOK_SUMMON,
      LOOK_LIGHTNING,
    ]);
  });

  it('gives a burst no hit named the look last named for its kind and radius, else the fallback', () => {
    const pending = new PendingBursts();
    const looks = (fallback: number): number[] => flushed(pending, fallback).map((b) => b[4]);
    // 蜂巢's 焰蜂: a blast of radius 79 that hit is named fire, its source's look.
    pending.queue(false, 500, 500, 79);
    pending.name(510, 500, AREA, LOOK_FIRE);
    expect(looks(LOOK_SUMMON)).toEqual([LOOK_FIRE]);
    // Its next blasts hit no one: still fire. Another radius, or a nova of that radius, falls back.
    pending.queue(false, 900, 300, 79);
    pending.queue(false, 900, 300, 60);
    pending.queue(true, 960, 540, 79);
    expect(looks(LOOK_SUMMON)).toEqual([LOOK_FIRE, LOOK_SUMMON, LOOK_SUMMON]);
    // In one tick an unnamed blast takes the look named for its radius, even one queued later.
    pending.queue(false, 100, 100, 40);
    pending.queue(false, 1500, 800, 40);
    pending.name(1510, 800, AREA | TAG.cold, LOOK_SUMMON);
    expect(looks(LOOK_SUMMON)).toEqual([LOOK_ICE, LOOK_ICE]);
    // The newest named look wins; the oldest radii are forgotten past REMEMBERED_LOOKS.
    pending.queue(false, 500, 500, 79);
    pending.name(500, 500, AREA | TAG.lightning, LOOK_SUMMON);
    looks(LOOK_SUMMON);
    for (let i = 0; i < REMEMBERED_LOOKS; i++) {
      pending.queue(false, 0, 0, 200 + i);
      pending.name(0, 0, AREA, LOOK_PLAIN);
      looks(LOOK_SUMMON);
    }
    pending.queue(false, 0, 0, 79);
    pending.queue(false, 0, 0, 200 + REMEMBERED_LOOKS - 1);
    expect(looks(LOOK_SUMMON)).toEqual([LOOK_SUMMON, LOOK_PLAIN]);
  });

  it('holds at most MAX_PENDING_BURSTS a tick, and forgets them and their looks on clear', () => {
    const pending = new PendingBursts();
    for (let i = 0; i < MAX_PENDING_BURSTS + 5; i++) pending.queue(false, i, 0, 10);
    expect(pending.size).toBe(MAX_PENDING_BURSTS);
    pending.clear();
    expect(flushed(pending, LOOK_PLAIN)).toEqual([]);
    pending.queue(false, 0, 0, 10);
    pending.name(0, 0, AREA | TAG.cold, LOOK_PLAIN);
    flushed(pending, LOOK_PLAIN);
    pending.clear();
    pending.queue(false, 0, 0, 10);
    expect(flushed(pending, LOOK_FIRE).map((b) => b[4])).toEqual([LOOK_FIRE]);
  });
});

describe('Bursts in a look (V2)', () => {
  function setup() {
    const fx = new FxParticles({ glow: tex });
    const spawned: FxParticle[] = [];
    const spawn = fx.spawn.bind(fx);
    vi.spyOn(fx, 'spawn').mockImplementation((...args) => {
      const p = spawn(...args);
      if (p !== null) spawned.push(p);
      return p;
    });
    const rings = new RingLayer(new LightRamps());
    const shock = vi.spyOn(rings, 'shock');
    const blast = vi.spyOn(rings, 'blast');
    const bursts = new Bursts(fx, new FxParticles({ glow: tex }), TEXTURES, rings);
    return { bursts, spawned, shock, blast };
  }
  const ice = LOOK_COLORS[LOOK_ICE] as LookColors;
  const fire = LOOK_COLORS[LOOK_FIRE] as LookColors;

  it('rings a nova out to its radius in its colours, forced, and throws ice shards to its edge', () => {
    const { bursts, spawned, shock } = setup();
    bursts.lookNova(960, 540, 300, ice, true);
    expect(shock.mock.calls[0]?.slice(0, 4)).toEqual([960, 540, 300, ice.main]);
    expect(shock.mock.calls[0]?.[6]).toBe(true);
    const shards = spawned.filter((p) => p.group === FX_DEBRIS);
    expect(shards.length).toBeGreaterThan(10);
    expect(new Set(shards.map((p) => p.color1))).toEqual(new Set([ice.main]));
    expect(spawned.filter((p) => p.group === FX_FLASH)).toHaveLength(1);
    // Off the ice look: sparks, not shards.
    const other = setup();
    other.bursts.lookNova(960, 540, 300, fire, false);
    expect(other.spawned.some((p) => p.group === FX_DEBRIS)).toBe(false);
    expect(other.spawned.filter((p) => p.group === FX_SPARK).length).toBeGreaterThan(10);
  });

  it('flashes a blast, rings it to its radius in its colour and throws sparks', () => {
    const { bursts, spawned, blast } = setup();
    bursts.lookBlast(700, 400, 90, fire);
    expect(blast.mock.calls[0]?.slice(0, 5)).toEqual([700, 400, 90 * 1.05, fire.main, fire.deep]);
    expect(spawned.filter((p) => p.group === FX_FLASH)).toHaveLength(2);
    expect(spawned.filter((p) => p.group === FX_SPARK).length).toBeGreaterThan(3);
  });

  it('pops a poison spread’s green ring and raises bubbles', () => {
    const { bursts, spawned, shock } = setup();
    bursts.poisonSpread(800, 500, 150);
    expect(shock.mock.calls[0]?.slice(0, 4)).toEqual([800, 500, 150, COLORS.poison]);
    const bubbles = spawned.filter((p) => p.group === FX_BUBBLE);
    expect(bubbles.length).toBeGreaterThan(0);
    expect(bubbles.every((p) => p.color1 === COLORS.poison)).toBe(true);
  });
});
