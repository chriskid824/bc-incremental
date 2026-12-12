import { describe, expect, it } from 'vitest';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../sim';
import { CIRCUIT_STEP, CircuitTraceLayer, circuitTraces } from './circuit';

describe('circuitTraces', () => {
  it('draws the same board every time, on the grid, each run straight', () => {
    // Planted bugs: a random board; a trace off the grid lines; a diagonal run.
    const traces = circuitTraces();
    expect(traces.length).toBeGreaterThan(50);
    expect(circuitTraces()).toEqual(traces);
    const cx = ARENA_WIDTH / 2;
    const cy = ARENA_HEIGHT / 2;
    for (const t of traces) {
      for (const v of [t.x0 - cx, t.x1 - cx, t.y0 - cy, t.y1 - cy]) {
        expect(Math.abs(v % CIRCUIT_STEP)).toBe(0);
      }
      expect(t.x0 === t.x1 || t.y0 === t.y1).toBe(true);
    }
  });

  it('starts no run by the tower', () => {
    // Planted bug: the clear radius dropped, so traces start under the coils.
    const cx = ARENA_WIDTH / 2;
    const cy = ARENA_HEIGHT / 2;
    const near = circuitTraces().filter((t) => Math.hypot(t.x0 - cx, t.y0 - cy) < 60);
    expect(near).toEqual([]);
  });
});

describe('CircuitTraceLayer', () => {
  it('lights a jump and lets it fade', () => {
    const layer = new CircuitTraceLayer(0xb48cff, 0xffffff);
    layer.add(100, 100, 300, 260);
    layer.update(16);
    expect(layer.view.bounds.width).toBeGreaterThan(0);
    layer.update(1000);
    layer.update(16);
    expect(layer.view.bounds.width).toBe(0);
  });
});
