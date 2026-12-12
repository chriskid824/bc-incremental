/**
 * 光環 (aura, clock 7; gd §4.8): an aura of radius 160 round you that pulses 4 times a second
 * for 25% of the damage stat, and orbs circling at 110 for 60% each (one hit an enemy every
 * 0.5 s). It reaches only the enemies that come close: the last line of defence. Every number is
 * an initial value for the balance simulator.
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

/** The aura's own pulses (and 日冕's coronas): every hit tagged aura. */
const AURA = { tags: ['aura'] } as const;

export const AURA_OUTER = defineOuter({
  id: 'aura',
  // 微光: you gain the aura.
  entry: entry({ emitters: [{ kind: 'aura' }] }),
  branches: [
    // 光域: the aura's radius and its pulses' damage.
    outerBranch('field', {
      r1: ranked('auraRadius', 0.08, 4),
      r2: ranked('damage', 0.15, 4, 'increased', AURA),
      // 弱化: enemies inside the aura take +20% damage (ruling 19: the center within the radius).
      a: notable('weaken', { modifiers: [inc('damage', 0.2, { when: [{ inAura: true }] })] }),
      r3: ranked('auraRadius', 0.08, 3),
      r4: ranked('damage', 0.15, 3, 'increased', AURA),
      // 引力: every 4 s the farthest enemy, never a boss, is pulled to the aura's edge
      // (答案：召喚者; a pulled shooter or summoner stays where it lands, ruling 18).
      b: answers(
        notable('gravity', {
          triggers: [
            {
              on: 'periodic',
              every: 4,
              target: { pick: 'outermost', excludeBoss: true },
              do: [{ kind: 'pull', to: 'auraEdge' }],
            },
          ],
        }),
        'summoner',
      ),
      mastery: mastery(),
    }),
    // 環繞: orb count and speed; the first rank grants 2 orbs.
    outerBranch('orbit', {
      r1: rankedMods([inc('damage', 0.1, { tags: ['orbit'] })], 4, {
        emitters: [{ kind: 'orbit', count: 2 }],
      }),
      r2: ranked('orbitSpeed', 0.15, 4),
      // 雙軌: a second ring of orbs at 180 (ruling 16: the same count).
      a: notable('twin-ring', { emitters: [{ kind: 'orbit', ring: 1, count: 2 }] }),
      r3: ranked('orbitCount', 1, 3, 'flat'),
      r4: ranked('orbitSpeed', 0.15, 3),
      // 攔截軌道: orbs block enemy bullets (答案：射手).
      b: answers(
        notable('intercept-orbit', { modifiers: [flat('orbitBlocksBullets', 1)] }),
        'shooter',
      ),
      mastery: mastery(),
    }),
  ],
  // 聚能脈衝: every 4 pulses merge into one ×4 pulse that breaks shields (答案：盾兵).
  answer: answers(
    notable('focus-pulse', {
      emitters: [{ kind: 'aura', everyNth: { n: 4, mult: 4 } }],
      modifiers: [flat('ignoreShield', 1, { scope: 'outer.aura' })],
    }),
    'shielder',
  ),
  // 聖域: aura radius ×1.6 and aura damage ×2; your signature attack −50%.
  keystone: keystone('sanctuary', {
    modifiers: [
      more('auraRadius', 0.6),
      more('damage', 1, AURA),
      more('damage', -0.5, { scope: 'center' }),
    ],
  }),
  // 日冕: every 8 s the aura pulses over the whole screen: every enemy takes one pulse (100%).
  threshold: threshold({ emitters: [{ kind: 'aura', corona: { periodSec: 8, damagePct: 1 } }] }),
  payload: {
    type: 'placement',
    // gd:567: a 2 s pulse zone of radius 80 that deals nothing; enemies in it take +20% center
    // damage (its bonus). No stat sizes a fusion's zones and inZone cannot name a fusion's own
    // source here (lead ruling 29), so its ranks raise the center's damage outright.
    effects: [{ kind: 'groundZone', radius: 80, durationSec: 2, damagePctPerSec: 0 }],
    bonus: { form: 'inZone', value: 0.2 },
    ranks: [
      fusionRank([inc('damage', 0.04, { scope: 'center' })], 3),
      fusionRank([inc('damage', 0.04, { scope: 'center' })], 3),
      fusionRank([inc('damage', 0.04, { scope: 'center' })], 3),
    ],
    coefScalesBonus: true,
  },
  skin: { accent: 0xffd6ec, shape: 'ring' },
  covers: {
    triangle: 'helps',
    pentagon: 'helps',
    shielder: 'answer',
    dasher: 'helps',
    shooter: 'answer',
    summoner: 'answer',
  },
});
