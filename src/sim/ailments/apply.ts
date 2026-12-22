/**
 * Applying and moving ailments (docs/v3/implementation-plan-v3.md §2.5): the one place that
 * knows where each ailment lives. Burn goes to capped records (records.ts), or to DoT rings
 * under eternalFlame (BuildFlags.burnRings); poison always to rings (rings.ts); bleed to its
 * strongest-only slot (bleed.ts), or to rings under 大出血 (BuildFlags.bleedRings), up to
 * bleedMaxStacks live stacks; shock to its stacks (shock.ts). Each ailment's damage is
 * credited through ailmentCredit, from the source of what applied it, and a ring of each source
 * class holds it (a fusion ring credits the first fusion that applied to it).
 *
 * Hits (src/sim/combat/hit.ts) and the applyAilment and spreadAilment effects
 * (src/sim/effects/execute.ts) call these and raise ailmentApplied themselves. A spread moves
 * burn, poison or (血河, E9) bleed already dealt and raises its own event. A dead or leaked
 * enemy gives its rings back (releaseAilments), and targeting asks whether the damage over time
 * on an enemy will kill it (doomed).
 */

import type { Num } from '../../core/num';
import { add, lte, mul, num, ZERO } from '../../core/num';
import type { AilmentKind } from '../../data/triggers';
import { statAt } from '../build/eval';
import { SCOPED_INDEX } from '../build/modTable';
import { ailmentCredit } from '../build/sources';
import { orderNearest } from '../effects/select';
import { slotRow } from '../emitters/types';
import type { Payload } from '../emitters/types';
import type { Enemy, RunContext } from '../systems/context';
import { WARD_AILMENT_MULT, WARDED } from '../systems/enemyRecord';
import { addBleed, bleedLeft, holdsBleed } from './bleed';
import { addBurn, addBurnIfStronger, recordsLeft, spreadBurns } from './records';
import type { BurnSpread } from './records';
import {
  bleedRingEnd,
  liveBleedStacks,
  RING_BLEED,
  RING_BURN,
  RING_POISON,
  RING_SLOTS_BLEED,
} from './rings';

const DAMAGE = SCOPED_INDEX.damage;

/** The credit of a `kind` ailment applied by payload `p` (its source is the applier). */
export const creditOf = (ctx: RunContext, kind: AilmentKind, p: Payload): number =>
  ailmentCredit(ctx.sources, ctx.attribution, kind, p.source);

/**
 * Damage per second of an ailment with damage stat `perHit` (burnDamage, poisonDamage,
 * bleedDamage) that a hit of `base` applies through payload slot `slot`: base × perHit × the
 * slot row's damage, read at chain jump 0 on `enemy` (the row's `when` bonuses are a snapshot).
 */
export function ailmentDps(
  ctx: RunContext,
  enemy: Enemy,
  p: Payload,
  slot: number,
  base: Num,
  perHit: number,
): Num {
  const ev = ctx.evalInput;
  ev.now = ctx.now;
  ev.target = enemy;
  ev.chainJump = 0;
  return mul(base, perHit * statAt(ctx.table, slotRow(ctx.build, p, slot), DAMAGE, ev));
}

/** The enemy's ring of Enemy.rings slot `slot` crediting `credit`, taken from the pool if new. */
function ringFor(ctx: RunContext, enemy: Enemy, slot: number, credit: number): number {
  const r = enemy.rings[slot] as number;
  if (r >= 0) return r;
  const ring = ctx.rings.alloc(slot % 3, credit);
  enemy.rings[slot] = ring;
  enemy.dotRings++;
  return ring;
}

/** Recounts the live stacks of the enemy's rings of one ailment (Enemy.burnStacks, poisonStacks). */
export function syncRingStacks(ctx: RunContext, enemy: Enemy, first: number): void {
  const rings = enemy.rings;
  const stacks = ctx.rings.stacks;
  let live = 0;
  for (let c = first; c < first + 3; c++) {
    const r = rings[c] as number;
    if (r >= 0) live += stacks[r] as number;
  }
  if (first === RING_BURN) enemy.burnStacks = live;
  else enemy.poisonStacks = live;
}

/** The latest end of the enemy's stacks of one ailment in rings (Enemy.burnRingEnd, poisonRingEnd). */
const ringEnd = (enemy: Enemy, first: number): number =>
  first === RING_BURN ? enemy.burnRingEnd : enemy.poisonRingEnd;

/** Ring `r` of the enemy's rings of one ailment now has stacks until its end. */
function extendRingEnd(ctx: RunContext, enemy: Enemy, first: number, r: number): void {
  const end = ctx.rings.end[r] as number;
  if (end <= ringEnd(enemy, first)) return;
  if (first === RING_BURN) enemy.burnRingEnd = end;
  else enemy.poisonRingEnd = end;
}

/** `n` stacks of `dps` until tick `end` in the enemy's ring for `credit`'s class. */
function addToRing(
  ctx: RunContext,
  enemy: Enemy,
  first: number,
  credit: number,
  dps: Num,
  end: number,
  n: number,
  depth: number,
): void {
  // 元素護盾 (C7.6): the ward × WARD_AILMENT_MULT on every ailment applied to the enemy. Only a
  // v3 run's enemies have a record, so an M1 application pays this one test.
  const v = enemy.v3;
  if (v !== null && (v.defence & WARDED) !== 0) dps = mul(dps, WARD_AILMENT_MULT);
  const slot = first + (ctx.sources.cls[credit] as number);
  const r = ringFor(ctx, enemy, slot, credit);
  ctx.rings.apply(r, dps, ctx.now, end, n);
  extendRingEnd(ctx, enemy, first, r);
  syncRingStacks(ctx, enemy, first);
  if (depth < enemy.ailDepth) enemy.ailDepth = depth;
}

/** `n` burn stacks of `dps` until tick `end`, credited to `credit`, at trigger depth `depth`. */
export function applyBurn(
  ctx: RunContext,
  enemy: Enemy,
  dps: Num,
  end: number,
  depth: number,
  credit: number,
  n: number,
): void {
  if (!ctx.burnRings) {
    for (let s = 0; s < n; s++) addBurn(ctx, enemy, dps, end, depth, credit);
    return;
  }
  addToRing(ctx, enemy, RING_BURN, credit, dps, end, n, depth);
  ctx.events.push({ type: 'ignite', targetId: enemy.id, stacks: enemy.burnStacks });
}

/**
 * `n` burn stacks a zone causes (src/sim/systems/zones.ts: a zone or aura pulse hit's one, or a
 * zone's own burn term's): applyBurn's, except that at the records cap each stack replaces the
 * weakest of the stacks then held, the term's earlier ones included, only when stronger
 * (addBurnIfStronger, Hoshi's Q4/F4). Rings have no cap, so under burnRings they always join
 * one. Returns whether any stack was applied.
 */
export function applyPulseBurn(
  ctx: RunContext,
  enemy: Enemy,
  dps: Num,
  end: number,
  depth: number,
  credit: number,
  n: number,
): boolean {
  if (!ctx.burnRings) {
    let applied = false;
    for (let s = 0; s < n; s++) {
      if (addBurnIfStronger(ctx, enemy, dps, end, depth, credit)) applied = true;
    }
    return applied;
  }
  applyBurn(ctx, enemy, dps, end, depth, credit, n);
  return true;
}

/** `n` poison stacks of `dps` until tick `end`, credited to `credit`, at trigger depth `depth`. */
export function applyPoison(
  ctx: RunContext,
  enemy: Enemy,
  dps: Num,
  end: number,
  depth: number,
  credit: number,
  n: number,
): void {
  addToRing(ctx, enemy, RING_POISON, credit, dps, end, n, depth);
  ctx.events.push({
    type: 'ailmentApplied',
    targetId: enemy.id,
    ailment: 'poison',
    stacks: enemy.poisonStacks,
  });
}

/**
 * `n` bleed stacks of `dps` until tick `until`, credited to `credit`, at trigger depth `depth`;
 * returns the stacks the enemy holds once they are applied, 0 when none is. Without bleedRings
 * the strongest-only slot takes one when it is stronger (addBleed), and that is 1. With it
 * (大出血, BuildFlags.bleedRings) the stacks go to the enemy's bleed ring for credit's class, as
 * poison's do, up to bleedMaxStacks live stacks (liveBleedStacks): at the cap none is applied,
 * and below it as many as there is room for. The strongest-only fields stay as they are.
 */
export function applyBleed(
  ctx: RunContext,
  enemy: Enemy,
  dps: Num,
  until: number,
  depth: number,
  credit: number,
  n: number,
): number {
  const flags = ctx.build.flags;
  if (!flags.bleedRings) return addBleed(ctx, enemy, dps, until, depth, credit) ? 1 : 0;
  const now = ctx.now;
  if (!(until > now)) return 0;
  const live = liveBleedStacks(ctx.rings, enemy, now);
  const room = flags.bleedMaxStacks - live;
  if (room <= 0) return 0;
  const stacks = n < room ? n : room;
  // 元素護盾 (C7.6), as addToRing.
  const v = enemy.v3;
  if (v !== null && (v.defence & WARDED) !== 0) dps = mul(dps, WARD_AILMENT_MULT);
  const r = ringFor(ctx, enemy, RING_BLEED + (ctx.sources.cls[credit] as number), credit);
  ctx.rings.apply(r, dps, now, until, stacks);
  // Movement counts the moves of enemies that hold a bleed ring from now on (countBleedRingMove).
  ctx.bleedApplied = true;
  if (depth < enemy.ailDepth) enemy.ailDepth = depth;
  return live + stacks;
}

/**
 * Moves the burn or poison of `source`'s rings (first: RING_BURN or RING_POISON) to every
 * other alive enemy within `radiusSq` of it, `maxTargets` of them at most: the first in id order,
 * or with `nearest` the nearest to `source`, nearest first (ties by id), each as moveRings gives
 * it, or with `fill` as fillRings does. Returns the enemies that took any, or −1 when `source`
 * holds no such stack.
 */
function spreadRings(
  ctx: RunContext,
  source: Enemy,
  first: number,
  radiusSq: number,
  f: number,
  sf: number,
  maxTargets: number,
  depth: number,
  nearest: boolean,
  fill: boolean,
): number {
  // As spreadBurns: only stacks that have not ended move, and none means no spread.
  if (ringEnd(source, first) <= ctx.now) return -1;
  // In id order, or nearest first; moving stacks kills nothing, so collecting the targets first
  // changes nothing.
  const targets = ctx.spreadTargets;
  let count = ctx.grid.within(source.x, source.y, radiusSq, targets);
  if (nearest && maxTargets < count) {
    count = orderNearest(targets, count, maxTargets, source.x, source.y, source);
  }
  let spreadTo = 0;
  for (let i = 0; i < count && spreadTo < maxTargets; i++) {
    const enemy = targets[i] as Enemy;
    if (enemy === source) continue;
    if (!fill) moveRings(ctx, source, enemy, first, f, sf, depth);
    else if (!fillRings(ctx, source, enemy, first, f, sf, depth)) continue;
    spreadTo++;
  }
  return spreadTo;
}

/**
 * moveRings for a spread that fills (BurnSpread.fill): `enemy` takes at most what brings its
 * damage left up to `source`'s, and stack counts at most up to `source`'s, so whatever dies
 * next to it, it never holds more than the hottest of them did. False when it burns as strongly
 * already and takes none.
 */
function fillRings(
  ctx: RunContext,
  source: Enemy,
  enemy: Enemy,
  first: number,
  f: number,
  sf: number,
  depth: number,
): boolean {
  const left = ringsLeft(ctx, source, first);
  const room = left > 0 ? 1 - ringsLeft(ctx, enemy, first) / left : 0;
  if (room <= 0) return false;
  const burn = first === RING_BURN;
  const held = burn ? source.burnStacks : source.poisonStacks;
  const has = burn ? enemy.burnStacks : enemy.poisonStacks;
  const space = held > 0 ? Math.max(0, 1 - has / held) : 0;
  moveRings(ctx, source, enemy, first, Math.min(f, room), Math.min(sf, space), depth);
  return true;
}

/**
 * Gives `enemy` the burn or poison of `source`'s rings (first: RING_BURN or RING_POISON): `f`
 * of their damage left and floor(sf × their live stacks) stack counts, keeping each ring's
 * class and credit, at trigger depth `depth`. A ring whose stacks have all ended moves nothing.
 * A warded receiver takes 元素護盾's share of the damage (C7.6), the stack counts as they are;
 * the source keeps its own rings whole either way.
 */
function moveRings(
  ctx: RunContext,
  source: Enemy,
  enemy: Enemy,
  first: number,
  f: number,
  sf: number,
  depth: number,
): void {
  // 元素護盾 (C7.6): the ward × WARD_AILMENT_MULT on every ailment applied to the enemy. Only a
  // v3 run's enemies have a record, so an M1 application pays this one test.
  const v = enemy.v3;
  if (v !== null && (v.defence & WARDED) !== 0) f *= WARD_AILMENT_MULT;
  const pool = ctx.rings;
  const now = ctx.now;
  const from = source.rings;
  for (let slot = first; slot < first + 3; slot++) {
    const r = from[slot] as number;
    if (r < 0 || (pool.end[r] as number) <= now) continue;
    // A new ring may grow the pool: take it before reading the pool's arrays.
    const d = ringFor(ctx, enemy, slot, pool.credit[r] as number);
    pool.spread(r, d, f, sf, now);
    extendRingEnd(ctx, enemy, first, d);
  }
  syncRingStacks(ctx, enemy, first);
  if (depth < enemy.ailDepth) enemy.ailDepth = depth;
}

/**
 * toSplitChildren (kill step 2b, src/sim/systems/death.ts): each of the children `source` split
 * into, ctx.enemies[first .. end), takes `f` of its poison's damage left and of its live stacks
 * (moveRings), at trigger depth `depth`; no grid query, no target cap, no event. Nothing moves
 * once its poison stacks have all ended.
 */
export function spreadPoisonToChildren(
  ctx: RunContext,
  source: Enemy,
  first: number,
  end: number,
  f: number,
  depth: number,
): void {
  if (source.poisonRingEnd <= ctx.now) return;
  const enemies = ctx.enemies;
  for (let i = first; i < end; i++) {
    moveRings(ctx, source, enemies[i] as Enemy, RING_POISON, f, f, depth);
  }
}

/**
 * spreadAilment's burn: records as M1's Pandemic copies them (spreadBurns), or under
 * eternalFlame the rings, each stack at `effect` of its damage, up to the source's burn with
 * `fill`. Both raise 'burnSpread'.
 */
export function spreadBurn(
  ctx: RunContext,
  source: Enemy,
  spread: BurnSpread,
  depth: number,
): void {
  if (!ctx.burnRings) {
    spreadBurns(ctx, source, spread, depth);
    return;
  }
  const targets = spreadRings(
    ctx,
    source,
    RING_BURN,
    spread.radiusSq,
    spread.effect,
    1,
    Infinity,
    depth,
    false,
    spread.fill === true,
  );
  if (targets < 0) return;
  ctx.events.push({
    type: 'burnSpread',
    enemyId: source.id,
    x: source.x,
    y: source.y,
    radius: spread.radius,
    targets,
  });
}

/**
 * spreadAilment's poison: `stacks` (sf) of the source's poison stacks, the longest-lasting
 * first, with that share × `effect` of their damage left, to at most `maxTargets` enemies: the
 * first in id order, or with `nearest` the nearest to the source, nearest first; with `fill`
 * each up to the source's poison.
 */
export function spreadPoison(
  ctx: RunContext,
  source: Enemy,
  spread: BurnSpread,
  sf: number,
  maxTargets: number,
  depth: number,
  nearest = false,
): void {
  const targets = spreadRings(
    ctx,
    source,
    RING_POISON,
    spread.radiusSq,
    spread.effect * sf,
    sf,
    maxTargets,
    depth,
    nearest,
    spread.fill === true,
  );
  if (targets < 0) return;
  ctx.events.push({
    type: 'ailmentSpread',
    ailment: 'poison',
    enemyId: source.id,
    x: source.x,
    y: source.y,
    radius: spread.radius,
    targets,
  });
}

/**
 * spreadAilment's bleed (血河, gd:402; E9): the bleed `source` holds now to the other alive
 * enemies within the spread radius of it, with `behind` only those farther from the player than
 * it (Enemy.dist strictly greater, both as they stand now), at most `maxTargets` of those: the
 * first in id order, or with `nearest` the nearest to `source`, nearest first (ties by id).
 * Without bleedRings each is offered a copy of its one bleed, `effect` × its damage per second
 * until its own end, credited to its credit, at trigger depth `depth`, through addBleed, so an
 * enemy whose own bleed has as much damage left keeps it. Under 大出血's bleedRings each is
 * raised toward the source's live stacks (raiseBleedRings). One ailmentSpread event with the
 * enemies that took it; nothing moves and no event comes when `source` holds no live bleed. The
 * source keeps its own bleed whole.
 */
export function spreadBleed(
  ctx: RunContext,
  source: Enemy,
  spread: BurnSpread,
  maxTargets: number,
  depth: number,
  nearest: boolean,
  behind: boolean,
): void {
  const now = ctx.now;
  const rings = ctx.build.flags.bleedRings;
  const held = rings ? liveBleedStacks(ctx.rings, source, now) : holdsBleed(source, now) ? 1 : 0;
  if (held === 0) return;
  // Moving a bleed kills nothing, so collecting the targets first changes nothing. The source,
  // and with `behind` an enemy no farther from the player, is left out before the cap counts.
  const targets = ctx.spreadTargets;
  const found = ctx.grid.within(source.x, source.y, spread.radiusSq, targets);
  const dist = source.dist;
  let count = 0;
  for (let i = 0; i < found; i++) {
    const enemy = targets[i] as Enemy;
    if (enemy === source || (behind && !(enemy.dist > dist))) continue;
    targets[count++] = enemy;
  }
  if (maxTargets < count) {
    count = nearest ? orderNearest(targets, count, maxTargets, source.x, source.y) : maxTargets;
  }
  let reached = 0;
  if (rings) {
    const cap = Math.min(held, ctx.build.flags.bleedMaxStacks);
    for (let i = 0; i < count; i++) {
      if (raiseBleedRings(ctx, source, targets[i] as Enemy, cap, spread.effect, depth)) reached++;
    }
  } else {
    const dps = mul(source.bleedDps, spread.effect);
    const until = source.bleedUntil;
    const credit = source.bleedSource;
    for (let i = 0; i < count; i++) {
      if (addBleed(ctx, targets[i] as Enemy, dps, until, depth, credit)) reached++;
    }
  }
  ctx.events.push({
    type: 'ailmentSpread',
    ailment: 'bleed',
    enemyId: source.id,
    x: source.x,
    y: source.y,
    radius: spread.radius,
    targets: reached,
  });
}

/**
 * Under bleedRings: raises `enemy`'s live bleed stacks (liveBleedStacks) to `cap`, the stacks
 * `source` holds, at most bleedMaxStacks, from `source`'s live bleed rings in slot order
 * (center, outer, fusion): from a ring of n stacks lasting past now (RingPool.liveCount), k of
 * them, as moveRings moves a share (RingPool.spread with k / n of the ring's damage left ×
 * `effect`, so each new stack at its per-stack damage, and k of its stack counts, the
 * longest-lasting first), keeping its class, credit and end, at trigger depth `depth`. A warded
 * enemy takes 元素護盾's share of the damage (C7.6), the counts as they are. True when it took a
 * stack; at `cap` or above it takes none.
 */
function raiseBleedRings(
  ctx: RunContext,
  source: Enemy,
  enemy: Enemy,
  cap: number,
  effect: number,
  depth: number,
): boolean {
  const pool = ctx.rings;
  const now = ctx.now;
  let room = cap - liveBleedStacks(pool, enemy, now);
  if (room <= 0) return false;
  // 元素護盾 (C7.6), as moveRings.
  const v = enemy.v3;
  const f = v !== null && (v.defence & WARDED) !== 0 ? effect * WARD_AILMENT_MULT : effect;
  const from = source.rings;
  let moved = 0;
  for (let slot = RING_BLEED; slot < RING_SLOTS_BLEED && room > 0; slot++) {
    const r = from[slot] as number;
    if (r < 0 || (pool.end[r] as number) <= now) continue;
    // n: the ring's stacks as spread counts the live ones it moves a share of (liveCount), so
    // the share k / n moves k whole stacks with k / n of its damage left, on a step tick before
    // its step (a kill's spread) as after it. The cap and the room, from liveBleedStacks, still
    // count the stacks that end at that step: the source's lift the cap, the target's own take
    // up its room.
    const n = pool.liveCount(r, now);
    if (n <= 0) continue;
    const share = (n < room ? n : room) / n;
    // A new ring may grow the pool: take it before reading the pool's arrays.
    const d = ringFor(ctx, enemy, slot, pool.credit[r] as number);
    const m = pool.spread(r, d, f * share, share, now);
    moved += m;
    room -= m;
  }
  if (moved === 0) return false;
  ctx.bleedApplied = true;
  if (depth < enemy.ailDepth) enemy.ailDepth = depth;
  return true;
}

/**
 * A dead or leaked enemy gives its DoT rings back to the pool: every slot of its array, so
 * bleed's too in a run with bleedRings.
 */
export function releaseAilments(ctx: RunContext, enemy: Enemy): void {
  if (enemy.dotRings === 0) return;
  const rings = enemy.rings;
  for (let slot = 0; slot < rings.length; slot++) {
    const r = rings[slot] as number;
    if (r < 0) continue;
    ctx.rings.release(r);
    rings[slot] = -1;
  }
  enemy.dotRings = 0;
  enemy.poisonStacks = 0;
  enemy.burnRingEnd = 0;
  enemy.poisonRingEnd = 0;
  if (ctx.burnRings) enemy.burnStacks = 0;
}

/**
 * Damage the enemy's rings of one ailment have yet to deal, as A2's records term counts it:
 * nothing once all their stacks have ended. Burn records leave the enemy when the ailments step
 * of the tick they end in expires them, so targeting earlier in that tick still counts them;
 * a ring's stacks count until the same point (ending after the previous tick).
 */
function ringsLeft(ctx: RunContext, enemy: Enemy, first: number): number {
  if (!(ringEnd(enemy, first) > ctx.now - 1)) return 0;
  const rings = enemy.rings;
  const remaining = ctx.rings.remaining;
  let left = 0;
  for (let slot = first; slot < first + 3; slot++) {
    const r = rings[slot] as number;
    if (r >= 0) left += remaining[r] as number;
  }
  return left;
}

/**
 * With bleedRings, what the enemy's bleed rings have yet to deal, as ringsLeft counts it: their
 * remaining, unweighted (C3D:1765's Σ), nothing once all their stacks have ended.
 */
function bleedRingsLeft(ctx: RunContext, enemy: Enemy): number {
  if (!(bleedRingEnd(ctx.rings, enemy) > ctx.now - 1)) return 0;
  const rings = enemy.rings;
  const remaining = ctx.rings.remaining;
  let left = 0;
  for (let slot = RING_BLEED; slot < RING_BLEED + 3; slot++) {
    const r = rings[slot] as number;
    if (r >= 0) left += remaining[r] as number;
  }
  return left;
}

/**
 * The damage over time already on the enemy will kill it: shots should go elsewhere. Its burn
 * records with what they have pending (nothing without a live record; A2), its rings (likewise
 * nothing without a live stack), bleed's under bleedRings included (bleedRingsLeft), and its
 * strongest-only bleed; with only records this is M1's sum. A v3 onion with more than its last
 * shell left is never doomed: emptying a shell only breaks it (src/sim/systems/onion.ts), so
 * shots keep coming until its last one.
 */
export function doomed(ctx: RunContext, enemy: Enemy): boolean {
  const records = enemy.burns.length !== 0;
  if (!records && enemy.dotRings === 0 && enemy.bleedUntil === 0) return false;
  // An M1 enemy past the early return pays this one test.
  const v3 = enemy.v3;
  if (v3 !== null && v3.layersLeft > 1) return false;
  let left = records ? recordsLeft(ctx, enemy) : ZERO;
  if (enemy.dotRings !== 0) {
    left = add(left, num(ringsLeft(ctx, enemy, RING_BURN) + ringsLeft(ctx, enemy, RING_POISON)));
    if (ctx.build.flags.bleedRings) left = add(left, num(bleedRingsLeft(ctx, enemy)));
  }
  if (enemy.bleedUntil !== 0) left = add(left, bleedLeft(ctx, enemy));
  return lte(enemy.hp, left);
}
