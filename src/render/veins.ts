/**
 * The shapes the skills leave on the floor (src/render/floorLight.ts draws them): cracks that run
 * out from a blast and fork, and frost that grows from a middle as a six-armed fern. Pure geometry
 * in arrays each shape keeps, so a new mark reuses an old one's.
 */

import type { RenderRandom } from './random';

const TAU = Math.PI * 2;

/** One line of a mark. */
export interface Vein {
  /** Its points, each as x, y and how far out it lies: 0 the mark's middle, 1 its edge. */
  readonly points: number[];
  /** Its width at the mark's middle, as a share of the mark's own. */
  width: number;
}

/** A mark's lines: the first `count` are in use. */
export interface VeinShape {
  readonly veins: Vein[];
  count: number;
}

export const newVeins = (): VeinShape => ({ veins: [], count: 0 });

/** How a crack runs. */
export interface CrackLook {
  /** Arms from the middle, and the pieces each runs in. */
  readonly arms: number;
  readonly pieces: number;
  /** How far a piece may turn from its arm's way, in radians. */
  readonly wander: number;
  /** Forks on each arm. */
  readonly forks: number;
  /** The chance that an arm is joined to the next. */
  readonly links: number;
}

/** Split ground: thick arms, some joined, so they part it into plates. */
export const LAVA: CrackLook = { arms: 6, pieces: 5, wander: 0.55, forks: 1, links: 0.6 };
/** A current running off over the floor: more arms and forks, more crooked, none joined. */
export const CURRENT: CrackLook = { arms: 7, pieces: 6, wander: 0.8, forks: 2, links: 0 };

/** A fern's needles: one pair along an arm for each this many units of radius, within limits. */
const UNITS_PER_NEEDLE = 24;
const MIN_NEEDLES = 3;
const MAX_NEEDLES = 7;
const NEEDLE_TURN = 1.02;

/** Cracks from (x, y) out to about `radius`. */
export function growCracks(
  shape: VeinShape,
  x: number,
  y: number,
  radius: number,
  look: CrackLook,
  random: RenderRandom,
): void {
  shape.count = 0;
  const turn = random() * TAU;
  for (let i = 0; i < look.arms; i++) {
    const way = turn + ((i + 0.6 * (random() - 0.5)) / look.arms) * TAU;
    // Every other arm runs well past the blast's edge.
    const reach = radius * ((i % 2 === 0 ? 1.05 : 0.72) + 0.4 * random());
    const arm = addVein(shape, 1);
    put(arm, x, y, x + Math.cos(way) * radius * 0.06, y + Math.sin(way) * radius * 0.06, radius);
    wander(arm, x, y, radius, way, reach, look.pieces, look.wander, random);
  }
  for (let i = 0; i < look.arms; i++) {
    const { points } = shape.veins[i] as Vein;
    for (let k = 0; k < look.forks; k++) {
      // Off a middle joint, to either side, over part of the way the arm still runs.
      const at = 1 + Math.floor(random() * (look.pieces - 1.5));
      const px = points[at * 3] as number;
      const py = points[at * 3 + 1] as number;
      const side = random() < 0.5 ? -1 : 1;
      const way = Math.atan2(py - y, px - x) + side * (0.55 + 0.5 * random());
      const reach = radius * (0.24 + 0.2 * random());
      const fork = addVein(shape, 0.7);
      put(fork, x, y, px, py, radius);
      wander(fork, x, y, radius, way, reach, 2, look.wander, random);
    }
    if (random() < look.links) {
      // From a middle joint to the next arm's, bent in the middle.
      const next = (shape.veins[(i + 1) % look.arms] as Vein).points;
      const a = (1 + Math.floor(random() * 2)) * 3;
      const b = (1 + Math.floor(random() * 2)) * 3;
      const ax = points[a] as number;
      const ay = points[a + 1] as number;
      const bx = next[b] as number;
      const by = next[b + 1] as number;
      const bend = 0.36 * (random() - 0.5);
      const link = addVein(shape, 0.75);
      put(link, x, y, ax, ay, radius);
      put(link, x, y, (ax + bx) / 2 - (by - ay) * bend, (ay + by) / 2 + (bx - ax) * bend, radius);
      put(link, x, y, bx, by, radius);
    }
  }
}

/** A fern of frost round (x, y) out to `radius`: six arms with needles leaning along them. */
export function growFern(
  shape: VeinShape,
  x: number,
  y: number,
  radius: number,
  random: RenderRandom,
): void {
  shape.count = 0;
  const turn = random() * TAU;
  const needles = Math.min(
    MAX_NEEDLES,
    Math.max(MIN_NEEDLES, Math.round(radius / UNITS_PER_NEEDLE)),
  );
  for (let i = 0; i < 6; i++) {
    const way = turn + (i / 6) * TAU;
    const cos = Math.cos(way);
    const sin = Math.sin(way);
    // Every other arm is a little shorter.
    const reach = radius * ((i % 2 === 0 ? 0.96 : 0.8) + 0.06 * random());
    const arm = addVein(shape, 1);
    for (let k = 0; k <= 4; k++) {
      put(arm, x, y, x + (cos * reach * k) / 4, y + (sin * reach * k) / 4, radius);
    }
    for (let k = 0; k < needles; k++) {
      const at = 0.24 + (0.68 * k) / needles;
      const length = reach * (0.32 * (1 - at) + 0.07) * (0.85 + 0.3 * random());
      const px = x + cos * reach * at;
      const py = y + sin * reach * at;
      for (let side = -1; side <= 1; side += 2) {
        const lean = way + side * NEEDLE_TURN;
        const needle = addVein(shape, 0.72);
        put(needle, x, y, px, py, radius);
        put(needle, x, y, px + Math.cos(lean) * length, py + Math.sin(lean) * length, radius);
      }
    }
  }
}

/** The next vein of `shape`, emptied, reused if it has one. */
function addVein(shape: VeinShape, width: number): Vein {
  let vein = shape.veins[shape.count];
  if (vein === undefined) {
    vein = { points: [], width };
    shape.veins.push(vein);
  }
  vein.points.length = 0;
  vein.width = width;
  shape.count++;
  return vein;
}

/** Adds (px, py) to `vein` of the mark round (x, y). */
function put(vein: Vein, x: number, y: number, px: number, py: number, radius: number): void {
  vein.points.push(px, py, Math.hypot(px - x, py - y) / radius);
}

/** Runs `vein` on from its last point, `pieces` pieces and `reach` units along `way`. */
function wander(
  vein: Vein,
  x: number,
  y: number,
  radius: number,
  way: number,
  reach: number,
  pieces: number,
  sway: number,
  random: RenderRandom,
): void {
  const { points } = vein;
  let px = points[points.length - 3] as number;
  let py = points[points.length - 2] as number;
  for (let k = 0; k < pieces; k++) {
    const heading = way + sway * (random() * 2 - 1);
    const step = (reach / pieces) * (0.7 + 0.6 * random());
    px += Math.cos(heading) * step;
    py += Math.sin(heading) * step;
    put(vein, x, y, px, py, radius);
  }
}
