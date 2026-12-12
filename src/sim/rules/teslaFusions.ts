/**
 * 雷塔's hand fusion cores (docs/v3/game-design-v3.md §5.2; B4), each credited to its fusion
 * board, from a spec the fusion's coefficient already scaled (RULE_COEF_FIELDS). A compile error
 * in a run of another signature.
 * - fuse (雷火「引信」, gd:529 「每跳讓目標燃燒 +1 層；最後一跳引爆目標剩餘燃燒的 50%」): each jump hit
 *   of the signature's chain burns its enemy burnStacks stacks ({ hitIs: 'signature' } beside
 *   { hitIs: 'chainJump' }: signatureOnly, so pulses stay quiet), and at the end of each of the
 *   arc's own discharges whose chain made a jump hit (onChainEnd, E13) a detonate of `fraction`
 *   of the burn left on the last jump hit's enemy, if it is alive (lead ruling 8). The detonate
 *   runs after the last jump's own stacks (first in first out).
 * - iceChain (雷冰「冰鏈」, gd:530 「每跳冰冷 +15%；跳到凍結的敵人時傷害 ×2（不加跳數）」): each jump
 *   hit adds frostPct chill, and the center's hits on a frozen enemy from the first jump on deal
 *   frozenMore more (a chainJump scaling capped at 1: 0 on the primary; lead ruling 9).
 * - voltBee (雷靈「電蜂」, gd:531 「每第 15 跳生出 1 隻 5 秒的電蜂，每秒放一道 2 跳的連鎖（最多 3
 *   隻）」): an onCenterEvent hook counts the signature's chainJump events run-wide (forks and
 *   bounces included, ruling 10) and on every `every`-th seats a bee at that jump's enemy (E8's
 *   seated row, Hoshi's item 10 default: like a turret) that every everySec casts a chain of
 *   `jumps` jumps from the enemy nearest it within the chain range. The bees' bolts raise no
 *   chainJump, so they never feed the count.
 */

import type { RuleSpec } from '../../data/rules';
import { CENTER_EVENTS } from '../../data/triggers';
import { enqueueModuleEffect } from './api';
import type { BuildCompiler, RuleModule } from './module';

const CHAIN_JUMP = CENTER_EVENTS.indexOf('chainJump');

/** The base chain range a bee waits for an enemy within (BASE_STATS.chainRange). */
const BEE_RANGE = 260;

/** A compile error for a rule of 雷塔's in a run of another signature. */
function arcOnly(b: BuildCompiler, rule: RuleSpec['id']): void {
  const signature = b.signature();
  if (signature.arc === null) {
    throw new Error(
      `rule '${rule}' needs the triphaseArc signature, but this run's signature is '${signature.id}'`,
    );
  }
}

export const fuse: RuleModule<Extract<RuleSpec, { id: 'fuse' }>> = {
  id: 'fuse',
  compile(b, specs) {
    arcOnly(b, 'fuse');
    const { name } = b.credit();
    for (const spec of specs) {
      b.addTrigger(name, {
        on: 'hit',
        when: [{ hitIs: 'signature' }, { hitIs: 'chainJump' }],
        do: [{ kind: 'applyAilment', ailment: 'burn', stacks: spec.burnStacks }],
      });
      const detonate = b.addEffect(name, {
        kind: 'detonate',
        ailment: 'burn',
        fraction: spec.fraction,
      });
      const trigger = b.hook('onChainEnd', (ctx, ev) => {
        // A dead last enemy: a single-target detonate on it deals and consumes nothing (Y6).
        if (ev.target.alive) enqueueModuleEffect(ctx, trigger, detonate, ev);
      });
    }
  },
};

export const iceChain: RuleModule<Extract<RuleSpec, { id: 'iceChain' }>> = {
  id: 'iceChain',
  compile(b, specs) {
    arcOnly(b, 'iceChain');
    const { name } = b.credit();
    for (const spec of specs) {
      b.addTrigger(name, {
        on: 'hit',
        when: [{ hitIs: 'signature' }, { hitIs: 'chainJump' }],
        do: [{ kind: 'addFrost', amount: spec.frostPct }],
      });
      if (spec.frozenMore > 0) {
        b.addModifier({
          stat: 'damage',
          kind: 'more',
          value: spec.frozenMore,
          scope: 'center',
          when: [{ targetHas: 'frozen' }],
          scaling: { per: 'chainJump', cap: 1 },
        });
      }
    }
  },
};

export const voltBee: RuleModule<Extract<RuleSpec, { id: 'voltBee' }>> = {
  id: 'voltBee',
  compile(b, specs) {
    arcOnly(b, 'voltBee');
    const { name } = b.credit();
    for (const spec of specs) {
      const bee = b.addEffect(name, {
        kind: 'spawnDrone',
        lifeSec: spec.lifeSec,
        damagePct: 0,
        maxLive: spec.maxLive,
        seat: true,
        element: 'lightning',
        fires: {
          everySec: spec.everySec,
          range: BEE_RANGE,
          do: {
            kind: 'chainBolt',
            jumps: spec.jumps,
            damagePct: spec.damagePct,
            from: 'nearestToPoint',
            arc: true,
          },
        },
      });
      let jumps = 0;
      const trigger = b.hook('onCenterEvent', (ctx, ev) => {
        if (ev.event !== CHAIN_JUMP) return;
        jumps++;
        if (jumps % spec.every === 0) enqueueModuleEffect(ctx, trigger, bee, ev);
      });
    }
  },
};
