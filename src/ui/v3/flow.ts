/**
 * The talent web's light, as geometry: it leaves the signature and runs outward along the lit
 * links, brighter where more ranks are owned. A branch with every rank bought turns gold and its
 * links into two strands that cross between the badges; a fusion's links are two strands from the
 * start, one in each school's colour. Pure: src/ui/v3/flowCanvas.ts draws it.
 */

import type { AssembledWeb, Point } from '../../data/web/types';
import { TIER_OF, TIER_RADIUS } from './badge';
import type { Tier } from './badge';
import { outerOfBoard } from './model';
import type { NodeView, WebModel } from './model';
import { boardColor } from './render';

/** How fast the light's pulses run, in layout units a second (nodes stand about 100 apart). */
export const PULSE_SPEED = 330;
/** The distance between two pulses: one leaves the signature every PULSE_GAP / PULSE_SPEED s. */
export const PULSE_GAP = 760;
/** A finished branch's light: warmer than a badge's gold, as light adds up toward white. */
export const LIGHT_GOLD = '#ffb950';
/** An unlimited node (mastery, 強化∞) shines in full from this many ranks. */
const UNLIMITED_FULL = 10;
/** How far outside a badge's frame its chain's two strands pass it. */
const STRAND_CLEARANCE = 9;
/** Where a chain of strands grows out of another board they start this near a centre, under its badge. */
const STRAND_UNDER = 22;

export interface FlowNode {
  readonly id: string;
  readonly at: Point;
  readonly tier: Tier;
  /** Its badge's radius. */
  readonly r: number;
  readonly color: string;
  readonly rank: number;
  /** The share of its ranks owned, 0 to 1. */
  readonly power: number;
  /** How far the light travels from the signature to it. */
  readonly dist: number;
  /** The node the light reaches it from; null for the signature. */
  readonly from: string | null;
  /** On a finished branch. */
  readonly done: boolean;
  /** The end of a finished branch: the light goes on from it to no other node of the branch. */
  readonly tip: boolean;
  /** A keystone, a fusion's core or an ascendancy's last node: bought once, and shown as such. */
  readonly grand: boolean;
}

/** A cubic curve's start, its two controls and its end. */
export type Curve = readonly [Point, Point, Point, Point];

/** A link drawn as two strands that pass its ends' badges on either side and cross between them. */
export interface Twin {
  readonly colors: readonly [string, string];
  readonly strands: readonly [Curve, Curve];
  /** The one that passes over the other: along a chain they take turns. */
  readonly over: 0 | 1;
}

export interface FlowEdge {
  /** `a|b` with `a` the end the light reaches first. */
  readonly key: string;
  readonly a: string;
  readonly b: string;
  readonly from: Point;
  readonly to: Point;
  readonly length: number;
  /** The light's travel to `from`. */
  readonly dist: number;
  /** The mean of its ends' power. */
  readonly power: number;
  readonly color: string;
  /** Two strands in the place of its beam: a finished branch's, or a fusion's. */
  readonly twin: Twin | null;
  /** The finished branch it belongs to, else null. */
  readonly done: string | null;
}

/** Where a chain's strands close round its last badge. */
export interface StrandArc {
  readonly at: Point;
  readonly r: number;
  /** The angle it starts at, and how far it turns. */
  readonly start: number;
  readonly turn: number;
  readonly color: string;
  /** The link it goes on from. */
  readonly edge: FlowEdge;
}

/** How a fusion's other school reaches its core: from its board down the fusion's own chain. */
export interface Meeting {
  readonly points: readonly Point[];
  readonly color: string;
}

export interface WebFlow {
  readonly root: string;
  /** The owned nodes the light reaches. */
  readonly nodes: ReadonlyMap<string, FlowNode>;
  /** The links between them, nearest the signature first. */
  readonly edges: readonly FlowEdge[];
  readonly arcs: readonly StrandArc[];
  /** The finished branches (branchOf). */
  readonly done: ReadonlySet<string>;
  /** By a fusion core's id, the way to it from its other school's board. */
  readonly meets: ReadonlyMap<string, Meeting>;
  /** The farthest node's `dist`. */
  readonly reach: number;
}

/**
 * The branch a node belongs to: a center's or an outer's branch, a fusion's or an ascendancy's
 * chain. Null for the nodes that belong to none (the signature, entries, keystones, the hub).
 */
export function branchOf(id: string): string | null {
  const parts = id.split('.');
  return parts.length === 4 && parts[2] !== 'main' ? parts.slice(0, 3).join('.') : null;
}

/** The branches whose every node of a fixed rank count is owned to its last rank. */
function finishedBranches(web: AssembledWeb, ranks: ReadonlyMap<string, number>): Set<string> {
  const done = new Set<string>();
  const open = new Set<string>();
  for (const node of web.nodes) {
    const branch = branchOf(node.id);
    if (branch === null || typeof node.ranks !== 'number') continue;
    if ((ranks.get(node.id) ?? 0) >= node.ranks) done.add(branch);
    else open.add(branch);
  }
  for (const branch of open) done.delete(branch);
  return done;
}

const powerOf = ({ rank, maxRank }: NodeView): number =>
  Math.min(1, rank / (maxRank ?? UNLIMITED_FULL));

/** `value` brought into 0 to `size`. */
const wrap = (value: number, size: number): number => ((value % size) + size) % size;

const lengthOf = (a: Point, b: Point): number => Math.hypot(b.x - a.x, b.y - a.y);

/** The light on `model`'s web: how far each owned node is from the signature, and each lit link. */
export function webFlow(web: AssembledWeb, model: WebModel): WebFlow {
  const views = new Map(model.nodes.filter((v) => v.rank > 0).map((v) => [v.id, v]));
  const links = new Map<string, { readonly to: string; readonly length: number }[]>();
  const lit = model.edges.filter((edge) => edge.lit && views.has(edge.a) && views.has(edge.b));
  for (const { a, b, from, to } of lit) {
    const length = lengthOf(from, to);
    links.set(a, [...(links.get(a) ?? []), { to: b, length }]);
    links.set(b, [...(links.get(b) ?? []), { to: a, length }]);
  }

  // Dijkstra from the signature: at most a few hundred nodes, so a scan stands in for a heap.
  const dist = new Map<string, number>(views.has(web.root) ? [[web.root, 0]] : []);
  const from = new Map<string, string>();
  const settled = new Set<string>();
  for (;;) {
    let next: string | null = null;
    let near = Infinity;
    for (const [id, d] of dist) {
      if (!settled.has(id) && d < near) {
        next = id;
        near = d;
      }
    }
    if (next === null) break;
    settled.add(next);
    for (const { to, length } of links.get(next) ?? []) {
      if (near + length < (dist.get(to) ?? Infinity)) {
        dist.set(to, near + length);
        from.set(to, next);
      }
    }
  }

  const done = finishedBranches(web, new Map([...views].map(([id, v]) => [id, v.rank])));
  // The nodes the light goes on from, to another of their branch.
  const passed = new Set<string>();
  for (const { a, b } of lit) {
    const [da, db] = [dist.get(a), dist.get(b)];
    if (da === undefined || db === undefined || branchOf(a) !== branchOf(b)) continue;
    passed.add(da <= db ? a : b);
  }
  const nodes = new Map<string, FlowNode>();
  for (const [id, d] of dist) {
    const view = views.get(id) as NodeView;
    const tier = TIER_OF[view.kind];
    const branch = branchOf(id);
    const finished = branch !== null && done.has(branch);
    nodes.set(id, {
      id,
      at: view.at,
      tier,
      r: TIER_RADIUS[tier],
      color: boardColor(web, view.board),
      rank: view.rank,
      power: powerOf(view),
      dist: d,
      from: from.get(id) ?? null,
      done: finished,
      tip: finished && !passed.has(id),
      grand: tier === 'keystone' || view.kind === 'core',
    });
  }

  const own = boardColor(web, web.byId.get(web.root)?.board ?? '');
  const edges: FlowEdge[] = [];
  const twins: TwinLink[] = [];
  for (const edge of lit) {
    const va = nodes.get(edge.a);
    const vb = nodes.get(edge.b);
    if (va === undefined || vb === undefined) continue;
    const [a, b] = va.dist <= vb.dist ? [va, vb] : [vb, va];
    const branch = branchOf(b.id);
    // A finished branch is gold from the node it grows out of.
    const done =
      b.done && (b.from === a.id || branchOf(a.id) === branch) ? (branch as string) : null;
    const board = web.byId.get(b.id)?.board ?? '';
    const outer = board.startsWith('fusion.') ? outerOfBoard(board) : null;
    const link: FlowEdge = {
      key: `${a.id}|${b.id}`,
      a: a.id,
      b: b.id,
      from: a.at,
      to: b.at,
      length: lengthOf(a.at, b.at),
      dist: a.dist,
      power: (a.power + b.power) / 2,
      color: b.color,
      twin: null,
      done,
    };
    if (outer === null && done === null) {
      edges.push(link);
      continue;
    }
    const inside = outer !== null ? web.byId.get(a.id)?.board === board : branchOf(a.id) === branch;
    twins.push({
      link,
      inside,
      colors: outer !== null ? [own, boardColor(web, `outer.${outer}`)] : [LIGHT_GOLD, LIGHT_GOLD],
      near: inside ? a.r + STRAND_CLEARANCE : STRAND_UNDER,
      far: b.r + STRAND_CLEARANCE,
    });
  }
  const braided = braid(twins);
  edges.push(...braided.edges);
  edges.sort((p, q) => p.dist - q.dist);
  return {
    root: web.root,
    nodes,
    edges,
    arcs: braided.arcs,
    done,
    meets: meetings(web, model),
    reach: Math.max(0, ...[...nodes.values()].map((node) => node.dist)),
  };
}

/** A link to be drawn as two strands. */
interface TwinLink {
  readonly link: FlowEdge;
  readonly colors: readonly [string, string];
  /** Its near end belongs to the same chain, so its strands go on from the link before. */
  readonly inside: boolean;
  /** How far from its ends' centres the strands pass. */
  readonly near: number;
  readonly far: number;
}

const angleOf = ({ from, to }: FlowEdge): number => Math.atan2(to.y - from.y, to.x - from.x);

/** An angle's difference brought into -π to π. */
const bendOf = (before: FlowEdge, after: FlowEdge): number =>
  wrap(angleOf(after) - angleOf(before) + Math.PI, 2 * Math.PI) - Math.PI;

/**
 * Winds each chain's strands: a strand keeps to its side of a badge from one link to the next,
 * passing it halfway through the bend, so the two run on without a break. Where a chain divides,
 * its strands go one each way, and each way's other strand comes out from under the badge. Round
 * its last badge the strands close; one that two links lead into has a ring for them to end on.
 */
function braid(twins: readonly TwinLink[]): {
  readonly edges: readonly FlowEdge[];
  readonly arcs: readonly StrandArc[];
} {
  const order = [...twins].sort((p, q) => p.link.dist - q.link.dist);
  const into = new Map<string, TwinLink[]>();
  const outOf = new Map<string, TwinLink[]>();
  for (const twin of order) {
    into.set(twin.link.b, [...(into.get(twin.link.b) ?? []), twin]);
    if (twin.inside) outOf.set(twin.link.a, [...(outOf.get(twin.link.a) ?? []), twin]);
  }
  const quarter = Math.PI / 2;
  /** The side its first strand starts on. */
  const sides = new Map<TwinLink, 1 | -1>();
  /** Its strands' ends, by the side they pass on. */
  const nearEnds = new Map<TwinLink, Ends>();
  const farEnds = new Map<TwinLink, Ends>();
  const joints: { twin: TwinLink; start: number; turn: number; strand: 0 | 1 }[] = [];

  for (const twin of order) {
    const before = twin.inside ? into.get(twin.link.a)?.[0] : undefined;
    // The strands crossed on the way, so the first one now passes on the other side.
    const side = before !== undefined && sides.get(before) === 1 ? -1 : 1;
    sides.set(twin, side);
    const way = angleOf(twin.link);
    const ins = into.get(twin.link.b) as TwinLink[];
    if (ins.length > 1) {
      if (ins[0] === twin) joints.push({ twin, start: 0, turn: 2 * Math.PI, strand: 0 });
      continue;
    }
    const ways = (outOf.get(twin.link.b) ?? [])
      .map((next) => ({ next, bend: bendOf(twin.link, next.link) }))
      .sort((p, q) => q.bend - p.bend);
    const first = ways[0];
    const last = ways.at(-1);
    if (first === undefined || last === undefined) {
      for (const strand of [0, 1] as const) {
        const far = strand === 0 ? -side : side;
        joints.push({ twin, start: way + far * quarter, turn: -far * quarter, strand });
      }
      continue;
    }
    farEnds.set(twin, {
      '1': { r: twin.far, tilt: first.bend / 2 },
      '-1': { r: twin.far, tilt: last.bend / 2 },
    });
    for (const { next, bend } of ways) {
      const on = { r: next.near, tilt: -bend / 2 };
      nearEnds.set(next, {
        '1': next === first.next ? on : UNDER,
        '-1': next === last.next ? on : UNDER,
      });
    }
  }

  const edges = new Map<TwinLink, FlowEdge>();
  for (const twin of order) {
    const { link, near, far, colors } = twin;
    const side = sides.get(twin) as 1 | -1;
    const from = nearEnds.get(twin) ?? squareEnds(near);
    const to = farEnds.get(twin) ?? squareEnds(far);
    const strand = (on: 1 | -1): Curve => {
      const past = on === 1 ? -1 : 1;
      return strandCurve(link, on, from[on], past, to[past]);
    };
    const strands: readonly [Curve, Curve] = [strand(side), strand(side === 1 ? -1 : 1)];
    edges.set(twin, { ...link, twin: { colors, strands, over: side === 1 ? 0 : 1 } });
  }
  const arcs = joints.map(({ twin, start, turn, strand }) => ({
    at: twin.link.to,
    r: twin.far,
    start,
    turn,
    color: twin.colors[strand],
    edge: edges.get(twin) as FlowEdge,
  }));
  return { edges: [...edges.values()], arcs };
}

/** Where a strand passes a badge: how far from its centre, and how far from square to the link. */
interface End {
  readonly r: number;
  readonly tilt: number;
}
type Ends = Readonly<Record<1 | -1, End>>;

const squareEnds = (r: number): Ends => ({ '1': { r, tilt: 0 }, '-1': { r, tilt: 0 } });
const UNDER: End = { r: STRAND_UNDER, tilt: 0 };

/** The strand of `link` that passes its near end on the side `on` and its far end on `past`. */
function strandCurve(link: FlowEdge, on: 1 | -1, near: End, past: 1 | -1, far: End): Curve {
  const way = angleOf(link);
  const pull = link.length / 2;
  const pass = (at: Point, side: 1 | -1, { r, tilt }: End, along: number): [Point, Point] => {
    const run = way + tilt;
    const out = run + (side * Math.PI) / 2;
    const p = { x: at.x + Math.cos(out) * r, y: at.y + Math.sin(out) * r };
    return [p, { x: p.x + Math.cos(run) * along, y: p.y + Math.sin(run) * along }];
  };
  const [p0, p1] = pass(link.from, on, near, pull);
  const [p3, p2] = pass(link.to, past, far, -pull);
  return [p0, p1, p2, p3];
}

function meetings(web: AssembledWeb, model: WebModel): ReadonlyMap<string, Meeting> {
  const meets = new Map<string, Meeting>();
  for (const core of model.nodes) {
    const outer = core.kind === 'core' ? outerOfBoard(core.board) : null;
    if (outer === null) continue;
    const board = `outer.${outer}`;
    const entry = model.nodes.find((node) => node.kind === 'entry' && node.board === board);
    const circle = model.outers.find((view) => view.outer === outer)?.circle;
    const start = entry?.at ?? circle;
    if (start === undefined) continue;
    const chain = model.nodes
      .filter((node) => node.board === core.board)
      .map(({ at }) => at)
      .sort((p, q) => lengthOf(q, core.at) - lengthOf(p, core.at));
    meets.set(core.id, {
      points: [{ x: start.x, y: start.y }, ...chain],
      color: boardColor(web, board),
    });
  }
  return meets;
}

/** A school's glow in the sky behind the web: its middle, its width and how strong it is. */
export interface SkyGlow {
  readonly at: Point;
  readonly size: number;
  readonly color: string;
  readonly alpha: number;
}

/** The character's glow over the center, and each revealed outer's over its board, once open fuller. */
export function skyGlows(web: AssembledWeb, model: WebModel): readonly SkyGlow[] {
  const root = model.nodes.find((node) => node.id === web.root);
  const glows: SkyGlow[] = [];
  if (root !== undefined) {
    glows.push({ at: root.at, size: 2500, color: boardColor(web, root.board), alpha: 0.5 });
  }
  for (const { circle, accent, state } of model.outers) {
    if (accent === null) continue;
    const alpha = state === 'open' ? 0.42 : 0.2;
    glows.push({ at: { x: circle.x, y: circle.y }, size: 1700, color: accent, alpha });
  }
  return glows;
}

/** The nodes the light passes from the signature to `id`, both ends included. */
export function routeTo(flow: WebFlow, id: string): readonly FlowNode[] {
  const route: FlowNode[] = [];
  for (let at: string | null = id; at !== null;) {
    const node: FlowNode | undefined = flow.nodes.get(at);
    if (node === undefined) break;
    route.push(node);
    at = node.from;
  }
  return route.reverse();
}

/** What a purchase changed. */
export interface FlowChange {
  /** The nodes just bought, nearest the signature first. */
  readonly born: readonly FlowNode[];
  /** The owned nodes that gained a rank. */
  readonly raised: readonly FlowNode[];
  /** The branches just finished. */
  readonly finished: readonly string[];
}

export function flowChange(before: WebFlow, after: WebFlow): FlowChange {
  const born: FlowNode[] = [];
  const raised: FlowNode[] = [];
  for (const node of after.nodes.values()) {
    const old = before.nodes.get(node.id);
    if (old === undefined) born.push(node);
    else if (node.rank > old.rank) raised.push(node);
  }
  born.sort((p, q) => p.dist - q.dist);
  return { born, raised, finished: [...after.done].filter((branch) => !before.done.has(branch)) };
}

/** How long ago, in seconds at time `t`, a pulse last passed `dist` units from the signature. */
export function sincePulse(dist: number, t: number): number {
  return wrap(t * PULSE_SPEED - dist, PULSE_GAP) / PULSE_SPEED;
}

/**
 * Where the pulses are on a link at time `t`: each one's head in layout units from the link's near
 * end. A pulse is `tail` units long, so one whose head has left the link still shows for a while.
 */
export function pulsesOn(dist: number, length: number, tail: number, t: number): readonly number[] {
  const heads: number[] = [];
  for (let at = wrap(t * PULSE_SPEED - dist, PULSE_GAP); at < length + tail; at += PULSE_GAP) {
    heads.push(at);
  }
  return heads;
}

/** The point a share `u` of the way along `curve`. */
export function pointOn(curve: Curve, u: number): Point {
  const v = 1 - u;
  const w0 = v * v * v;
  const w1 = 3 * v * v * u;
  const w2 = 3 * v * u * u;
  const w3 = u * u * u;
  const [p0, p1, p2, p3] = curve;
  return {
    x: w0 * p0.x + w1 * p1.x + w2 * p2.x + w3 * p3.x,
    y: w0 * p0.y + w1 * p1.y + w2 * p2.y + w3 * p3.y,
  };
}

/** The first `share` of `curve`, as a curve of its own. */
export function firstOf(curve: Curve, share: number): Curve {
  const [p0, p1, p2, p3] = curve;
  const on = (p: Point, q: Point): Point => ({
    x: p.x + (q.x - p.x) * share,
    y: p.y + (q.y - p.y) * share,
  });
  const [a, b, c] = [on(p0, p1), on(p1, p2), on(p2, p3)];
  const [d, e] = [on(a, b), on(b, c)];
  return [p0, a, d, on(d, e)];
}

/**
 * How wide a strand is a share `u` of the way along its link, over its width beside a badge: it
 * swells where it passes over the other and thins where it passes under, so the two read as wound.
 */
export function strandSwell(u: number, over: boolean): number {
  const crossing = Math.sin(Math.PI * u) ** 4;
  return over ? 1 + 1.3 * crossing : 1 - 0.3 * crossing;
}

/** The outline of a line through `points`, `width(share)` wide at each: down one side, back up the other. */
export function outline(
  points: readonly Point[],
  width: (share: number) => number,
): readonly Point[] {
  const last = points.length - 1;
  const sides = ([1, -1] as const).map((side) =>
    points.map((at, i) => {
      const before = points[Math.max(0, i - 1)] as Point;
      const after = points[Math.min(last, i + 1)] as Point;
      const half = (side * width(i / last)) / (2 * lengthOf(before, after));
      return { x: at.x - (after.y - before.y) * half, y: at.y + (after.x - before.x) * half };
    }),
  );
  return [...(sides[0] as Point[]), ...(sides[1] as Point[]).reverse()];
}

/** The point of a pointy-top hexagon's outline (circumradius `r`, centred on 0, 0) at `angle`. */
export function onHexagon(r: number, angle: number): Point {
  // Its flat sides face 0°, 60°, …; `off` is the angle from the nearest of them.
  const off = wrap(angle + Math.PI / 6, Math.PI / 3) - Math.PI / 6;
  const reach = (r * Math.cos(Math.PI / 6)) / Math.cos(off);
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
}
