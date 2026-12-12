/**
 * 荊棘 (thorns, clock 8; gd §4.9): with the leak rule, an enemy that touches you takes the thorns
 * hit first (300% of the damage stat); one the thorns kill is no leak, costs no life and still
 * drops its shards (src/sim/systems/contact.ts). Every number is an initial value for the balance
 * simulator.
 */

import { THORNS_DAMAGE_PCT } from '../emitters';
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
  threshold,
} from '../templates';

/** Every thorns-tagged hit: contact thorns, 尖刺彈, the novas, 刺蝟 and the payload's nova. */
const THORNS = { tags: ['thorns'] } as const;

export const THORNS_OUTER = defineOuter({
  id: 'thorns',
  // 倒刺: you gain thorns.
  entry: entry({ emitters: [{ kind: 'thorns' }] }),
  branches: [
    // 尖刺: thorns damage and thorns area (E16's thornsArea).
    outerBranch('spikes', {
      r1: ranked('damage', 0.2, 4, 'increased', THORNS),
      r2: ranked('thornsArea', 0.1, 4),
      // 尖刺彈: every 3 s a spike flies at the farthest enemy (答案：召喚者).
      a: answers(
        notable('spike-shot', {
          triggers: [
            {
              on: 'periodic',
              every: 3,
              target: { pick: 'outermost' },
              do: [
                {
                  kind: 'projectiles',
                  count: 1,
                  aim: 'target',
                  damagePct: THORNS_DAMAGE_PCT,
                  tags: ['thorns'],
                },
              ],
            },
          ],
        }),
        'summoner',
      ),
      r3: ranked('damage', 0.2, 3, 'increased', THORNS),
      r4: ranked('thornsArea', 0.1, 3),
      // 反射: enemy bullets bounce back (答案：射手).
      b: answers(notable('reflect', { modifiers: [flat('reflectBullets', 1)] }), 'shooter'),
      mastery: mastery(),
    }),
    // 反擊: thorns damage and less contact damage taken.
    outerBranch('counter', {
      r1: ranked('damage', 0.2, 4, 'increased', THORNS),
      r2: ranked('contactDamageTaken', -0.05, 4),
      // 尖刺新星: when touched, every enemy within 150 takes the thorns hit (1 s cooldown).
      a: notable('spike-nova', {
        triggers: [
          {
            on: 'contact',
            when: [{ cooldownSec: 1 }],
            do: [
              {
                kind: 'nova',
                at: 'player',
                radius: 150,
                damagePct: THORNS_DAMAGE_PCT,
                tags: ['thorns'],
              },
            ],
          },
        ],
      }),
      r3: ranked('damage', 0.2, 3, 'increased', THORNS),
      r4: ranked('contactDamageTaken', -0.05, 3),
      // 荊棘纏繞: a boss that touches you is held 1 s, taking the thorns hit every 0.25 s, its
      // damage to you deferred (答案：Boss).
      b: answers(notable('entangle', { modifiers: [flat('bossHoldSec', 1)] }), 'boss'),
      mastery: mastery(),
    }),
  ],
  // 拒馬: a dashing enemy that touches you takes ×3 thorns damage and is thrown back 80
  // (答案：衝刺者).
  answer: answers(
    notable('cheval', {
      modifiers: [
        flat('dashRepel', 80),
        more('damage', 2, { tags: ['thorns'], when: [{ targetState: 'dashing' }] }),
      ],
    }),
    'dasher',
  ),
  // 鐵處女: contact damage taken −50%, thorns damage ×2; your attack speed −40%.
  keystone: keystone('iron-maiden', {
    modifiers: [
      more('contactDamageTaken', -0.5),
      more('damage', 1, THORNS),
      more('attackSpeed', -0.4),
    ],
  }),
  // 刺蝟: 6 spikes round you, each stabbing the nearest enemy within 200 once a second for 25% of
  // the thorns damage (E16; Hoshi's item 22 default: six distinct nearest, at once).
  threshold: threshold({
    emitters: [
      {
        kind: 'strike',
        name: 'hedgehog',
        periodSec: 1,
        target: { pick: 'nearest', range: 200 },
        targets: 6,
        damagePct: 0.25 * THORNS_DAMAGE_PCT,
        tags: ['thorns'],
      },
    ],
  }),
  payload: {
    type: 'placement',
    // gd:573: a thorns nova of radius 90 at the event, which takes all the thorns outer's bonuses.
    effects: [{ kind: 'nova', radius: 90, damagePct: THORNS_DAMAGE_PCT, tags: ['thorns'] }],
    bonus: { form: 'inPayload' },
    ranks: [
      fusionRank([inc('damage', 0.1, { scope: 'fusion' })], 3),
      fusionRank([inc('thornsArea', 0.1)], 3),
      fusionRank([inc('damage', 0.05, { scope: 'fusion' })], 3),
    ],
  },
  skin: { accent: 0x8a8f98, shape: 'spike' },
  covers: {
    triangle: 'helps',
    pentagon: 'helps',
    dasher: 'answer',
    shooter: 'answer',
    summoner: 'answer',
    boss: 'answer',
  },
});
