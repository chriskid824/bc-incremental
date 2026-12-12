/**
 * 雷塔 (lightning): its select card from gd (colour and difficulty gd:32, reveal sets gd:304-305,
 * enemy row gd:737) and its center board (gd §1.4), B4's. Its ascendancies are B5's; until then
 * they are null. Every number is an initial value for the balance simulator (CLAUDE.md).
 *
 * The three-phase arc discharges 3 times a second for 100% of the damage stat, tagged hit, chain
 * and lightning, chains 2 jumps (70% kept a jump) and shocks every enemy it hits
 * (src/sim/rules/triphaseArc.ts). 分岔 builds the chain's reach, 增幅 its damage and retention,
 * 風暴 the shock. The three chain-shape notables (分岔, 回彈, 蓄電) write the build's chain policy
 * (src/sim/rules/chainShape.ts).
 */

import {
  answers,
  ascendancy,
  ascFinal,
  ascNode,
  centerBranch,
  defineCharacter,
  flat,
  inc,
  keystone,
  mastery,
  more,
  notable,
  ranked,
  signatureNode,
  threshold,
} from '../templates';

/** `id` repeated `n` times: n ranks of it in a purchase order. */
const ranks = (id: string, n: number): string[] => Array.from({ length: n }, () => id);
const C = 'lightning.center.';

/** The center's arc damage (增幅's damage ranks): the discharges and their jumps. */
const ARCS = { scope: 'center' } as const;
/** The chain's hits, the primary included (ruling 4: 破盾電弧 counts the primary). */
const CHAIN = { tags: ['chain'] } as const;

/**
 * 預設 build: a default player's purchase order, ranks by repetition. Arc damage and the chain's
 * reach first (the arc kills by covering the screen), then the hub, the fire and crit outers
 * with their fusions (雷火, 雷暴), 雷網 and the poison outer.
 */
const DEFAULT_ORDER: readonly string[] = [
  ...ranks(`${C}amplify.r1`, 2),
  ...ranks(`${C}fork.r1`, 2),
  ...ranks(`${C}amplify.r1`, 2),
  ...ranks(`${C}fork.r2`, 2),
  ...ranks(`${C}amplify.r2`, 2),
  ...ranks(`${C}storm.r1`, 2),
  ...ranks(`${C}fork.r2`, 2),
  ...ranks(`${C}amplify.r2`, 2),
  ...ranks(`${C}storm.r1`, 2),
  // A core comes about once a run from the elite every 5 waves: each ◆ is followed by ranks that
  // cost shards only, so a visit waiting for a core still spends its shards.
  `${C}fork.fork`,
  ...ranks(`${C}fork.r3`, 3),
  ...ranks(`${C}main.c1`, 3),
  ...ranks('hub.defense.r1', 5),
  ...ranks(`${C}storm.r2`, 3),
  `${C}amplify.capacitor`,
  ...ranks(`${C}amplify.r3`, 3),
  ...ranks(`${C}main.c3`, 3),
  ...ranks('hub.economy.r1', 5),
  ...ranks('hub.might.might', 4),
  ...ranks(`${C}amplify.r4`, 3),
  `${C}storm.paralysis`,
  ...ranks(`${C}storm.r3`, 3),
  ...ranks('hub.might.might', 2),
  ...ranks(`${C}fork.r4`, 3),
  `${C}fork.rebound`,
  ...ranks('hub.might.might', 4),
  'outer.crit.main.entry',
  ...ranks('outer.crit.precision.r1', 4),
  ...ranks('hub.might.might', 2),
  ...ranks('outer.crit.heavy.r1', 4),
  ...ranks('hub.might.might', 2),
  ...ranks('outer.crit.precision.r2', 2),
  ...ranks('outer.crit.heavy.r2', 2),
  `${C}amplify.shield-arc`,
  ...ranks(`${C}amplify.r5`, 3),
  ...ranks(`${C}storm.r4`, 3),
  `${C}storm.static-burst`,
  ...ranks('hub.might.might', 2),
  'outer.crit.heavy.execute',
  ...ranks('hub.might.might', 2),
  ...ranks('hub.might.might', 2),
  ...ranks(`${C}amplify.r6`, 2),
  `${C}amplify.overcharge`,
  ...ranks('hub.might.might', 2),
  ...ranks('hub.defense.r2', 3),
  'hub.defense.wave-shield',
  ...ranks('hub.might.might', 2),
  `${C}main.threshold`,
  ...ranks('hub.might.might', 2),
  ...ranks(`${C}storm.r5`, 3),
  ...ranks(`${C}storm.r6`, 3),
  `${C}storm.thunderbolt`,
  ...ranks('hub.might.might', 2),
  'fusion.lightning.crit.core',
  ...ranks('hub.might.might', 2),
  ...ranks('fusion.lightning.crit.r1', 3),
  'outer.fire.main.entry',
  ...ranks('outer.fire.blaze.r1', 4),
  ...ranks('outer.fire.blaze.r2', 4),
  'outer.fire.blaze.fuel',
  ...ranks('outer.fire.blaze.r3', 2),
  ...ranks('outer.fire.blaze.r4', 2),
  'fusion.lightning.fire.core',
  ...ranks('hub.might.might', 2),
  ...ranks('fusion.lightning.fire.r1', 3),
  ...ranks('hub.might.might', 2),
  ...ranks('hub.might.might', 20),
];

export const LIGHTNING = defineCharacter({
  id: 'lightning',
  color: 0xb48cff,
  center: {
    signature: signatureNode(),
    branches: [
      // 分岔: the chain's jumps and reach. A fractional chain count is a chance of one more jump.
      centerBranch('fork', {
        r1: ranked('chainCount', 0.1, 4, 'flat'),
        r2: ranked('chainRange', 0.08, 4),
        // 分岔: every jump splits in 2 (ruling 3: every level forks).
        a: notable('fork', { rules: [{ id: 'chainFork', branches: 2 }] }),
        r3: ranked('chainCount', 0.1, 3, 'flat'),
        r4: ranked('chainRange', 0.08, 3),
        // 回彈: with no other enemy in reach the chain jumps back to the same one, twice at most
        // (答案：Boss).
        b: answers(notable('rebound', { rules: [{ id: 'chainRebound', bounces: 2 }] }), 'boss'),
        r5: ranked('chainCount', 0.1, 3, 'flat'),
        r6: ranked('chainRange', 0.08, 3),
        // 長弧: chain range +60%.
        c: notable('long-arc', { modifiers: [inc('chainRange', 0.6)] }),
        mastery: mastery(),
      }),
      // 增幅: retention and the arc's damage.
      centerBranch('amplify', {
        r1: ranked('damage', 0.12, 4, 'increased', ARCS),
        r2: ranked('chainRetention', 0.02, 4, 'flat'),
        // 蓄電: from the 3rd jump on, each jump deals +15% instead of decaying (Hoshi's item 2,
        // default A: ×1.15 a level, compounding).
        a: notable('capacitor', { rules: [{ id: 'capacitor', fromJump: 3, factor: 1.15 }] }),
        r3: ranked('damage', 0.12, 3, 'increased', ARCS),
        r4: ranked('chainRetention', 0.02, 3, 'flat'),
        // 破盾電弧: chain hits ignore shields, the primary included (答案：盾兵; ruling 4).
        b: answers(
          notable('shield-arc', { modifiers: [flat('ignoreShield', 1, CHAIN)] }),
          'shielder',
        ),
        r5: ranked('damage', 0.12, 3, 'increased', ARCS),
        r6: ranked('chainRetention', 0.02, 3, 'flat'),
        // 過電: a fully shocked enemy that the arc hits takes one more hit of 50% (Hoshi's item
        // 1, default A; ruling 1: only the signature's hits count).
        c: notable('overcharge', {
          triggers: [
            {
              on: 'hit',
              when: [
                { hitIs: 'signature' },
                { stacksAtLeast: { ailment: 'shock', stacks: 'max' } },
              ],
              do: [{ kind: 'coinHit', multiplier: 0.5 }],
            },
          ],
        }),
        mastery: mastery(),
      }),
      // 風暴: shock stacks and shock effect.
      centerBranch('storm', {
        r1: ranked('shockEffect', 0.1, 4),
        r2: ranked('shockMaxStacks', 0.5, 4, 'flat'),
        // 麻痺: enemies the chain shocked cannot regenerate (ruling 5: shock stands in for
        // "chain-hit within 2 s").
        a: notable('paralysis', {
          modifiers: [more('enemyRegen', -1, { when: [{ targetHas: 'shock' }] })],
        }),
        r3: ranked('shockEffect', 0.1, 3),
        r4: ranked('shockMaxStacks', 0.5, 3, 'flat'),
        // 靜電爆發: a shocked enemy that dies sends a small bolt at the nearest enemy (ruling 6:
        // 0 jumps).
        b: notable('static-burst', {
          triggers: [
            {
              on: 'kill',
              when: [{ victimHas: 'shock' }],
              do: [
                { kind: 'chainBolt', from: 'nearestToPoint', jumps: 0, arc: true, damagePct: 0.5 },
              ],
            },
          ],
        }),
        r5: ranked('shockEffect', 0.1, 3),
        r6: ranked('shockMaxStacks', 0.5, 3, 'flat'),
        // 落雷: every 3 s a bolt strikes the enemy with the most shock stacks for 300% (ruling 7:
        // none shocked, no strike).
        c: notable('thunderbolt', {
          emitters: [
            {
              kind: 'strike',
              name: 'thunderbolt',
              periodSec: 3,
              target: { pick: 'mostStacks', ailment: 'shock' },
              damagePct: 3,
              element: 'lightning',
            },
          ],
        }),
        mastery: mastery(),
      }),
    ],
    keystones: [
      // 過載 (M1, shared with the lightning outer): chains ×2, chain damage +350% (more);
      // retention −20 points.
      keystone('overload', {
        rules: [{ id: 'overload', chainCountMultiplier: 2, retentionPenalty: 0.2, chainMore: 3.5 }],
      }),
      // 六線圈: 3 more coils (6 discharges a second), each −45%, at 2 targets at once.
      keystone('six-coils', {
        rules: [{ id: 'sixCoils', coils: 6, targets: 2, damageMult: 0.55 }],
      }),
    ],
    // 雷網: every shocked enemy links to the 2 nearest shocked enemies within 200; every 0.25 s an
    // enemy on a link takes a 10% hit and a shock stack.
    threshold: threshold({ emitters: [{ kind: 'segment', endpoints: 'shocked' }] }),
    connectors: [
      ranked('attackSpeed', 0.05, 3),
      ranked('damage', 0.08, 3),
      ranked('chainRange', 0.05, 3),
      ranked('damage', 0.08, 3),
      ranked('attackSpeed', 0.05, 3),
      ranked('chainRange', 0.05, 3),
    ],
  },
  ascendancies: [
    // 暴風眼: more forks, deeper shock, and the storm answers every 50 jumps.
    ascendancy('storm-eye', {
      // 渦流: the first jump forks into 3.
      n1: ascNode({ rules: [{ id: 'vortex', branches: 3 }] }),
      // 暴風: shock stacks +3.
      n2: ascNode({ modifiers: [flat('shockMaxStacks', 3)] }),
      // 風暴之眼: every 50 jumps, a bolt strikes every shocked enemy (落雷's 300%).
      final: ascFinal({ rules: [{ id: 'stormEye', every: 50, damagePct: 1 }] }),
    }),
    // 避雷塔: rods at the arena's corners as more starting points, and the bosses pay for it.
    ascendancy('lightning-rod', {
      // 避雷針: each discharge has a 25% chance to also chain (3 jumps) from the nearest rod.
      n1: ascNode({ rules: [{ id: 'lightningRods', chance: 0.25, jumps: 3, damagePct: 1 }] }),
      // 導雷: chains from a rod +2 jumps.
      n2: ascNode({ rules: [{ id: 'lightningRods', chance: 0, jumps: 2, damagePct: 0 }] }),
      // 天罰: a shocked boss takes a bolt of 200% from a rod every second.
      final: ascFinal({ rules: [{ id: 'judgment', everySec: 1, damagePct: 2 }] }),
    }),
  ],
  recommendedOuter: ['fire', 'crit', 'poison'],
  revealAt15: ['ice', 'bleed', 'barrage'],
  enemyRow: {
    triangle: 'strong',
    square: 'even',
    pentagon: 'strong',
    shielder: 'weak',
    regenerator: 'even',
    dasher: 'strong',
    shooter: 'strong',
    summoner: 'strong',
    treasure: 'even',
    boss: 'weak',
  },
  difficulty: 1,
  construct: 'teslaTower',
  defaultOrder: DEFAULT_ORDER,
});
