import { describe, expect, it } from 'vitest';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../sim';
import { SIGNATURE_ZONE_CAP } from '../sim/caps';
import { cellAt, COMB_CELL } from './combLattice';
import { FloorLight, MARK_CAPS, MARK_CELL, MARK_CRACK, MARK_FROST, MARK_SEAR } from './floorLight';
import { LightRamps } from './lightRamp';
import { drawnLines, hottest, reach } from './testing';
import type { DrawnLine } from './testing';

const ORANGE = 0xff7a2f;
const ICE = 0x8fd8ff;

function setup() {
  let n = 0;
  // A fixed stream: the shapes are the test's to know.
  const random = (): number => (((n++ * 0.37 + 0.11) % 1) + 1) % 1;
  const floor = new FloorLight(new LightRamps(), random);
  /** Runs frames of 16 ms for `ms`, `hold` keeping its marks in each. */
  const run = (ms: number, hold?: () => void): DrawnLine[] => {
    for (let t = 0; t < ms; t += 16) {
      floor.begin();
      hold?.();
      floor.update(16);
    }
    return drawnLines(floor.view);
  };
  return { floor, run };
}

const heat = (lines: readonly DrawnLine[]): number => Math.max(0, ...lines.map(hottest));
/** How far from (x, y) the lines are lit. */
const litReach = (lines: readonly DrawnLine[], x: number, y: number): number =>
  Math.max(
    0,
    ...lines.flatMap((line) =>
      line.points.filter((p) => p.heat > 0.02).map((p) => Math.hypot(p.x - x, p.y - y)),
    ),
  );

describe('FloorLight: an explosion’s cracks', () => {
  it('open outward from the blast, cool and go out', () => {
    const { floor, run } = setup();
    floor.crack(500, 400, 60, ORANGE);
    const opening = run(16);
    const open = run(160);
    expect(litReach(opening, 500, 400)).toBeLessThan(litReach(open, 500, 400) * 0.6);
    expect(litReach(open, 500, 400)).toBeGreaterThan(50);
    const cooler = run(700);
    expect(heat(cooler)).toBeLessThan(heat(open) * 0.6);
    // The far ends go out first.
    expect(litReach(cooler, 500, 400)).toBeLessThanOrEqual(litReach(open, 500, 400));
    expect(run(1000)).toEqual([]);
    expect(floor.count(MARK_CRACK)).toBe(0);
  });

  it('thin out toward their ends', () => {
    const { floor, run } = setup();
    floor.crack(500, 400, 60, ORANGE);
    const [arm] = run(200);
    const points = (arm as DrawnLine).points;
    expect(points[points.length - 2]?.width).toBeLessThan((points[1]?.width ?? 0) * 0.7);
  });

  it('stay aglow while the fire zone laid on them burns, then go out', () => {
    const { floor, run } = setup();
    floor.crack(500, 400, 60, ORANGE);
    const hold = (): void => floor.hold(MARK_CRACK, 7, 500, 400, 50, ORANGE, 0.6);
    run(400, hold);
    // The zone took the explosion's own cracks over: no second mark.
    expect(floor.count(MARK_CRACK)).toBe(1);
    const held = run(3000, hold);
    expect(heat(held)).toBeGreaterThan(0.45);
    // Light runs out along them.
    expect(run(160, hold)).not.toEqual(held);
    expect(run(32)).toEqual([]);
  });

  it('are the zone’s own where no explosion left any', () => {
    const { floor, run } = setup();
    run(200, () => floor.hold(MARK_CRACK, 7, 500, 400, 50, ORANGE, 0.6));
    expect(floor.count(MARK_CRACK)).toBe(1);
    // A second zone gets its own.
    run(200, () => {
      floor.hold(MARK_CRACK, 7, 500, 400, 50, ORANGE, 0.6);
      floor.hold(MARK_CRACK, 8, 700, 400, 50, ORANGE, 0.6);
    });
    expect(floor.count(MARK_CRACK)).toBe(2);
  });
});

describe('FloorLight: caps', () => {
  it('leave room for the cracks of every fire zone beside fresh ones', () => {
    expect(MARK_CAPS[MARK_CRACK]).toBeGreaterThan(SIGNATURE_ZONE_CAP);
  });

  it('take the oldest mark for a new one, but never one a zone keeps', () => {
    const { floor, run } = setup();
    const cap = MARK_CAPS[MARK_CRACK];
    const hold = (): void => floor.hold(MARK_CRACK, 1, 0, 300, 60, ORANGE, 0.6);
    run(16, hold);
    for (let i = 0; i < cap + 5; i++) floor.crack(200 + i * 10, 300, 60, ORANGE);
    expect(floor.count(MARK_CRACK)).toBe(cap);
    const lines = run(16, hold);
    // The kept one is still there, the first new ones are not.
    expect(lines.some((line) => reach(line, 0, 300).max < 110)).toBe(true);
    expect(floor.count(MARK_CRACK)).toBe(cap);
  });

  it('turn a zone away rather than take another zone’s mark', () => {
    const { floor, run } = setup();
    const cap = MARK_CAPS[MARK_FROST];
    run(48, () => {
      for (let i = 0; i < cap + 3; i++) floor.hold(MARK_FROST, i, i * 100, 300, 60, ICE, 0.5);
    });
    expect(floor.count(MARK_FROST)).toBe(cap);
  });

  it('hold a full floor in one frame', () => {
    const { floor, run } = setup();
    const lines = run(64, () => {
      for (let i = 0; i < MARK_CAPS[MARK_CRACK]; i++) {
        floor.hold(MARK_CRACK, i, i * 60, 300, 90, ORANGE, 0.6);
      }
      for (let i = 0; i < MARK_CAPS[MARK_FROST]; i++) {
        floor.hold(MARK_FROST, 100 + i, i * 120, 800, 300, ICE, 0.5);
      }
    });
    // Every mark's middle is lit.
    for (const [x, y] of [
      [0, 300],
      [(MARK_CAPS[MARK_CRACK] - 1) * 60, 300],
      [(MARK_CAPS[MARK_FROST] - 1) * 120, 800],
    ] as const) {
      expect(lines.some((line) => reach(line, x, y).min < 30)).toBe(true);
    }
  });
});

describe('FloorLight: frost and sears', () => {
  it('grow a fern out to its radius, which melts', () => {
    const { floor, run } = setup();
    floor.frost(300, 300, 100, ICE);
    const small = litReach(run(16), 300, 300);
    const grown = litReach(run(320), 300, 300);
    expect(small).toBeLessThan(grown);
    expect(grown).toBeGreaterThan(75);
    expect(grown).toBeLessThan(105);
    expect(run(1200)).toEqual([]);
  });

  it('sear the floor for half a second', () => {
    const { floor, run } = setup();
    floor.sear(300, 300, 80, 0xb98cff);
    expect(heat(run(100))).toBeGreaterThan(0.5);
    expect(floor.count(MARK_SEAR)).toBe(1);
    expect(run(520)).toEqual([]);
  });
});

describe('FloorLight: the comb', () => {
  const CX = ARENA_WIDTH / 2;
  const CY = ARENA_HEIGHT / 2;

  it('lights the cell an impact fell in, then the six round it, dimmer', () => {
    const { floor, run } = setup();
    floor.cells(CX + 300, CY + 210, 0x9be05a);
    const at = cellAt(CX + 300, CY + 210, CX, CY, COMB_CELL);
    const [cell, ...none] = run(32);
    expect(none).toEqual([]);
    expect(reach(cell as DrawnLine, at.x, at.y).max).toBeCloseTo(COMB_CELL - 5, 2);
    const all = run(48);
    expect(all).toHaveLength(7);
    for (const line of all.slice(1))
      expect(hottest(line)).toBeLessThan(hottest(all[0] as DrawnLine));
  });

  it('starts a cell over when it is hit again, and lights none under the core', () => {
    const { floor, run } = setup();
    floor.cells(CX + 300, CY + 210, 0x9be05a);
    run(300);
    floor.cells(CX + 304, CY + 214, 0x9be05a);
    expect(floor.count(MARK_CELL)).toBe(1);
    run(400);
    expect(floor.count(MARK_CELL)).toBe(1);
    const other = setup();
    other.floor.cells(CX, CY, 0x9be05a);
    // The cell in the middle is the hive's own; its six neighbours lie outside it.
    expect(other.run(32)).toEqual([]);
    expect(other.run(64)).toHaveLength(6);
  });
});

describe('FloorLight.clear', () => {
  it('forgets every mark', () => {
    const { floor, run } = setup();
    floor.crack(500, 400, 60, ORANGE);
    run(32);
    floor.clear();
    expect(floor.count(MARK_CRACK)).toBe(0);
    expect(drawnLines(floor.view)).toEqual([]);
  });
});
