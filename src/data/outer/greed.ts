/**
 * 貪婪 (greed, clock 11; gd §4.12): the shards you hold (wallet + this run's) multiply all damage
 * by (shards held)^exponent: at 0.12, 1e4 held gives about ×3 and 1e8 about ×9; spending 90% costs
 * only about 24%, a trade-off, not a penalty (E17a–E17e). Every number is an initial value for
 * the balance simulator.
 */

import type { Modifier } from '../stats';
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
  priceFactor,
  ranked,
  rankedMods,
  threshold,
} from '../templates';
import type { TriggerSpec } from '../triggers';

/** All damage × (shards held)^exponent: copies multiply, so their exponents add. */
const held = (exponent: number): Modifier =>
  more('damage', 1, { scaling: { per: 'shardsHeld', curve: 'powFactor', exponent } });

/** 利息: at the end of each wave, interest on this run's shards (E17b, ruling 23a). */
const PAY: TriggerSpec = { on: 'waveCleared', do: [{ kind: 'interest' }] };
const RATE = ranked('interestRate', 0.0025, 4, 'flat');

export const GREED = defineOuter({
  id: 'greed',
  // 錢包: exponent 0.06 (1e4 held ≈ ×1.7).
  entry: entry({ modifiers: [held(0.06)] }),
  branches: [
    // 存款: the exponent; all 14 ranks reach 0.06 more (about 0.12 in all).
    outerBranch('savings', {
      r1: rankedMods([held(0.0045)], 4),
      r2: rankedMods([held(0.0045)], 4),
      // 金庫: the wallet's shards count 1.5×.
      a: notable('vault', { modifiers: [flat('walletWeight', 0.5)] }),
      r3: rankedMods([held(0.0045)], 3),
      r4: rankedMods([held(0.0045)], 3),
      // 撒幣: every 10th attack throws a coin: 10× hit damage, ignoring shields and armour, each
      // paying 0.1% of this run's shards (答案：盾兵; ruling 27a: only while the target lives).
      b: answers(
        notable('scatter', {
          triggers: [
            {
              on: 'nthAttack',
              every: 10,
              do: [
                { kind: 'spendShards', fraction: 0.001, liveTarget: true },
                { kind: 'coinHit', multiplier: 10, ignoreShield: true, ignoreArmour: true },
              ],
            },
          ],
        }),
        'shielder',
      ),
      mastery: mastery(),
    }),
    // 利息: the interest rate (each payout raises it 0.5 points, at most 10%).
    outerBranch('interest', {
      r1: { ...RATE, effects: { ...RATE.effects, triggers: [PAY] } },
      r2: ranked('interestRate', 0.0025, 4, 'flat'),
      // 複利: interest counts toward the shards held, and earns interest itself.
      a: notable('compound', { rules: [{ id: 'compoundInterest' }] }),
      r3: ranked('interestRate', 0.0025, 3, 'flat'),
      r4: ranked('interestRate', 0.0025, 3, 'flat'),
      // 獎勵波: every 10th wave's interest ×3 (rulings 23b, 24).
      b: notable('bonus-wave', { modifiers: [flat('bonusWaveInterest', 2)] }),
      mastery: mastery(),
    }),
  ],
  // 買斷: a normal enemy below 15% life dies at once, each paying 0.2% of this run's shards
  // (答案：再生者).
  answer: answers(
    notable('buyout', {
      triggers: [
        {
          on: 'hit',
          when: [{ targetHpBelow: 0.15 }, { targetKind: 'normal' }],
          do: [{ kind: 'spendShards', fraction: 0.002, liveTarget: true }, { kind: 'execute' }],
        },
      ],
    }),
    'regenerator',
  ),
  // 守財奴: the held-shard exponents ×1.5; talent shard prices +50% (E17c, E17e).
  keystone: priceFactor(keystone('miser', { modifiers: [more('shardExponent', 0.5)] }), 1.5),
  // 金山: a gold ring of 200 round you; enemies killed inside it drop 50% more shards (E17d).
  threshold: threshold({ emitters: [{ kind: 'goldRing', radius: 200, dropPct: 0.5 }] }),
  payload: {
    type: 'placement',
    // gd:571: a coin hit (10× hit damage, ignoring shields, free), its kills' shards +1%, and the
    // held-shard factor ×(shards held)^0.06 on the center's damage (its bonus; ruling 28).
    effects: [{ kind: 'coinHit', multiplier: 10, ignoreShield: true }],
    bonus: {
      form: 'scaling',
      kind: 'more',
      value: 1,
      scaling: { per: 'shardsHeld', curve: 'powFactor', exponent: 0.06 },
    },
    ranks: [
      fusionRank([inc('damage', 0.1, { scope: 'fusion' })], 3),
      fusionRank([inc('damage', 0.1, { scope: 'fusion' })], 3),
      fusionRank([inc('damage', 0.05, { scope: 'fusion' })], 3),
    ],
    killShards: 0.01,
  },
  skin: { accent: 0xffd23f, shape: 'coin' },
  covers: { shielder: 'answer', regenerator: 'answer', treasure: 'helps' },
});
