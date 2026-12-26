/**
 * Lines of light: bolts, rings, trails and cracks, each a ribbon along its points that is as wide
 * and as hot at each of them as asked, all in one additive mesh over the ramps of
 * src/render/lightRamp.ts, so a layer is one draw call whatever it holds. The way the talent web's
 * light is drawn (src/ui/v3/flowCanvas.ts): a white-hot core in its colour in a soft haze, cooling.
 *
 * Streamed anew each frame: begin, then for each line start, to … to and stop (or close, for a
 * ring), then end. A line past the capacity is left out whole.
 */

import { Mesh, MeshGeometry } from 'pixi.js';
import { heatU, ROW_V } from './lightRamp';
import type { LightRamps } from './lightRamp';

/** A joint sharper than this keeps the width of one this sharp, so a kink grows no spike. */
const MIN_MITER = 0.55;
/** How far past its ends a line runs out into the dark, as a share of its width. */
const CAP = 0.16;

export class LightLines {
  readonly view: Mesh<MeshGeometry>;
  private readonly geometry: MeshGeometry;
  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly indices: Uint32Array;
  /** Vertices and indices written this frame. */
  private vertices = 0;
  private drawn = 0;

  // The line being given: its points, and its look.
  private readonly xs: Float64Array;
  private readonly ys: Float64Array;
  private readonly widths: Float64Array;
  private readonly heats: Float64Array;
  private n = 0;
  private v = 0;
  private haze = false;

  /** `capacity` is the most points a frame holds (two a line are its ends' own). */
  constructor(
    private readonly ramps: LightRamps,
    label: string,
    private readonly capacity = 4096,
    longest = 256,
  ) {
    this.positions = new Float32Array(capacity * 4);
    this.uvs = new Float32Array(capacity * 4);
    this.indices = new Uint32Array(capacity * 6);
    this.xs = new Float64Array(longest);
    this.ys = new Float64Array(longest);
    this.widths = new Float64Array(longest);
    this.heats = new Float64Array(longest);
    this.geometry = new MeshGeometry({
      positions: this.positions,
      uvs: this.uvs,
      indices: this.indices,
    });
    this.geometry.batchMode = 'no-batch';
    this.view = new Mesh({ geometry: this.geometry, texture: ramps.texture, label });
    this.view.blendMode = 'add';
    this.view.renderable = false;
  }

  /** Points drawn this frame so far. */
  get size(): number {
    return this.vertices / 2;
  }

  /** Whether `points` more fit this frame. */
  fits(points: number): boolean {
    return this.size + points <= this.capacity;
  }

  begin(): void {
    this.vertices = 0;
    this.drawn = 0;
  }

  /** A line in `color`'s light, or of its haze alone. */
  start(color: number, haze = false): void {
    this.n = 0;
    this.v = this.ramps.row(color);
    this.haze = haze;
  }

  /** The line's next point: `width` across from dark to dark, `heat` 0 (dark) to 1 (white-hot). */
  to(x: number, y: number, width: number, heat: number): void {
    const { n } = this;
    if (n >= this.xs.length) return;
    // Two points on one spot have no direction.
    if (n > 0 && x === this.xs[n - 1] && y === this.ys[n - 1]) return;
    this.xs[n] = x;
    this.ys[n] = y;
    this.widths[n] = width;
    this.heats[n] = heat;
    this.n++;
  }

  /** Ends the line: it runs out into the dark a little past each of its ends. */
  stop(): void {
    const { n } = this;
    if (n < 2 || !this.fits(n + 2)) return;
    const first = this.vertices;
    this.cap(0, 1);
    for (let i = 0; i < n; i++) this.joint(i, i - 1, i + 1);
    this.cap(n - 1, n - 2);
    this.weave(first, n + 2);
  }

  /** Ends the line where it began, as a ring. */
  close(): void {
    const { n } = this;
    if (n < 3 || !this.fits(n + 1)) return;
    const first = this.vertices;
    for (let i = 0; i <= n; i++) this.joint(i % n, (i + n - 1) % n, (i + 1) % n);
    this.weave(first, n + 1);
  }

  end(): void {
    const { geometry, vertices, drawn } = this;
    // Nothing to draw: a count of 0 would mean all of it.
    this.view.renderable = drawn > 0;
    if (drawn === 0) return;
    geometry.indexCount = drawn;
    geometry.getBuffer('aPosition').update(vertices * 2 * Float32Array.BYTES_PER_ELEMENT);
    geometry.getBuffer('aUV').update(vertices * 2 * Float32Array.BYTES_PER_ELEMENT);
    geometry.indexBuffer.update(drawn * Uint32Array.BYTES_PER_ELEMENT);
  }

  clear(): void {
    this.begin();
    this.end();
  }

  /** The dark just past the line's end `at`, whose neighbour is `inner`. */
  private cap(at: number, inner: number): void {
    const { xs, ys } = this;
    const x = xs[at] as number;
    const y = ys[at] as number;
    const dx = x - (xs[inner] as number);
    const dy = y - (ys[inner] as number);
    const length = Math.hypot(dx, dy);
    const width = this.widths[at] as number;
    const past = (CAP * width) / length;
    // The line runs the other way at its start.
    const way = (at < inner ? -1 : 1) / length;
    this.put(x + dx * past, y + dy * past, dx * way, dy * way, 1, width, 0);
  }

  /** Point `i`, turned halfway between the way from `before` and the way to `after`. */
  private joint(i: number, before: number, after: number): void {
    const { n, xs, ys } = this;
    const x = xs[i] as number;
    const y = ys[i] as number;
    let ax = 0;
    let ay = 0;
    if (before >= 0) {
      const dx = x - (xs[before] as number);
      const dy = y - (ys[before] as number);
      const length = Math.hypot(dx, dy) || 1;
      ax = dx / length;
      ay = dy / length;
    }
    let bx = ax;
    let by = ay;
    if (after < n) {
      const dx = (xs[after] as number) - x;
      const dy = (ys[after] as number) - y;
      const length = Math.hypot(dx, dy) || 1;
      bx = dx / length;
      by = dy / length;
    }
    if (before < 0) {
      ax = bx;
      ay = by;
    }
    const tx = ax + bx;
    const ty = ay + by;
    const length = Math.hypot(tx, ty);
    // A full turn back has no middle way: keep the way in.
    const [ux, uy] = length < 1e-6 ? [ax, ay] : [tx / length, ty / length];
    const miter = 1 / Math.max(MIN_MITER, ux * ax + uy * ay);
    this.put(x, y, ux, uy, miter, this.widths[i] as number, this.heats[i] as number);
  }

  /** The two vertices either side of (x, y) on a line running along (ux, uy). */
  private put(
    x: number,
    y: number,
    ux: number,
    uy: number,
    miter: number,
    width: number,
    heat: number,
  ): void {
    const { positions, uvs } = this;
    const half = (width / 2) * miter;
    const at = this.vertices * 2;
    positions[at] = x - uy * half;
    positions[at + 1] = y + ux * half;
    positions[at + 2] = x + uy * half;
    positions[at + 3] = y - ux * half;
    const u = heatU(heat, this.haze);
    uvs[at] = u;
    uvs[at + 1] = this.v;
    uvs[at + 2] = u;
    uvs[at + 3] = this.v + ROW_V;
    this.vertices += 2;
  }

  /** The two triangles between each of a line's `points` and the next. */
  private weave(first: number, points: number): void {
    const { indices } = this;
    for (let i = 0; i < points - 1; i++) {
      const a = first + i * 2;
      indices[this.drawn] = a;
      indices[this.drawn + 1] = a + 1;
      indices[this.drawn + 2] = a + 2;
      indices[this.drawn + 3] = a + 1;
      indices[this.drawn + 4] = a + 3;
      indices[this.drawn + 5] = a + 2;
      this.drawn += 6;
    }
  }
}
