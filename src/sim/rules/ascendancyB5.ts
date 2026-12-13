/**
 * B5's ascendancy rules for 霜晶 and 雷塔 (docs/v3/game-design-v3.md §1.3, §1.4):
 *
 * - frostBite (永冬 ◆霜蝕 「Boss 的冰冷累積 ×1.5」): BuildFlags.frostGainBoss += gain, which
 *   addFrost reads (src/sim/ailments/frost.ts).
 * - eternalNight (永冬 終極 永夜 「Boss 每 10 秒可以被凍結 0.5 秒」): a boss whose meter fills
 *   freezes for freezeSec, at most once every everySec (BuildFlags.bossFreezeTicks and
 *   bossFreezeGapTicks; the largest instance's).
 * - vortex (暴風眼 ◆渦流 「第一跳分岔成 3 道」): the signature chain's first level forks into
 *   `branches` (ChainPolicySpec.branchFirst, the largest of the build's).
 * - stormEye (暴風眼 終極 風暴之眼 「每累積 50 跳，落雷打所有感電的敵人」): an onCenterEvent hook
 *   counts the signature's chainJump events run-wide, as 電蜂 does, and on every `every`-th
 *   strikes every alive shocked enemy once for damagePct, a bolt drawn falling from above it
 *   that raises no chainJump.
 * - lightningRods (避雷塔 ◆避雷針 and ◆導雷): four rods stand at the arena's corners
 *   (LIGHTNING_RODS), which neither attack nor can be hit. Each primary hit of the signature
 *   (one a discharge) has `chance` to set off a chain of `jumps` jumps from the rod nearest its
 *   target, its first hit on the enemy nearest that rod, drawn from the rod. Instances merge: the
 *   largest chance and damagePct, the jumps summed (◆導雷 is an instance of chance 0 and jumps
 *   2). BuildFlags.lightningRods marks the run so the rods are drawn.
 * - judgment (避雷塔 終極 天罰 「感電的 Boss 每秒挨 1 次落雷（200% 傷害）」): every everySec, each
 *   alive shocked boss takes a bolt of damagePct from the rod nearest it.
 */

import type { RuleSpec } from '../../data/rules';
import { CENTER_EVENTS } from '../../data/triggers';
import { holdsShock } from '../ailments/shock';
import { PRIMARY, SIGNATURE } from '../effects/flags';
import type { Enemy } from '../systems/context';
import { ARENA_HEIGHT, ARENA_WIDTH, TICK_RATE } from '../types';
import { enqueueModuleEffect } from './api';
import type { BuildCompiler, RuleModule } from './module';

const CHAIN_JUMP = CENTER_EVENTS.indexOf('chainJump');

/** 風暴之眼's bolts fall from this far above their enemy (the arc's drawn start). */
const SKY_DROP = 320;

/** How far the rods stand in from the arena's corners. */
export const ROD_INSET = 70;

/** The four rods of 避雷針, at the arena's corners. */
export const LIGHTNING_RODS: readonly { readonly x: number; readonly y: number }[] = [
  { x: ROD_INSET, y: ROD_INSET },
  { x: ARENA_WIDTH - ROD_INSET, y: ROD_INSET },
  { x: ROD_INSET, y: ARENA_HEIGHT - ROD_INSET },
  { x: ARENA_WIDTH - ROD_INSET, y: ARENA_HEIGHT - ROD_INSET },
];

/** The rod nearest (x, y); the first of equals. */
export function nearestRod(x: number, y: number): { readonly x: number; readonly y: number } {
  let best = LIGHTNING_RODS[0] as { readonly x: number; readonly y: number };
  let bestSq = Infinity;
  for (const rod of LIGHTNING_RODS) {
    const d = (rod.x - x) ** 2 + (rod.y - y) ** 2;
    if (d < bestSq) {
      bestSq = d;
      best = rod;
    }
  }
  return best;
}

/** A compile error for a rule of 雷塔's in a run of another signature. */
function arcOnly(b: BuildCompiler, rule: RuleSpec['id']): void {
  const signature = b.signature();
  if (signature.arc === null) {
    throw new Error(
      `rule '${rule}' needs the triphaseArc signature, but this run's signature is '${signature.id}'`,
    );
  }
}

export const frostBite: RuleModule<Extract<RuleSpec, { id: 'frostBite' }>> = {
  id: 'frostBite',
  compile(b, specs) {
    for (const spec of specs) b.flags.frostGainBoss += spec.gain;
  },
};

export const eternalNight: RuleModule<Extract<RuleSpec, { id: 'eternalNight' }>> = {
  id: 'eternalNight',
  compile(b, specs) {
    for (const spec of specs) {
      b.flags.bossFreezeTicks = Math.max(
        b.flags.bossFreezeTicks,
        Math.max(1, Math.round(spec.freezeSec * TICK_RATE)),
      );
      b.flags.bossFreezeGapTicks = Math.max(
        b.flags.bossFreezeGapTicks,
        Math.round(spec.everySec * TICK_RATE),
      );
    }
  },
};

export const vortex: RuleModule<Extract<RuleSpec, { id: 'vortex' }>> = {
  id: 'vortex',
  compile(b, specs) {
    arcOnly(b, 'vortex');
    const policy = b.chainPolicy();
    for (const spec of specs) policy.branchFirst = Math.max(policy.branchFirst, spec.branches);
  },
};

export const stormEye: RuleModule<Extract<RuleSpec, { id: 'stormEye' }>> = {
  id: 'stormEye',
  compile(b, specs) {
    arcOnly(b, 'stormEye');
    const { name } = b.credit();
    for (const spec of specs) {
      const bolt = b.addEffect(name, {
        kind: 'chainBolt',
        jumps: 0,
        damagePct: spec.damagePct,
        arc: true,
      });
      let jumps = 0;
      const trigger = b.hook('onCenterEvent', (ctx, ev) => {
        if (ev.event !== CHAIN_JUMP) return;
        jumps++;
        if (jumps % spec.every !== 0) return;
        const now = ctx.now;
        for (const enemy of ctx.enemies) {
          if (!enemy.alive || !holdsShock(enemy, now)) continue;
          enqueueModuleEffect(ctx, trigger, bolt, {
            depth: ev.depth,
            origin: ev.origin,
            target: enemy,
            x: enemy.x,
            // Drawn as a bolt falling from above it.
            y: enemy.y - SKY_DROP,
            flags: 0,
          });
        }
      });
    }
  },
};

export const lightningRods: RuleModule<Extract<RuleSpec, { id: 'lightningRods' }>> = {
  id: 'lightningRods',
  compile(b, specs) {
    arcOnly(b, 'lightningRods');
    let chance = 0;
    let jumps = 0;
    let damagePct = 0;
    for (const spec of specs) {
      chance = Math.max(chance, spec.chance);
      jumps += spec.jumps;
      damagePct = Math.max(damagePct, spec.damagePct);
    }
    b.flags.lightningRods = true;
    if (chance <= 0 || damagePct <= 0) return;
    const { name } = b.credit();
    const bolt = b.addEffect(name, {
      kind: 'chainBolt',
      jumps: Math.min(31, jumps),
      damagePct,
      from: 'nearestToPoint',
      arc: true,
      shockStacks: 1,
    });
    const want = PRIMARY | SIGNATURE;
    const trigger = b.hook('onHit', (ctx, hit) => {
      if ((hit.flags & want) !== want || hit.chainIndex !== 0) return;
      if (!ctx.triggerRng.chance(chance)) return;
      const rod = nearestRod(hit.x, hit.y);
      enqueueModuleEffect(ctx, trigger, bolt, {
        depth: hit.depth,
        origin: hit.origin,
        target: null,
        x: rod.x,
        y: rod.y,
        flags: 0,
      });
    });
  },
};

export const judgment: RuleModule<Extract<RuleSpec, { id: 'judgment' }>> = {
  id: 'judgment',
  compile(b, specs) {
    arcOnly(b, 'judgment');
    const { name } = b.credit();
    for (const spec of specs) {
      const bolt = b.addEffect(name, {
        kind: 'chainBolt',
        jumps: 0,
        damagePct: spec.damagePct,
        arc: true,
      });
      const period = Math.max(1, Math.round(spec.everySec * TICK_RATE));
      const trigger = b.hook('tick', (ctx) => {
        if (ctx.now % period !== 0) return;
        const now = ctx.now;
        for (const enemy of ctx.enemies as readonly Enemy[]) {
          if (!enemy.alive || !enemy.boss || !holdsShock(enemy, now)) continue;
          const rod = nearestRod(enemy.x, enemy.y);
          enqueueModuleEffect(ctx, trigger, bolt, {
            depth: 0,
            origin: -1,
            target: enemy,
            x: rod.x,
            y: rod.y,
            flags: 0,
          });
        }
      });
    }
  },
};
