/**
 * 雷塔's arena (gd §11.5 「黑紫，電路格線，連鎖經過的走線會亮起」): the circuit's layout, shared by
 * the static backdrop (createCircuitBackdrop, src/render/backdrop.ts) and the trace lights
 * (CircuitTraceLayer), which light the circuit's grid along the way a chain jump took.
 *
 * The circuit is a grid of CIRCUIT_STEP cells round the arena's center. Its traces are runs along
 * the grid lines, a few cells long, each ending in a pad; which runs exist is a fixed hash of the
 * grid crossing, so every run draws the same board. The center's ring of cells is kept clear for
 * the construct: no trace starts or ends in it.
 */

import { Graphics } from 'pixi.js';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../sim';

/** The circuit's grid step, in arena units. */
export const CIRCUIT_STEP = 40;
/** No trace starts within this many units of the center (the construct and its coils). */
const CLEAR_RADIUS = 110;

/** One trace: from grid crossing (x0, y0) to (x1, y1), horizontal or vertical. */
export interface Trace {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
}

/** A small integer hash of a grid crossing (i, j) and a salt, in [0, 1). */
function hash(i: number, j: number, salt: number): number {
  let h = (i * 374761393 + j * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * The circuit's traces: from about a third of the grid crossings, a run of 2 to 5 cells to the
 * right or down, and at its end, half the time, a turn of 1 to 3 cells the other way.
 */
export function circuitTraces(): Trace[] {
  const cx = ARENA_WIDTH / 2;
  const cy = ARENA_HEIGHT / 2;
  const traces: Trace[] = [];
  const iMax = Math.ceil(cx / CIRCUIT_STEP);
  const jMax = Math.ceil(cy / CIRCUIT_STEP);
  for (let i = -iMax; i <= iMax; i++) {
    for (let j = -jMax; j <= jMax; j++) {
      if (hash(i, j, 1) > 0.3) continue;
      const x0 = cx + i * CIRCUIT_STEP;
      const y0 = cy + j * CIRCUIT_STEP;
      if (Math.hypot(x0 - cx, y0 - cy) < CLEAR_RADIUS) continue;
      const across = hash(i, j, 2) < 0.5;
      const len = (2 + Math.floor(hash(i, j, 3) * 4)) * CIRCUIT_STEP;
      const x1 = across ? x0 + len : x0;
      const y1 = across ? y0 : y0 + len;
      const clear = (x: number, y: number): boolean => Math.hypot(x - cx, y - cy) >= CLEAR_RADIUS;
      // A run or turn that would end by the tower is left out.
      if (!clear(x1, y1)) continue;
      traces.push({ x0, y0, x1, y1 });
      if (hash(i, j, 4) < 0.5) {
        const turn = (1 + Math.floor(hash(i, j, 5) * 3)) * CIRCUIT_STEP;
        const sign = hash(i, j, 6) < 0.5 ? -1 : 1;
        const x2 = across ? x1 : x1 + sign * turn;
        const y2 = across ? y1 + sign * turn : y1;
        if (clear(x2, y2)) traces.push({ x0: x1, y0: y1, x1: x2, y1: y2 });
      }
    }
  }
  return traces;
}

/** (v) snapped to the nearest grid line through the center along its axis. */
function snap(v: number, center: number): number {
  return center + Math.round((v - center) / CIRCUIT_STEP) * CIRCUIT_STEP;
}

/** How long a lit path stays, and the most at once (the oldest gives way). */
const LIGHT_MS = 420;
const MAX_LIGHTS = 64;

interface Light {
  x0: number;
  y0: number;
  /** The corner: across first, then along. */
  xc: number;
  yc: number;
  x1: number;
  y1: number;
  ageMs: number;
}

/**
 * The trace lights: each chain jump lights the grid between its ends, snapped to the circuit's
 * lines, across then along, fading over LIGHT_MS; redrawn into one additive Graphics a frame.
 */
export class CircuitTraceLayer {
  readonly view = new Graphics({ label: 'circuit-lights' });
  private readonly lights: Light[] = [];
  private readonly pool: Light[] = [];

  constructor(
    private readonly color: number,
    private readonly core: number,
  ) {
    this.view.blendMode = 'add';
  }

  /** A jump from (fromX, fromY) to (toX, toY). */
  add(fromX: number, fromY: number, toX: number, toY: number): void {
    const cx = ARENA_WIDTH / 2;
    const cy = ARENA_HEIGHT / 2;
    let light: Light;
    if (this.lights.length >= MAX_LIGHTS) light = this.lights.shift() as Light;
    else light = this.pool.pop() ?? { x0: 0, y0: 0, xc: 0, yc: 0, x1: 0, y1: 0, ageMs: 0 };
    light.x0 = snap(fromX, cx);
    light.y0 = snap(fromY, cy);
    light.x1 = snap(toX, cx);
    light.y1 = snap(toY, cy);
    light.xc = light.x1;
    light.yc = light.y0;
    light.ageMs = 0;
    this.lights.push(light);
  }

  clear(): void {
    for (const light of this.lights) this.pool.push(light);
    this.lights.length = 0;
    this.view.clear();
  }

  update(dt: number): void {
    const g = this.view;
    g.clear();
    let kept = 0;
    for (const light of this.lights) {
      light.ageMs += dt;
      if (light.ageMs >= LIGHT_MS) {
        this.pool.push(light);
        continue;
      }
      this.lights[kept++] = light;
      const fade = 1 - light.ageMs / LIGHT_MS;
      const a = fade * fade;
      const path = [light.x0, light.y0, light.xc, light.yc, light.x1, light.y1];
      g.poly(path, false).stroke({ width: 6, color: this.color, alpha: 0.18 * a });
      g.poly(path, false).stroke({ width: 2, color: this.color, alpha: 0.7 * a });
      g.poly(path, false).stroke({ width: 1, color: this.core, alpha: 0.5 * a });
      g.rect(light.xc - 3, light.yc - 3, 6, 6).fill({ color: this.core, alpha: 0.6 * a });
    }
    this.lights.length = kept;
  }
}
