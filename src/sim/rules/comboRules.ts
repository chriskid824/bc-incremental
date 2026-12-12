/**
 * The combo outer's rules (docs/v3/game-design-v3.md §4.5), on the combo's build flags
 * (src/sim/systems/combo.ts):
 * - comboInertia (◆慣性 「沒有目標時改成每秒掉 25%，不會歸零」): each idle second keeps idleKeep of
 *   the stacks, at least 1 (BuildFlags.comboIdleKeep).
 * - endlessCombo (★無盡連擊 「層數沒有上限，但被擊中時歸零」): no cap, and a hit on you clears the
 *   stacks. 滿層 stays DEFAULT_COMBO_CAP (compileBuild), so 殘影 and ◆爆發 keep working.
 * - afterimage (殘影 「滿層時每次攻擊留下殘影，0.3 秒後重複那一擊（50% 傷害）」): BuildFlags.comboEcho
 *   (C6b.4), which repeats at a fresh target (lead ruling 15).
 */

import type { RuleSpec } from '../../data/rules';
import type { RuleModule } from './module';

export const comboInertia: RuleModule<Extract<RuleSpec, { id: 'comboInertia' }>> = {
  id: 'comboInertia',
  compile(b, specs) {
    for (const spec of specs)
      b.flags.comboIdleKeep = Math.max(b.flags.comboIdleKeep, spec.idleKeep);
  },
};

export const endlessCombo: RuleModule<Extract<RuleSpec, { id: 'endlessCombo' }>> = {
  id: 'endlessCombo',
  compile(b, specs) {
    if (specs.length === 0) return;
    b.flags.comboCap = Infinity;
    b.flags.comboHitKeep = 0;
  },
};

export const afterimage: RuleModule<Extract<RuleSpec, { id: 'afterimage' }>> = {
  id: 'afterimage',
  compile(b, specs) {
    const spec = specs[0];
    if (spec === undefined) return;
    b.flags.comboEcho = { delaySec: spec.delaySec, damagePct: spec.damagePct };
  },
};
