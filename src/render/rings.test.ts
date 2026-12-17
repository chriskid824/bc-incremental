import { describe, expect, it } from 'vitest';
import { COLORS, CONSTRUCT_COLORS } from './palette';
import { RingLayer } from './rings';

interface Drawn {
  action: string;
  x: number | undefined;
  radius: number | undefined;
  /** The path's points, for a polygon (a plasma rim). */
  points: number[] | undefined;
  color: number;
}

/** What the layer drew this frame: each instruction's first shape and its colour. */
function drawn(rings: RingLayer): Drawn[] {
  return rings.view.context.instructions.map((instruction) => {
    const { path, style } = instruction.data as unknown as {
      path: {
        shapePath: {
          shapePrimitives: { shape: { x?: number; radius?: number; points?: number[] } }[];
        };
      };
      style: { color: number };
    };
    const shape = path.shapePath.shapePrimitives[0]?.shape;
    return {
      action: instruction.action,
      x: shape?.x,
      radius: shape?.radius,
      points: shape?.points,
      color: style.color,
    };
  });
}

/** The farthest and nearest a polygon's points lie from (x, y). */
function reach(points: number[], x: number, y: number): { min: number; max: number } {
  let min = Infinity;
  let max = 0;
  for (let i = 0; i < points.length; i += 2) {
    const d = Math.hypot((points[i] as number) - x, (points[i + 1] as number) - y);
    min = Math.min(min, d);
    max = Math.max(max, d);
  }
  return { min, max };
}

describe('RingLayer', () => {
  it('burns at most three full pandemic novas at once; the rest draw only a rim', () => {
    const rings = new RingLayer();
    const full = [];
    for (let i = 0; i < 6; i++) full.push(rings.nova(i * 10, 0, 250));
    expect(full).toEqual([true, true, true, false, false, false]);
    // A cascade of spreads replaces the oldest rims instead of piling them up: 3 full novas
    // (a fill, a band, two plasma rims and the dashes each) plus at most 10 rims (two strokes each).
    for (let i = 0; i < 40; i++) rings.nova(0, 0, 250);
    rings.update(16);
    expect(rings.view.context.instructions).toHaveLength(3 * 5 + 10 * 2);
  });

  it('frees nova slots once they burn out', () => {
    const rings = new RingLayer();
    for (let i = 0; i < 3; i++) rings.nova(0, 0, 250);
    expect(rings.nova(0, 0, 250)).toBe(false);
    rings.update(16);
    rings.update(1000);
    expect(rings.nova(0, 0, 250)).toBe(true);
    rings.clear();
    expect([rings.nova(0, 0, 250), rings.nova(0, 0, 250), rings.nova(0, 0, 250)]).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('caps drone impacts on their own: a new one replaces the oldest, never a nova', () => {
    const rings = new RingLayer();
    for (let i = 0; i < 3; i++) expect(rings.nova(0, 0, 250)).toBe(true);
    for (let i = 0; i < 10; i++) rings.nova(0, 0, 250);
    // A storm of impacts (a disc, two plasma rims and the dashes each), far past their cap of 24.
    for (let i = 0; i < 100; i++) rings.impact(i, 0, 40);
    rings.update(16);
    expect(rings.view.context.instructions).toHaveLength(3 * 5 + 10 * 2 + 24 * 4);
    // The novas still hold their slots; impacts burn out on their own.
    expect(rings.nova(0, 0, 250)).toBe(false);
    rings.update(400);
    expect(rings.view.context.instructions).toHaveLength(3 * 5 + 10 * 2);
  });

  it('draws the newest impacts, in hive green, growing to the splash radius', () => {
    const rings = new RingLayer();
    for (let i = 0; i < 30; i++) rings.impact(i * 100, 0, 40);
    rings.update(16);
    const discs = drawn(rings).filter((shape) => shape.action === 'fill');
    expect(discs).toHaveLength(24);
    expect(new Set(discs.map((disc) => disc.x))).toEqual(
      new Set(Array.from({ length: 24 }, (_, i) => (i + 6) * 100)),
    );
    for (const disc of discs) {
      expect(disc.color).toBe(CONSTRUCT_COLORS.hive.main);
      expect(disc.radius).toBeGreaterThan(0);
      expect(disc.radius).toBeLessThan(40);
    }
    rings.update(120);
    for (const disc of drawn(rings).filter((shape) => shape.action === 'fill')) {
      expect(disc.radius).toBeCloseTo(40, 6);
    }
  });

  it('rims an impact with a wavering ring in its colour, a white one and lighter dashes inside', () => {
    const rings = new RingLayer();
    rings.impact(500, 300, 40, 0x44ff88);
    rings.update(16);
    rings.update(120);
    const [disc, rim, white, dashes] = drawn(rings);
    expect([disc, rim, white, dashes].map((shape) => shape?.action)).toEqual([
      'fill',
      'stroke',
      'stroke',
      'stroke',
    ]);
    expect(rim?.color).toBe(0x44ff88);
    expect(white?.color).toBe(0xffffff);
    // The rim wavers round the splash radius, a few units in and out.
    const { min, max } = reach(rim?.points ?? [], 500, 300);
    expect(min).toBeLessThan(39);
    expect(max).toBeGreaterThan(41);
    expect(min).toBeGreaterThan(35);
    expect(max).toBeLessThan(45);
    // The dashes turn inside it, lighter than the rim.
    expect(dashes?.color).not.toBe(0x44ff88);
    const inner = reach(dashes?.points ?? [], 500, 300);
    expect(inner.max).toBeLessThan(min);
  });

  it("cracks a violet ring where 雷塔's discharge lands, capped on its own", () => {
    const rings = new RingLayer();
    for (let i = 0; i < 3; i++) expect(rings.nova(0, 0, 250)).toBe(true);
    // A storm of landings (a disc, two plasma rims and the dashes each), past their cap of 16:
    // the newest are kept and the novas keep their slots.
    for (let i = 0; i < 40; i++) rings.charge(i * 100, 0, 44);
    rings.update(16);
    expect(rings.view.context.instructions).toHaveLength(3 * 5 + 16 * 4);
    const landings = drawn(rings).filter(
      (shape) => shape.action === 'fill' && shape.color === COLORS.chain,
    );
    expect(new Set(landings.map((disc) => disc.x))).toEqual(
      new Set(Array.from({ length: 16 }, (_, i) => (i + 24) * 100)),
    );
    expect(rings.nova(0, 0, 250)).toBe(false);
    // Landings burn out sooner than novas.
    rings.update(480);
    expect(rings.view.context.instructions).toHaveLength(3 * 5 + 2);
  });

  it('opens a landing to its radius with a white crackle over its violet rim', () => {
    const rings = new RingLayer();
    rings.charge(400, 200, 44);
    rings.update(16);
    rings.update(90);
    const [disc, rim, white, dashes] = drawn(rings);
    expect(disc?.radius).toBeCloseTo(44, 6);
    expect(rim?.color).toBe(COLORS.chain);
    expect(white?.color).toBe(0xffffff);
    expect(dashes?.color).toBe(CONSTRUCT_COLORS.teslaTower.charge);
    for (const line of [rim, white]) {
      const { min, max } = reach(line?.points ?? [], 400, 200);
      expect(min).toBeLessThan(43);
      expect(max).toBeGreaterThan(45);
      expect(min).toBeGreaterThan(34);
      expect(max).toBeLessThan(54);
    }
  });
});
