/**
 * The effect phase (docs/v3/implementation-plan-v3.md §2.6, §2.15): due periodic triggers fire,
 * then up to EFFECTS_PER_TICK queued effects run in queue order; effects queued meanwhile join
 * the tail. Each effect kind has its executor in EFFECTS, typed over EffectKind, so a kind added
 * to the vocabulary does not compile without one. An effect on its event's enemy does nothing
 * once that enemy is dead; area effects start at the event's position. A trigger's selector
 * (select.ts) puts the enemy it picked in the entry's target, and area effects center on that
 * enemy instead, or on the player for a 'player' pick (CompiledEffect.atTarget, atPlayer). An
 * area capped by maxTargets reaches the first enemies in id order, or the nearest with order
 * 'nearest' (orderNearest).
 *
 * Effect hits go through hitWithPayload like any hit, with the effect's payload (its tags and
 * source, the effects stream, no flags) at the entry's depth and origin, so their kills and
 * triggers follow the same rules. A shatter's hits (SHATTER_TRIGGER) take the payload of the
 * source its entry is credited to, and deal their share of the victim's max life. Area queries
 * write to ctx.effectTargets, which nothing an executor's hits reach writes while it walks them:
 * effects never nest, transfers at a kill use ctx.spreadTargets, and a freeze takes its list
 * from ctx.centerEvents.freezeTargets into the center-event scratch, whose triggers and hooks
 * only queue (src/sim/effects/centerEvents.ts).
 *
 * A repeatAttack makes the signature attack again (REPEAT_STEPS), as no attack of its own, on
 * its effect's repeat payload (RunContext.sys.repeat: the signature's, flagged SIGNATURE and
 * REPEAT, on the effects stream): at once, or, with timing 'nextAttack', right after the
 * attack's next own firing (drainRepeatCharges), at most REPEAT_CHARGE_CAP waiting. An entry
 * whose event came from a repeat's hit (REPEAT) repeats nothing (rule 7). The repeats that wait
 * for a tick instead (殘影's echoes, RunContext.sys.repeat.delayed) fire through the same steps
 * once their tick has come (drainDelayedRepeats).
 *
 * A detonate takes its share of the damage an ailment has left on its live target
 * (src/sim/ailments/remaining.ts) and deals it at once, as it is (PRESCALED); with a dead
 * target it deals that share of what the victim had left, its entry's value, and consumes
 * nothing: a kill trigger's (recordPendingKills, dispatch.ts) or a rule module's (pyreChain).
 * On a chainJump or droneImpact trigger a target that died before the detonate ran leaves
 * nothing: those events' values are angles (angleValued), not an ailment's damage.
 *
 * A projectiles effect spawns its small projectiles in the shot pool (src/sim/systems/shots.ts),
 * through spawnShot and PROJECTILE_CAP, from the event's point or the player: homing at its
 * live target or at the nearest enemies, or straight out around its start or in a fan at its
 * target. They carry the entry's depth and origin and are no attack: round −1 (never a fan
 * round's primary) and owner −1. They count nothing in Enemy.inbound.
 *
 * A slashLine cuts a line `length` long from the event's point, or from its live target, away
 * from the player, at the alive enemy nearest to its start (but one right on it), at the live
 * target, on along a chain jump, at the angle its chainJump event carries as its value, or along
 * a drone's flight, at the angle its droneImpact event carries; without a direction it does
 * nothing. Its slash event comes before its hits. It hits once each, in id order, the enemies
 * within half its width and their radius of the line: those
 * whose centre lies in the line's box grown by half the width and ctx.shotPad
 * (grid.inSegmentBox), then the tough ones outside the box, whose radius is larger than the pad,
 * from the grid's marked list (as a straight shot's path, shots.ts). With alwaysCrit its hits
 * crit whatever their roll, which is drawn all the same. A coinHit hits its live target once,
 * after its coin event; its payload carries the bypass bits (Payload.bypass).
 *
 * A chainBolt is an attack of its own (beginAttack, src/sim/combat/chain.ts) on its live target,
 * or on the alive enemy nearest the event's point within the chain range: its first hit, which
 * counts 1 in its chain budget, then exactly `jumps` jumps on the general chain path
 * (chainGeneral, src/sim/combat/policy.ts) without a policy. Its payload shocks each enemy a
 * jump lands on and leaves alive (Payload.shockOnHit), and the executor its first one alike.
 * With from 'nearestOther' the event's own enemy is left out, and with `bolts` above 1 it is that
 * many such attacks on the nearest enemies, picked before the first one fires, nearest first
 * (E7). With `arc` each first hit's event carries the event's point as its fromX and fromY,
 * which only the hit event reads, so the renderer draws the bolt's arc from there.
 *
 * A comboStack adds its stacks to the run's combo, up to its cap, and a buff starts or extends
 * its window on the cadence of the emitters it takes (src/sim/systems/combo.ts).
 *
 * A spawnDrone appends its timed rows to the drone pool (spawnRows, src/sim/systems/drones.ts)
 * at the event's point, each keeping the entry's effect, depth and origin and living its
 * effect's SpawnSpecs.lifeTicks; a row past the summon cap or its maxLive is refused and counted
 * (summonCapped). They first step in the next tick's drone stage, which runs before this phase.
 * A seated one's rows (E8) are sentries, whose fires come back to this queue as the entries of
 * their effect's fire (CompiledEffect.fire), at the row's depth and origin.
 *
 * A thaw (E6) ends the freeze of its live target, a normal enemy frozen now, and starts its frost
 * immunity there (thawEnemy, src/sim/ailments/frost.ts); it raises no event.
 *
 * A push moves every enemy within its radius of its center `distance` further out; a pull (E15,
 * ◆引力) moves its live target alone, if no boss, in to R from the player along its own
 * direction: R the aura's reach for 'auraEdge' (auraReach, src/sim/build/size.ts: the
 * auraRadius stat as the build sizes it, where an aura's pulse reaches), else `to` as it is,
 * or a few ulps below R where player + u × R would round outside R's squared test (landing).
 * Both set the enemy's dist and position, and rebuild the grid mid-phase once they moved one,
 * so the effects after them this tick query the new positions. A pull draws nothing and raises
 * no event; the enemy AI reads the new dist on the next tick (src/sim/systems/enemyAi.ts).
 *
 * A spreadAilment moves its live target's burn, poison or bleed (血河, E9: spreadBleed, with
 * `behind` only to the enemies farther from the player than the target) to the enemies within
 * its spread; it deals no damage and raises no ailmentApplied.
 *
 * A spendShards (E17, ◆撒幣 and ◆買斷, lead ruling 27) takes SimState.shards × fraction off the run's
 * shards into SimState.shardsSpent, in Num and unrounded; the wallet is not the run's and is never
 * spent. It needs no target, draws nothing and raises no event. Without liveTarget it is paid on
 * every firing, whatever the effects after it find; with it (lead ruling G5), only while the
 * entry's target is alive when it runs (liveTarget): the test a coinHit or an execute after it in
 * its `do` makes, so the spend goes with the coin's hit or the execute's kill (a boss passed over),
 * unless the tick's effect budget (EFFECTS_PER_TICK) defers that effect to a later tick, in which
 * its target may die first. The hits of the effects after it in its `do` (a coinHit's) read the
 * shardsHeld the tick's globals step wrote before this phase (src/sim/systems/globals.ts), so the
 * spend shows in shardsHeld from the next tick's step on.
 *
 * An interest effect (E17, 利息 and ◆獎勵波, gd:501) never runs from the queue: its waveCleared
 * trigger runs it at the clear, through the inline entry, whose value is the cleared wave's
 * number (fireWaveCleared, dispatch.ts). It pays base × rate into SimState.interestShards, in Num
 * and unrounded, and counts the payout in SimState.interestPayouts; rate = min(rateMax,
 * interestRate + n × rateStep), n the payouts before it, base the run's shards plus, under ◆複利
 * (BuildFlags.interestHeld), the pool, and on a wave that is a multiple of BONUS_WAVE_EVERY the
 * rate × the bonusWaveInterest stat. A stat not above 0 (NaN included) counts as 0, so no payout
 * is negative. It needs no target, never touches SimState.shards, draws nothing and raises no
 * event.
 */

import type { Num } from '../../core/num';
import { add, gt, mul, num, sub, toNumber, ZERO } from '../../core/num';
import type { SignatureId } from '../../data/rules';
import type { AppliedAilment, ChainBoltSpec } from '../../data/triggers';
import { BONUS_WAVE_EVERY, INTEREST_RATE_MAX, INTEREST_RATE_STEP } from '../../data/triggers';
import {
  ailmentDps,
  applyBleed,
  applyBurn,
  applyPoison,
  creditOf,
  spreadBleed,
  spreadBurn,
  spreadPoison,
} from '../ailments/apply';
import { addFrost, thawEnemy } from '../ailments/frost';
import { consumeAilment, remainingOf } from '../ailments/remaining';
import { addShock } from '../ailments/shock';
import { auraReach, sizeOf } from '../build/size';
import { REPEAT_CHARGE_CAP, SMALL_PROJECTILE_TICKS } from '../caps';
import { beginAttack, endAttack } from '../combat/chain';
import { applyHitDamage, hitWithPayload } from '../combat/hit';
import { chainGeneral } from '../combat/policy';
import { fireArcRepeat } from '../emitters/arc';
import { fireFanRepeat } from '../emitters/fan';
import { fireLobRepeat } from '../emitters/lob';
import { createPayload, PCT_MAX_HP, SLOT_BLEED, SLOT_BURN, SLOT_POISON } from '../emitters/types';
import type { EmitterRuntime, Payload } from '../emitters/types';
import { fireVolleyRepeat } from '../emitters/volley';
import { addComboStacks, fireBuff } from '../systems/combo';
import type { Enemy, RunContext } from '../systems/context';
import { spawnRows, swarmRepeat } from '../systems/drones';
import { rebuildGrid } from '../systems/grid';
import { MOTION_HOMING, MOTION_STRAIGHT, spawnShot } from '../systems/shots';
import type { SpawnSpecs } from '../systems/systemState';
import { addZone, PULSES_PER_SECOND } from '../systems/zones';
import { raiseFreeze } from './centerEvents';
import { fireApplied, fireOne } from './dispatch';
import { REPEAT } from './flags';
import { dequeue } from './queue';
import type { EffectEntry } from './queue';
import { orderNearest } from './select';
import { EFFECTS_PER_TICK, EVENT } from './types';
import type {
  CompiledEffect,
  CompiledEffectKind,
  CompiledEffectSpec,
  CompiledTrigger,
} from './types';

type Executor<K extends CompiledEffectKind> = (
  ctx: RunContext,
  spec: Extract<CompiledEffectSpec, { kind: K }>,
  fx: CompiledEffect,
  entry: Readonly<EffectEntry>,
) => void;

/** The event's enemy, if it is still alive. */
const liveTarget = (entry: Readonly<EffectEntry>): Enemy | null =>
  entry.target !== null && entry.target.alive ? entry.target : null;

/** Whether the trigger at `origin` listens to an event whose value is an angle (EffectEntry). */
const angleValued = (ctx: RunContext, origin: number): boolean => {
  const on = ctx.build.triggers[origin]?.on;
  return on === EVENT.chainJump || on === EVENT.droneImpact;
};

/**
 * `spec`'s radius as compileBuild sized its radiusSq (sizedEffect): r × (areaFactor ×
 * thornsFactor) when its tags hold thorns (E16), sizeOf(r) otherwise. An explode's, a nova's and
 * a groundZone's, none of which spreads. At thornsFactor 1 the two are the same number, so the
 * tags are read only when it is not 1: a build at the stat's base pays one compare.
 */
const sizedRadius = (
  ctx: RunContext,
  spec: { readonly radius: number; readonly tags?: readonly string[] },
): number => {
  const flags = ctx.build.flags;
  return flags.thornsFactor !== 1 && spec.tags?.includes('thorns') === true
    ? spec.radius * (flags.areaFactor * flags.thornsFactor)
    : sizeOf(ctx.build, spec.radius);
};

/** Writes the alive enemies within the effect's radius of (x, y) to ctx.effectTargets. */
const within = (ctx: RunContext, fx: CompiledEffect, x: number, y: number): number =>
  ctx.grid.within(x, y, fx.radiusSq, ctx.effectTargets);

/**
 * within, then at most `max` of them: the first in id order, or with `nearest` the nearest to
 * (x, y), nearest first. Returns how many ctx.effectTargets holds.
 */
function inArea(
  ctx: RunContext,
  fx: CompiledEffect,
  x: number,
  y: number,
  max: number,
  nearest: boolean,
): number {
  const count = within(ctx, fx, x, y);
  if (count <= max) return count;
  return nearest ? orderNearest(ctx.effectTargets, count, max, x, y) : max;
}

/**
 * Where an area effect centers: on the enemy its trigger's selector picked (atTarget), where it
 * is now or was when it died; on the player for a 'player' pick; else at the event's point.
 */
const centerX = (ctx: RunContext, fx: CompiledEffect, entry: Readonly<EffectEntry>): number =>
  fx.atTarget && entry.target !== null ? entry.target.x : fx.atPlayer ? ctx.player.x : entry.x;
const centerY = (ctx: RunContext, fx: CompiledEffect, entry: Readonly<EffectEntry>): number =>
  fx.atTarget && entry.target !== null ? entry.target.y : fx.atPlayer ? ctx.player.y : entry.y;

/**
 * `stacks` stacks of `ailment` from payload `p` on `enemy`, each as a hit of damage `base` would
 * apply it, through p's rows and credit (bleed keeps the strongest, so more stacks add nothing,
 * but for 大出血's bleedRings, up to its cap), then its ailmentApplied event, at `depth` from
 * trigger `origin`. The applyAilment executor passes its payload's base damage; a zone's
 * poison, bleed or shock term, its payload's base × ailmentDamagePct (src/sim/systems/zones.ts,
 * whose burn term takes applyBurnTerm instead).
 */
export function applyStacks(
  ctx: RunContext,
  ailment: AppliedAilment,
  enemy: Enemy,
  p: Payload,
  base: Num,
  stacks: number,
  depth: number,
  origin: number,
): void {
  const now = ctx.now;
  let applied = true;
  switch (ailment) {
    case 'burn': {
      const dps = ailmentDps(ctx, enemy, p, SLOT_BURN, base, ctx.burnDamage);
      applyBurn(ctx, enemy, dps, now + ctx.burnTicks, depth, creditOf(ctx, 'burn', p), stacks);
      break;
    }
    case 'poison': {
      const dps = ailmentDps(ctx, enemy, p, SLOT_POISON, base, ctx.poisonDamage);
      applyPoison(
        ctx,
        enemy,
        dps,
        now + ctx.poisonTicks,
        depth,
        creditOf(ctx, 'poison', p),
        stacks,
      );
      break;
    }
    case 'bleed': {
      const dps = ailmentDps(ctx, enemy, p, SLOT_BLEED, base, ctx.bleedDamage);
      const source = creditOf(ctx, 'bleed', p);
      // 1 in the strongest-only slot; under bleedRings, the stacks it holds (0: at the cap).
      const held = applyBleed(ctx, enemy, dps, now + ctx.bleedTicks, depth, source, stacks);
      applied = held > 0;
      if (applied) {
        ctx.events.push({ type: 'ailmentApplied', targetId: enemy.id, ailment, stacks: held });
      }
      break;
    }
    case 'shock':
      applied = addShock(ctx, enemy, stacks, depth);
      if (applied) {
        const shock = enemy.shockStacks;
        ctx.events.push({ type: 'ailmentApplied', targetId: enemy.id, ailment, stacks: shock });
      }
      break;
  }
  if (applied && ctx.appliedListeners) fireApplied(ctx, enemy, ailment, depth, origin, 0);
}

/** Ticks the ailment lasts once applied; nothing is applied without any. */
export const durationOf = (ctx: RunContext, ailment: AppliedAilment): number =>
  ailment === 'burn'
    ? ctx.burnTicks
    : ailment === 'poison'
      ? ctx.poisonTicks
      : ailment === 'bleed'
        ? ctx.bleedTicks
        : ctx.shockTicks;

/**
 * Every alive enemy within the effect's radius of (x, y), at most `max` (inArea), is hit, in id
 * order or with `nearest` nearest first.
 */
function hitArea(
  ctx: RunContext,
  fx: CompiledEffect,
  entry: Readonly<EffectEntry>,
  x: number,
  y: number,
  max: number,
  nearest: boolean,
): void {
  const p = ctx.effectPayloads[entry.effect] as Payload;
  const targets = ctx.effectTargets;
  const count = inArea(ctx, fx, x, y, max, nearest);
  for (let i = 0; i < count; i++) {
    const enemy = targets[i] as Enemy;
    if (enemy.alive) {
      hitWithPayload(ctx, enemy, p, 0, 1, null, null, false, entry.depth, entry.origin);
    }
  }
}

/**
 * `amount` of frost credited to `source` on `enemy`, which may freeze it; the freeze is raised
 * at `depth` from trigger `origin`.
 */
export function frostOne(
  ctx: RunContext,
  enemy: Enemy,
  amount: number,
  source: number,
  depth: number,
  origin: number,
): void {
  if (addFrost(ctx, enemy, amount, source)) raiseFreeze(ctx, enemy, depth, origin, 0);
}

/**
 * The payload of shatter hits credited to `source`, from the shatter effect `fx`: no crit, no
 * ailments, no flags; filled on first use (RunContext.shatterPayloads).
 */
function shatterPayload(ctx: RunContext, fx: CompiledEffect, source: number): Payload {
  const cached = ctx.shatterPayloads[source];
  if (cached !== undefined && cached !== null) return cached;
  const payload = createPayload({
    baseDamage: fx.baseDamage,
    tags: fx.tags,
    source,
    flags: 0,
    rng: ctx.effectsRng,
    chains: false,
    rollsAilments: false,
    canCrit: false,
    damageMode: PCT_MAX_HP,
  });
  ctx.shatterPayloads[source] = payload;
  return payload;
}

/**
 * The alive enemies nearest to (x, y) but `skip`, at most `max` (at least 1), nearest first,
 * ties to the lower id, into ctx.shots.distinct; returns how many it holds. A projectiles
 * effect's 'distinct' aim (no skip) and the barrage rider's picks (src/sim/systems/barrage.ts).
 */
export function nearestAlive(
  ctx: RunContext,
  max: number,
  x: number,
  y: number,
  skip: Enemy | null = null,
): number {
  const out = ctx.shots.distinct;
  const enemies = ctx.enemies;
  let n = 0;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i] as Enemy;
    if (enemy.alive) out[n++] = enemy;
  }
  return orderNearest(out, n, max, x, y, skip);
}

/**
 * Enemies within this squared distance of a slash's start give it no direction: 'nearest' runs
 * at the nearest one farther out, so a slash from the event's enemy never aims at that enemy.
 */
const SLASH_START_SQ = 1;

/**
 * The alive enemy nearest to (x, y) farther than SLASH_START_SQ from it, ties to the lower id
 * (ctx.enemies is in id order); null for none.
 */
function nearestFrom(ctx: RunContext, x: number, y: number): Enemy | null {
  const enemies = ctx.enemies;
  let best: Enemy | null = null;
  let bestSq = Infinity;
  for (let i = 0; i < enemies.length; i++) {
    const enemy = enemies[i] as Enemy;
    if (!enemy.alive) continue;
    const dx = enemy.x - x;
    const dy = enemy.y - y;
    const distSq = dx * dx + dy * dy;
    if (distSq > SLASH_START_SQ && distSq < bestSq) {
      best = enemy;
      bestSq = distSq;
    }
  }
  return best;
}

/**
 * The alive enemies a slash from (ax, ay) to (bx, by) may reach, into ctx.effectTargets in id
 * order; returns how many. Those whose centre lies in the line's bounding box grown by `pad`
 * (grid.inSegmentBox), then the tough ones whose centre lies outside it (grid.marked): their
 * radius can be larger than the pad, so no enemy within reach is left out, and none is listed
 * twice.
 */
function slashTargets(
  ctx: RunContext,
  ax: number,
  ay: number,
  bx: number,
  by: number,
  pad: number,
): number {
  const grid = ctx.grid;
  const out = ctx.effectTargets;
  let count = grid.inSegmentBox(ax, ay, bx, by, pad, out);
  // The box of inSegmentBox, bound for bound.
  const minX = Math.min(ax, bx) - pad;
  const maxX = Math.max(ax, bx) + pad;
  const minY = Math.min(ay, by) - pad;
  const maxY = Math.max(ay, by) + pad;
  const marked = grid.markedCount();
  for (let k = 0; k < marked; k++) {
    const enemy = grid.marked(k);
    if (!enemy.tough || !enemy.alive) continue;
    const x = enemy.x;
    const y = enemy.y;
    if (x >= minX && x <= maxX && y >= minY && y <= maxY) continue;
    out[count++] = enemy;
  }
  // Two runs, each in id order: an insertion sort merges them.
  for (let i = 1; i < count; i++) {
    const enemy = out[i] as Enemy;
    let j = i - 1;
    while (j >= 0 && (out[j] as Enemy).id > enemy.id) {
      out[j + 1] = out[j] as Enemy;
      j--;
    }
    out[j + 1] = enemy;
  }
  return count;
}

/**
 * Squared distance from (px, py) to the segment from (ax, ay) to (bx, by), ends included: to
 * the nearer end when the point lies beyond it, else to the line (the cross product over the
 * length). The segment stage's links share it (src/sim/systems/segments.ts).
 */
export function segDistSq(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const toAx = px - ax;
  const toAy = py - ay;
  if (dx * toAx + dy * toAy <= 0) return toAx * toAx + toAy * toAy;
  const toBx = px - bx;
  const toBy = py - by;
  if (dx * toBx + dy * toBy >= 0) return toBx * toBx + toBy * toBy;
  const cross = dx * toAy - dy * toAx;
  return (cross * cross) / (dx * dx + dy * dy);
}

/**
 * A repeat of the signature attack: emitter `em`'s attack again with payload `p`, as no attack
 * of its own, its hits at `depth` from trigger `origin`.
 */
type RepeatStep = (
  ctx: RunContext,
  em: EmitterRuntime,
  p: Payload,
  depth: number,
  origin: number,
) => void;

/**
 * Each signature's repeat, typed over the signature ids, so a new signature needs its entry
 * here. Read at this module's top level, inside the import cycle it shares with the emitters and
 * the drone stage: every entry must be a function declaration (docs/v3 C4 design §0.7).
 */
export const REPEAT_STEPS: { readonly [K in SignatureId]: RepeatStep } = {
  m1Volley: fireVolleyRepeat,
  magmaBomb: fireLobRepeat,
  iceFan: fireFanRepeat,
  triphaseArc: fireArcRepeat,
  swarm: swarmRepeat,
};

/**
 * Fires the repeats waiting for the signature attack's next own firing, oldest first, each with
 * its own payload, depth and origin: right after each counted attack of `em`, the signature
 * (runVolley, runLob, runFan, runArc, and for the swarm impactAt for its drones and turretStep
 * for its turrets).
 */
export function drainRepeatCharges(ctx: RunContext, em: EmitterRuntime): void {
  const charges = ctx.sys.repeat.charges;
  if (charges.count === 0) return;
  const step = REPEAT_STEPS[ctx.build.signature.id];
  while (charges.count > 0) {
    const at = charges.head;
    const p = charges.payload[at] as Payload;
    const depth = charges.depth[at] as number;
    const origin = charges.origin[at] as number;
    charges.payload[at] = null;
    charges.head = (at + 1) % REPEAT_CHARGE_CAP;
    charges.count--;
    step(ctx, em, p, depth, origin);
  }
}

/**
 * Fires every delayed repeat whose tick has come (RunContext.sys.repeat.delayed, scheduleRepeat
 * in queue.ts), in (due, seq) order, each a repeat of the signature attack on emitter 0 with its
 * own payload, depth and origin, as repeatAttack's are. step() calls it once a tick, in the
 * emitter stage after the combo step and before the emitters attack, and only while an entry
 * waits; whatever the stacks are, so an echo fires after a hit has halved them.
 */
export function drainDelayedRepeats(ctx: RunContext): void {
  const list = ctx.sys.repeat.delayed;
  const now = ctx.now;
  if ((list.due[list.head] as number) > now) return;
  const em = ctx.emitters[0] as EmitterRuntime;
  const step = REPEAT_STEPS[ctx.build.signature.id];
  while (list.count > 0) {
    const at = list.head;
    if ((list.due[at] as number) > now) return;
    const p = list.payload[at] as Payload;
    const depth = list.depth[at] as number;
    const origin = list.origin[at] as number;
    list.payload[at] = null;
    list.head = (at + 1) & list.capMask;
    list.count--;
    step(ctx, em, p, depth, origin);
  }
}

/**
 * One chainBolt of entry's effect on `first`, an attack of its own: its first hit, counted in its
 * budget, from the event's point with `arc` (null without, as every other first hit), and
 * shockStacks on it if the hit landed and left it alive (R1); then exactly `jumps` jumps, no
 * roll, each shocking its enemy alike (Payload.shockOnHit).
 */
function fireBolt(
  ctx: RunContext,
  spec: ChainBoltSpec,
  entry: Readonly<EffectEntry>,
  first: Enemy,
): void {
  const p = ctx.effectPayloads[entry.effect] as Payload;
  const { depth, origin } = entry;
  const arc = spec.arc === true;
  beginAttack(ctx);
  ctx.chainBudget.hits++;
  const fromX = arc ? entry.x : null;
  const fromY = arc ? entry.y : null;
  const landed = hitWithPayload(ctx, first, p, 0, 1, fromX, fromY, false, depth, origin);
  const stacks = spec.shockStacks ?? 0;
  if (landed && stacks > 0 && first.alive) addShock(ctx, first, stacks, depth);
  const roots = ctx.sys.chain.frontier;
  roots[0] = first;
  chainGeneral(ctx, p, roots, 1, spec.jumps, false, depth, origin);
  endAttack(ctx);
}

const EFFECTS: { readonly [K in CompiledEffectKind]: Executor<K> } = {
  applyAilment(ctx, spec, fx, entry) {
    const ailment = spec.ailment;
    if (durationOf(ctx, ailment) <= 0) return;
    const p = ctx.effectPayloads[entry.effect] as Payload;
    const stacks = spec.stacks ?? 1;
    if (spec.radius === undefined) {
      const target = liveTarget(entry);
      if (target !== null) {
        applyStacks(ctx, ailment, target, p, p.baseDamage, stacks, entry.depth, entry.origin);
      }
      return;
    }
    const targets = ctx.effectTargets;
    const max = spec.maxTargets ?? Infinity;
    const nearest = spec.order === 'nearest';
    const count = inArea(ctx, fx, centerX(ctx, fx, entry), centerY(ctx, fx, entry), max, nearest);
    const { depth, origin } = entry;
    for (let i = 0; i < count; i++) {
      applyStacks(ctx, ailment, targets[i] as Enemy, p, p.baseDamage, stacks, depth, origin);
    }
  },
  spreadAilment(ctx, spec, fx, entry) {
    const target = liveTarget(entry);
    if (target === null || fx.spread === null) return;
    if (spec.ailment === 'burn') spreadBurn(ctx, target, fx.spread, entry.depth);
    else if (spec.ailment === 'poison') {
      const sf = spec.stacks ?? 1;
      const max = spec.maxTargets ?? Infinity;
      spreadPoison(ctx, target, fx.spread, sf, max, entry.depth, spec.order === 'nearest');
    } else {
      const max = spec.maxTargets ?? Infinity;
      const nearest = spec.order === 'nearest';
      spreadBleed(ctx, target, fx.spread, max, entry.depth, nearest, spec.behind === true);
    }
  },
  explode(ctx, spec, fx, entry) {
    const max = spec.maxTargets ?? Infinity;
    const nearest = spec.order === 'nearest';
    const x = centerX(ctx, fx, entry);
    const y = centerY(ctx, fx, entry);
    ctx.events.push({
      type: 'burst',
      kind: 'explode',
      x,
      y,
      radius: sizedRadius(ctx, spec),
    });
    hitArea(ctx, fx, entry, x, y, max, nearest);
  },
  nova(ctx, spec, fx, entry) {
    const atEvent = spec.at === 'event';
    const player = ctx.player;
    const x = atEvent ? centerX(ctx, fx, entry) : player.x;
    const y = atEvent ? centerY(ctx, fx, entry) : player.y;
    ctx.events.push({ type: 'burst', kind: 'nova', x, y, radius: sizedRadius(ctx, spec) });
    hitArea(ctx, fx, entry, x, y, Infinity, false);
  },
  push(ctx, spec, fx, entry) {
    const player = ctx.player;
    const targets = ctx.effectTargets;
    const count = within(ctx, fx, centerX(ctx, fx, entry), centerY(ctx, fx, entry));
    if (count === 0) return;
    for (let i = 0; i < count; i++) {
      const enemy = targets[i] as Enemy;
      enemy.dist += spec.distance;
      enemy.x = player.x + enemy.ux * enemy.dist;
      enemy.y = player.y + enemy.uy * enemy.dist;
    }
    // The grid's cells hold the old positions. Rebuilt here, mid-phase, so the effects after
    // this one this tick query the pushed positions.
    rebuildGrid(ctx);
  },
  addFrost(ctx, spec, fx, entry) {
    if (spec.radius === undefined) {
      const target = liveTarget(entry);
      if (target !== null) {
        frostOne(ctx, target, spec.amount, entry.source, entry.depth, entry.origin);
      }
      return;
    }
    const targets = ctx.effectTargets;
    const max = spec.maxTargets ?? Infinity;
    const nearest = spec.order === 'nearest';
    // At the player (冰霜新星's chill, beside its nova): the selector that fired it only said when.
    const player = spec.at === 'player' ? ctx.player : null;
    const x = player === null ? centerX(ctx, fx, entry) : player.x;
    const y = player === null ? centerY(ctx, fx, entry) : player.y;
    const count = inArea(ctx, fx, x, y, max, nearest);
    const { source, depth, origin } = entry;
    for (let i = 0; i < count; i++) {
      frostOne(ctx, targets[i] as Enemy, spec.amount, source, depth, origin);
    }
  },
  heal(ctx, spec) {
    const player = ctx.player;
    player.life = Math.min(player.maxLife, player.life + spec.lifePct * player.maxLife);
  },
  // The shield gains lifePct of max life, up to capPct of max life in all (none without it); a
  // shield already above the cap keeps what it has (C3D:1752). Contact spends it before life.
  shield(ctx, spec) {
    const player = ctx.player;
    const cap = spec.capPct === undefined ? Infinity : spec.capPct * player.maxLife;
    player.shield = Math.max(
      player.shield,
      Math.min(player.shield + spec.lifePct * player.maxLife, cap),
    );
  },
  gainShards(ctx, spec, _fx, entry) {
    const state = ctx.state;
    state.shards = add(state.shards, mul(num(entry.value), spec.fraction));
  },
  // A zone at the event's point, or on the enemy or player its trigger's selector picked, its
  // pulses scaled from the effect's payload (src/sim/systems/zones.ts).
  groundZone(ctx, spec, fx, entry) {
    addZone(
      ctx,
      false,
      centerX(ctx, fx, entry),
      centerY(ctx, fx, entry),
      sizedRadius(ctx, spec),
      Math.max(1, Math.round(spec.durationSec * PULSES_PER_SECOND)),
      ctx.effectPayloads[entry.effect] as Payload,
      spec.damagePctPerSec / PULSES_PER_SECOND,
      entry.source,
      entry.effect,
      entry.depth,
      entry.origin,
    );
  },
  // `count` timed rows of the drone pool at the event's point, or on the enemy or player its
  // trigger's selector picked, living round(lifeSec × 60 × summonDuration) ticks (one at least,
  // SpawnSpecs.lifeTicks, which the fill reads once; E4), their hits on the effect's payload at
  // the entry's depth and origin (src/sim/systems/drones.ts); a seated one's are sentries (E8).
  spawnDrone(ctx, spec, fx, entry) {
    spawnRows(
      ctx,
      entry.effect,
      spec.count ?? 1,
      (ctx.sys.drones.specs as SpawnSpecs).lifeTicks[entry.effect] as number,
      centerX(ctx, fx, entry),
      centerY(ctx, fx, entry),
      entry.depth,
      entry.origin,
    );
  },
  // The victim (dead and gone) at the entry's position: shatterDamage of its max life (the
  // entry's value) to every alive enemy within shatterRadius, credited to the entry's source.
  shatter(ctx, _spec, fx, entry) {
    const radius = ctx.shatterRadius;
    ctx.events.push({ type: 'shatter', x: entry.x, y: entry.y, radius });
    const p = shatterPayload(ctx, fx, entry.source);
    const scale = toNumber(mul(num(entry.value), ctx.shatterDamage));
    const targets = ctx.effectTargets;
    const count = within(ctx, fx, entry.x, entry.y);
    for (let i = 0; i < count; i++) {
      const enemy = targets[i] as Enemy;
      if (enemy.alive) {
        hitWithPayload(ctx, enemy, p, 0, scale, null, null, false, entry.depth, entry.origin);
      }
    }
  },
  // `count` repeats of the signature attack at the entry's depth and origin, on the effect's
  // repeat payload: now, or queued for the attack's next own firing, the rest dropped at the
  // cap. Never from a repeat's hit (rule 7): a repeat never repeats in turn.
  repeatAttack(ctx, spec, _fx, entry) {
    if ((entry.flags & REPEAT) !== 0) return;
    const rs = ctx.sys.repeat;
    const p = rs.payloads[entry.effect] as Payload;
    const count = spec.count;
    const { depth, origin } = entry;
    if (spec.timing === 'nextAttack') {
      const charges = rs.charges;
      for (let c = 0; c < count; c++) {
        if (charges.count === REPEAT_CHARGE_CAP) {
          ctx.counters.repeatChargesDropped++;
          continue;
        }
        const at = (charges.head + charges.count) % REPEAT_CHARGE_CAP;
        charges.payload[at] = p;
        charges.depth[at] = depth;
        charges.origin[at] = origin;
        charges.count++;
      }
      return;
    }
    const em = ctx.emitters[0] as EmitterRuntime;
    const step = REPEAT_STEPS[ctx.build.signature.id];
    for (let c = 0; c < count; c++) step(ctx, em, p, depth, origin);
  },
  // `fraction` of what the ailment has left on the live target, consumed from it, or of a dead
  // victim's (the entry's value; nothing when that value is an angle), × `damage`: to the
  // target, or to each alive enemy within the radius (at most maxTargets, in `order`), every one
  // taking the whole amount.
  detonate(ctx, spec, fx, entry) {
    const live = liveTarget(entry);
    const left =
      live !== null
        ? remainingOf(ctx, live, spec.ailment)
        : angleValued(ctx, entry.origin)
          ? ZERO
          : num(entry.value);
    if (!gt(left, ZERO)) return;
    const fraction = spec.fraction ?? 1;
    const dealt =
      live !== null ? consumeAilment(ctx, live, spec.ailment, fraction) : mul(left, fraction);
    const amount = toNumber(mul(dealt, spec.damage ?? 1));
    const p = ctx.effectPayloads[entry.effect] as Payload;
    const { depth, origin } = entry;
    if (fx.radiusSq === 0) {
      if (live !== null) hitWithPayload(ctx, live, p, 0, amount, null, null, false, depth, origin);
      return;
    }
    const max = spec.maxTargets ?? Infinity;
    const nearest = spec.order === 'nearest';
    const targets = ctx.effectTargets;
    const count = inArea(ctx, fx, centerX(ctx, fx, entry), centerY(ctx, fx, entry), max, nearest);
    for (let i = 0; i < count; i++) {
      const enemy = targets[i] as Enemy;
      if (enemy.alive) hitWithPayload(ctx, enemy, p, 0, amount, null, null, false, depth, origin);
    }
  },
  // `count` small projectiles from the event's point, or the player with from 'player', each
  // through spawnShot and the cap (a refused one is counted and the rest still try): homing at
  // the live target ('target') or one at each of the nearest alive enemies ('distinct'), or
  // straight, evenly spaced from the outward angle, player to start ('radial'; +x when the two
  // coincide), or over spreadDeg at the live target ('fan'). Pierce 0 is one hit, −1 every
  // enemy on the line.
  projectiles(ctx, spec, _fx, entry) {
    const aim = spec.aim;
    const player = ctx.player;
    const fromPlayer = spec.from === 'player';
    const x = fromPlayer ? player.x : entry.x;
    const y = fromPlayer ? player.y : entry.y;
    const n = spec.count;
    const homing = aim === 'target' || aim === 'distinct';
    let target: Enemy | null = null;
    let shots = n;
    // The straight ones: the first one's angle, and a fan's half spread.
    let first = 0;
    let half = 0;
    if (aim === 'distinct') {
      shots = nearestAlive(ctx, n, x, y);
    } else if (aim === 'radial') {
      const dx = x - player.x;
      const dy = y - player.y;
      first = dx === 0 && dy === 0 ? 0 : Math.atan2(dy, dx);
    } else {
      target = liveTarget(entry);
      if (target === null) return;
      if (aim === 'fan') {
        half = ((spec.spreadDeg ?? 30) * Math.PI) / 360;
        first = Math.atan2(target.y - y, target.x - x) - (n === 1 ? 0 : half);
        target = null;
      }
    }
    const p = ctx.effectPayloads[entry.effect] as Payload;
    const pierce = spec.pierce ?? 0;
    const hits = pierce < 0 ? -1 : pierce + 1;
    const bounce = spec.bounce ?? 0;
    const until = ctx.now + SMALL_PROJECTILE_TICKS;
    const { depth, origin } = entry;
    const motion = homing ? MOTION_HOMING : MOTION_STRAIGHT;
    const step = ctx.projectileStep;
    const distinct = ctx.shots.distinct;
    const gap = aim === 'radial' ? (2 * Math.PI) / n : n === 1 ? 0 : (2 * half) / (n - 1);
    for (let i = 0; i < shots; i++) {
      let vx = 0;
      let vy = 0;
      if (aim === 'distinct') {
        target = distinct[i] as Enemy;
      } else if (!homing) {
        const a = first + gap * i;
        vx = Math.cos(a) * step;
        vy = Math.sin(a) * step;
      }
      spawnShot(
        ctx,
        motion,
        x,
        y,
        vx,
        vy,
        until,
        p,
        1,
        hits,
        bounce,
        depth,
        origin,
        false,
        -1,
        -1,
        target,
      );
    }
  },
  // A line from the event's point, or from the live target with from 'target', `length` long:
  // away from the player ('outward'), at the alive enemy nearest to its start ('nearest'), at
  // the live target ('eventTarget'), on along the chain jump whose angle is the event's value
  // ('along'), or along the drone's flight, the droneImpact event's value ('flight'), which
  // always has a direction; nothing without a direction. Each enemy within half its width and
  // its own radius of the line is hit once, in id order, on the effect's payload (its critScale
  // already in the base), forced to crit with alwaysCrit.
  slashLine(ctx, spec, _fx, entry) {
    const target = liveTarget(entry);
    let ax = entry.x;
    let ay = entry.y;
    if (spec.from === 'target') {
      if (target === null) return;
      ax = target.x;
      ay = target.y;
    }
    let dx: number;
    let dy: number;
    if (spec.toward === 'outward') {
      dx = ax - ctx.player.x;
      dy = ay - ctx.player.y;
    } else if (spec.toward === 'along' || spec.toward === 'flight') {
      dx = Math.cos(entry.value);
      dy = Math.sin(entry.value);
    } else {
      const to = spec.toward === 'nearest' ? nearestFrom(ctx, ax, ay) : target;
      if (to === null) return;
      dx = to.x - ax;
      dy = to.y - ay;
    }
    if (dx === 0 && dy === 0) return;
    const norm = Math.sqrt(dx * dx + dy * dy);
    const length = spec.length;
    const bx = ax + (dx / norm) * length;
    const by = ay + (dy / norm) * length;
    const half = spec.width / 2;
    ctx.events.push({ type: 'slash', x1: ax, y1: ay, x2: bx, y2: by, width: spec.width });
    const targets = ctx.effectTargets;
    const count = slashTargets(ctx, ax, ay, bx, by, half + ctx.shotPad);
    const p = ctx.effectPayloads[entry.effect] as Payload;
    const forced = spec.alwaysCrit === true;
    const { depth, origin } = entry;
    for (let i = 0; i < count; i++) {
      const enemy = targets[i] as Enemy;
      // An enemy that died earlier in this slash is passed over.
      if (!enemy.alive) continue;
      const reach = half + enemy.radius;
      if (segDistSq(enemy.x, enemy.y, ax, ay, bx, by) <= reach * reach) {
        hitWithPayload(ctx, enemy, p, 0, 1, null, null, forced, depth, origin);
      }
    }
  },
  // One hit on the live target, at multiplier × the damage stat (its payload's base), whose
  // payload carries its bypass bits.
  // The live target, if no boss, takes exactly its hp left as a hit of the effect's payload,
  // past every defence and modifier: the kill goes the usual way, a frozen enemy's shatter too.
  execute(ctx, _spec, _fx, entry) {
    const target = liveTarget(entry);
    if (target === null || target.def.boss) return;
    const p = ctx.effectPayloads[entry.effect] as Payload;
    applyHitDamage(
      ctx,
      target,
      target.hp,
      p.tags,
      p.source,
      false,
      0,
      entry.depth,
      entry.origin,
      p.flags,
      null,
      null,
      false,
    );
  },
  coinHit(ctx, _spec, _fx, entry) {
    const target = liveTarget(entry);
    if (target === null) return;
    ctx.events.push({ type: 'coin', x: target.x, y: target.y, targetId: target.id });
    const p = ctx.effectPayloads[entry.effect] as Payload;
    hitWithPayload(ctx, target, p, 0, 1, null, null, false, entry.depth, entry.origin);
  },
  // A bolt (fireBolt) on the live target, or on the alive enemy nearest the event's point within
  // the chain range ('nearestToPoint'). With 'nearestOther', or 'nearestToPoint' and `bolts`
  // above 1, one bolt on each of the `bolts` nearest such enemies, the event's own (alive or
  // dead) left out with 'nearestOther', nearest first and ties to the lower id: all picked into
  // ctx.effectTargets before the first fires, which no bolt's hits write, and one killed by an
  // earlier bolt passed over, not picked again.
  chainBolt(ctx, spec, _fx, entry) {
    const from = spec.from;
    if (from === 'nearestOther' || (from === 'nearestToPoint' && (spec.bolts ?? 1) > 1)) {
      const picks = ctx.effectTargets;
      const { x, y } = entry;
      const found = ctx.grid.within(x, y, ctx.chainRangeSq, picks);
      const skip = from === 'nearestOther' ? entry.target : null;
      const n = orderNearest(picks, found, spec.bolts ?? 1, x, y, skip);
      for (let i = 0; i < n; i++) {
        const first = picks[i] as Enemy;
        if (first.alive) fireBolt(ctx, spec, entry, first);
      }
      return;
    }
    const first =
      from === 'nearestToPoint'
        ? ctx.grid.nearest(entry.x, entry.y, ctx.chainRangeSq)
        : liveTarget(entry);
    if (first !== null) fireBolt(ctx, spec, entry, first);
  },
  comboStack(ctx, spec) {
    addComboStacks(ctx, spec.stacks);
  },
  buff(ctx, _spec, _fx, entry) {
    fireBuff(ctx, entry.effect);
  },
  // The live target, if frozen and no boss, thaws now, its frost immunity from now (thawEnemy).
  thaw(ctx, _spec, _fx, entry) {
    const target = liveTarget(entry);
    if (target !== null) thawEnemy(ctx, target);
  },
  // The live target, if no boss, to dist min(dist, R): one already within R stays, and the grid
  // is rebuilt only when it moved.
  pull(ctx, spec, _fx, entry) {
    const target = liveTarget(entry);
    if (target === null || target.boss) return;
    const to = spec.to;
    const r = to === 'auraEdge' ? auraReach(ctx.build) : to;
    if (!(target.dist > r)) return;
    const player = ctx.player;
    const d = landing(player.x, player.y, target.ux, target.uy, r);
    target.dist = d;
    target.x = player.x + target.ux * d;
    target.y = player.y + target.uy * d;
    rebuildGrid(ctx);
  },
  // shards × fraction off the run's shards, into shardsSpent. compileEffect holds the fraction
  // to (0, 1], so the product is at most the shards and what is left never goes below 0. With
  // liveTarget (lead ruling G5), only while the entry's target lives: the test a coinHit or an
  // execute after it makes (an execute not on a boss), though the tick's effect budget may defer
  // that effect to a later tick, in which its target may die first.
  spendShards(ctx, spec, _fx, entry) {
    if (spec.liveTarget === true && liveTarget(entry) === null) return;
    const state = ctx.state;
    const spent = mul(state.shards, spec.fraction);
    state.shards = sub(state.shards, spent);
    state.shardsSpent = add(state.shardsSpent, spent);
  },
  // base × rate into the interest pool, the rate rising after each payout (lead ruling G2):
  // compileEffect holds rateStep to >= 0 and rateMax to (0, 1], and a stat not above 0 counts
  // as 0, so nothing paid is negative. entry.value is the cleared wave's number.
  interest(ctx, spec, _fx, entry) {
    const state = ctx.state;
    const values = ctx.build.values;
    const start = values.interestRate > 0 ? values.interestRate : 0;
    const step = spec.rateStep ?? INTEREST_RATE_STEP;
    const rate = Math.min(spec.rateMax ?? INTEREST_RATE_MAX, start + state.interestPayouts * step);
    const base = ctx.build.flags.interestHeld
      ? add(state.shards, state.interestShards)
      : state.shards;
    let paid: Num;
    if (entry.value % BONUS_WAVE_EVERY === 0) {
      const bonus = values.bonusWaveInterest > 0 ? values.bonusWaveInterest : 0;
      paid = mul(base, rate * bonus);
    } else {
      paid = mul(base, rate);
    }
    state.interestShards = add(state.interestShards, paid);
    state.interestPayouts++;
  },
};

/**
 * Where a pull to `r` lands an enemy along (ux, uy) from the player at (px, py): r itself, or
 * the first of r − εr, r − 2εr, r − 4εr, … whose position passes the inclusive squared test
 * that the grid's within(), an aura's pulse and inAura apply (dx² + dy² <= r²). The position
 * player + u × r alone rounds an ulp outside that test on about 44% of bearings. Movement
 * rebuilds the position from dist the same way each tick, so an enemy that stands where it
 * lands stays inside. Any r of 0.5 or more lands within a dozen tries; 64 bounds the loop.
 */
function landing(px: number, py: number, ux: number, uy: number, r: number): number {
  const rSq = r * r;
  let d = r;
  let step = r * Number.EPSILON;
  for (let i = 0; i < 64; i++) {
    const dx = px + ux * d - px;
    const dy = py + uy * d - py;
    if (dx * dx + dy * dy <= rSq) return d;
    d = r - step;
    step *= 2;
  }
  return 0;
}

type AnyExecutor = (
  ctx: RunContext,
  spec: CompiledEffectSpec,
  fx: CompiledEffect,
  entry: Readonly<EffectEntry>,
) => void;

/** Runs the effect of `entry`. */
export function runEffect(ctx: RunContext, entry: Readonly<EffectEntry>): void {
  const fx = ctx.build.effects[entry.effect] as CompiledEffect;
  (EFFECTS[fx.kind] as AnyExecutor)(ctx, fx.spec, fx, entry);
}

/**
 * Due periodic triggers, each at the player without a target, staggered by trigger index
 * (RunContext.triggerState.nextPeriodic).
 */
function firePeriodic(ctx: RunContext, list: Int32Array): void {
  const state = ctx.triggerState;
  const player = ctx.player;
  for (let n = 0; n < list.length; n++) {
    const i = list[n] as number;
    if (ctx.now < (state.nextPeriodic[i] as number)) continue;
    const t = ctx.build.triggers[i] as CompiledTrigger;
    state.nextPeriodic[i] = (state.nextPeriodic[i] as number) + t.periodTicks;
    fireOne(ctx, i, 0, -1, null, player.x, player.y, 0, ZERO, -1);
  }
}

/**
 * The tick's effect phase: due periodic triggers, then up to EFFECTS_PER_TICK queued effects.
 * Entries left past the budget wait for the next tick and are counted.
 */
export function runEffectQueue(ctx: RunContext): void {
  const periodic = ctx.build.triggersOn[EVENT.periodic] as Int32Array;
  if (periodic.length !== 0) firePeriodic(ctx, periodic);
  const queue = ctx.effectQueue;
  if (queue.size === 0) {
    ctx.budgetStreak = 0;
    return;
  }
  const entry = ctx.effectEntry;
  let run = 0;
  while (queue.size > 0 && run < EFFECTS_PER_TICK) {
    dequeue(queue, entry);
    runEffect(ctx, entry);
    run++;
  }
  entry.target = null;
  const counters = ctx.counters;
  counters.effectsRun += run;
  if (queue.size > 0) {
    counters.effectBudgetTicks++;
    counters.effectsDeferred += queue.size;
    ctx.budgetStreak++;
    if (ctx.budgetStreak > counters.effectBudgetStreakMax) {
      counters.effectBudgetStreakMax = ctx.budgetStreak;
    }
  } else {
    ctx.budgetStreak = 0;
  }
}
