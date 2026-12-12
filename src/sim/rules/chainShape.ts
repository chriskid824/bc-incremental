/**
 * 雷塔's chain-shape notables (docs/v3/game-design-v3.md §1.4), written through the build's chain
 * policy (BuildCompiler.chainPolicy, src/sim/combat/policy.ts), which only the center may write
 * (docs/v3 C6 design D8):
 * - chainFork (◆分岔 「每跳分成 2 道」): every enemy of every level jumps to `branches` enemies
 *   (lead ruling 3), within the attack's CHAIN_HIT_CAP.
 * - chainRebound (◆回彈): with no other enemy in reach the chain re-hits the enemy it ends on,
 *   `bounces` times at most, each a jump the rules add (EXTRA_JUMP_CAP).
 * - capacitor (◆蓄電 「第 3 跳起每跳傷害 +15%，不再衰減」, Hoshi's item 2 default A): from jump
 *   fromJump on, each jump keeps `factor` of the one before instead of chainRetention.
 * Several instances merge: the most branches, the bounces summed, the last decay entry.
 */

import type { RuleSpec } from '../../data/rules';
import type { RuleModule } from './module';

export const chainFork: RuleModule<Extract<RuleSpec, { id: 'chainFork' }>> = {
  id: 'chainFork',
  compile(b, specs) {
    const policy = b.chainPolicy();
    for (const spec of specs) {
      policy.branchFirst = Math.max(policy.branchFirst, spec.branches);
      policy.branchLater = Math.max(policy.branchLater, spec.branches);
    }
  },
};

export const chainRebound: RuleModule<Extract<RuleSpec, { id: 'chainRebound' }>> = {
  id: 'chainRebound',
  compile(b, specs) {
    const policy = b.chainPolicy();
    for (const spec of specs) policy.bounces += spec.bounces;
  },
};

export const capacitor: RuleModule<Extract<RuleSpec, { id: 'capacitor' }>> = {
  id: 'capacitor',
  compile(b, specs) {
    const policy = b.chainPolicy();
    for (const spec of specs) policy.decay.push({ from: spec.fromJump, factor: spec.factor });
  },
};
