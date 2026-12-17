import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ArcLayer } from './arcs';

/** Stroke widths drawn by the layer's last update, in draw order. */
function strokeWidths(arcs: ArcLayer): number[] {
  const widths: number[] = [];
  for (const instruction of arcs.view.context.instructions) {
    if (instruction.action === 'stroke') widths.push(instruction.data.style.width);
  }
  return widths;
}

describe('ArcLayer', () => {
  it('caps live bolts, replacing the oldest', () => {
    const arcs = new ArcLayer();
    for (let i = 0; i < 200; i++) arcs.add(0, 0, 200, 0, 1);
    arcs.update(16);
    // Four strokes per bolt, four more for a fork: 120 bolts at most.
    const strokes = strokeWidths(arcs).length;
    expect(strokes).toBeGreaterThanOrEqual(120 * 4);
    expect(strokes).toBeLessThanOrEqual(120 * 8);
  });

  it('keeps a new bolt on screen through a slow first frame, then lets it fade out', () => {
    const arcs = new ArcLayer();
    arcs.add(0, 0, 40, 0, 1);
    arcs.update(500);
    expect(strokeWidths(arcs)).toHaveLength(4);
    arcs.update(500);
    expect(strokeWidths(arcs)).toHaveLength(0);
  });

  it('leaves an afterglow once a bolt has struck: its shape held still, two strokes, fading out', () => {
    const arcs = new ArcLayer();
    arcs.add(0, 0, 40, 0, 1);
    arcs.update(16);
    arcs.update(170);
    const firstPath = (): string =>
      JSON.stringify(
        (arcs.view.context.instructions[0]?.data as { path: { instructions: unknown } }).path
          .instructions,
      );
    const shape = firstPath();
    // Past its 180 ms: two strokes, a wide faint band and a thin line, in the bolt's last shape.
    arcs.update(20);
    const glow = arcs.view.context.instructions.filter((i) => i.action === 'stroke');
    expect(glow).toHaveLength(2);
    expect(firstPath()).toBe(shape);
    const alphaAt = (): number =>
      (arcs.view.context.instructions[0] as { data: { style: { alpha: number } } }).data.style
        .alpha;
    const early = alphaAt();
    arcs.update(100);
    expect(alphaAt()).toBeLessThan(early);
    arcs.update(200);
    expect(strokeWidths(arcs)).toHaveLength(0);
  });

  it('draws later chain jumps thinner', () => {
    const widest = (chainIndex: number): number => {
      const arcs = new ArcLayer();
      // Short bolts never fork, so the strokes are exactly the bolt's four layers.
      arcs.add(0, 0, 40, 0, chainIndex);
      arcs.update(16);
      return Math.max(...strokeWidths(arcs));
    };
    expect(widest(2)).toBeLessThan(widest(1));
    expect(widest(4)).toBeLessThan(widest(2));
    expect(widest(50)).toBeGreaterThan(0);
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
