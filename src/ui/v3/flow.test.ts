import { describe, expect, it } from 'vitest';
import { assembleWeb, FULL_SCOPE, layoutWeb } from '../../data/web';
import { fixtureContent } from '../../data/web/testing';
import type { Point } from '../../data/web/types';
import { emptyProgress } from '../../meta/web';
import type { AccountProgress, CharacterProgress } from '../../meta/web';
import {
  branchOf,
  firstOf,
  flowChange,
  LIGHT_GOLD,
  onHexagon,
  outline,
  pointOn,
  PULSE_GAP,
  PULSE_SPEED,
  pulsesOn,
  routeTo,
  sincePulse,
  skyGlows,
  strandSwell,
  webFlow,
} from './flow';
import type { Curve, FlowEdge, WebFlow } from './flow';
import { webModel } from './model';
import { boardColor } from './render';

const web = assembleWeb(fixtureContent(), 'fire', FULL_SCOPE);
const layout = layoutWeb(web);
const account: AccountProgress = { singularityBeaten: false };

const owning = (ranks: Readonly<Record<string, number>>): CharacterProgress => ({
  ...emptyProgress('fire'),
  bestWave: 100,
  ranks: { ...ranks },
});
const modelOf = (ranks: Readonly<Record<string, number>>) =>
  webModel(web, layout, owning(ranks), account);
const flowOf = (ranks: Readonly<Record<string, number>>): WebFlow => webFlow(web, modelOf(ranks));

/** The center's first branch: its nodes, and every rank of those with a fixed count. */
const BRANCH = web.nodes
  .map(({ id }) => branchOf(id))
  .find((branch) => branch?.startsWith('fire.center.')) as string;
const inBranch = web.nodes.filter(({ id }) => branchOf(id) === BRANCH);
const FULL: Record<string, number> = {};
for (const { id, ranks } of inBranch) if (typeof ranks === 'number') FULL[id] = ranks;
const [FIRST] = inBranch.filter(({ id }) => web.neighbours.get(web.root)?.includes(id));
const first = FIRST?.id as string;

const near = (p: Point, q: Point): void => {
  expect(p.x).toBeCloseTo(q.x, 6);
  expect(p.y).toBeCloseTo(q.y, 6);
};
const apart = (p: Point, q: Point): number => Math.hypot(p.x - q.x, p.y - q.y);
/** Which side of the link a point is on: the sign of its distance from the line. */
const sideOf = ({ from, to }: FlowEdge, p: Point): number =>
  Math.sign((to.x - from.x) * (p.y - from.y) - (to.y - from.y) * (p.x - from.x));

describe('branchOf', () => {
  it('names the branch of a 4-part id, and none for the nodes that stand by themselves', () => {
    expect(branchOf('fire.center.furnace.r1')).toBe('fire.center.furnace');
    expect(branchOf('fusion.fire.crit.core')).toBe('fusion.fire.crit');
    expect(branchOf('outer.poison.main.entry')).toBeNull();
    expect(branchOf(web.root)).toBeNull();
  });
});

describe('webFlow', () => {
  it('starts with the signature alone', () => {
    const flow = flowOf({});
    expect([...flow.nodes.keys()]).toEqual([web.root]);
    expect(flow.nodes.get(web.root)).toMatchObject({ dist: 0, from: null, done: false });
    expect(flow.edges).toEqual([]);
    expect(flow.reach).toBe(0);
  });

  it('reaches every owned node by the shortest lit way, and no other', () => {
    const flow = flowOf(FULL);
    expect(new Set(flow.nodes.keys())).toEqual(new Set([web.root, ...Object.keys(FULL)]));
    for (const node of flow.nodes.values()) {
      if (node.from === null) continue;
      const source = flow.nodes.get(node.from);
      expect(node.dist).toBeCloseTo((source?.dist ?? NaN) + apart(source?.at as Point, node.at));
    }
    for (const edge of flow.edges) {
      expect(edge.dist).toBe(flow.nodes.get(edge.a)?.dist);
      expect(edge.dist).toBeLessThanOrEqual(flow.nodes.get(edge.b)?.dist ?? NaN);
    }
    const dists = flow.edges.map((edge) => edge.dist);
    expect(dists).toEqual([...dists].sort((p, q) => p - q));
  });

  it('does not light an owned node the signature has no lit way to', () => {
    const cut = { ...FULL };
    delete cut[first];
    expect(flowOf(cut).nodes.size).toBe(1);
  });

  it('shines with the share of the ranks owned', () => {
    const most = FULL[first] as number;
    expect(most).toBeGreaterThan(1);
    expect(flowOf({ [first]: 1 }).nodes.get(first)?.power).toBeCloseTo(1 / most);
    expect(flowOf({ [first]: most }).nodes.get(first)?.power).toBe(1);
    const endless = inBranch.find(({ ranks }) => typeof ranks !== 'number')?.id as string;
    const power = (rank: number) => flowOf({ ...FULL, [endless]: rank }).nodes.get(endless)?.power;
    expect(power(1)).toBeLessThan(power(5) as number);
    expect(power(1000)).toBe(1);
  });
});

describe('a finished branch', () => {
  it('is one with every fixed rank owned: its links are two gold strands', () => {
    const flow = flowOf(FULL);
    expect(flow.done).toEqual(new Set([BRANCH]));
    expect(flow.edges.length).toBeGreaterThan(0);
    for (const edge of flow.edges) {
      expect(edge.done).toBe(BRANCH);
      expect(edge.twin?.colors).toEqual([LIGHT_GOLD, LIGHT_GOLD]);
    }
    expect(flow.nodes.get(first)?.done).toBe(true);
    expect(flow.nodes.get(web.root)?.done).toBe(false);
  });

  it('is not one a single rank short', () => {
    const flow = flowOf({ ...FULL, [first]: (FULL[first] as number) - 1 });
    expect(flow.done.size).toBe(0);
    expect(flow.edges.every((edge) => edge.twin === null && edge.done === null)).toBe(true);
    expect(flow.arcs).toEqual([]);
  });

  it('ends at its tips: its nodes the light goes on from to no other of its own', () => {
    const flow = flowOf(FULL);
    const nodes = [...flow.nodes.values()];
    const tips = nodes.filter(({ tip }) => tip).map(({ id }) => id);
    expect(tips.length).toBeGreaterThan(0);
    for (const { id, dist } of nodes) {
      const onward = (web.neighbours.get(id) ?? []).some(
        (next) => branchOf(next) === BRANCH && (flow.nodes.get(next)?.dist ?? 0) > dist,
      );
      expect(tips.includes(id)).toBe(branchOf(id) === BRANCH && !onward);
    }
    const short = flowOf({ ...FULL, [first]: (FULL[first] as number) - 1 });
    expect([...short.nodes.values()].some(({ tip }) => tip)).toBe(false);
  });

  it('has strands that take turns to pass over each other', () => {
    const { edges } = flowOf(FULL);
    const pairs = edges.flatMap((edge) => {
      const before = edges.find((other) => other.b === edge.a);
      return before === undefined ? [] : [[before.twin?.over, edge.twin?.over]];
    });
    expect(pairs.length).toBeGreaterThan(0);
    for (const pair of pairs) expect([...pair].sort()).toEqual([0, 1]);
  });

  it('has strands that swap sides on each link and run on past each badge', () => {
    const flow = flowOf(FULL);
    for (const edge of flow.edges) {
      const strands = edge.twin?.strands ?? [];
      expect(strands).toHaveLength(2);
      const starts = strands.map((curve) => sideOf(edge, pointOn(curve, 0)));
      const ends = strands.map((curve) => sideOf(edge, pointOn(curve, 1)));
      expect(starts).toEqual([-(starts[1] as number), starts[1]]);
      expect(ends).toEqual(starts.map((side) => -side));
      // Every strand's end is a start of one of the next link's, or goes on in an arc.
      const next = flow.edges.filter((other) => other.a === edge.b);
      for (const strand of strands) {
        const end = pointOn(strand, 1);
        const onward = next.some((other) =>
          other.twin?.strands.some((curve) => apart(pointOn(curve, 0), end) < 1e-6),
        );
        const rounded = flow.arcs.some(
          (arc) => Math.abs(apart(arc.at, end) - arc.r) < 1e-6 && apart(arc.at, edge.to) < 1e-6,
        );
        expect(onward || rounded).toBe(true);
      }
    }
  });
});

describe('a fusion', () => {
  const core = 'fusion.fire.crit.core';
  const model = modelOf({ [core]: 1 });

  it('is two strands in its two schools’ colours from the start', () => {
    // The hub node its chain hangs from, and the way there from the signature.
    const hub = web.neighbours.get(core)?.find((id) => web.byId.get(id)?.board === 'hub') as string;
    const way = wayTo(hub);
    const flow = flowOf({ ...Object.fromEntries(way.map((id) => [id, 1])), [core]: 1 });
    const link = flow.edges.find((edge) => edge.b === core);
    expect(link?.twin?.colors).toEqual([
      boardColor(web, 'fire.center'),
      boardColor(web, 'outer.crit'),
    ]);
    expect(flow.nodes.get(core)?.grand).toBe(true);
  });

  it('is met at its core by the other school’s light', () => {
    const meeting = webFlow(web, model).meets.get(core);
    const view = model.nodes.find((node) => node.id === core);
    expect(meeting?.color).toBe(boardColor(web, 'outer.crit'));
    near(meeting?.points.at(-1) as Point, view?.at as Point);
    const away = (meeting?.points ?? []).map((p) => apart(p, view?.at as Point));
    expect(away).toEqual([...away].sort((p, q) => q - p));
  });
});

describe('a strand', () => {
  const curve: Curve = [
    { x: 0, y: 0 },
    { x: 40, y: -30 },
    { x: 60, y: 50 },
    { x: 100, y: 10 },
  ];

  it('swells where it passes over the other, thins where it passes under, and joins the next evenly', () => {
    for (const over of [true, false]) {
      expect(strandSwell(0, over)).toBeCloseTo(1);
      expect(strandSwell(1, over)).toBeCloseTo(1);
    }
    expect(strandSwell(0.5, true)).toBeGreaterThan(1.5);
    expect(strandSwell(0.5, false)).toBeLessThan(0.8);
  });

  it('can be drawn part of the way, as while its branch turns gold', () => {
    for (const share of [0.2, 0.7, 1]) {
      for (const u of [0, 0.3, 1])
        near(pointOn(firstOf(curve, share), u), pointOn(curve, share * u));
    }
  });

  it('has an outline as wide at each point as asked', () => {
    const points = [0, 0.25, 0.5, 0.75, 1].map((u) => pointOn(curve, u));
    const edge = outline(points, (share) => 2 + 6 * share);
    expect(edge).toHaveLength(2 * points.length);
    points.forEach((at, i) => {
      const [left, right] = [edge[i], edge[edge.length - 1 - i]] as [Point, Point];
      expect(apart(left, right)).toBeCloseTo(2 + 1.5 * i, 6);
      near({ x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 }, at);
    });
  });
});

/** A shortest way from the signature to `id`, both left out and in. */
function wayTo(id: string): string[] {
  const from = new Map<string, string | null>([[web.root, null]]);
  const queue = [web.root];
  for (const at of queue) {
    for (const next of web.neighbours.get(at) ?? []) {
      if (from.has(next)) continue;
      from.set(next, at);
      queue.push(next);
    }
  }
  const way: string[] = [];
  for (let at: string | null = id; at !== null; at = from.get(at) ?? null) way.push(at);
  return way.filter((step) => step !== web.root);
}

describe('routeTo and flowChange', () => {
  it('gives the nodes from the signature out to one', () => {
    const flow = flowOf(FULL);
    const last = [...flow.nodes.values()].sort((p, q) => q.dist - p.dist)[0]?.id as string;
    const route = routeTo(flow, last);
    expect(route[0]?.id).toBe(web.root);
    expect(route.at(-1)?.id).toBe(last);
    for (const [i, node] of route.entries()) expect(node.from).toBe(route[i - 1]?.id ?? null);
    expect(routeTo(flow, 'nowhere')).toEqual([]);
  });

  it('tells what was bought: new nodes nearest first, ranks, and branches finished', () => {
    const before = flowOf({ [first]: 1 });
    const after = flowOf(FULL);
    const change = flowChange(before, after);
    expect(change.raised.map((node) => node.id)).toEqual([first]);
    expect(change.born).toHaveLength(Object.keys(FULL).length - 1);
    const dists = change.born.map((node) => node.dist);
    expect(dists).toEqual([...dists].sort((p, q) => p - q));
    expect(change.finished).toEqual([BRANCH]);
  });

  it('is empty for a refund and for no change', () => {
    const nothing = { born: [], raised: [], finished: [] };
    expect(flowChange(flowOf(FULL), flowOf({ [first]: 1 }))).toEqual(nothing);
    expect(flowChange(flowOf(FULL), flowOf(FULL))).toEqual(nothing);
  });
});

describe('the pulses', () => {
  it('run on from one link into the next', () => {
    const t = 7.3;
    const heads = (dist: number): readonly number[] => pulsesOn(dist, 400, 0, t);
    for (const head of heads(100)) {
      if (head < 250) continue;
      expect(heads(350).some((other) => Math.abs(other - (head - 250)) < 1e-6)).toBe(true);
    }
  });

  it('leave the signature once a gap, and stay on a link until their tail has left it', () => {
    const all = pulsesOn(0, PULSE_GAP * 3, 0, 0);
    expect(all).toEqual([0, PULSE_GAP, PULSE_GAP * 2]);
    const gone = 100 / PULSE_SPEED;
    expect(pulsesOn(0, 80, 30, gone)).toEqual([100]);
    expect(pulsesOn(0, 60, 30, gone)).toEqual([]);
  });

  it('were at a node as long ago as the light has run on since', () => {
    expect(sincePulse(PULSE_SPEED, 1.5)).toBeCloseTo(0.5);
    expect(sincePulse(0, 0)).toBe(0);
  });
});

describe('skyGlows', () => {
  it('glows over the center and over each revealed outer, stronger over an open one', () => {
    const entry = web.nodes.find(
      (node) => node.kind === 'entry' && node.board === 'outer.crit',
    ) as { readonly id: string };
    const glows = skyGlows(web, modelOf({ [entry.id]: 1 }));
    const revealed = modelOf({}).outers.filter((outer) => outer.accent !== null);
    expect(glows).toHaveLength(1 + revealed.length);
    expect(glows[0]?.color).toBe(boardColor(web, 'fire.center'));
    const alphas = new Set(glows.slice(1).map((glow) => glow.alpha));
    expect(alphas.size).toBe(2);
  });

  it('keeps an unrevealed outer’s colour to itself', () => {
    const model = webModel(web, layout, emptyProgress('fire'), account);
    const hidden = model.outers.filter((outer) => outer.state === 'hidden');
    expect(hidden.length).toBeGreaterThan(0);
    expect(skyGlows(web, model)).toHaveLength(1 + model.outers.length - hidden.length);
  });
});

describe('onHexagon', () => {
  it('walks a pointy-top hexagon’s outline', () => {
    near(onHexagon(10, Math.PI / 2), { x: 0, y: 10 });
    near(onHexagon(10, 0), { x: 10 * Math.cos(Math.PI / 6), y: 0 });
    near(onHexagon(10, Math.PI / 6), { x: 10 * Math.cos(Math.PI / 6), y: 5 });
  });
});
