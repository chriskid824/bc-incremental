import { describe, expect, it } from 'vitest';
import { LightRamps } from './lightRamp';
import { COLORS, CONSTRUCT_COLORS } from './palette';
import { RingLayer } from './rings';
import { drawnLines, hottest, middle, reach, widest } from './testing';
import type { DrawnLine } from './testing';

const ramps = new LightRamps();
/** A colour's row as the mesh holds it (32-bit). */
const row = (color: number): number => Math.fround(ramps.row(color));
const drawn = (rings: RingLayer): DrawnLine[] => drawnLines(rings.view);
/** The lines of `color`'s light, no hazes. */
const lit = (rings: RingLayer, color: number): DrawnLine[] =>
  drawn(rings).filter((line) => !line.haze && line.row === row(color));
/** The hazes round the rings. */
const hazes = (rings: RingLayer): DrawnLine[] => drawn(rings).filter((line) => line.haze);

/** Lines of a full nova (its wall, two rims and 16 dashes), an impact and a landing in full. */
const NOVA_LINES = 1 + 2 + 16;
const IMPACT_LINES = 1 + 1 + 8;
const CHARGE_LINES = 1 + 2 + 10;

describe('RingLayer', () => {
  it('burns at most three full pandemic novas at once; the rest draw only a rim', () => {
    const rings = new RingLayer(ramps);
    const full = [];
    for (let i = 0; i < 6; i++) full.push(rings.nova(i * 10, 0, 250));
    expect(full).toEqual([true, true, true, false, false, false]);
    // A cascade of spreads replaces the oldest rims instead of piling them up: 3 full novas plus
    // at most 10 rims, a line each.
    for (let i = 0; i < 40; i++) rings.nova(0, 0, 250);
    rings.update(16);
    expect(drawn(rings)).toHaveLength(3 * NOVA_LINES + 10);
  });

  it('frees nova slots once they burn out', () => {
    const rings = new RingLayer(ramps);
    for (let i = 0; i < 3; i++) rings.nova(0, 0, 250);
    expect(rings.nova(0, 0, 250)).toBe(false);
    rings.update(16);
    rings.update(1000);
    expect(rings.nova(0, 0, 250)).toBe(true);
    rings.clear();
    expect(drawn(rings)).toHaveLength(0);
    expect([rings.nova(0, 0, 250), rings.nova(0, 0, 250), rings.nova(0, 0, 250)]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('grows a shockwave to its radius in its colour, brighter on one side, thinning and cooling', () => {
    const rings = new RingLayer(ramps);
    rings.shock(500, 300, 200, 0x44ff88, 9, 320);
    rings.update(16);
    rings.update(60);
    const early = lit(rings, 0x44ff88)[0] as DrawnLine;
    const heats = early.points.map((p) => p.heat);
    expect(Math.min(...heats)).toBeLessThan(0.6 * Math.max(...heats));
    expect(hazes(rings)).toHaveLength(1);
    rings.update(200);
    const late = lit(rings, 0x44ff88)[0] as DrawnLine;
    expect(middle(late)).toEqual({ x: 500, y: 300 });
    expect(reach(late, 500, 300).max).toBeLessThanOrEqual(200);
    expect(reach(late, 500, 300).max).toBeGreaterThan(reach(early, 500, 300).max);
    expect(hottest(late)).toBeLessThan(hottest(early));
    expect(widest(late)).toBeLessThan(widest(early));
  });

  it('sheds the shockwaves’ hazes in a crowd, and drops the ones past 40 unless forced', () => {
    const rings = new RingLayer(ramps);
    for (let i = 0; i < 60; i++) rings.shock(i * 100, 0, 80, 0xffffff, 9, 320);
    rings.update(16);
    expect(hazes(rings)).toHaveLength(0);
    const middles = (): (number | undefined)[] => lit(rings, 0xffffff).map((l) => middle(l).x);
    expect(middles()).toEqual(Array.from({ length: 40 }, (_, i) => i * 100));
    rings.shock(9900, 0, 80, 0xffffff, 9, 320, true);
    rings.update(16);
    expect(middles()).toEqual([...Array.from({ length: 39 }, (_, i) => (i + 1) * 100), 9900]);
  });

  it('blasts two rings off each other’s middle in a patchy haze, out to about its radius', () => {
    const rings = new RingLayer(ramps);
    rings.blast(500, 300, 90, 0xff7a2f, 0xc2340f, 9);
    rings.update(16);
    rings.update(200);
    const [one, two, ...rest] = lit(rings, 0xff7a2f) as [DrawnLine, DrawnLine];
    expect(rest).toHaveLength(0);
    const [a, b] = [middle(one), middle(two)];
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(20);
    expect((a.x + b.x) / 2).toBeCloseTo(500, 1);
    expect((a.y + b.y) / 2).toBeCloseTo(300, 1);
    for (const line of [one, two]) {
      expect(reach(line, 500, 300).max).toBeGreaterThan(90);
      expect(reach(line, 500, 300).max).toBeLessThan(110);
    }
    const [haze] = hazes(rings) as [DrawnLine];
    expect(haze.row).toBe(row(0xc2340f));
    const heats = haze.points.map((p) => p.heat);
    expect(Math.min(...heats)).toBeLessThan(0.6 * Math.max(...heats));
    rings.update(400);
    expect(drawn(rings)).toHaveLength(0);
  });

  it('draws many blasts at once as one ring each, the newest replacing the oldest past 16', () => {
    const rings = new RingLayer(ramps);
    for (let i = 0; i < 30; i++) rings.blast(i * 1000, 0, 60, 0xff7a2f, 0xc2340f, 9);
    rings.update(16);
    expect(hazes(rings)).toHaveLength(0);
    expect(lit(rings, 0xff7a2f).map((line) => middle(line).x)).toEqual(
      Array.from({ length: 16 }, (_, i) => (i + 14) * 1000),
    );
  });

  it('caps drone impacts on their own: a new one replaces the oldest, never a nova', () => {
    const rings = new RingLayer(ramps);
    for (let i = 0; i < 3; i++) expect(rings.nova(0, 0, 250)).toBe(true);
    for (let i = 0; i < 10; i++) rings.nova(0, 0, 250);
    // A storm of impacts, far past their cap of 24.
    for (let i = 0; i < 100; i++) rings.impact(i, 0, 40);
    rings.update(16);
    expect(drawn(rings)).toHaveLength(3 * NOVA_LINES + 10 + 24 * IMPACT_LINES);
    // The novas still hold their slots; impacts burn out on their own.
    expect(rings.nova(0, 0, 250)).toBe(false);
    rings.update(400);
    expect(drawn(rings)).toHaveLength(3 * NOVA_LINES + 10);
  });

  it('draws the newest impacts, in hive green, growing to the splash radius', () => {
    const rings = new RingLayer(ramps);
    for (let i = 0; i < 30; i++) rings.impact(i * 100, 0, 40);
    rings.update(16);
    const rims = (): DrawnLine[] => lit(rings, CONSTRUCT_COLORS.hive.main);
    expect(rims().map((rim) => Math.round(middle(rim).x / 100))).toEqual(
      Array.from({ length: 24 }, (_, i) => i + 6),
    );
    for (const rim of rims()) {
      const { x, y } = middle(rim);
      expect(reach(rim, x, y).max).toBeLessThan(40);
    }
    rings.update(120);
    for (const rim of rims()) expect(reach(rim, middle(rim).x, 0).max).toBeGreaterThan(39);
  });

  it('rims an impact with a wavering ring in its colour over its haze, lighter dashes inside', () => {
    const rings = new RingLayer(ramps);
    rings.impact(500, 300, 40, 0x44ff88);
    rings.update(16);
    rings.update(120);
    const [haze, rim, ...dashes] = drawn(rings) as [DrawnLine, DrawnLine, ...DrawnLine[]];
    expect([haze.haze, haze.row]).toEqual([true, row(0x44ff88)]);
    expect([rim.haze, rim.row]).toEqual([false, row(0x44ff88)]);
    // The rim wavers round the splash radius, a few units in and out.
    const { min, max } = reach(rim, 500, 300);
    expect(min).toBeLessThan(39);
    expect(max).toBeGreaterThan(41);
    expect(min).toBeGreaterThan(35);
    expect(max).toBeLessThan(45);
    // The dashes turn inside it, lighter than the rim.
    expect(dashes).toHaveLength(8);
    for (const dash of dashes) {
      expect(dash.row).not.toBe(row(0x44ff88));
      expect(reach(dash, 500, 300).max).toBeLessThan(min);
    }
  });

  it("cracks a violet ring where 雷塔's discharge lands, capped on its own", () => {
    const rings = new RingLayer(ramps);
    for (let i = 0; i < 3; i++) expect(rings.nova(0, 0, 250)).toBe(true);
    // A storm of landings past their cap of 16: the newest are kept and the novas keep their slots.
    for (let i = 0; i < 40; i++) rings.charge(i * 1000, 0, 44);
    rings.update(16);
    expect(drawn(rings)).toHaveLength(3 * NOVA_LINES + 16 * CHARGE_LINES);
    const landings = lit(rings, COLORS.chain).map((line) => Math.round(middle(line).x / 1000));
    expect(landings).toEqual(Array.from({ length: 32 }, (_, i) => Math.floor(i / 2) + 24));
    expect(rings.nova(0, 0, 250)).toBe(false);
    // Landings burn out sooner than novas.
    rings.update(480);
    expect(drawn(rings)).toHaveLength(3 * NOVA_LINES + 1);
  });

  it('opens a landing to its radius with two kinked violet rims that snap to new shapes', () => {
    const rings = new RingLayer(ramps);
    rings.charge(400, 200, 44);
    rings.update(16);
    rings.update(95);
    const rims = lit(rings, COLORS.chain);
    expect(rims).toHaveLength(2);
    for (const rim of rims) {
      const { min, max } = reach(rim, 400, 200);
      expect(max - min).toBeGreaterThan(4);
      expect(min).toBeGreaterThan(32);
      expect(max).toBeLessThan(54);
    }
    const shape = JSON.stringify(rims[0]?.points.map((p) => [p.x, p.y]));
    rings.update(40);
    expect(JSON.stringify(lit(rings, COLORS.chain)[0]?.points.map((p) => [p.x, p.y]))).not.toBe(
      shape,
    );
  });
});
