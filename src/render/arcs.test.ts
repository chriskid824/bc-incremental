import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AFTERGLOW_MS, ArcLayer, ARC_MS, MAX_ARCS } from './arcs';
import { LightRamps } from './lightRamp';
import { COLORS } from './palette';
import { drawnLines, hottest, widest } from './testing';
import type { DrawnLine } from './testing';

const ramps = new LightRamps();
const VIOLET = Math.fround(ramps.row(COLORS.chain));

/** The bolts' own lines: from end to end, in the chain's violet, no haze. */
const beams = (arcs: ArcLayer): DrawnLine[] =>
  drawnLines(arcs.view).filter((line) => !line.haze && line.row === VIOLET);
/** How far the farthest of a line's points (its dark ends aside) moved from `a` to `b`. */
const moved = (a: DrawnLine, b: DrawnLine): number =>
  Math.max(
    ...a.points.slice(1, -1).map((p, i) => {
      const q = b.points[i + 1] ?? { x: Infinity, y: 0 };
      return Math.hypot(q.x - p.x, q.y - p.y);
    }),
  );

describe('ArcLayer', () => {
  it('draws a bolt as a white-hot line of the chain’s violet in a wide haze, branches beside it', () => {
    const arcs = new ArcLayer(ramps);
    arcs.add(0, 0, 400, 0, 1);
    arcs.update(16);
    const [haze, main, ...others] = drawnLines(arcs.view);
    if (haze === undefined || main === undefined) throw new Error('no bolt');
    expect(haze.haze).toBe(true);
    expect(main.haze).toBe(false);
    expect(main.row).toBe(VIOLET);
    expect(widest(haze)).toBeGreaterThan(1.5 * widest(main));
    expect(hottest(main)).toBeGreaterThan(0.75);
    // Its ends lie on the enemies it jumps between (the first and last points are the caps').
    expect(main.points[1]).toMatchObject({ x: 0, y: 0 });
    expect(main.points.at(-2)).toMatchObject({ x: 400, y: 0 });
    expect(others.length).toBeGreaterThan(5);
    // Branches cool to their tips.
    const branch = others.at(-1) as DrawnLine;
    expect(branch.points.at(-2)?.heat).toBeLessThan(branch.points[1]?.heat as number);
  });

  it('caps live bolts, replacing the oldest', () => {
    const arcs = new ArcLayer(ramps);
    for (let i = 0; i < 200; i++) arcs.add(0, i, 50, i, 1);
    expect(arcs.size).toBe(MAX_ARCS);
    arcs.update(16);
    // Jumps this short have no branches: one line a bolt.
    const rows = beams(arcs).map((line) => line.points[1]?.y);
    expect(rows).toEqual(Array.from({ length: MAX_ARCS }, (_, i) => 200 - MAX_ARCS + i));
  });

  it('sheds the branches of a crowded volley’s bolts, not the bolts', () => {
    const arcs = new ArcLayer(ramps);
    for (let i = 0; i < 60; i++) arcs.add(0, i, 400, i, 1);
    arcs.update(16);
    const lines = beams(arcs);
    const from = (y: number): number => lines.filter((line) => line.points[1]?.y === y).length;
    expect(from(0)).toBeGreaterThan(1);
    for (let i = 40; i < 60; i++) expect(from(i)).toBe(1);
  });

  it('flickers: rolls a new shape every few frames while it lives, and none after', () => {
    const arcs = new ArcLayer(ramps);
    arcs.add(0, 0, 400, 0, 1);
    arcs.update(16);
    const first = beams(arcs)[0] as DrawnLine;
    arcs.update(10);
    expect(moved(first, beams(arcs)[0] as DrawnLine)).toBeLessThan(0.01);
    arcs.update(40);
    expect(moved(first, beams(arcs)[0] as DrawnLine)).toBeGreaterThan(1);
  });

  it('keeps a new bolt on screen through a slow first frame, then lets it fade out', () => {
    const arcs = new ArcLayer(ramps);
    arcs.add(0, 0, 40, 0, 1);
    arcs.update(500);
    expect(beams(arcs)).toHaveLength(1);
    arcs.update(500);
    expect(drawnLines(arcs.view)).toHaveLength(0);
    expect(arcs.size).toBe(0);
  });

  it('leaves an afterglow once a bolt has struck: its last shape held still, cooling and thinner', () => {
    const arcs = new ArcLayer(ramps);
    arcs.add(0, 0, 400, 0, 1);
    arcs.update(16);
    arcs.update(ARC_MS - 20);
    const struck = beams(arcs)[0] as DrawnLine;
    arcs.update(20);
    const glow = beams(arcs)[0] as DrawnLine;
    expect(moved(struck, glow)).toBeLessThan(0.01);
    expect(hottest(glow)).toBeLessThan(hottest(struck));
    expect(widest(glow)).toBeLessThan(widest(struck));
    arcs.update(AFTERGLOW_MS / 2);
    const later = beams(arcs)[0] as DrawnLine;
    expect(moved(struck, later)).toBeLessThan(0.01);
    expect(hottest(later)).toBeLessThan(hottest(glow));
    arcs.update(AFTERGLOW_MS);
    expect(drawnLines(arcs.view)).toHaveLength(0);
  });

  it('draws later chain jumps thinner', () => {
    const beam = (chainIndex: number): number => {
      const arcs = new ArcLayer(ramps);
      arcs.add(0, 0, 40, 0, chainIndex);
      arcs.update(16);
      return Math.max(...beams(arcs).map(widest));
    };
    expect(beam(2)).toBeLessThan(beam(1));
    expect(beam(4)).toBeLessThan(beam(2));
    expect(beam(50)).toBeGreaterThan(0);
  });

  it('is empty again after clear()', () => {
    const arcs = new ArcLayer(ramps);
    arcs.add(0, 0, 400, 0, 1);
    arcs.update(16);
    arcs.clear();
    expect(arcs.size).toBe(0);
    expect(drawnLines(arcs.view)).toHaveLength(0);
  });
});

/** Comments blanked out, so only code is read. */
const code = (source: string): string =>
  source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/.*$/gm, '$1');

describe('the renderer’s hit arcs', () => {
  // The Renderer needs a canvas, so its routing of a hit is read from its source.
  const source = code(readFileSync(new URL('renderer.ts', import.meta.url), 'utf8'));

  it('draws a bolt for every hit that comes from a point, a jump’s or a chainBolt’s arc’d first hit, as wide as a first jump’s (E7)', () => {
    // Planted bug: the arc kept to the jumps (chainIndex > 0), so an arc'd first hit draws none.
    expect(source).toMatch(
      /if \(event\.fromX !== null && event\.fromY !== null\) \{\s*this\.arcs\.add\(event\.fromX, event\.fromY, x, y, Math\.max\(1, event\.chainIndex\)\);\s*this\.circuitLights\?\.add\(event\.fromX, event\.fromY, x, y\);\s*this\.bursts\.chain\(x, y\);\s*\} else if \(!crit\) \{/,
    );
  });

  it('draws 三相雷’s discharge as a first jump’s bolt from the coils to its target’s hit', () => {
    // Planted bugs: the discharge event dropped (雷塔's attack draws nothing); its list never
    // cleared, so a later hit on the same enemy draws a discharge.
    expect(source).toMatch(
      /case 'discharge':\s*(\/\/[^\n]*\s*)*this\.discharges\.push\(event\.targetId\);/,
    );
    expect(source).toMatch(
      /const discharge = event\.chainIndex === 0 \? this\.discharges\.indexOf\(event\.targetId\) : -1;/,
    );
    expect(source).toMatch(/this\.arcs\.add\(fromX, fromY, x, y, 1\);/);
    expect(source).toMatch(/this\.discharges\.length = 0;\s*\}\n/);
  });
});
