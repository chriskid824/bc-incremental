/**
 * The light on the floor, under the crowd, in lines of light (src/render/lightLines.ts): what the
 * skills leave there (2026-12-26, after the red-hot cracks and the frosted ground of the reference
 * Hoshi sent), and the rims the wide zones draw into it (src/render/auraRing.ts):
 *
 * - Cracks: an explosion splits the ground (熔核's bombs): its cracks open outward white-hot and
 *   cool through their colour from the tips in. A fire zone burning where they are keeps them
 *   aglow, light running out along them, for as long as it burns.
 * - Frost: a shatter or an ice nova grows a six-armed fern over the floor (霜晶), white where it
 *   grows, which then melts; a frost zone keeps one.
 * - Sears: 雷塔's discharge runs off over the floor from where it lands, thin and crooked, gone
 *   in half a second.
 * - Cells: 蜂巢's comb lights up under an impact: the cell it hit, then its neighbours.
 *
 * Shapes come from src/render/veins.ts. Each kind has a cap; a new mark past it takes the place of
 * the oldest one no zone keeps, and a zone finds no room rather than taking one's. A frame opens
 * with begin; the zone layers then hold their marks and draw their rims, and update draws the marks
 * and ends it. All of it is one additive draw call.
 */

import type { Mesh } from 'pixi.js';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../sim';
import { cellAt, COMB_CELL } from './combLattice';
import { easeOutCubic } from './constructs/shared';
import { LightLines } from './lightLines';
import type { LightRamps } from './lightRamp';
import { defaultRandom } from './random';
import type { RenderRandom } from './random';
import { ageStep } from './timing';
import { CURRENT, growCracks, growFern, LAVA, newVeins } from './veins';
import type { Vein, VeinShape } from './veins';

export const MARK_CRACK = 0;
export const MARK_FROST = 1;
export const MARK_SEAR = 2;
export const MARK_CELL = 3;

/** Marks of each kind at once: MARK_CRACK's leave room beside every fire zone (16). */
export const MARK_CAPS = [26, 14, 12, 20] as const;
const CAPACITY = 12000;

/** How long each kind takes to run out to its edge, and to go out. */
const GROW_MS = [110, 240, 60, 0] as const;
const LIFE_MS = [1500, 1150, 560, 620] as const;
/** Width of each kind's lines in the middle, dark to dark, at a mark REFERENCE_RADIUS wide. */
const WIDTH = [27, 12, 12, 12] as const;
const REFERENCE_RADIUS = 66;
/** How much thinner a line is at the mark's edge than in its middle. */
const TAPER = 0.62;
/** The way a mark's light goes in at the edge it is growing from, as a share of its radius. */
const FRONT = 0.14;
/** Light runs out along a kept crack: how fast (radians a ms) and how close together. */
const FLOW_SPEED = 0.0062;
const FLOW_SPREAD = 7;

/** A comb cell lights this long after the one that was hit, and this much less. */
const CELL_DELAY_MS = 55;
const CELL_NEIGHBOUR = 0.42;
/** Its walls lie just inside the lattice's (createHiveBackdrop, src/render/backdrop.ts). */
const CELL_WALL = COMB_CELL - 5;
/** No comb is drawn this close to the middle of the arena, so none lights up. */
const CELL_HUB = 64;
const SQRT3 = Math.sqrt(3);

interface Mark {
  kind: number;
  x: number;
  y: number;
  radius: number;
  color: number;
  /** The zone that keeps it alight, −1 for none, and at what heat this frame. */
  zone: number;
  held: number;
  ageMs: number;
  /** Added since the last update (see src/render/timing.ts). */
  fresh: boolean;
  readonly shape: VeinShape;
}

export class FloorLight {
  /** This frame's lines, open from begin to update: a wide zone's rim goes into them. */
  readonly lines: LightLines;
  private readonly marks: Mark[] = [];
  private readonly pool: Mark[] = [];
  private timeMs = 0;

  constructor(
    ramps: LightRamps,
    private readonly random: RenderRandom = defaultRandom,
  ) {
    this.lines = new LightLines(ramps, 'floor-light', CAPACITY);
  }

  get view(): Mesh {
    return this.lines.view;
  }

  /** Marks of `kind` on the floor now. */
  count(kind: number): number {
    let n = 0;
    for (const mark of this.marks) if (mark.kind === kind) n++;
    return n;
  }

  /** An explosion over `radius` splits the ground at (x, y). */
  crack(x: number, y: number, radius: number, color: number): void {
    this.add(MARK_CRACK, x, y, radius, color);
  }

  /** Frost grows over the floor round (x, y) out to `radius`. */
  frost(x: number, y: number, radius: number, color: number): void {
    this.add(MARK_FROST, x, y, radius, color);
  }

  /** A discharge landed at (x, y): its current runs off over the floor, out to `radius`. */
  sear(x: number, y: number, radius: number, color: number): void {
    this.add(MARK_SEAR, x, y, radius, color);
  }

  /** An impact at (x, y) lights up the comb's cells under it. */
  cells(x: number, y: number, color: number): void {
    const spot = cellAt(x, y, ARENA_WIDTH / 2, ARENA_HEIGHT / 2, COMB_CELL);
    // A cell hit again starts over.
    for (const mark of this.marks) {
      if (mark.kind !== MARK_CELL || mark.x !== spot.x || mark.y !== spot.y) continue;
      mark.ageMs = 0;
      mark.fresh = true;
      mark.color = color;
      return;
    }
    this.add(MARK_CELL, spot.x, spot.y, COMB_CELL, color);
  }

  /**
   * Zone `zone`, `radius` wide round (x, y), keeps its mark of `kind` alight at `heat` this frame:
   * the one it kept before, else one left where it lies (an explosion's, whose fire zone it is),
   * else a new one, if there is room.
   */
  hold(
    kind: number,
    zone: number,
    x: number,
    y: number,
    radius: number,
    color: number,
    heat: number,
  ): void {
    let mark: Mark | null = null;
    for (const m of this.marks) {
      if (m.kind !== kind) continue;
      if (m.zone === zone) {
        mark = m;
        break;
      }
      if (m.zone < 0 && m.x === x && m.y === y) mark = m;
    }
    if (mark === null && this.count(kind) < (MARK_CAPS[kind] as number)) {
      mark = this.add(kind, x, y, radius, color);
    }
    if (mark === null) return;
    mark.zone = zone;
    mark.held = heat;
  }

  clear(): void {
    for (const mark of this.marks) this.pool.push(mark);
    this.marks.length = 0;
    this.lines.clear();
  }

  /** The clock the kept cracks' light runs by back at zero (Renderer.restart). */
  rewind(): void {
    this.timeMs = 0;
  }

  begin(): void {
    this.lines.begin();
  }

  /** Ages the marks by `dtMs`, draws them over the frame's rims and ends the frame. */
  update(dtMs: number): void {
    this.timeMs += dtMs;
    const { lines, marks } = this;
    let kept = 0;
    for (const mark of marks) {
      mark.ageMs += ageStep(dtMs, mark.fresh);
      mark.fresh = false;
      if (mark.held <= 0) mark.zone = -1;
      if (mark.ageMs >= (LIFE_MS[mark.kind] as number) && mark.held <= 0) {
        this.pool.push(mark);
        continue;
      }
      marks[kept++] = mark;
      if (mark.kind === MARK_CELL) this.drawCells(mark);
      else this.drawVeins(mark);
      mark.held = 0;
    }
    marks.length = kept;
    lines.end();
  }

  private add(kind: number, x: number, y: number, radius: number, color: number): Mark | null {
    if (this.count(kind) >= (MARK_CAPS[kind] as number) && !this.evictOldest(kind)) return null;
    const mark: Mark = this.pool.pop() ?? {
      kind,
      x,
      y,
      radius,
      color,
      zone: -1,
      held: 0,
      ageMs: 0,
      fresh: true,
      shape: newVeins(),
    };
    mark.kind = kind;
    mark.x = x;
    mark.y = y;
    mark.radius = radius;
    mark.color = color;
    mark.zone = -1;
    mark.held = 0;
    mark.ageMs = 0;
    mark.fresh = true;
    if (kind === MARK_FROST) growFern(mark.shape, x, y, radius, this.random);
    else if (kind !== MARK_CELL) {
      growCracks(mark.shape, x, y, radius, kind === MARK_SEAR ? CURRENT : LAVA, this.random);
    }
    this.marks.push(mark);
    return mark;
  }

  /** Takes away the oldest mark of `kind` that no zone keeps; false if there is none. */
  private evictOldest(kind: number): boolean {
    const at = this.marks.findIndex((mark) => mark.kind === kind && mark.zone < 0);
    if (at < 0) return false;
    this.pool.push(...this.marks.splice(at, 1));
    return true;
  }

  private drawVeins(mark: Mark): void {
    const { lines } = this;
    const { kind, shape, held } = mark;
    const age = mark.ageMs / (LIFE_MS[kind] as number);
    // How far out it has grown, and the heat it was born with, going out.
    const front = (1 + FRONT) * 1.25 * easeOutCubic(mark.ageMs / (GROW_MS[kind] as number));
    const own = age >= 1 ? 0 : kind === MARK_FROST ? 0.72 * (1 - age * age) : (1 - age) ** 1.5;
    const width = (WIDTH[kind] as number) * Math.sqrt(mark.radius / REFERENCE_RADIUS);
    for (let i = 0; i < shape.count; i++) {
      const { points, width: share } = shape.veins[i] as Vein;
      lines.start(mark.color);
      for (let k = 0; k < points.length; k += 3) {
        const u = points[k + 2] as number;
        const lit = Math.min(1, (front - u) / FRONT);
        let heat = 0;
        if (lit > 0) {
          heat = own * (1 - 0.5 * u) - (kind === MARK_FROST ? 0 : 0.3 * u * age);
          if (held > 0) heat = Math.max(heat, held * this.flow(kind, u, mark.x) * (1 - 0.3 * u));
          // White where it is growing.
          if (front < 1.2) heat += 0.35 * Math.max(0, 1 - (front - u) / (2 * FRONT));
          heat = Math.max(0, heat) * lit;
        }
        lines.to(
          points[k] as number,
          points[k + 1] as number,
          width * share * (1 - TAPER * Math.min(1, u)),
          heat,
        );
      }
      lines.stop();
    }
  }

  /** The light running out along a kept mark, at `u` of the way out: about 1, a little under or over. */
  private flow(kind: number, u: number, x: number): number {
    const swing = kind === MARK_FROST ? 0.14 : 0.3;
    return 1 + swing * Math.sin(this.timeMs * FLOW_SPEED - u * FLOW_SPREAD + x);
  }

  /** The cell a hit fell on and the six round it, lighting up in turn and going out. */
  private drawCells(mark: Mark): void {
    this.cell(mark, mark.x, mark.y, mark.ageMs, 0.85);
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const x = mark.x + Math.cos(a) * SQRT3 * COMB_CELL;
      const y = mark.y + Math.sin(a) * SQRT3 * COMB_CELL;
      this.cell(mark, x, y, mark.ageMs - CELL_DELAY_MS, CELL_NEIGHBOUR);
    }
  }

  private cell(mark: Mark, x: number, y: number, ageMs: number, heat: number): void {
    const left = 1 - ageMs / (LIFE_MS[MARK_CELL] as number);
    if (ageMs < 0 || left <= 0) return;
    if (Math.hypot(x - ARENA_WIDTH / 2, y - ARENA_HEIGHT / 2) < CELL_HUB) return;
    const { lines } = this;
    lines.start(mark.color);
    for (let k = 0; k < 6; k++) {
      const a = ((60 * k - 90) * Math.PI) / 180;
      lines.to(
        x + Math.cos(a) * CELL_WALL,
        y + Math.sin(a) * CELL_WALL,
        WIDTH[MARK_CELL],
        heat * left * left,
      );
    }
    lines.close();
  }
}
