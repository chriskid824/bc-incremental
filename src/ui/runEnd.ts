/**
 * Wording of the result screen's "why the run ended" section: the cause, which enemies got
 * through, a note when the start wave was not cleared (no skip compensation, the next run starts
 * lower), and on death one tip naming the two levers (kill faster, or survive longer), picked
 * from the run's contact damage and, in a v3 run, its shooters' bullets (docs/v3 C7 design §2.9).
 * DOM-free so tests can run it.
 */

import { formatNum } from '../core/format';
import { num } from '../core/num';
import { ENEMY_IDS } from '../data/types';
import type { EnemyDef, EnemyId } from '../data/types';
import { t } from '../i18n';
import type { MessageKey } from '../i18n';
import type { ContactTally, EndReason } from '../sim/types';
import { formatClock } from './strings';

/** Enemies at least this fast (arena units/s) cross half the arena in under 7 s. */
export const FAST_SPEED = 140;

/** A single contact of at least this share of max life gets the "hits hard" tip. */
export const HEAVY_HIT_SHARE = 0.25;

export interface RunEndFacts {
  readonly endReason: EndReason;
  readonly startWave: number;
  /** Whether the start wave was cleared, which skip compensation requires. */
  readonly clearedStartWave: boolean;
  /** Start wave of the next run; the session lowers it after a start wave that was not cleared. */
  readonly nextStartWave: number;
  readonly highestWave: number;
  /** Run time limit in seconds. */
  readonly limitSec: number;
  readonly maxLife: number;
  /** Glass Cannon fixes life at 1, so Life nodes cannot help. */
  readonly glassCannon: boolean;
  readonly leaks: number;
  readonly damageTaken: number;
  readonly damageTakenBy: Readonly<Record<EnemyId, ContactTally>>;
  /**
   * RunResult.bulletTakenBy: the bullets that hit the player by their shooter's type. Not leaks,
   * so the leak line leaves them out; the tip counts them. Absent reads as none.
   */
  readonly bulletTakenBy?: Readonly<Partial<Record<EnemyId, ContactTally>>>;
  readonly killedBy: EnemyId | null;
}

export type EnemySpeeds = Readonly<Record<EnemyId, Pick<EnemyDef, 'speed'>>>;

export interface RunEndText {
  /** Who killed the player, or why the run stopped; null for a death without a known killer. */
  readonly cause: string | null;
  /** How many enemies got through, for how much damage. */
  readonly leaks: string;
  /** The start wave was not cleared: no skip compensation, and the next run starts lower. */
  readonly lowerStart: string | null;
  /** Death only: what to change before the next run. */
  readonly tip: string | null;
}

const FORMAT = { format: 'short' } as const;
const fmt = (value: number): string => formatNum(num(value), FORMAT);

const NAMES: Readonly<Record<EnemyId, { readonly one: MessageKey; readonly many: MessageKey }>> = {
  triangle: { one: 'enemy.triangle.name', many: 'enemy.triangle.plural' },
  square: { one: 'enemy.square.name', many: 'enemy.square.plural' },
  pentagon: { one: 'enemy.pentagon.name', many: 'enemy.pentagon.plural' },
  shard: { one: 'enemy.shard.name', many: 'enemy.shard.plural' },
  hexagon: { one: 'enemy.hexagon.name', many: 'enemy.hexagon.plural' },
  boss: { one: 'enemy.boss.name', many: 'enemy.boss.plural' },
  shielder: { one: 'enemy.shielder.name', many: 'enemy.shielder.plural' },
  regenerator: { one: 'enemy.regenerator.name', many: 'enemy.regenerator.plural' },
  dasher: { one: 'enemy.dasher.name', many: 'enemy.dasher.plural' },
  shooter: { one: 'enemy.shooter.name', many: 'enemy.shooter.plural' },
  summoner: { one: 'enemy.summoner.name', many: 'enemy.summoner.plural' },
  treasure: { one: 'enemy.treasure.name', many: 'enemy.treasure.plural' },
  onion: { one: 'enemy.onion.name', many: 'enemy.onion.plural' },
  brood: { one: 'enemy.brood.name', many: 'enemy.brood.plural' },
  prism: { one: 'enemy.prism.name', many: 'enemy.prism.plural' },
  singularity: { one: 'enemy.singularity.name', many: 'enemy.singularity.plural' },
};

export const enemyName = (id: EnemyId): string => t(NAMES[id].one);
export const enemyPlural = (id: EnemyId): string => t(NAMES[id].many);

/**
 * The type that dealt the most damage: its contacts', plus its bullets' when `bullets`
 * (RunResult.bulletTakenBy, read structurally) is given; the first in ENEMY_IDS on ties; null if
 * none.
 */
export function mainThreat(
  by: Readonly<Record<EnemyId, ContactTally>>,
  bullets?: Readonly<Partial<Record<EnemyId, ContactTally>>>,
): EnemyId | null {
  let best: EnemyId | null = null;
  let bestDamage = 0;
  for (const id of ENEMY_IDS) {
    const damage = by[id].damage + (bullets?.[id]?.damage ?? 0);
    if (damage > bestDamage) {
      best = id;
      bestDamage = damage;
    }
  }
  return best;
}

export function describeRunEnd(facts: RunEndFacts, enemies: EnemySpeeds): RunEndText {
  return {
    cause: causeText(facts),
    leaks: leaksText(facts),
    lowerStart: lowerStartText(facts),
    tip: facts.endReason === 'death' ? tipText(facts, enemies) : null,
  };
}

function lowerStartText(facts: RunEndFacts): string | null {
  const { startWave, nextStartWave } = facts;
  if (startWave <= 1 || facts.clearedStartWave || nextStartWave >= startWave) return null;
  return t('result.tip.lowerStart', { wave: startWave, next: nextStartWave });
}

function causeText(facts: RunEndFacts): string | null {
  switch (facts.endReason) {
    case 'death':
      return facts.killedBy === null
        ? null
        : t('result.cause.death', { enemy: enemyName(facts.killedBy) });
    case 'timeout':
      return t('result.cause.timeout', { limit: formatClock(facts.limitSec) });
    case 'waveCap':
      return t('result.cause.waveCap', { wave: facts.highestWave });
  }
}

function leaksText(facts: RunEndFacts): string {
  const { leaks: count, damageTakenBy: by } = facts;
  const damage = fmt(facts.damageTaken);
  if (count === 0) return t('result.leaks.none');
  if (count === 1) return t('result.leaks.one', { damage });
  const main = mainThreat(by);
  const types = ENEMY_IDS.filter((id) => by[id].hits > 0).length;
  if (main === null || types < 2) return t('result.leaks.many', { count, damage });
  const mainDamage = fmt(by[main].damage);
  // "100 from one Boss", not "100 from Bosses", when a single hit is the biggest share.
  if (by[main].hits === 1) {
    return t('result.leaks.mixedOne', { count, damage, mainDamage, enemy: enemyName(main) });
  }
  return t('result.leaks.mixed', { count, damage, mainDamage, enemies: enemyPlural(main) });
}

/** Glass Cannon first (Life cannot help), then by the main threat: hits hard, fast, or many. */
function tipText(facts: RunEndFacts, enemies: EnemySpeeds): string | null {
  if (facts.glassCannon) {
    return t('result.tip.glassCannon', { glassCannon: t('talent.glassCannon.name') });
  }
  const main = mainThreat(facts.damageTakenBy, facts.bulletTakenBy) ?? facts.killedBy;
  if (main === null) return null;
  const vitality = t('talent.vitality.name');
  const contact = facts.damageTakenBy[main];
  const bullet = facts.bulletTakenBy?.[main];
  const hits = contact.hits + (bullet?.hits ?? 0);
  const perHit = hits > 0 ? (contact.damage + (bullet?.damage ?? 0)) / hits : 0;
  if (perHit >= facts.maxLife * HEAVY_HIT_SHARE) {
    return t('result.tip.heavy', {
      enemy: enemyName(main),
      damage: fmt(perHit),
      life: fmt(facts.maxLife),
      vitality,
    });
  }
  const key = enemies[main].speed >= FAST_SPEED ? 'result.tip.fast' : 'result.tip.swarm';
  return t(key, { enemies: enemyPlural(main), vitality });
}
