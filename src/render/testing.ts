/** Test helpers for the lines of light (src/render/lightLines.ts); the game imports none of it. */

import type { Mesh, MeshGeometry } from 'pixi.js';
import type { LightLines } from './lightLines';

/** A point of a drawn line: where, how wide across (from dark to dark) and how hot. */
export interface DrawnPoint {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly heat: number;
}

/** A line as the mesh shows it: its colour's row (LightRamps.row), and whether it is a haze. */
export interface DrawnLine {
  readonly row: number;
  readonly haze: boolean;
  readonly points: readonly DrawnPoint[];
}

/** Texels a ramp's half is wide (HEATS in src/render/lightRamp.ts). */
const HEATS = 32;

/** The buffers hold 32-bit floats: a thousandth of a unit is as fine as they tell. */
const round = (value: number): number => Math.round(value * 1000) / 1000;

/** The lines `view` draws now, in draw order: none while it is not renderable. */
export function drawnLines(view: Mesh): DrawnLine[] {
  if (!view.renderable) return [];
  const geometry = view.geometry as MeshGeometry;
  const at = geometry.getBuffer('aPosition').data as Float32Array;
  const uv = geometry.getBuffer('aUV').data as Float32Array;
  const indices = geometry.indexBuffer.data;
  const lines: { row: number; haze: boolean; points: DrawnPoint[] }[] = [];
  let last = -1;
  const point = (vertex: number): DrawnPoint => {
    const [ax, ay, bx, by] = [0, 1, 2, 3].map((i) => at[vertex * 2 + i] as number) as [
      number,
      number,
      number,
      number,
    ];
    const heat = (((uv[vertex * 2] as number) * HEATS * 2 - 0.5) % HEATS) / (HEATS - 1);
    return {
      x: round((ax + bx) / 2),
      y: round((ay + by) / 2),
      width: round(Math.hypot(bx - ax, by - ay)),
      heat: round(heat),
    };
  };
  for (let i = 0; i < geometry.indexCount; i += 6) {
    const from = indices[i] as number;
    if (from !== last) {
      const u = uv[from * 2] as number;
      lines.push({ row: uv[from * 2 + 1] as number, haze: u > 0.5, points: [point(from)] });
    }
    last = indices[i + 2] as number;
    (lines[lines.length - 1] as { points: DrawnPoint[] }).points.push(point(last));
  }
  return lines;
}

/** The lines one frame of `draw` leaves in `lines`. */
export function frameOf(lines: LightLines, draw: () => void): DrawnLine[] {
  lines.begin();
  draw();
  lines.end();
  return drawnLines(lines.view);
}

/** The nearest and the farthest a line's points lie from (x, y). */
export function reach(line: DrawnLine, x: number, y: number): { min: number; max: number } {
  const ds = line.points.map((p) => Math.hypot(p.x - x, p.y - y));
  return { min: Math.min(...ds), max: Math.max(...ds) };
}

/** The hottest a line gets. */
export const hottest = (line: DrawnLine): number => Math.max(...line.points.map((p) => p.heat));

/** The widest a line gets. */
export const widest = (line: DrawnLine): number => Math.max(...line.points.map((p) => p.width));

/** The middle of a ring: its points' mean, the last (where it closes on its first) left out. */
export function middle(line: DrawnLine): { x: number; y: number } {
  const points = line.points.slice(0, -1);
  const mean = (of: (p: DrawnPoint) => number): number =>
    round(points.reduce((sum, p) => sum + of(p), 0) / points.length);
  return { x: mean((p) => p.x), y: mean((p) => p.y) };
}
