/**
 * A lightning bolt's shape (2026-12-26, after the reference Hoshi sent: a thick beam with violet
 * side branches that fork again): a jagged way from end to end by halving it again and again and
 * pushing each middle aside, branches that leave it either way and thin out, and short ones that
 * splash from where it lands. src/render/arcs.ts draws it. Rolled into arrays it keeps.
 */

import type { RenderRandom } from './random';

/** One line of a bolt. */
export interface Limb {
  /** Its points: x0, y0, x1, y1, … */
  readonly points: number[];
  /** Its width at its root, as a share of the bolt's own, and how hot it is there. */
  width: number;
  heat: number;
  /** It ends in the air: it thins and cools to its tip. The others run from end to end. */
  loose: boolean;
}

/** The first limb is the bolt itself, end to end; the first `count` are in use. */
export interface BoltShape {
  readonly limbs: Limb[];
  count: number;
}

export const newBolt = (): BoltShape => ({ limbs: [], count: 0 });

/** Halvings stop at pieces about this long, and never make more than 2 ** MAX_HALVINGS of them. */
const PIECE = 17;
const MIN_HALVINGS = 2;
const MAX_HALVINGS = 5;
/** How far a middle is pushed aside, as a share of the way it halves. */
const SWAY = 0.17;
/** A bolt with this much detail has a thinner strand woven round it, swaying this much more. */
const WOVEN_DETAIL = 0.6;
const WOVEN_SWAY = 0.26;
/** One branch for each this many units of a bolt, at most MAX_BRANCHES. */
const BRANCH_EVERY = 62;
const MAX_BRANCHES = 6;
/** A bolt shorter than this has no branches. */
const MIN_BRANCHED = 60;
/** A branch longer than this forks once more. */
const MIN_FORKED = 58;
const SPLASHES = 4;
/** Most limbs a bolt grows: itself, its strand, its branches, a fork on each, its splashes. */
export const MAX_LIMBS = 2 + 2 * MAX_BRANCHES + SPLASHES;

/** Rolls a bolt from (x0, y0) to (x1, y1); `detail` (0 to 1) is the share of its branches it has. */
export function growBolt(
  bolt: BoltShape,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  detail: number,
  random: RenderRandom,
): void {
  bolt.count = 0;
  const main = addLimb(bolt, 1, 1, false);
  if (main === null) return;
  crackle(main.points, x0, y0, x1, y1, SWAY, random);
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length < MIN_BRANCHED || detail <= 0) return;
  if (detail >= WOVEN_DETAIL) {
    const strand = addLimb(bolt, 0.42, 0.85, false);
    if (strand !== null) crackle(strand.points, x0, y0, x1, y1, WOVEN_SWAY, random);
  }

  const branches = Math.round(Math.min(MAX_BRANCHES, length / BRANCH_EVERY) * detail);
  // They leave it by turns to either side.
  let side = random() < 0.5 ? -1 : 1;
  for (let k = 0; k < branches; k++) {
    side = -side;
    const at = 0.06 + (0.8 * (k + 0.15 + 0.7 * random())) / branches;
    const reach = Math.min(300, length * (0.16 + 0.24 * random())) * (1 - 0.35 * at);
    const branch = fork(bolt, main, at, side, reach, 0.52, 0.78, random);
    if (branch !== null && reach > MIN_FORKED) {
      const again = random() < 0.5 ? side : -side;
      fork(bolt, branch, 0.3 + 0.4 * random(), again, reach * 0.48, 0.32, 0.6, random);
    }
  }
  const splashes = Math.round(SPLASHES * detail);
  const turn = random() * Math.PI * 2;
  for (let k = 0; k < splashes; k++) {
    const angle = turn + ((k + 0.5 * random()) / splashes) * Math.PI * 2;
    const reach = 24 + 38 * random();
    const splash = addLimb(bolt, 0.42, 0.8, true);
    if (splash === null) return;
    const x = x1 + Math.cos(angle) * reach;
    const y = y1 + Math.sin(angle) * reach;
    crackle(splash.points, x1, y1, x, y, SWAY, random);
  }
}

/** The next limb of `bolt`, reused if it has one; null once it has MAX_LIMBS. */
function addLimb(bolt: BoltShape, width: number, heat: number, loose: boolean): Limb | null {
  if (bolt.count >= MAX_LIMBS) return null;
  let limb = bolt.limbs[bolt.count];
  if (limb === undefined) {
    limb = { points: [], width, heat, loose };
    bolt.limbs.push(limb);
  }
  limb.width = width;
  limb.heat = heat;
  limb.loose = loose;
  bolt.count++;
  return limb;
}

/** A branch off `from`, a share `at` of the way along it, `reach` long, to its left or right. */
function fork(
  bolt: BoltShape,
  from: Limb,
  at: number,
  side: number,
  reach: number,
  width: number,
  heat: number,
  random: RenderRandom,
): Limb | null {
  const limb = addLimb(bolt, width, heat, true);
  if (limb === null) return null;
  const { points } = from;
  const last = points.length / 2 - 1;
  const i = Math.min(last - 1, Math.max(0, Math.round(at * last)));
  const x = points[i * 2] as number;
  const y = points[i * 2 + 1] as number;
  // Off the way the whole limb runs, not the kink it leaves from.
  const way = Math.atan2(
    (points[last * 2 + 1] as number) - (points[1] as number),
    (points[last * 2] as number) - (points[0] as number),
  );
  const angle = way + side * (0.45 + 0.6 * random());
  const toX = x + Math.cos(angle) * reach;
  const toY = y + Math.sin(angle) * reach;
  crackle(limb.points, x, y, toX, toY, SWAY, random);
  return limb;
}

/** Writes a jagged way from (x0, y0) to (x1, y1), swaying by `sway`, into `points`. */
export function crackle(
  points: number[],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  sway: number,
  random: RenderRandom,
): void {
  const length = Math.hypot(x1 - x0, y1 - y0);
  const halvings = Math.min(
    MAX_HALVINGS,
    Math.max(MIN_HALVINGS, Math.round(Math.log2(Math.max(1, length / PIECE)))),
  );
  const pieces = 2 ** halvings;
  points.length = (pieces + 1) * 2;
  points[0] = x0;
  points[1] = y0;
  points[pieces * 2] = x1;
  points[pieces * 2 + 1] = y1;
  for (let step = pieces; step > 1; step /= 2) {
    for (let i = step / 2; i < pieces; i += step) {
      const a = (i - step / 2) * 2;
      const b = (i + step / 2) * 2;
      const ax = points[a] as number;
      const ay = points[a + 1] as number;
      const dx = (points[b] as number) - ax;
      const dy = (points[b + 1] as number) - ay;
      const aside = (random() * 2 - 1) * sway;
      points[i * 2] = ax + dx / 2 - dy * aside;
      points[i * 2 + 1] = ay + dy / 2 + dx * aside;
    }
  }
}
