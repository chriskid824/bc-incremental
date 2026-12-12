/**
 * 連擊 (combo, clock 4; gd §4.5): each attack while you keep attacking adds a stack (cap 20); each
 * stack gives +3% attack speed and +2% damage. A second without a target clears them; a hit on you
 * halves them (src/sim/systems/combo.ts). Every number is an initial value for the balance
 * simulator.
 */

import {
  answers,
  defineOuter,
  entry,
  flat,
  fusionRank,
  inc,
  keystone,
  mastery,
  more,
  notable,
  outerBranch,
  ranked,
  rankedMods,
  threshold,
} from '../templates';
import type { Modifier } from '../stats';

/** The combo's full stacks (gd:419's 「上限 20」), which bound every per-stack attack speed (E14). */
const STACKS = 20;

/** Per-stack attack speed: a more, bounded at 20 stacks' worth (Hoshi's item 14 default). */
const speedPerStack = (value: number): Modifier =>
  more('attackSpeed', value, { scaling: { per: 'comboStacks', cap: value * STACKS } });
/** Per-stack damage, unbounded. */
const damagePerStack = (value: number): Modifier =>
  inc('damage', value, { scaling: { per: 'comboStacks' } });

export const COMBO = defineOuter({
  id: 'combo',
  // 節拍: your attacks build combo stacks (+3% attack speed, +2% damage each).
  entry: entry({ modifiers: [speedPerStack(0.03), damagePerStack(0.02)] }),
  branches: [
    // 動能: the stack cap and the effect per stack.
    outerBranch('momentum', {
      r1: ranked('comboCap', 2, 4, 'flat'),
      r2: rankedMods([damagePerStack(0.005)], 4),
      // 慣性: without a target, lose 25% of the stacks a second instead of all, never below 1
      // (答案：三角).
      a: answers(
        notable('inertia', { rules: [{ id: 'comboInertia', idleKeep: 0.75 }] }),
        'triangle',
      ),
      r3: ranked('comboCap', 2, 3, 'flat'),
      r4: rankedMods([damagePerStack(0.005)], 3),
      // 爆發: at full combo, every 5th attack strikes once more (E14).
      b: notable('burst', {
        triggers: [
          {
            on: 'nthAttack',
            every: 5,
            when: [{ comboAtLeast: 'full' }],
            do: [{ kind: 'repeatAttack', count: 1, damagePct: 1 }],
          },
        ],
      }),
      mastery: mastery(),
    }),
    // 連打: flurry damage (the center's, lead ruling 12) and attack speed.
    outerBranch('flurry', {
      r1: ranked('damage', 0.08, 4, 'increased', { scope: 'center' }),
      r2: ranked('attackSpeed', 0.04, 4),
      // 三連擊: each attack fires 3 times, the 2nd and 3rd at +25% and +50%; attack speed −30%
      // (the repeats hit fresh targets, Hoshi's item 11 default).
      a: notable('triple', {
        modifiers: [more('attackSpeed', -0.3)],
        triggers: [
          {
            on: 'nthAttack',
            every: 1,
            do: [
              { kind: 'repeatAttack', count: 1, damagePct: 1.25 },
              { kind: 'repeatAttack', count: 1, damagePct: 1.5 },
            ],
          },
        ],
      }),
      r3: ranked('damage', 0.08, 3, 'increased', { scope: 'center' }),
      r4: ranked('attackSpeed', 0.04, 3),
      // 迎擊: dashing enemies take ×2 damage (答案：衝刺者).
      b: answers(
        notable('intercept', {
          modifiers: [more('damage', 1, { when: [{ targetState: 'dashing' }] })],
        }),
        'dasher',
      ),
      mastery: mastery(),
    }),
  ],
  // 節奏閃避: at 15 stacks or more, the first bullet that hits you every 3 s does nothing
  // (答案：射手).
  answer: answers(
    notable('rhythm-dodge', {
      modifiers: [flat('bulletDodgeSec', 3), flat('bulletDodgeCombo', 15)],
    }),
    'shooter',
  ),
  // 無盡連擊: no stack cap, but a hit on you clears them.
  keystone: keystone('endless-combo', { rules: [{ id: 'endlessCombo' }] }),
  // 殘影: at full combo each attack leaves an afterimage that repeats it 0.3 s later at 50%.
  threshold: threshold({ rules: [{ id: 'afterimage', delaySec: 0.3, damagePct: 0.5 }] }),
  payload: {
    type: 'self',
    // gd:565: +1 combo stack, and the center's damage +4% per 5 stacks (its bonus).
    effects: [{ kind: 'comboStack', stacks: 1 }],
    bonus: {
      form: 'scaling',
      kind: 'increased',
      value: 0.04,
      scaling: { per: 'comboStacks', every: 5 },
    },
    // Lead ruling 29: r1 per-stack attack speed, r2 the stack cap, r3 the bonus.
    ranks: [
      fusionRank([speedPerStack(0.005)], 3),
      fusionRank([flat('comboCap', 2)], 3),
      fusionRank(
        [inc('damage', 0.01, { scope: 'center', scaling: { per: 'comboStacks', every: 5 } })],
        3,
      ),
    ],
    coefScalesBonus: true,
  },
  skin: { accent: 0xff4fb8, shape: 'afterimage' },
  covers: {
    triangle: 'answer',
    square: 'helps',
    regenerator: 'helps',
    dasher: 'answer',
    shooter: 'answer',
    boss: 'helps',
  },
});
