/**
 * Content checks that a schema cannot express: cross-references, graph shape and value
 * ranges (docs/ARCHITECTURE.md §6). Runs on load and in tests; the talent viewer can show
 * the same messages.
 */

import { AURA_FIELDS, goldRingIssues, grantKey } from './emitters';
import type { EmitterGrant } from './emitters';
import type { RuleSpec } from './rules';
import { ARCHETYPE_TAGS, SOURCE_CLASSES, sourceOfNode } from './sources';
import { attackSpeedIssues, isBehaviourModifier, powFactorIssues } from './stats';
import type { Modifier } from './stats';
import { DELIVERY_MASK, DOT_MASK, TAG } from './tags';
import {
  BUFF_STATS,
  chainBoltBoltsIssues,
  CONDITION_CONTEXTS,
  conditionKey,
  DOT_AILMENTS,
  interestIssues,
  PROJECTILES_COUNT_MAX,
  spendShardsIssues,
  TARGETLESS_EVENTS,
  TRANSFER_EFFECTS,
  WIRED_EVENTS,
} from './triggers';
import type {
  Condition,
  ConversionSpec,
  EffectSpec,
  SpawnDroneSpec,
  TargetPick,
  TargetSelector,
  TriggerEventId,
  TriggerSpec,
} from './triggers';
import { ENEMY_IDS } from './types';
import type {
  EnemyBehaviour,
  EnemyDef,
  EnemyId,
  GameData,
  TalentNode,
  V3WaveRules,
  WaveTable,
} from './types';

/** Upper bound on keystones in the web (docs/GDD.md §4.1: 4–6 in the MVP). */
export const MAX_KEYSTONES = 6;

/** Affixes an elite can carry at most: every affix of game-design-v3 §6.2 once. */
const AFFIX_COUNT_MAX = 8;

const isPositiveInt = (n: number): boolean => Number.isInteger(n) && n > 0;
const isNonNegativeInt = (n: number): boolean => Number.isInteger(n) && n >= 0;

/**
 * Events whose effects never have the event's enemy: the targetless events (waveCleared among
 * them, E17), and droneExpire, raised at a leaving row's position (its effects start there, not
 * at the player).
 */
const ENEMYLESS_EVENTS: ReadonlySet<TriggerEventId> = new Set<TriggerEventId>([
  ...TARGETLESS_EVENTS,
  'droneExpire',
]);

/**
 * A node whose descKey text the talent screen shows: it has rules, triggers, conversions,
 * emitters or behaviour modifiers, which the screen cannot describe from numbers alone.
 */
export function needsDescKey(
  node: Pick<TalentNode, 'modifiers' | 'rules' | 'triggers' | 'conversions' | 'emitters'>,
): boolean {
  return (
    node.rules.length > 0 ||
    node.triggers.length > 0 ||
    node.conversions.length > 0 ||
    node.emitters.length > 0 ||
    node.modifiers.some(isBehaviourModifier)
  );
}

/** Returns human-readable issues; an empty list means the data is valid. */
export function validateGameData(data: GameData): string[] {
  return [...validateEnemies(data), ...validateWaves(data), ...validateTalents(data.talents)];
}

function validateEnemies(data: GameData): string[] {
  const issues: string[] = [];
  const enemies: Readonly<Record<string, EnemyDef | undefined>> = data.enemies;
  const known = new Set<string>(ENEMY_IDS);

  for (const id of ENEMY_IDS) {
    if (enemies[id] === undefined) issues.push(`enemies: missing definition for '${id}'`);
  }

  for (const [key, def] of Object.entries(enemies)) {
    if (def === undefined) continue;
    const at = `enemies.${key}`;
    if (!known.has(key)) issues.push(`${at}: unknown enemy id`);
    if (def.id !== key) issues.push(`${at}: id is '${def.id}', expected '${key}'`);
    if (!(def.hpMult > 0)) issues.push(`${at}: hpMult must be > 0 (got ${def.hpMult})`);
    if (!(def.speed >= 0)) issues.push(`${at}: speed must be >= 0 (got ${def.speed})`);
    if (!(def.radius > 0)) issues.push(`${at}: radius must be > 0 (got ${def.radius})`);
    if (!(def.contactDamage >= 0)) {
      issues.push(`${at}: contactDamage must be >= 0 (got ${def.contactDamage})`);
    }
    if (!(def.dropMult >= 0)) issues.push(`${at}: dropMult must be >= 0 (got ${def.dropMult})`);
    if (!isNonNegativeInt(def.cores)) {
      issues.push(`${at}: cores must be a non-negative integer (got ${def.cores})`);
    }
    if (!isNonNegativeInt(def.color) || def.color > 0xffffff) {
      issues.push(`${at}: color must be an integer 0xRRGGBB (got ${def.color})`);
    }
    if (def.splitInto !== undefined) {
      const { enemy, count } = def.splitInto;
      if (enemy === key) issues.push(`${at}: splitInto references itself`);
      else if (enemies[enemy] === undefined) {
        issues.push(`${at}: splitInto references unknown enemy '${enemy}'`);
      }
      if (!isPositiveInt(count)) {
        issues.push(`${at}: splitInto.count must be a positive integer (got ${count})`);
      }
    }
    if (def.boss && !def.tough) issues.push(`${at}: a boss must be tough as well`);
    if (def.behaviour !== undefined) {
      for (const issue of behaviourIssues(def.behaviour, enemies)) issues.push(`${at}: ${issue}`);
    }
  }

  // A split chain that loops back (a → b → a) would spawn forever. Every enemy on the loop
  // gets its own issue; self-splits are reported above.
  for (const [key, def] of Object.entries(enemies)) {
    if (def?.splitInto === undefined || def.splitInto.enemy === key) continue;
    const seen = new Set<string>();
    let current: string | undefined = key;
    while (current !== undefined && !seen.has(current)) {
      seen.add(current);
      current = enemies[current]?.splitInto?.enemy;
    }
    if (current === key) issues.push(`enemies.${key}: splitInto chain loops back to itself`);
  }

  return issues;
}

/**
 * Issues of a v3 type's behaviour (docs/v3 C7 design §1.2): its numbers > 0, the shield's
 * fraction below 1, a reflect window shorter than its period and its shares of life at most 1,
 * layers and counts whole, and what it spawns a plain type, neither tough nor
 * a boss and with no behaviour of its own, so that spawns never recurse.
 */
function behaviourIssues(
  behaviour: EnemyBehaviour,
  enemies: Readonly<Record<string, EnemyDef | undefined>>,
): string[] {
  const issues: string[] = [];
  const positive = (name: string, value: number): void => {
    if (!(value > 0)) issues.push(`behaviour.${name} must be > 0 (got ${value})`);
  };
  const whole = (name: string, value: number): void => {
    if (!isPositiveInt(value)) {
      issues.push(`behaviour.${name} must be a positive integer (got ${value})`);
    }
  };
  const plain = (name: string, enemy: EnemyId): void => {
    const def = enemies[enemy];
    if (def === undefined) issues.push(`behaviour.${name} references unknown enemy '${enemy}'`);
    else if (def.tough || def.boss) {
      issues.push(`behaviour.${name} '${enemy}' must be neither tough nor a boss`);
    } else if (def.behaviour !== undefined) {
      issues.push(`behaviour.${name} '${enemy}' must have no behaviour`);
    }
  };
  switch (behaviour.kind) {
    case 'shield':
      if (!(behaviour.blockBelowPct > 0 && behaviour.blockBelowPct < 1)) {
        issues.push(`behaviour.blockBelowPct must be in (0, 1) (got ${behaviour.blockBelowPct})`);
      }
      break;
    case 'regen':
      positive('lifePctPerSec', behaviour.lifePctPerSec);
      break;
    case 'dash':
      positive('chargeDist', behaviour.chargeDist);
      positive('chargeSec', behaviour.chargeSec);
      positive('dashMult', behaviour.dashMult);
      break;
    case 'shoot':
      positive('stopDist', behaviour.stopDist);
      positive('periodSec', behaviour.periodSec);
      positive('bulletSpeed', behaviour.bulletSpeed);
      positive('bulletDamage', behaviour.bulletDamage);
      break;
    case 'summon':
      positive('stopDist', behaviour.stopDist);
      positive('periodSec', behaviour.periodSec);
      plain('enemy', behaviour.enemy);
      whole('count', behaviour.count);
      break;
    case 'treasure':
      positive('orbitDist', behaviour.orbitDist);
      positive('orbitSec', behaviour.orbitSec);
      positive('fleeMult', behaviour.fleeMult);
      break;
    case 'layers':
      whole('layers', behaviour.layers);
      plain('burst.enemy', behaviour.burst.enemy);
      whole('burst.count', behaviour.burst.count);
      break;
    case 'singularity': {
      whole('layers', behaviour.layers);
      if (behaviour.layers !== 3) {
        issues.push(
          `behaviour.layers of a singularity must be 3, one a phase (got ${behaviour.layers})`,
        );
      }
      positive('summon.periodSec', behaviour.summon.periodSec);
      whole('summon.count', behaviour.summon.count);
      if (behaviour.summon.pool.length === 0)
        issues.push('behaviour.summon.pool must not be empty');
      for (const enemy of behaviour.summon.pool) plain('summon.pool', enemy);
      positive('rage.speedMult', behaviour.rage.speedMult);
      for (const name of ['lifePctPerHit', 'maxLifePctPerSec'] as const) {
        const value = behaviour.rage[name];
        if (!(value > 0 && value <= 1)) {
          issues.push(`behaviour.rage.${name} must be in (0, 1] (got ${value})`);
        }
      }
      break;
    }
    case 'reflect':
      positive('periodSec', behaviour.periodSec);
      positive('activeSec', behaviour.activeSec);
      if (!(behaviour.activeSec < behaviour.periodSec)) {
        issues.push(
          `behaviour.activeSec must be below periodSec (got ${behaviour.activeSec} of ${behaviour.periodSec})`,
        );
      }
      for (const name of ['lifePctPerHit', 'maxLifePctPerSec'] as const) {
        const value = behaviour[name];
        if (!(value > 0 && value <= 1)) {
          issues.push(`behaviour.${name} must be in (0, 1] (got ${value})`);
        }
      }
      break;
  }
  return issues;
}

function validateWaves(data: GameData): string[] {
  const issues: string[] = [];
  const waves: WaveTable = data.waves;
  const enemies: Readonly<Record<string, EnemyDef | undefined>> = data.enemies;

  waves.rules.forEach((rule, i) => {
    const at = `waves.rules[${i}] (${rule.enemy})`;
    const def = enemies[rule.enemy];
    if (def === undefined) issues.push(`${at}: unknown enemy`);
    // Elites and bosses come from eliteEvery and bossEvery (a v3 run's bossRotation), by flag.
    else if (def.tough || def.boss) {
      issues.push(`${at}: '${rule.enemy}' is added by eliteEvery/bossEvery, not spawn rules`);
    }
    if (!isPositiveInt(rule.fromWave)) {
      issues.push(`${at}: fromWave must be a positive integer (got ${rule.fromWave})`);
    }
    if (!(rule.base >= 0)) issues.push(`${at}: base must be >= 0 (got ${rule.base})`);
    if (!(rule.perWave >= 0)) issues.push(`${at}: perWave must be >= 0 (got ${rule.perWave})`);
    if (!isNonNegativeInt(rule.maxCount)) {
      issues.push(`${at}: maxCount must be a non-negative integer (got ${rule.maxCount})`);
    }
    const minCount = rule.minCount ?? 0;
    if (!isNonNegativeInt(minCount) || minCount > rule.maxCount) {
      issues.push(`${at}: minCount must be an integer in 0..maxCount (got ${rule.minCount})`);
    }
  });

  for (const key of ['eliteEvery', 'bossEvery'] as const) {
    if (!isPositiveInt(waves[key])) {
      issues.push(`waves: ${key} must be a positive integer (got ${waves[key]})`);
    }
  }
  for (const key of ['spawnDurationSec', 'waveTimerSec'] as const) {
    if (!(waves[key] > 0)) issues.push(`waves: ${key} must be > 0 (got ${waves[key]})`);
  }
  if (waves.v3 !== undefined) issues.push(...v3WaveIssues(waves.v3, enemies));

  return issues;
}

/** Issues of a v3 run's wave rules (docs/v3 C7 design §1.2). */
function v3WaveIssues(
  v3: V3WaveRules,
  enemies: Readonly<Record<string, EnemyDef | undefined>>,
): string[] {
  const issues: string[] = [];
  if (!isPositiveInt(v3.enemyCap)) {
    issues.push(`waves.v3: enemyCap must be a positive integer (got ${v3.enemyCap})`);
  }
  if (v3.bossRotation.length === 0) issues.push('waves.v3: bossRotation must name a boss');
  v3.bossRotation.forEach((id, i) => {
    if (enemies[id]?.boss !== true) {
      issues.push(`waves.v3.bossRotation[${i}]: '${id}' must be a boss-flagged enemy`);
    }
  });
  v3.affixes.forEach(({ fromWave, count }, i) => {
    const at = `waves.v3.affixes[${i}]`;
    if (!isPositiveInt(fromWave)) {
      issues.push(`${at}: fromWave must be a positive integer (got ${fromWave})`);
    } else if (i > 0 && !(fromWave > (v3.affixes[i - 1]?.fromWave ?? 0))) {
      issues.push(`${at}: fromWave must be above the previous entry's (got ${fromWave})`);
    }
    if (!(Number.isInteger(count) && count >= 1 && count <= AFFIX_COUNT_MAX)) {
      issues.push(`${at}: count must be an integer in 1..${AFFIX_COUNT_MAX} (got ${count})`);
    }
  });
  const { enemy, fromWave, every } = v3.treasure;
  if (enemies[enemy]?.behaviour?.kind !== 'treasure') {
    issues.push(`waves.v3.treasure: '${enemy}' must have the treasure behaviour`);
  }
  if (!isPositiveInt(fromWave)) {
    issues.push(`waves.v3.treasure: fromWave must be a positive integer (got ${fromWave})`);
  }
  if (!isPositiveInt(every)) {
    issues.push(`waves.v3.treasure: every must be a positive integer (got ${every})`);
  }
  const final = v3.finalBoss;
  if (final !== undefined) {
    if (enemies[final.enemy]?.boss !== true) {
      issues.push(`waves.v3.finalBoss: '${final.enemy}' must be a boss-flagged enemy`);
    }
    if (!isPositiveInt(final.wave)) {
      issues.push(`waves.v3.finalBoss: wave must be a positive integer (got ${final.wave})`);
    }
  }
  return issues;
}

function validateTalents(talents: readonly TalentNode[]): string[] {
  const issues: string[] = [];
  const byId = new Map<string, TalentNode>();

  for (const node of talents) {
    if (node.id === '') issues.push('talents: node with an empty id');
    else if (byId.has(node.id)) issues.push(`talents: duplicate id '${node.id}'`);
    else byId.set(node.id, node);
  }

  const starts = talents.filter((node) => node.kind === 'start');
  if (starts.length !== 1) {
    issues.push(`talents: expected exactly one 'start' node, found ${starts.length}`);
  }
  for (const start of starts) {
    if (start.pos.x !== 0 || start.pos.y !== 0) {
      issues.push(`talent '${start.id}': start node must be at (0, 0)`);
    }
  }

  const keystones = talents.filter((node) => node.kind === 'keystone').length;
  if (keystones > MAX_KEYSTONES) {
    issues.push(`talents: ${keystones} keystones, at most ${MAX_KEYSTONES} allowed`);
  }

  for (const node of talents) {
    const at = `talent '${node.id}'`;

    const seenLinks = new Set<string>();
    for (const link of node.links) {
      if (seenLinks.has(link)) {
        issues.push(`${at}: duplicate link to '${link}'`);
        continue;
      }
      seenLinks.add(link);
      if (link === node.id) {
        issues.push(`${at}: links to itself`);
        continue;
      }
      const other = byId.get(link);
      if (other === undefined) issues.push(`${at}: links to unknown node '${link}'`);
      else if (!other.links.includes(node.id)) {
        issues.push(`${at}: links to '${link}' but '${link}' does not link back`);
      }
    }

    if (node.kind === 'repeatable' && node.repeat === undefined) {
      issues.push(`${at}: repeatable node needs 'repeat'`);
    }
    if (node.kind !== 'repeatable' && node.repeat !== undefined) {
      issues.push(`${at}: only repeatable nodes may have 'repeat'`);
    }
    if (node.repeat !== undefined) {
      if (!(node.repeat.baseShards > 0)) {
        issues.push(`${at}: repeat.baseShards must be > 0 (got ${node.repeat.baseShards})`);
      }
      if (!(node.repeat.growth >= 1)) {
        issues.push(`${at}: repeat.growth must be >= 1 (got ${node.repeat.growth})`);
      }
    }

    // Triggers, conversions, emitter grants and behaviour modifiers change how a run plays, as
    // rules do (Searing Crits is data).
    const behaviour = node.modifiers.some(isBehaviourModifier);
    if (
      node.kind === 'keystone' &&
      node.rules.length === 0 &&
      node.triggers.length === 0 &&
      node.conversions.length === 0 &&
      node.emitters.length === 0 &&
      !behaviour
    ) {
      issues.push(
        `${at}: keystone needs a rule, a trigger, a conversion, an emitter or a behaviour modifier`,
      );
    }
    if (node.kind !== 'keystone' && node.kind !== 'notable' && node.rules.length > 0) {
      issues.push(`${at}: only keystones and notables may have rules`);
    }
    issues.push(...nodeEffectIssues(at, node));

    if (node.shardCostFactor !== undefined && !(node.shardCostFactor >= 0)) {
      issues.push(`${at}: shardCostFactor must be >= 0 (got ${node.shardCostFactor})`);
    }
    if (node.coreCost !== undefined && !isNonNegativeInt(node.coreCost)) {
      issues.push(`${at}: coreCost must be a non-negative integer (got ${node.coreCost})`);
    }
    if (node.nameKey === '') issues.push(`${at}: empty nameKey`);
    if (node.descKey === '') issues.push(`${at}: empty descKey`);
    // The talent screen lists plain modifiers itself; descKey covers everything else.
    const described = needsDescKey(node);
    if (described && node.descKey === undefined) {
      issues.push(
        `${at}: a node with rules, triggers, conversions, emitters or behaviour modifiers ` +
          'needs a descKey',
      );
    }
    if (!described && node.descKey !== undefined) {
      issues.push(
        `${at}: descKey describes rules, triggers, conversions, emitters and behaviour ` +
          'modifiers; this node has none',
      );
    }
  }

  issues.push(...grantConflicts(talents));

  // Reachability over the links as listed; asymmetric links are reported above.
  if (starts.length > 0) {
    const reached = new Set<string>(starts.map((node) => node.id));
    const queue = [...reached];
    for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
      for (const link of byId.get(id)?.links ?? []) {
        if (byId.has(link) && !reached.has(link)) {
          reached.add(link);
          queue.push(link);
        }
      }
    }
    for (const id of byId.keys()) {
      if (!reached.has(id)) issues.push(`talent '${id}': not reachable from the start node`);
    }
  }

  return issues;
}

/** The five effect lists of a node, M1's (TalentNode) or the web's (NodeEffects). */
export type NodeEffectLists = Pick<
  TalentNode,
  'modifiers' | 'triggers' | 'conversions' | 'emitters' | 'rules'
>;

/**
 * The legality of one node's effects: its rules, modifiers, triggers, conversions and emitter
 * grants, each issue behind `at` (validateTalents' `talent '<id>'`; the v3 web's
 * `node '<id>' (<file>)`, docs/v3 C6 design D2). One definition of a legal trigger serves both
 * webs.
 */
export function nodeEffectIssues(at: string, effects: NodeEffectLists): string[] {
  const issues: string[] = [];
  const ruleIds = new Set<string>();
  for (const rule of effects.rules) {
    if (ruleIds.has(rule.id)) issues.push(`${at}: duplicate rule '${rule.id}'`);
    ruleIds.add(rule.id);
    for (const problem of ruleIssues(rule)) issues.push(`${at}: rule '${rule.id}' ${problem}`);
  }
  effects.modifiers.forEach((mod, i) => {
    for (const problem of modifierIssues(mod)) issues.push(`${at}: modifiers[${i}] ${problem}`);
  });
  const zonesRead = readsZones(effects);
  effects.triggers.forEach((trigger, i) => {
    for (const problem of triggerIssues(trigger, zonesRead)) {
      issues.push(`${at}: triggers[${i}] ${problem}`);
    }
  });
  effects.conversions.forEach((conversion, i) => {
    for (const problem of conversionIssues(conversion)) {
      issues.push(`${at}: conversions[${i}] ${problem}`);
    }
  });
  // More than the whole hit cannot convert; the simulation scales a sum over 1 from several
  // nodes down, but one node's sum is its own mistake. The slack lets shares that add up to
  // 1 in decimal (0.34 + 0.56 + 0.1) pass.
  const converted = effects.conversions.reduce((sum, conversion) => sum + conversion.fraction, 0);
  if (converted > 1 + 1e-9) issues.push(`${at}: conversions add up to ${converted}, more than 1`);
  effects.emitters.forEach((grant, i) => {
    for (const problem of grantIssues(grant)) issues.push(`${at}: emitters[${i}] ${problem}`);
  });
  return issues;
}

/**
 * Whether a node's modifiers or triggers carry an inZone condition. Each pulse of a zone whose
 * source such a condition names marks the enemies in it, at 0 damage too
 * (src/sim/systems/zones.ts), so a node that carries one may hold a zone with no damage and no
 * term: the aura fusion's core, whose bonus reads its own zones (docs/v3 C6 design F24). The rule
 * is per node, whichever source the condition names.
 */
function readsZones(effects: NodeEffectLists): boolean {
  const inZone = (conditions: readonly Condition[] | undefined): boolean =>
    conditions?.some((condition) => 'inZone' in condition) === true;
  return (
    effects.modifiers.some((mod) => inZone(mod.when)) ||
    effects.triggers.some((trigger) => inZone(trigger.when))
  );
}

/** What grantConflicts reads of a node: its id (for its source) and its emitter grants. */
export interface GrantingNode {
  readonly id: string;
  readonly emitters: readonly EmitterGrant[];
}

/**
 * A build has one emitter per grant kind, source and key (grantKey): compileBuild keeps the
 * first grant. Grants of a source that share them must therefore agree field for field, or the
 * emitter a build gets would depend on which of its nodes comes first. An aura's grants of one
 * source combine field by field instead (combineAuras; lead ruling W1), so they may set
 * different fields, or one field to one value, and only a field set twice to different values is
 * refused, once a field. A gold ring is one a build, whatever its source: here two of one source
 * must agree, and compileBuild refuses two of any sources that differ (compileGoldRing). Each
 * issue starts with `subject`: M1's 'talents', or the v3 web's board.
 */
export function grantConflicts(nodes: readonly GrantingNode[], subject = 'talents'): string[] {
  const issues: string[] = [];
  const first = new Map<string, EmitterGrant>();
  // The value each aura field was first set to, by kind, source, key and field.
  const auraFields = new Map<string, string>();
  const reported = new Set<string>();
  for (const node of nodes) {
    const source = sourceOfNode(node.id);
    for (const grant of node.emitters) {
      const key = grantKey(grant);
      const id = `${grant.kind}|${source}|${key}`;
      if (grant.kind === 'aura') {
        for (const field of AURA_FIELDS) {
          if (grant[field] === undefined) continue;
          const at = `${id}|${field}`;
          const value = canonical(grant[field]);
          const set = auraFields.get(at);
          if (set === undefined) auraFields.set(at, value);
          else if (set !== value && !reported.has(at)) {
            reported.add(at);
            issues.push(
              `${subject}: emitter aura '${key}' of source '${source}' sets ${field} twice ` +
                'with different values; keep it on one node',
            );
          }
        }
        continue;
      }
      const kept = first.get(id);
      if (kept === undefined) first.set(id, grant);
      else if (canonical(kept) !== canonical(grant) && !reported.has(id)) {
        reported.add(id);
        issues.push(
          `${subject}: emitter ${grant.kind} '${key}' is granted twice by source '${source}' ` +
            'with different fields; keep it on one node',
        );
      }
    }
  }
  return issues;
}

/** JSON of a data value with every object's keys sorted, so equal values give equal text. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/** Parameter ranges of one emitter grant; the simulation relies on them (src/sim/emitters/). */
function grantIssues(grant: EmitterGrant): string[] {
  const issues: string[] = [];
  switch (grant.kind) {
    case 'thorns':
      if (grant.damagePct !== undefined && !(grant.damagePct > 0)) {
        issues.push(`damagePct must be > 0 (got ${grant.damagePct})`);
      }
      break;
    case 'segment': {
      // Data checked without the schema can name any endpoints.
      const endpoints: string = grant.endpoints;
      if (endpoints !== 'shocked' && endpoints !== 'drones' && endpoints !== 'summons') {
        issues.push(`endpoints must be 'shocked', 'drones' or 'summons' (got ${endpoints})`);
      }
      // Shocked endpoints come and go with their shock, so their pairs are made at every
      // judgement.
      const pair = grant.pairPeriodSec;
      if (pair !== undefined && !(Number.isFinite(pair) && pair >= 0)) {
        issues.push(`pairPeriodSec must be finite and >= 0 (got ${pair})`);
      } else if (pair !== undefined && pair > 0 && endpoints === 'shocked') {
        issues.push('pairPeriodSec needs drone or summon endpoints (got shocked)');
      }
      if (grant.links !== undefined && grant.links !== 1 && grant.links !== 2) {
        issues.push(`links must be 1 or 2 (got ${grant.links})`);
      }
      if (grant.range !== undefined && !(grant.range > 0)) {
        issues.push(`range must be > 0 (got ${grant.range})`);
      }
      break;
    }
    case 'strike': {
      if (!(grant.periodSec >= STRIKE_PERIOD_MIN)) {
        issues.push(`periodSec must be >= 1/60 (got ${grant.periodSec})`);
      }
      const jumps = grant.chainJumps;
      if (
        jumps !== undefined &&
        !(Number.isInteger(jumps) && jumps >= 0 && jumps <= STRIKE_CHAIN_JUMPS_MAX)
      ) {
        issues.push(
          `chainJumps must be an integer in [0, ${STRIKE_CHAIN_JUMPS_MAX}] (got ${jumps})`,
        );
      }
      const targets = grant.targets;
      if (
        targets !== undefined &&
        !(Number.isInteger(targets) && targets >= 1 && targets <= STRIKE_TARGETS_MAX)
      ) {
        issues.push(`targets must be an integer in [1, ${STRIKE_TARGETS_MAX}] (got ${targets})`);
      }
      issues.push(...deliveryIssues(grant.tags));
      if (grant.target.pick === 'player') {
        issues.push("target.pick 'player' has no enemy to strike; pick an enemy");
      }
      issues.push(...selectorIssues('periodic', false, grant.target));
      break;
    }
    case 'drone': {
      // Either count may be left out (0); together they place 1 to 24 summons. The sum is
      // checked once both counts are whole numbers.
      const { drones = 0, turrets = 0 } = grant;
      const whole = (count: number): boolean => Number.isInteger(count) && count >= 0;
      if (!whole(drones)) issues.push(`drones must be an integer >= 0 (got ${drones})`);
      if (!whole(turrets)) issues.push(`turrets must be an integer >= 0 (got ${turrets})`);
      const slots = drones + turrets;
      if (whole(drones) && whole(turrets) && !(slots >= 1 && slots <= SUMMON_SLOTS_MAX)) {
        issues.push(`drones + turrets must be in [1, ${SUMMON_SLOTS_MAX}] (got ${slots})`);
      }
      if (grant.damagePct !== undefined && !(grant.damagePct > 0)) {
        issues.push(`damagePct must be > 0 (got ${grant.damagePct})`);
      }
      if (grant.turretDamagePct !== undefined && !(grant.turretDamagePct > 0)) {
        issues.push(`turretDamagePct must be > 0 (got ${grant.turretDamagePct})`);
      }
      break;
    }
    case 'aura': {
      if (grant.damagePct !== undefined && !(grant.damagePct > 0)) {
        issues.push(`damagePct must be > 0 (got ${grant.damagePct})`);
      }
      const nth = grant.everyNth;
      if (nth !== undefined) {
        if (!(Number.isInteger(nth.n) && nth.n >= 2)) {
          issues.push(`everyNth.n must be an integer >= 2 (got ${nth.n})`);
        }
        if (!(nth.mult > 0)) issues.push(`everyNth.mult must be > 0 (got ${nth.mult})`);
      }
      const corona = grant.corona;
      if (corona !== undefined) {
        if (!(corona.periodSec >= CORONA_PERIOD_MIN)) {
          issues.push(`corona.periodSec must be >= ${CORONA_PERIOD_MIN} (got ${corona.periodSec})`);
        }
        if (!(corona.damagePct > 0)) {
          issues.push(`corona.damagePct must be > 0 (got ${corona.damagePct})`);
        }
      }
      break;
    }
    case 'orbit': {
      const { ring, count } = grant;
      if (ring !== undefined && ring !== 0 && ring !== 1) {
        issues.push(`ring must be 0 or 1 (got ${ring})`);
      }
      if (count !== undefined && !(Number.isInteger(count) && count >= 0)) {
        issues.push(`count must be an integer >= 0 (got ${count})`);
      }
      if (grant.damagePct !== undefined && !(grant.damagePct > 0)) {
        issues.push(`damagePct must be > 0 (got ${grant.damagePct})`);
      }
      if (grant.cooldownSec !== undefined && !(grant.cooldownSec >= ORB_COOLDOWN_MIN)) {
        issues.push(`cooldownSec must be >= 1/60 (got ${grant.cooldownSec})`);
      }
      if (grant.orbRadius !== undefined && !(grant.orbRadius > 0)) {
        issues.push(`orbRadius must be > 0 (got ${grant.orbRadius})`);
      }
      break;
    }
    case 'barrage': {
      const pct = grant.damagePct;
      if (pct !== undefined && !(Number.isFinite(pct) && pct > 0)) {
        issues.push(`damagePct must be finite and > 0 (got ${pct})`);
      }
      break;
    }
    case 'goldRing':
      issues.push(...goldRingIssues(grant));
      break;
  }
  return issues;
}

/** The shortest period of a strike: one tick of the simulation's 60 a second. */
const STRIKE_PERIOD_MIN = 1 / 60;

/** The most jumps a strike's chain makes. */
const STRIKE_CHAIN_JUMPS_MAX = 8;

/**
 * The most enemies one strike picks (StrikeGrant.targets, E16): 刺蝟's six spikes and room for
 * B5's 天罰 and 風暴之眼; the picks are a scan of the alive enemies, at most a few a second.
 */
const STRIKE_TARGETS_MAX = 8;

/**
 * The most summons one grant places: SUMMON_CAP (src/sim/caps.ts), the summons of a whole run,
 * so a grant past it could never be placed whole.
 */
const SUMMON_SLOTS_MAX = 24;

/** The shortest period of an aura's corona: one pulse, a quarter of a second. */
const CORONA_PERIOD_MIN = 0.25;

/** The shortest cooldown of an orb: one tick of the simulation's 60 a second. */
const ORB_COOLDOWN_MIN = 1 / 60;

/** Parameter ranges of one rule; the simulation relies on them (src/sim/rules/). */
function ruleIssues(rule: RuleSpec): string[] {
  const issues: string[] = [];
  const more = (name: string, value: number): void => {
    if (!(value > -1)) issues.push(`${name} must be > -1 (got ${value})`);
  };
  const chance = (name: string, value: number): void => {
    if (!(value >= 0 && value <= 1)) issues.push(`${name} must be in [0, 1] (got ${value})`);
  };
  switch (rule.id) {
    case 'steadyAim':
      if (!isPositiveInt(rule.everyNth)) {
        issues.push(`everyNth must be a positive integer (got ${rule.everyNth})`);
      }
      more('critMultiplierMore', rule.critMultiplierMore);
      break;
    case 'eternalFlame':
      more('durationMore', rule.durationMore);
      break;
    case 'overload':
      if (!(rule.chainCountMultiplier >= 0)) {
        issues.push(`chainCountMultiplier must be >= 0 (got ${rule.chainCountMultiplier})`);
      }
      chance('retentionPenalty', rule.retentionPenalty);
      if (rule.chainMore !== undefined) more('chainMore', rule.chainMore);
      break;
    case 'glassCannon':
      more('damageMore', rule.damageMore);
      break;
    case 'farThrow':
      if (!(Number.isInteger(rule.every) && rule.every >= 2)) {
        issues.push(`farThrowEvery must be an integer >= 2 (got ${rule.every})`);
      }
      break;
    case 'volcano':
      // A period of 0 would make the lob's interval 0 ticks, a firing loop without end.
      if (!(rule.periodSec > 0)) {
        issues.push(`volcano.periodSec must be > 0 (got ${rule.periodSec})`);
      }
      if (!(rule.radiusMult >= 1)) {
        issues.push(`volcano.radiusMult must be >= 1 (got ${rule.radiusMult})`);
      }
      if (!(rule.damageMult > 0)) {
        issues.push(`volcano.damageMult must be > 0 (got ${rule.damageMult})`);
      }
      break;
    case 'chainBlast':
      // Its explosions are explode effects: the explode ranges.
      if (!(rule.radius > 0)) issues.push(`chainBlast.radius must be > 0 (got ${rule.radius})`);
      if (!(rule.damagePct >= 0)) {
        issues.push(`chainBlast.damagePct must be >= 0 (got ${rule.damagePct})`);
      }
      if (!isPositiveInt(rule.perBomb)) {
        issues.push(`chainBlast.perBomb must be a positive integer (got ${rule.perBomb})`);
      }
      break;
    case 'icicle':
      if (!(Number.isInteger(rule.every) && rule.every >= 2)) {
        issues.push(`icicle.every must be an integer >= 2 (got ${rule.every})`);
      }
      if (!(rule.damagePct > 0)) {
        issues.push(`icicle.damagePct must be > 0 (got ${rule.damagePct})`);
      }
      break;
    case 'prism':
      // Its factor, 1 + perPierce × the enemies passed and at most 1 + maxBonus, never shrinks.
      if (!(rule.perPierce >= 0)) {
        issues.push(`prism.perPierce must be >= 0 (got ${rule.perPierce})`);
      }
      if (!(rule.maxBonus >= 0)) issues.push(`prism.maxBonus must be >= 0 (got ${rule.maxBonus})`);
      break;
    case 'sixCoils':
      // Its discharges cycle through the coils (EmitterRuntime.coil), and pick one or two roots.
      if (!isPositiveInt(rule.coils)) {
        issues.push(`sixCoils.coils must be a positive integer (got ${rule.coils})`);
      }
      if (rule.targets !== 1 && rule.targets !== 2) {
        issues.push(`sixCoils.targets must be 1 or 2 (got ${rule.targets})`);
      }
      if (!(rule.damageMult > 0)) {
        issues.push(`sixCoils.damageMult must be > 0 (got ${rule.damageMult})`);
      }
      break;
    case 'frostflame':
      chance('frostflame.frostPct', rule.frostPct);
      if (!(Number.isInteger(rule.burnCapBonus) && rule.burnCapBonus >= 0)) {
        issues.push(
          `frostflame.burnCapBonus must be a non-negative integer (got ${rule.burnCapBonus})`,
        );
      }
      chance('frostflame.zoneSlow', rule.zoneSlow);
      break;
    case 'absoluteZero':
      chance('absoluteZero.globalSlow', rule.globalSlow);
      if (!(rule.bossGapSec >= 0)) {
        issues.push(`absoluteZero.bossGapSec must be >= 0 (got ${rule.bossGapSec})`);
      }
      more('absoluteZero.attackSpeedMore', rule.attackSpeedMore);
      break;
    case 'gigantism':
      // A giant never shrinks: its factor keeps every radius it scales at its size or larger.
      if (!(rule.sizeMult >= 1)) {
        issues.push(`gigantism.sizeMult must be >= 1 (got ${rule.sizeMult})`);
      }
      break;
    case 'blastSpirit':
      if (!isPositiveInt(rule.every)) {
        issues.push(`blastSpirit.every must be a positive integer (got ${rule.every})`);
      }
      if (!(rule.lifeSec > 0)) {
        issues.push(`blastSpirit.lifeSec must be > 0 (got ${rule.lifeSec})`);
      }
      if (!(rule.damagePct >= 0)) {
        issues.push(`blastSpirit.damagePct must be >= 0 (got ${rule.damagePct})`);
      }
      if (!isPositiveInt(rule.burnStacks)) {
        issues.push(`blastSpirit.burnStacks must be a positive integer (got ${rule.burnStacks})`);
      }
      if (!(rule.burnDamagePct > 0)) {
        issues.push(`blastSpirit.burnDamagePct must be > 0 (got ${rule.burnDamagePct})`);
      }
      // A spirit is a summon: one instance's live ones fit in the run's cap.
      if (!(isPositiveInt(rule.maxLive) && rule.maxLive <= SUMMON_SLOTS_MAX)) {
        issues.push(
          `blastSpirit.maxLive must be an integer in [1, ${SUMMON_SLOTS_MAX}] (got ${rule.maxLive})`,
        );
      }
      break;
    case 'poisonSlow':
      // Its term, min(max, slowPer × floor(stacks / stacksPer)), is a slow in (0, 1].
      if (!isPositiveInt(rule.stacksPer)) {
        issues.push(`poisonSlow.stacksPer must be a positive integer (got ${rule.stacksPer})`);
      }
      if (!(rule.slowPer > 0 && rule.slowPer <= 1)) {
        issues.push(`poisonSlow.slowPer must be in (0, 1] (got ${rule.slowPer})`);
      }
      if (!(rule.max > 0 && rule.max <= 1)) {
        issues.push(`poisonSlow.max must be in (0, 1] (got ${rule.max})`);
      }
      break;
    case 'lockBeacon':
    case 'focusFire':
    case 'shatterChain':
    case 'bulletHell':
    case 'frozenNoSplit':
      break;
    case 'endlessCombo':
    case 'compoundInterest':
      break;
    case 'chainFork':
      if (!(isPositiveInt(rule.branches) && rule.branches >= 2 && rule.branches <= 4)) {
        issues.push(`chainFork.branches must be an integer in [2, 4] (got ${rule.branches})`);
      }
      break;
    case 'chainRebound':
      if (!isPositiveInt(rule.bounces)) {
        issues.push(`chainRebound.bounces must be a positive integer (got ${rule.bounces})`);
      }
      break;
    case 'capacitor':
      if (!isPositiveInt(rule.fromJump)) {
        issues.push(`capacitor.fromJump must be a positive integer (got ${rule.fromJump})`);
      }
      if (!(Number.isFinite(rule.factor) && rule.factor > 0 && rule.factor <= 2)) {
        issues.push(`capacitor.factor must be in (0, 2] (got ${rule.factor})`);
      }
      break;
    case 'comboInertia':
      if (!(rule.idleKeep > 0 && rule.idleKeep < 1)) {
        issues.push(`comboInertia.idleKeep must be in (0, 1) (got ${rule.idleKeep})`);
      }
      break;
    case 'afterimage':
      if (!(rule.delaySec > 0 && Number.isFinite(rule.delaySec))) {
        issues.push(`afterimage.delaySec must be finite and > 0 (got ${rule.delaySec})`);
      }
      if (!(rule.damagePct > 0 && Number.isFinite(rule.damagePct))) {
        issues.push(`afterimage.damagePct must be finite and > 0 (got ${rule.damagePct})`);
      }
      break;
    case 'fuse':
      if (!isPositiveInt(rule.burnStacks)) {
        issues.push(`fuse.burnStacks must be a positive integer (got ${rule.burnStacks})`);
      }
      if (!(rule.fraction > 0 && rule.fraction <= 1)) {
        issues.push(`fuse.fraction must be in (0, 1] (got ${rule.fraction})`);
      }
      break;
    case 'iceChain':
      if (!(rule.frostPct > 0 && rule.frostPct <= 1)) {
        issues.push(`iceChain.frostPct must be in (0, 1] (got ${rule.frostPct})`);
      }
      if (!(rule.frozenMore >= 0 && Number.isFinite(rule.frozenMore))) {
        issues.push(`iceChain.frozenMore must be finite and >= 0 (got ${rule.frozenMore})`);
      }
      break;
    case 'voltBee':
      for (const field of ['every', 'maxLive', 'jumps'] as const) {
        if (!(Number.isInteger(rule[field]) && rule[field] >= (field === 'jumps' ? 0 : 1))) {
          issues.push(`voltBee.${field} must be a whole number (got ${rule[field]})`);
        }
      }
      for (const field of ['lifeSec', 'everySec', 'damagePct'] as const) {
        if (!(rule[field] > 0 && Number.isFinite(rule[field]))) {
          issues.push(`voltBee.${field} must be finite and > 0 (got ${rule[field]})`);
        }
      }
      break;
    case 'thunderZone':
      if (!(rule.everySec > 0 && Number.isFinite(rule.everySec))) {
        issues.push(`thunderZone.everySec must be finite and > 0 (got ${rule.everySec})`);
      }
      if (!(rule.damagePct > 0 && Number.isFinite(rule.damagePct))) {
        issues.push(`thunderZone.damagePct must be finite and > 0 (got ${rule.damagePct})`);
      }
      break;
    case 'permafrostGrowth':
      if (!(rule.growth > 0 && Number.isFinite(rule.growth))) {
        issues.push(`permafrostGrowth.growth must be finite and > 0 (got ${rule.growth})`);
      }
      if (!(rule.maxGrowth >= rule.growth && Number.isFinite(rule.maxGrowth))) {
        issues.push(
          `permafrostGrowth.maxGrowth must be finite and >= growth (got ${rule.maxGrowth})`,
        );
      }
      break;
    case 'frostBite':
      if (!(rule.gain > 0 && Number.isFinite(rule.gain))) {
        issues.push(`frostBite.gain must be finite and > 0 (got ${rule.gain})`);
      }
      break;
    case 'eternalNight':
    case 'judgment':
      for (const [field, value] of Object.entries(rule)) {
        if (field === 'id') continue;
        if (!(typeof value === 'number' && value > 0 && Number.isFinite(value))) {
          issues.push(`${rule.id}.${field} must be finite and > 0 (got ${String(value)})`);
        }
      }
      break;
    case 'vortex':
      if (!(Number.isInteger(rule.branches) && rule.branches >= 2 && rule.branches <= 4)) {
        issues.push(`vortex.branches must be a whole number from 2 to 4 (got ${rule.branches})`);
      }
      break;
    case 'stormEye':
      if (!(Number.isInteger(rule.every) && rule.every >= 1)) {
        issues.push(`stormEye.every must be a whole number >= 1 (got ${rule.every})`);
      }
      if (!(rule.damagePct > 0 && Number.isFinite(rule.damagePct))) {
        issues.push(`stormEye.damagePct must be finite and > 0 (got ${rule.damagePct})`);
      }
      break;
    case 'lightningRods':
      if (!(rule.chance >= 0 && rule.chance <= 1)) {
        issues.push(`lightningRods.chance must be in [0, 1] (got ${rule.chance})`);
      }
      if (!(Number.isInteger(rule.jumps) && rule.jumps >= 0 && rule.jumps <= 31)) {
        issues.push(`lightningRods.jumps must be a whole number from 0 to 31 (got ${rule.jumps})`);
      }
      if (!(rule.damagePct >= 0 && Number.isFinite(rule.damagePct))) {
        issues.push(`lightningRods.damagePct must be finite and >= 0 (got ${rule.damagePct})`);
      }
      break;
    case 'cannon':
      // The engine refuses a turret rate factor that is not finite and above 0, and a negative splash.
      if (!(Number.isFinite(rule.rateMult) && rule.rateMult > 0)) {
        issues.push(`cannon.rateMult must be finite and > 0 (got ${rule.rateMult})`);
      }
      if (!(rule.splash >= 0)) {
        issues.push(`cannon.splash must be >= 0 (got ${rule.splash})`);
      }
      break;
    case 'teslaTower':
      if (!(Number.isInteger(rule.chains) && rule.chains >= 0)) {
        issues.push(`teslaTower.chains must be a non-negative integer (got ${rule.chains})`);
      }
      break;
    case 'bugSea':
      if (!(Number.isInteger(rule.countMult) && rule.countMult >= 1)) {
        issues.push(`bugSea.countMult must be an integer >= 1 (got ${rule.countMult})`);
      }
      break;
    case 'hiveSplit':
      if (!isPositiveInt(rule.every)) {
        issues.push(`hiveSplit.every must be a positive integer (got ${rule.every})`);
      }
      issues.push(...timedDroneIssues('hiveSplit', rule.lifeSec, rule.damagePct, rule.maxLive));
      break;
    case 'swarmTune':
      if (!(Number.isInteger(rule.turrets) && rule.turrets >= 0)) {
        issues.push(`swarmTune.turrets must be a non-negative integer (got ${rule.turrets})`);
      }
      if (!(rule.dockSecMult >= 0 && Number.isFinite(rule.dockSecMult))) {
        issues.push(`swarmTune.dockSecMult must be finite and >= 0 (got ${rule.dockSecMult})`);
      }
      break;
    case 'colossus':
      if (!(rule.damagePerMissing >= 0 && Number.isFinite(rule.damagePerMissing))) {
        issues.push(
          `colossus.damagePerMissing must be finite and >= 0 (got ${rule.damagePerMissing})`,
        );
      }
      break;
    case 'hiveExpand':
      if (!(Number.isInteger(rule.drones) && rule.drones >= 1)) {
        issues.push(`hiveExpand.drones must be a positive integer (got ${rule.drones})`);
      }
      break;
    case 'hiveBuild':
      if (!(Number.isInteger(rule.turrets) && rule.turrets >= 1)) {
        issues.push(`hiveBuild.turrets must be a positive integer (got ${rule.turrets})`);
      }
      break;
    case 'queenRole':
      for (const [field, value] of [
        ['damageMult', rule.damageMult],
        ['sizeMult', rule.sizeMult],
      ] as const) {
        if (!(value > 0)) issues.push(`queenRole.${field} must be above 0 (got ${value})`);
      }
      if (!(rule.followBonus >= 0)) {
        issues.push(`queenRole.followBonus must be >= 0 (got ${rule.followBonus})`);
      }
      break;
    case 'hammerRole':
      for (const [field, value] of [
        ['damageMult', rule.damageMult],
        ['speedMult', rule.speedMult],
      ] as const) {
        if (!(value > 0)) issues.push(`hammerRole.${field} must be above 0 (got ${value})`);
      }
      break;
    case 'outpost':
      if (!(rule.turretRadius > 0)) {
        issues.push(`outpost.turretRadius must be above 0 (got ${rule.turretRadius})`);
      }
      break;
    case 'selfDestruct':
      for (const [field, value] of [
        ['radius', rule.radius],
        ['damagePct', rule.damagePct],
      ] as const) {
        if (!(value > 0)) issues.push(`selfDestruct.${field} must be above 0 (got ${value})`);
      }
      break;
    case 'interceptors':
      if (!(Number.isInteger(rule.count) && rule.count >= 1)) {
        issues.push(`interceptors.count must be a positive integer (got ${rule.count})`);
      }
      if (!(rule.radius > 0)) {
        issues.push(`interceptors.radius must be above 0 (got ${rule.radius})`);
      }
      break;
    case 'swarmSurge':
      for (const [field, value] of [
        ['periodSec', rule.periodSec],
        ['damageMult', rule.damageMult],
      ] as const) {
        if (!(value > 0)) issues.push(`swarmSurge.${field} must be above 0 (got ${value})`);
      }
      break;
    case 'royalJelly':
      if (!(rule.lifeMult >= 1 && Number.isFinite(rule.lifeMult))) {
        issues.push(`royalJelly.lifeMult must be finite and >= 1 (got ${rule.lifeMult})`);
      }
      break;
    case 'breed':
      if (!(rule.chance > 0 && rule.chance <= 1)) {
        issues.push(`breed.chance must be in (0, 1] (got ${rule.chance})`);
      }
      issues.push(...timedDroneIssues('breed', rule.lifeSec, rule.damagePct, rule.maxLive));
      break;
    case 'motherFactory':
      if (!(rule.periodSec > 0 && Number.isFinite(rule.periodSec))) {
        issues.push(`motherFactory.periodSec must be finite and > 0 (got ${rule.periodSec})`);
      }
      issues.push(...timedDroneIssues('motherFactory', rule.lifeSec, rule.damagePct, 1));
      break;
    case 'pyreChain':
      if (!isPositiveInt(rule.depth)) {
        issues.push(`pyreChain.depth must be a positive integer (got ${rule.depth})`);
      }
      break;
    case 'zoneTune':
      for (const field of ['durationMult', 'damageMult', 'radiusMult'] as const) {
        if (!(rule[field] > 0 && Number.isFinite(rule[field]))) {
          issues.push(`zoneTune.${field} must be finite and > 0 (got ${rule[field]})`);
        }
      }
      break;
    case 'flameBee':
      if (!isPositiveInt(rule.burnStacks)) {
        issues.push(`flameBee.burnStacks must be a positive integer (got ${rule.burnStacks})`);
      }
      if (!(rule.blastRadius > 0)) {
        issues.push(`flameBee.blastRadius must be > 0 (got ${rule.blastRadius})`);
      }
      if (!(rule.blastDamagePct >= 0)) {
        issues.push(`flameBee.blastDamagePct must be >= 0 (got ${rule.blastDamagePct})`);
      }
      break;
    case 'frostBee':
      if (!(rule.frostPct > 0 && rule.frostPct <= 1)) {
        issues.push(`frostBee.frostPct must be in (0, 1] (got ${rule.frostPct})`);
      }
      break;
    case 'thermalShock':
      if (!isPositiveInt(rule.burnStacks)) {
        issues.push(`thermalShock.burnStacks must be a positive integer (got ${rule.burnStacks})`);
      }
      if (!(rule.hitPct > 0 && Number.isFinite(rule.hitPct))) {
        issues.push(`thermalShock.hitPct must be finite and > 0 (got ${rule.hitPct})`);
      }
      break;
    case 'superconduct':
      if (!(isPositiveInt(rule.arcs) && rule.arcs <= 32)) {
        issues.push(`superconduct.arcs must be an integer in [1, 32] (got ${rule.arcs})`);
      }
      if (!(rule.arcDamagePct >= 0 && Number.isFinite(rule.arcDamagePct))) {
        issues.push(`superconduct.arcDamagePct must be finite and >= 0 (got ${rule.arcDamagePct})`);
      }
      if (!(rule.frostPct > 0 && rule.frostPct <= 1)) {
        issues.push(`superconduct.frostPct must be in (0, 1] (got ${rule.frostPct})`);
      }
      if (!(rule.shockFrostMore >= 0 && Number.isFinite(rule.shockFrostMore))) {
        issues.push(
          `superconduct.shockFrostMore must be finite and >= 0 (got ${rule.shockFrostMore})`,
        );
      }
      break;
    case 'frostSentry':
      if (!(rule.chance > 0 && rule.chance <= 1)) {
        issues.push(`frostSentry.chance must be in (0, 1] (got ${rule.chance})`);
      }
      // E8's seated row: a clock of at least one tick, a finite range, a fan of 1-8.
      if (!(Number.isFinite(rule.everySec) && Math.round(rule.everySec * TICKS_PER_SEC) >= 1)) {
        issues.push(
          `frostSentry.everySec must be finite and at least a tick (got ${rule.everySec})`,
        );
      }
      if (!(rule.range > 0 && Number.isFinite(rule.range))) {
        issues.push(`frostSentry.range must be finite and > 0 (got ${rule.range})`);
      }
      if (!(isPositiveInt(rule.count) && rule.count <= 8)) {
        issues.push(`frostSentry.count must be an integer in [1, 8] (got ${rule.count})`);
      }
      if (!(rule.spreadDeg >= 0 && rule.spreadDeg <= 180)) {
        issues.push(`frostSentry.spreadDeg must be in [0, 180] (got ${rule.spreadDeg})`);
      }
      issues.push(...timedDroneIssues('frostSentry', rule.lifeSec, rule.damagePct, rule.maxLive));
      break;
    case 'plasma':
      if (!isPositiveInt(rule.arcsPerBlast)) {
        issues.push(`plasma.arcsPerBlast must be a positive integer (got ${rule.arcsPerBlast})`);
      }
      if (!(rule.arcDamagePct > 0 && Number.isFinite(rule.arcDamagePct))) {
        issues.push(`plasma.arcDamagePct must be finite and > 0 (got ${rule.arcDamagePct})`);
      }
      if (!(rule.shockBurnMore >= 0 && Number.isFinite(rule.shockBurnMore))) {
        issues.push(`plasma.shockBurnMore must be finite and >= 0 (got ${rule.shockBurnMore})`);
      }
      break;
    case 'hemorrhage':
      if (!(isPositiveInt(rule.maxStacks) && rule.maxStacks <= 8)) {
        issues.push(`hemorrhage.maxStacks must be an integer in [1, 8] (got ${rule.maxStacks})`);
      }
      break;
    case 'bulletRain':
      if (!(rule.periodSec > 0 && Number.isFinite(rule.periodSec))) {
        issues.push(`bulletRain.periodSec must be finite and > 0 (got ${rule.periodSec})`);
      }
      if (!(rule.durationSec > 0 && rule.durationSec <= rule.periodSec)) {
        issues.push(`bulletRain.durationSec must be in (0, periodSec] (got ${rule.durationSec})`);
      }
      // E10b's rain param: a whole factor in [2, 4], and a window of a tick or more inside its period.
      if (!(isPositiveInt(rule.countMult) && rule.countMult >= 2 && rule.countMult <= 4)) {
        issues.push(`bulletRain.countMult must be an integer in [2, 4] (got ${rule.countMult})`);
      }
      if (!(
        Math.round(rule.durationSec * TICKS_PER_SEC) >= 1 &&
        Math.round(rule.durationSec * TICKS_PER_SEC) < Math.round(rule.periodSec * TICKS_PER_SEC)
      )) {
        issues.push(
          `bulletRain.durationSec must be at least a tick and under periodSec (got ${rule.durationSec})`,
        );
      }
      break;
    case 'barrageFan':
      if (!(rule.spreadDeg > 0 && rule.spreadDeg < 360)) {
        issues.push(`barrageFan.spreadDeg must be in (0, 360) (got ${rule.spreadDeg})`);
      }
      break;
    case 'barrageRing':
      if (!(Number.isInteger(rule.every) && rule.every >= 1 && rule.every <= 60)) {
        issues.push(`barrageRing.every must be an integer in [1, 60] (got ${rule.every})`);
      }
      if (!(Number.isInteger(rule.directions) && rule.directions >= 1 && rule.directions <= 64)) {
        issues.push(
          `barrageRing.directions must be an integer in [1, 64] (got ${rule.directions})`,
        );
      }
      break;
    case 'clusterShot':
      if (!(Number.isInteger(rule.count) && rule.count >= 1 && rule.count <= 8)) {
        issues.push(`clusterShot.count must be an integer in [1, 8] (got ${rule.count})`);
      }
      if (!(rule.chance >= 0 && rule.chance <= 1)) {
        issues.push(`clusterShot.chance must be in [0, 1] (got ${rule.chance})`);
      }
      break;
    case 'barrageFocus':
      if (!(rule.bonus >= 0 && rule.bonus <= 4)) {
        issues.push(`barrageFocus.bonus must be in [0, 4] (got ${rule.bonus})`);
      }
      break;
    case 'stormWeb':
      if (!(rule.damagePct > 0 && Number.isFinite(rule.damagePct))) {
        issues.push(`stormWeb.damagePct must be finite and > 0 (got ${rule.damagePct})`);
      }
      for (const field of ['periodSec', 'pairPeriodSec'] as const) {
        if (!(rule[field] > 0 && Number.isFinite(rule[field]))) {
          issues.push(`stormWeb.${field} must be finite and > 0 (got ${rule[field]})`);
        }
      }
      break;
  }
  return issues;
}

/** A timed drone's life, hit and live cap, as spawnDrone's (src/data/triggers.ts). */
function timedDroneIssues(
  id: string,
  lifeSec: number,
  damagePct: number,
  maxLive: number,
): string[] {
  const issues: string[] = [];
  if (!(lifeSec > 0 && Number.isFinite(lifeSec))) {
    issues.push(`${id}.lifeSec must be finite and > 0 (got ${lifeSec})`);
  }
  if (!(damagePct >= 0 && Number.isFinite(damagePct))) {
    issues.push(`${id}.damagePct must be finite and >= 0 (got ${damagePct})`);
  }
  // A timed drone is a summon: one instance's live ones fit in the run's cap.
  if (!(isPositiveInt(maxLive) && maxLive <= SUMMON_SLOTS_MAX)) {
    issues.push(`${id}.maxLive must be an integer in [1, ${SUMMON_SLOTS_MAX}] (got ${maxLive})`);
  }
  return issues;
}

/**
 * Ranges of a modifier's conditions and scaling (src/data/triggers.ts); the simulation relies on
 * them. An enemyRegen modifier carries no tags, notTags or scope: the simulation reads it on the
 * untagged center row (src/sim/systems/enemyAi.ts), which none of them would select as written.
 * A condition is refused unless CONDITION_CONTEXTS allows it on a modifier: the schema's
 * Modifier.when takes target conditions alone, but data checked without the schema can carry a
 * trigger's chance, cooldownSec, hitIs, victimHas, killedBy, ailment or comboAtLeast.
 */
function modifierIssues(mod: Modifier): string[] {
  const issues: string[] = [];
  if (
    mod.stat === 'enemyRegen' &&
    ((mod.tags ?? []).length > 0 || (mod.notTags ?? []).length > 0 || mod.scope !== undefined)
  ) {
    issues.push(
      'enemyRegen takes no tags, notTags or scope: it is read on the untagged center row',
    );
  }
  issues.push(...attackSpeedIssues(mod));
  (mod.when ?? []).forEach((condition, i) => {
    const key = conditionKey(condition);
    if (!CONDITION_CONTEXTS[key].includes('modifier')) {
      issues.push(`when[${i}] ${key} does not apply to modifiers`);
    }
    for (const problem of conditionIssues(condition)) issues.push(`when[${i}] ${problem}`);
  });
  const scaling = mod.scaling;
  if (scaling === undefined) return issues;
  if (scaling.every !== undefined && !(scaling.every > 0)) {
    issues.push(`scaling.every must be > 0 (got ${scaling.every})`);
  }
  // A positive exponent keeps pow's g(0) = 0, so the primary hit gets no contribution;
  // powFactor's checks, its exponent's among them, are D30's (powFactorIssues).
  if (scaling.curve !== 'powFactor' && scaling.exponent !== undefined && !(scaling.exponent > 0)) {
    issues.push(`scaling.exponent must be > 0 (got ${scaling.exponent})`);
  }
  issues.push(...powFactorIssues(mod));
  return issues;
}

/** Value ranges of one condition. */
function conditionIssues(condition: Condition): string[] {
  const issues: string[] = [];
  if ('chance' in condition && !(condition.chance > 0 && condition.chance <= 1)) {
    issues.push(`chance must be in (0, 1] (got ${condition.chance})`);
  }
  if ('cooldownSec' in condition && !(condition.cooldownSec > 0)) {
    issues.push(`cooldownSec must be > 0 (got ${condition.cooldownSec})`);
  }
  if (
    'targetHpBelow' in condition &&
    !(condition.targetHpBelow > 0 && condition.targetHpBelow <= 1)
  ) {
    issues.push(`targetHpBelow must be in (0, 1] (got ${condition.targetHpBelow})`);
  }
  if (
    'targetFrostAtLeast' in condition &&
    !(condition.targetFrostAtLeast > 0 && condition.targetFrostAtLeast <= 1)
  ) {
    issues.push(`targetFrostAtLeast must be in (0, 1] (got ${condition.targetFrostAtLeast})`);
  }
  if ('stacksAtLeast' in condition) {
    const { ailment, stacks } = condition.stacksAtLeast;
    // 'max' reads the ailment's stack cap: burn's (records, or 5 in eternalFlame's rings) and
    // shock's. Poison has none, and bleed keeps one bleed.
    if (stacks === 'max') {
      if (ailment !== 'burn' && ailment !== 'shock') {
        issues.push(
          `stacksAtLeast 'max' needs a stack cap, which ${ailment} has not; give a number`,
        );
      }
    } else if (!isPositiveInt(stacks)) {
      issues.push(`stacksAtLeast.stacks must be a positive integer (got ${stacks})`);
    }
  }
  // A whole number of stacks, at least 1, or 'full' (滿層): the compile reads no other (E14).
  if ('comboAtLeast' in condition) {
    const stacks: unknown = condition.comboAtLeast;
    if (stacks !== 'full' && !(typeof stacks === 'number' && isPositiveInt(stacks))) {
      const got = typeof stacks === 'string' ? `'${stacks}'` : String(stacks);
      issues.push(`comboAtLeast must be a whole number >= 1 or 'full' (got ${got})`);
    }
  }
  // Always true, and alone in its object (E15): data checked without the schema could carry
  // false, which the compile refuses, or another condition's key beside it, which the compile
  // would read in its place or drop.
  if ('inAura' in condition) {
    const value: unknown = condition.inAura;
    if (value !== true) issues.push(`inAura must be true (got ${String(value)})`);
    const keys = Object.keys(condition);
    if (keys.length !== 1) issues.push(`inAura takes no other key (got ${keys.join(', ')})`);
  }
  // Sources are numbered as a run first meets them, so a class has no fixed set to expand to;
  // 'center' is both a class and its one id.
  if ('inZone' in condition && isZoneClass(condition.inZone)) {
    issues.push(
      'inZone takes one source id (center, outer.<id>, fusion.<char>.<outer>), ' +
        `not '${condition.inZone}'`,
    );
  }
  return issues;
}

/** A source class that is not also a single source id: every class but 'center'. */
const isZoneClass = (selector: string): boolean =>
  selector !== 'center' && (SOURCE_CLASSES as readonly string[]).includes(selector);

/** An order (TARGET_ORDERS) ranks what a radius finds, so it needs one. */
const orderIssue = (order: string): string =>
  `order '${order}' sorts the enemies a radius finds; add a radius or drop order`;

const KILL_EVENTS: readonly TriggerEventId[] = ['kill', 'diedWithAilment'];
/** Events whose enemy is dead when their triggers run. */
const DEAD_EVENTS: readonly TriggerEventId[] = [...KILL_EVENTS, 'shatter'];

/**
 * Selector picks that look at every enemy (or, densest, at every grid cell), and the events that
 * come once per hit, application or damage-over-time step, too often to pay for such a scan.
 */
const SCANNING_PICKS: ReadonlySet<TargetPick> = new Set<TargetPick>([
  'farthest',
  'highestHp',
  'densest',
  'outermost',
  'mostStacks',
]);
const FREQUENT_EVENTS: readonly TriggerEventId[] = ['hit', 'crit', 'ailmentApplied', 'ailmentTick'];

/** A kill trigger made only of transfers, which runs at the kill (CompiledTrigger.inline). */
const runsAtKill = (trigger: TriggerSpec): boolean =>
  KILL_EVENTS.includes(trigger.on) &&
  trigger.do.length > 0 &&
  trigger.do.every((effect) => TRANSFER_EFFECTS.has(effect.kind));

/** Events whose `every` is required or allowed, and what it must be. */
function everyIssues(trigger: TriggerSpec): string[] {
  const { on, every } = trigger;
  if (on === 'nthAttack') {
    return every === undefined || isPositiveInt(every)
      ? []
      : [`every must be a positive integer on nthAttack (got ${every})`];
  }
  if (on === 'periodic') {
    return every !== undefined && every > 0
      ? []
      : [`every must be > 0 seconds on periodic (got ${every})`];
  }
  if (on === 'ailmentTick') {
    // Damage over time steps every 0.25 s; the interval counts whole steps.
    return every === undefined || (every > 0 && Number.isInteger(every * 4))
      ? []
      : [`every must be a positive multiple of 0.25 seconds on ailmentTick (got ${every})`];
  }
  return every === undefined
    ? []
    : [`every is only allowed on nthAttack, periodic and ailmentTick (on ${on})`];
}

/**
 * ailmentApplied and ailmentTick triggers name exactly one ailment, a damage-over-time one on
 * ailmentTick, so that none fires for every ailment applied or every enemy stepped.
 */
function ailmentIssues(trigger: TriggerSpec): string[] {
  const on = trigger.on;
  if (on !== 'ailmentApplied' && on !== 'ailmentTick') return [];
  const named = (trigger.when ?? []).flatMap((condition) =>
    'ailment' in condition ? [condition.ailment] : [],
  );
  if (named.length !== 1) return [`needs exactly one ailment condition on '${on}' events`];
  const ailment = named[0] as (typeof named)[number];
  return on === 'ailmentTick' && !DOT_AILMENTS.includes(ailment)
    ? [`ailment '${ailment}' deals no damage over time, so it never ticks`]
    : [];
}

/**
 * Event, conditions and effects of one trigger: the simulation raises the event, each condition
 * fits it (CONDITION_CONTEXTS), and each effect can run there. `zonesRead`: its node carries an
 * inZone condition (readsZones).
 */
function triggerIssues(trigger: TriggerSpec, zonesRead: boolean): string[] {
  const issues: string[] = [];
  const on = trigger.on;
  if (!WIRED_EVENTS.has(on)) issues.push(`event '${on}' is not raised by the simulation yet`);
  issues.push(...everyIssues(trigger), ...ailmentIssues(trigger));
  const counts = new Map<string, number>();
  (trigger.when ?? []).forEach((condition, i) => {
    const key = conditionKey(condition);
    counts.set(key, (counts.get(key) ?? 0) + 1);
    if (!CONDITION_CONTEXTS[key].includes(on)) {
      issues.push(`when[${i}] ${key} does not apply to '${on}' events`);
    }
    // A chainJump trigger's chance is fixed: compileTrigger sets it (src/sim/effects/types.ts).
    if (key === 'chance' && on === 'chainJump') {
      issues.push(
        `when[${i}] chainJump triggers fire at 30% × the fusion coefficient; drop the chance condition`,
      );
    }
    for (const problem of conditionIssues(condition)) issues.push(`when[${i}] ${problem}`);
  });
  for (const key of ['chance', 'cooldownSec']) {
    if ((counts.get(key) ?? 0) > 1) issues.push(`at most one ${key} condition`);
  }
  const target = trigger.target;
  if (target !== undefined) issues.push(...selectorIssues(on, runsAtKill(trigger), target));

  if (trigger.do.length === 0) issues.push('needs at least one effect');
  const killShards = trigger.killShards;
  if (killShards !== undefined && !(killShards > 0 && killShards <= 1)) {
    issues.push(`killShards must be in (0, 1] (got ${killShards})`);
  }
  const kill = KILL_EVENTS.includes(on);
  const transfers = trigger.do.filter((effect) => TRANSFER_EFFECTS.has(effect.kind)).length;
  // A kill trigger runs at the kill only when all of its effects are transfers.
  if (kill && transfers > 0 && transfers < trigger.do.length) {
    issues.push('mixes transfer and other effects on a kill event; split it into two triggers');
  }
  // So too an interest trigger at the clear (E17, runsAtClear): its effects are interest alone.
  const interests = trigger.do.filter((effect) => effect.kind === 'interest').length;
  if (interests > 0 && interests < trigger.do.length) {
    issues.push('mixes interest and other effects; an interest trigger holds interest alone');
  }
  issues.push(...detonateIssues(trigger));
  const atKill = runsAtKill(trigger);
  trigger.do.forEach((effect, i) => {
    for (const problem of effectIssues(effect, on, target, atKill, zonesRead)) {
      issues.push(`do[${i}] ${problem}`);
    }
  });
  return issues;
}

/**
 * A kill trigger's detonates deal what the victim had left at its death, which its pending kill
 * carries as its value (src/sim/effects/dispatch.ts): of one ailment, which the victim must have
 * held (victimHas), and never beside gainShards, whose value is the victim's drop.
 */
function detonateIssues(trigger: TriggerSpec): string[] {
  if (!DEAD_EVENTS.includes(trigger.on)) return [];
  const ailments = [
    ...new Set(
      trigger.do.flatMap((effect) => (effect.kind === 'detonate' ? [effect.ailment] : [])),
    ),
  ];
  if (ailments.length === 0) return [];
  const issues: string[] = [];
  const held = (trigger.when ?? []).flatMap((condition) =>
    'victimHas' in condition ? [condition.victimHas] : [],
  );
  for (const ailment of ailments) {
    if (!held.includes(ailment))
      issues.push(`a kill trigger with detonate needs victimHas '${ailment}'`);
  }
  if (ailments.length > 1) {
    issues.push(`a kill trigger's detonates must name one ailment (got ${ailments.join(', ')})`);
  }
  if (trigger.do.some((effect) => effect.kind === 'gainShards')) {
    issues.push('gainShards and detonate cannot share a kill trigger');
  }
  return issues;
}

/**
 * Where a target selector can run, for a trigger on events `on` that runs at the kill when
 * `atKill` (runsAtKill), and what it needs: no waveStart (nothing has spawned to pick when it
 * fires) nor waveCleared (E17: it is raised after the tick's death step compacts the enemies,
 * past the grid's last query), no kill trigger that runs at the kill (its transfers act on the
 * victim), no pick that scans every enemy on events that come per hit, mostStacks with exactly
 * its ailment, a range above 0, a spread mark only as true and with a range, and the event's
 * enemy to exclude. A strike's target runs as a periodic trigger's.
 */
function selectorIssues(on: TriggerEventId, atKill: boolean, target: TargetSelector): string[] {
  if (on === 'waveStart' || on === 'waveCleared') {
    return [`target is not allowed on '${on}' events; use a periodic trigger with a selector`];
  }
  if (atKill) {
    return [
      'target is not allowed on a kill trigger that runs at the kill; it always acts on the victim',
    ];
  }
  const issues: string[] = [];
  const pick = target.pick;
  if (SCANNING_PICKS.has(pick) && FREQUENT_EVENTS.includes(on)) {
    issues.push(
      `target.pick '${pick}' scans every enemy on each '${on}' event; use 'nearest' here, ` +
        'or move the effect to a periodic trigger',
    );
  }
  if (pick === 'mostStacks' && target.ailment === undefined) {
    issues.push("target.pick 'mostStacks' needs target.ailment (burn, poison or shock)");
  }
  if (pick !== 'mostStacks' && target.ailment !== undefined) {
    issues.push("target.ailment only applies to pick 'mostStacks'");
  }
  if (target.range !== undefined && !(target.range > 0)) {
    issues.push(`target.range must be > 0 (got ${target.range})`);
  }
  if (target.spread !== undefined && target.spread !== true) {
    issues.push(`target.spread must be true or left out (got ${String(target.spread)})`);
  } else if (target.spread === true && target.range === undefined) {
    issues.push(
      'target.spread needs target.range: it marks the range as a spread distance (spreadRadius)',
    );
  }
  if (target.excludeEventTarget === true && ENEMYLESS_EVENTS.has(on)) {
    issues.push(`target.excludeEventTarget needs the event's enemy, which '${on}' events have not`);
  }
  return issues;
}

/**
 * Ranges of one conversion: a share of the hit above 0, and tags a hit can carry, so no kind
 * besides hit (only hits convert; src/sim/combat/convert.ts).
 */
function conversionIssues(conversion: ConversionSpec): string[] {
  const issues: string[] = [];
  if (!(conversion.fraction > 0)) issues.push(`fraction must be > 0 (got ${conversion.fraction})`);
  const tags = conversion.tags;
  if (tags === undefined) return issues;
  if (tags.length === 0 || new Set(tags).size !== tags.length) {
    issues.push('tags must be unique and not empty; omit the field instead');
  }
  for (const tag of tags) {
    if ((TAG[tag] & DOT_MASK) !== 0) {
      issues.push(`tag '${tag}' is a damage-over-time kind, and only hits convert`);
    }
  }
  return issues;
}

/**
 * The delivery tags of an effect's or a strike's hits (`tags`, more tags its hits carry): unique,
 * not empty when given, and each an owner or a geometry tag (DELIVERY_MASK), so never a kind, an
 * element or crit. One rule for both.
 */
function deliveryIssues(tags: readonly string[] | undefined): string[] {
  if (tags === undefined) return [];
  const issues: string[] = [];
  if (tags.length === 0 || new Set(tags).size !== tags.length) {
    issues.push('tags must be unique and not empty; omit the field instead');
  }
  for (const tag of tags) {
    if ((TAG[tag as keyof typeof TAG] & DELIVERY_MASK) === 0) {
      issues.push(`tag '${tag}' is not an owner or geometry tag`);
    }
  }
  return issues;
}

/**
 * Parameter ranges of one effect, and whether it can run on events `on` for a trigger with the
 * target selector `target`, if any, which runs at the kill when `atKill` (runsAtKill), on a node
 * that carries an inZone condition when `zonesRead` (readsZones).
 */
function effectIssues(
  effect: EffectSpec,
  on: TriggerEventId,
  target: TargetSelector | undefined,
  atKill: boolean,
  zonesRead: boolean,
): string[] {
  const issues: string[] = [];
  const positive = (name: string, value: number | undefined): void => {
    if (value !== undefined && !(value > 0)) issues.push(`${name} must be > 0 (got ${value})`);
  };
  const nonNegative = (name: string, value: number | undefined): void => {
    if (value !== undefined && !(value >= 0)) issues.push(`${name} must be >= 0 (got ${value})`);
  };
  const count = (name: string, value: number | undefined): void => {
    if (value !== undefined && !isPositiveInt(value)) {
      issues.push(`${name} must be a positive integer (got ${value})`);
    }
  };
  const delivery = (tags: readonly string[] | undefined): void => {
    issues.push(...deliveryIssues(tags));
  };
  // The event's enemy: none on targetless events and droneExpire (ENEMYLESS_EVENTS), gone once
  // a kill or shatter trigger's effects run (a kill's transfers run at the kill, before it is
  // gone; a shatter's never do), and gone by the time a contact trigger's effects run, since a
  // touching enemy leaks or dies at its touch. A selector's enemy takes its place, alive when it
  // is picked; a 'player' pick gives none. A detonate needs the enemy whose ailment it deals,
  // with or without a radius, but on the events whose enemy is dead, where the victim's damage
  // left stands in (its radius is checked below).
  const detonate = effect.kind === 'detonate';
  const dead = DEAD_EVENTS.includes(on);
  const needsTarget =
    ((effect.kind === 'applyAilment' || effect.kind === 'addFrost') &&
      effect.radius === undefined) ||
    effect.kind === 'spreadAilment' ||
    (detonate && !dead);
  if (needsTarget && target !== undefined) {
    if (target.pick === 'player') {
      issues.push(`${effect.kind} needs an enemy, which target.pick 'player' does not give`);
    }
  } else if (needsTarget && detonate && ENEMYLESS_EVENTS.has(on)) {
    issues.push(`detonate needs a target on '${on}' events; add target {pick}`);
  } else if (needsTarget && ENEMYLESS_EVENTS.has(on)) {
    issues.push(`${effect.kind} needs the event's enemy, which '${on}' events have not`);
  } else if (needsTarget && on === 'contact') {
    issues.push(`${effect.kind} needs the event's enemy, which has left by the time it runs`);
  } else if (needsTarget && effect.kind !== 'spreadAilment' && dead) {
    issues.push(`${effect.kind} needs a radius on '${on}' events, whose enemy is dead`);
  } else if (needsTarget && on === 'shatter') {
    issues.push(`${effect.kind} needs the event's enemy, which is gone when '${on}' triggers run`);
  }
  // A spread mark (E3's 擴散距離) is an applyAilment's alone, which the schema holds to; data
  // checked without it can carry one on any effect. A spreadAilment always spreads.
  if (effect.kind !== 'applyAilment' && 'spread' in (effect as object)) {
    issues.push(
      effect.kind === 'spreadAilment'
        ? 'spread is not needed: a spreadAilment always spreads, its radius × spreadRadius; leave it out'
        : `spread does not apply to ${effect.kind}: only an applyAilment's radius and a target's range take it`,
    );
  }
  switch (effect.kind) {
    case 'applyAilment':
      count('stacks', effect.stacks);
      nonNegative('damagePct', effect.damagePct);
      positive('radius', effect.radius);
      count('maxTargets', effect.maxTargets);
      if (effect.maxTargets !== undefined && effect.radius === undefined) {
        issues.push('maxTargets needs a radius');
      }
      if (effect.order !== undefined && effect.radius === undefined) {
        issues.push(orderIssue(effect.order));
      }
      if (effect.spread !== undefined && effect.spread !== true) {
        issues.push(`spread must be true or left out (got ${String(effect.spread)})`);
      } else if (effect.spread === true && effect.radius === undefined) {
        issues.push(
          'spread needs a radius: it marks the radius as a spread distance (spreadRadius)',
        );
      }
      break;
    case 'spreadAilment':
      positive('radius', effect.radius);
      if (effect.effect !== undefined && !(effect.effect >= 0 && effect.effect <= 1)) {
        issues.push(`effect must be in [0, 1] (got ${effect.effect})`);
      }
      if (effect.ailment === 'poison') {
        if (effect.stacks !== undefined && !(effect.stacks > 0 && effect.stacks <= 1)) {
          issues.push(`stacks must be in (0, 1] (got ${effect.stacks})`);
        }
        count('maxTargets', effect.maxTargets);
        const share = effect.toSplitChildren;
        if (share !== undefined && !(share > 0 && share <= 1)) {
          issues.push(`toSplitChildren must be in (0, 1] (got ${share})`);
        }
        // The children appear at the kill, after its transfers and before its other triggers.
        if (share !== undefined && !atKill) {
          issues.push('toSplitChildren runs at the kill: use it on an inline kill trigger');
        }
      } else if ('toSplitChildren' in effect) {
        // The schema rejects it; data checked without the schema can still carry it.
        issues.push('toSplitChildren moves poison only');
      }
      // E9: a bleed spread's target cap, as poison's; `behind` is a bleed spread's alone, which
      // the schema holds to, but data checked without it can carry it on any spread.
      if (effect.ailment === 'bleed') count('maxTargets', effect.maxTargets);
      else if ('behind' in effect) issues.push('behind filters a bleed spread only');
      break;
    case 'explode':
      positive('radius', effect.radius);
      nonNegative('damagePct', effect.damagePct);
      count('maxTargets', effect.maxTargets);
      delivery(effect.tags);
      break;
    case 'nova':
      positive('radius', effect.radius);
      nonNegative('damagePct', effect.damagePct);
      delivery(effect.tags);
      break;
    case 'push':
      positive('distance', effect.distance);
      positive('radius', effect.radius);
      break;
    case 'addFrost':
      positive('amount', effect.amount);
      positive('radius', effect.radius);
      count('maxTargets', effect.maxTargets);
      if (effect.maxTargets !== undefined && effect.radius === undefined) {
        issues.push('maxTargets needs a radius');
      }
      if (effect.order !== undefined && effect.radius === undefined) {
        issues.push(orderIssue(effect.order));
      }
      if (effect.at !== undefined && effect.radius === undefined) {
        issues.push('at needs a radius');
      }
      break;
    case 'heal':
      positive('lifePct', effect.lifePct);
      break;
    case 'shield':
      positive('lifePct', effect.lifePct);
      positive('capPct', effect.capPct);
      break;
    case 'gainShards':
      positive('fraction', effect.fraction);
      // It reads the dying enemy's drop.
      if (!KILL_EVENTS.includes(on)) issues.push(`gainShards only runs on kill events (on ${on})`);
      break;
    case 'groundZone':
      issues.push(...groundZoneIssues(effect, zonesRead));
      delivery(effect.tags);
      break;
    case 'spawnDrone':
      issues.push(...spawnDroneIssues(effect));
      delivery(effect.tags);
      if (effect.fires !== undefined) issues.push(...firesIssues(effect.fires, on, zonesRead));
      break;
    case 'detonate':
      if (effect.fraction !== undefined && !(effect.fraction > 0 && effect.fraction <= 1)) {
        issues.push(`fraction must be in (0, 1] (got ${effect.fraction})`);
      }
      positive('damage', effect.damage);
      positive('radius', effect.radius);
      count('maxTargets', effect.maxTargets);
      if (
        (effect.maxTargets !== undefined || effect.order !== undefined) &&
        effect.radius === undefined
      ) {
        issues.push('maxTargets and order need a radius');
      }
      if (dead && effect.radius === undefined) {
        issues.push(`detonate needs a radius on '${on}' events, whose enemy is dead`);
      }
      break;
    case 'repeatAttack': {
      const { count: repeats, timing } = effect;
      if (!(Number.isInteger(repeats) && repeats >= 1 && repeats <= REPEAT_COUNT_MAX)) {
        issues.push(`count must be an integer in [1, ${REPEAT_COUNT_MAX}] (got ${repeats})`);
      }
      positive('damagePct', effect.damagePct);
      if (timing !== undefined && timing !== 'now' && timing !== 'nextAttack') {
        issues.push(`timing must be 'now' or 'nextAttack' (got ${String(timing)})`);
      }
      break;
    }
    case 'projectiles': {
      const { count: shots, aim, pierce, bounce } = effect;
      if (!(Number.isInteger(shots) && shots >= 1 && shots <= PROJECTILES_COUNT_MAX)) {
        issues.push(`count must be an integer in [1, ${PROJECTILES_COUNT_MAX}] (got ${shots})`);
      }
      nonNegative('damagePct', effect.damagePct);
      if (pierce !== undefined && !(Number.isInteger(pierce) && pierce >= -1)) {
        issues.push(`pierce must be an integer >= -1 (-1: every enemy) (got ${pierce})`);
      }
      if (bounce !== undefined && !(Number.isInteger(bounce) && bounce >= 0)) {
        issues.push(`bounce must be a non-negative integer (got ${bounce})`);
      }
      if (effect.spreadDeg !== undefined && aim !== 'fan') {
        issues.push("spreadDeg only applies to aim 'fan'");
      }
      // The homing aims on a targetless event take their enemy from a selector: 'target' homes
      // in on it, and 'distinct' asks for one too (docs/v3 C4 design §10.2).
      if (
        (aim === 'target' || aim === 'distinct') &&
        target === undefined &&
        ENEMYLESS_EVENTS.has(on)
      ) {
        issues.push(
          `projectiles aim '${aim}' needs a target on '${on}' events; add target {pick} or use aim 'radial'`,
        );
      }
      delivery(effect.tags);
      break;
    }
    case 'slashLine': {
      positive('length', effect.length);
      positive('width', effect.width);
      positive('damagePct', effect.damagePct);
      nonNegative('critScale', effect.critScale);
      // The schema takes only the directions the simulation runs; data checked without it can
      // still carry another, such as 'player'.
      const toward: string = effect.toward;
      if (
        toward !== 'outward' &&
        toward !== 'nearest' &&
        toward !== 'eventTarget' &&
        toward !== 'along' &&
        toward !== 'flight'
      ) {
        issues.push(
          `toward must be 'outward', 'nearest', 'eventTarget', 'along' or 'flight' (got ${toward})`,
        );
      } else if (toward === 'eventTarget' && target === undefined && ENEMYLESS_EVENTS.has(on)) {
        issues.push(`toward 'eventTarget' needs the event's enemy, which '${on}' events have not`);
      } else if (toward === 'along' && on !== 'chainJump') {
        // Its direction is the jump's angle, the chainJump event's value.
        issues.push("toward 'along' follows a chain jump, which only 'chainJump' events have");
      } else if (toward === 'flight' && on !== 'droneImpact') {
        // Its direction is the drone's flight, the droneImpact event's value.
        issues.push(
          "toward 'flight' follows a drone's flight, which only 'droneImpact' events have",
        );
      }
      delivery(effect.tags);
      break;
    }
    case 'coinHit':
      positive('multiplier', effect.multiplier);
      if (target === undefined && ENEMYLESS_EVENTS.has(on)) {
        issues.push(`coinHit needs a target on '${on}' events; add target {pick}`);
      }
      break;
    case 'chainBolt': {
      const { jumps } = effect;
      if (!(Number.isInteger(jumps) && jumps >= 0 && jumps <= CHAIN_BOLT_JUMPS_MAX)) {
        issues.push(`jumps must be an integer in [0, ${CHAIN_BOLT_JUMPS_MAX}] (got ${jumps})`);
      }
      nonNegative('damagePct', effect.damagePct);
      count('shockStacks', effect.shockStacks);
      // Its bolts: a whole number in [1, 3], and one from 'eventTarget' (E7).
      issues.push(...chainBoltBoltsIssues(effect));
      // From 'eventTarget' it starts on the event's enemy, or the selector's, alive when the
      // bolt runs (see the event's enemy above).
      if ((effect.from ?? 'eventTarget') === 'eventTarget') {
        if (target !== undefined) {
          if (target.pick === 'player') {
            issues.push("chainBolt needs an enemy, which target.pick 'player' does not give");
          }
        } else if (ENEMYLESS_EVENTS.has(on) || dead || on === 'contact') {
          issues.push(
            `chainBolt from 'eventTarget' needs a live enemy; on '${on}' events use from 'nearestToPoint'`,
          );
        }
      }
      break;
    }
    case 'comboStack': {
      const { stacks } = effect;
      if (!(Number.isInteger(stacks) && stacks >= 1 && stacks <= COMBO_STACKS_MAX)) {
        issues.push(`stacks must be an integer in [1, ${COMBO_STACKS_MAX}] (got ${stacks})`);
      }
      break;
    }
    case 'buff': {
      // The schema takes only the stats the simulation buffs; data checked without it can still
      // carry another.
      const stat: string = effect.stat;
      if (!(BUFF_STATS as readonly string[]).includes(stat)) {
        issues.push(`stat must be ${BUFF_STATS.map((s) => `'${s}'`).join(' or ')} (got ${stat})`);
      }
      if (!(Number.isFinite(effect.more) && effect.more > -1)) {
        issues.push(`more must be finite and > -1 (got ${effect.more})`);
      }
      if (!(Number.isFinite(effect.durationSec) && effect.durationSec > 0)) {
        issues.push(`durationSec must be finite and > 0 (got ${effect.durationSec})`);
      }
      const tags = effect.tags;
      if (tags !== undefined && (tags.length === 0 || new Set(tags).size !== tags.length)) {
        issues.push('tags must be unique and not empty; omit the field instead');
      }
      break;
    }
    case 'thaw':
      // It thaws the event's enemy, or the selector's, alive when it runs (see the event's enemy
      // above), as chainBolt from 'eventTarget' needs one.
      if (target !== undefined) {
        if (target.pick === 'player') {
          issues.push("thaw needs an enemy, which target.pick 'player' does not give");
        }
      } else if (ENEMYLESS_EVENTS.has(on) || dead || on === 'contact') {
        issues.push(`thaw needs a live enemy, which '${on}' events do not give; add target {pick}`);
      }
      break;
    case 'pull': {
      // E15: to the aura's edge, or a distance from the player, finite and >= 0; the schema
      // takes a number or 'auraEdge', but data checked without it can carry anything.
      const to: unknown = effect.to;
      if (to !== 'auraEdge' && !(typeof to === 'number' && Number.isFinite(to) && to >= 0)) {
        issues.push(`to must be 'auraEdge' or a finite number >= 0 (got ${String(to)})`);
      }
      // It pulls the event's enemy, or the selector's, alive when it runs, as thaw needs one.
      if (target !== undefined) {
        if (target.pick === 'player') {
          issues.push("pull needs an enemy, which target.pick 'player' does not give");
        }
      } else if (ENEMYLESS_EVENTS.has(on) || dead || on === 'contact') {
        issues.push(`pull needs a live enemy, which '${on}' events do not give; add target {pick}`);
      }
      break;
    }
    case 'spendShards': {
      // E17: a finite share in (0, 1] of the run's shards. It needs no enemy, so, as comboStack,
      // every event of TRIGGER_EVENTS takes it, bare or with a selector where the event takes
      // one (waveStart takes none).
      issues.push(...spendShardsIssues(effect));
      // With liveTarget (lead ruling G5) it is paid only while the event's enemy, or the
      // selector's, lives, so it takes exactly a coinHit's contexts; true or left out, as seat.
      const live: unknown = effect.liveTarget;
      if (live !== undefined && live !== true) {
        issues.push(`liveTarget must be true or left out (got ${String(live)})`);
      } else if (live === true && target === undefined && ENEMYLESS_EVENTS.has(on)) {
        issues.push(`spendShards liveTarget needs a target on '${on}' events; add target {pick}`);
      }
      break;
    }
    case 'interest':
      // E17: rateStep >= 0, rateMax in (0, 1], on a waveCleared trigger of interest effects
      // alone (triggerIssues), which runs at the clear (runsAtClear).
      issues.push(...interestIssues(effect));
      if (on !== 'waveCleared') {
        issues.push(`interest runs only on 'waveCleared' events (got '${on}')`);
      }
      break;
  }
  return issues;
}

/**
 * The most combo stacks one comboStack adds: BuildFlags.comboCap's default (docs/v3/
 * game-design-v3.md §4.5).
 */
const COMBO_STACKS_MAX = 20;

/** The most repeats one repeatAttack makes. */
const REPEAT_COUNT_MAX = 4;

/**
 * The most jumps one chainBolt makes: with its first hit, the CHAIN_HIT_CAP (32) hits one
 * attack deals (src/sim/caps.ts).
 */
const CHAIN_BOLT_JUMPS_MAX = 31;

/** Zone radii a groundZone accepts, in arena units. */
const ZONE_RADIUS_MIN = 1;
const ZONE_RADIUS_MAX = 400;
/** The strongest slow a groundZone may apply. */
const ZONE_SLOW_MAX = 0.9;
/**
 * The most zones a groundZone's maxLive keeps (E11): ZONE_SOURCE_CAP (src/sim/caps.ts), a
 * source's own, so an effect's cap is never above the one it stands in for.
 */
const ZONE_LIVE_MAX = 16;

/**
 * Ranges of a groundZone: a radius in [1, 400], at least one pulse (0.25 s), a hit of 0 or more,
 * ailment terms only with an ailment, a slow in (0, 0.9], a maxLive in [1, 16], and something to
 * do: a hit, a term, or, when `zonesRead`, the inZone mark its node's condition reads
 * (readsZones).
 */
function groundZoneIssues(
  effect: Extract<EffectSpec, { kind: 'groundZone' }>,
  zonesRead: boolean,
): string[] {
  const issues: string[] = [];
  const { radius, durationSec, damagePctPerSec, slow } = effect;
  if (!(radius >= ZONE_RADIUS_MIN && radius <= ZONE_RADIUS_MAX)) {
    issues.push(`radius must be in [${ZONE_RADIUS_MIN}, ${ZONE_RADIUS_MAX}] (got ${radius})`);
  }
  if (!(durationSec >= 0.25)) {
    issues.push(`durationSec must be >= 0.25, one pulse (got ${durationSec})`);
  }
  // The schema requires it too; data checked without the schema can still omit it.
  if ((damagePctPerSec as number | undefined) === undefined) {
    issues.push('damagePctPerSec is required; use 0 for a zone that only applies its status terms');
  } else if (!(damagePctPerSec >= 0)) {
    issues.push(`damagePctPerSec must be >= 0 (got ${damagePctPerSec})`);
  }
  if (effect.ailmentStacks !== undefined && !isPositiveInt(effect.ailmentStacks)) {
    issues.push(`ailmentStacks must be a positive integer (got ${effect.ailmentStacks})`);
  }
  if (effect.ailmentDamagePct !== undefined && !(effect.ailmentDamagePct > 0)) {
    issues.push(`ailmentDamagePct must be > 0 (got ${effect.ailmentDamagePct})`);
  }
  if (
    effect.ailment === undefined &&
    (effect.ailmentStacks !== undefined || effect.ailmentDamagePct !== undefined)
  ) {
    issues.push('ailmentStacks and ailmentDamagePct need ailment');
  }
  if (effect.addFrostPerSec !== undefined && !(effect.addFrostPerSec > 0)) {
    issues.push(`addFrostPerSec must be > 0 (got ${effect.addFrostPerSec})`);
  }
  if (slow !== undefined && !(slow > 0 && slow <= ZONE_SLOW_MAX)) {
    issues.push(`slow must be in (0, ${ZONE_SLOW_MAX}] (got ${slow})`);
  }
  const maxLive = effect.maxLive;
  if (maxLive !== undefined && !(isPositiveInt(maxLive) && maxLive <= ZONE_LIVE_MAX)) {
    issues.push(`maxLive must be an integer in [1, ${ZONE_LIVE_MAX}] (got ${maxLive})`);
  }
  if (
    damagePctPerSec === 0 &&
    effect.ailment === undefined &&
    effect.addFrostPerSec === undefined &&
    slow === undefined &&
    !zonesRead
  ) {
    issues.push(
      'groundZone does nothing: give it damagePctPerSec > 0, ailment, addFrostPerSec or slow',
    );
  }
  return issues;
}

/** The most impacts one timed row makes: its count is kept in an Int16Array (DronePool). */
const SPAWN_IMPACTS_MAX = 32767;

/**
 * Ranges of a spawnDrone: a life above 0, a hit of 0 or more, whole counts (impacts up to 32767,
 * maxLive up to the summon cap), an aim the simulation runs, a speed above 0 and a splash of 0 or
 * more, all finite; ailment terms only with an ailment, as a groundZone's; a seat and fires only
 * together (E8), a seated row without impacts, aim, speed, splash or ailment terms and with
 * damagePct 0; and something to do: a hit, an ailment or fires.
 */
function spawnDroneIssues(effect: Extract<EffectSpec, { kind: 'spawnDrone' }>): string[] {
  const issues: string[] = [];
  const { lifeSec, damagePct, count, impacts, maxLive, speed, splash } = effect;
  if (!(Number.isFinite(lifeSec) && lifeSec > 0)) {
    issues.push(`lifeSec must be finite and > 0 (got ${lifeSec})`);
  }
  // The schema requires it too; data checked without the schema can still omit it.
  if ((damagePct as number | undefined) === undefined) {
    issues.push('damagePct is required; use 0 for a row that only applies its ailment');
  } else if (!(Number.isFinite(damagePct) && damagePct >= 0)) {
    issues.push(`damagePct must be finite and >= 0 (got ${damagePct})`);
  }
  if (count !== undefined && !isPositiveInt(count)) {
    issues.push(`count must be a positive integer (got ${count})`);
  }
  if (impacts !== undefined && !(isPositiveInt(impacts) && impacts <= SPAWN_IMPACTS_MAX)) {
    issues.push(`impacts must be an integer in [1, ${SPAWN_IMPACTS_MAX}] (got ${impacts})`);
  }
  if (maxLive !== undefined && !(isPositiveInt(maxLive) && maxLive <= SUMMON_SLOTS_MAX)) {
    issues.push(`maxLive must be an integer in [1, ${SUMMON_SLOTS_MAX}] (got ${maxLive})`);
  }
  // The schema takes only the aims the simulation runs; data checked without it can still carry
  // another.
  const aim: string | undefined = effect.aim;
  if (aim !== undefined && aim !== 'nearest' && aim !== 'outer') {
    issues.push(`aim must be 'nearest' or 'outer' (got ${aim})`);
  }
  if (speed !== undefined && !(Number.isFinite(speed) && speed > 0)) {
    issues.push(`speed must be finite and > 0 (got ${speed})`);
  }
  if (splash !== undefined && !(Number.isFinite(splash) && splash >= 0)) {
    issues.push(`splash must be finite and >= 0 (got ${splash})`);
  }
  if (effect.ailmentStacks !== undefined && !isPositiveInt(effect.ailmentStacks)) {
    issues.push(`ailmentStacks must be a positive integer (got ${effect.ailmentStacks})`);
  }
  if (effect.ailmentDamagePct !== undefined && !(effect.ailmentDamagePct > 0)) {
    issues.push(`ailmentDamagePct must be > 0 (got ${effect.ailmentDamagePct})`);
  }
  if (
    effect.ailment === undefined &&
    (effect.ailmentStacks !== undefined || effect.ailmentDamagePct !== undefined)
  ) {
    issues.push('ailmentStacks and ailmentDamagePct need ailment');
  }
  // A seated row (E8) only fires: none of the row's own impact, pick, dash or ailment terms.
  const { seat, fires } = effect;
  if (seat !== undefined && seat !== true) {
    issues.push(`seat must be true or left out (got ${String(seat)})`);
  } else if (seat === true && fires === undefined) {
    issues.push('seat needs fires: a seated row never dashes or impacts, it only fires');
  }
  if (fires !== undefined && seat !== true) {
    issues.push('fires needs seat: true; a row that dashes and impacts fires nothing');
  }
  if (seat === true) {
    for (const field of SEATED_LEFT_OUT) {
      if (effect[field] !== undefined) {
        issues.push(`${field} does not apply to a seated row, which never dashes or impacts`);
      }
    }
    if (damagePct !== undefined && damagePct !== 0) {
      issues.push(
        `damagePct must be 0 on a seated row, whose hits are its fires' (got ${damagePct})`,
      );
    }
  }
  if (damagePct === 0 && effect.ailment === undefined && fires === undefined) {
    issues.push('spawnDrone does nothing: give it damagePct > 0 or ailment');
  }
  return issues;
}

/** A seated row's fields that only a row that dashes and impacts takes (E8). */
const SEATED_LEFT_OUT = [
  'impacts',
  'aim',
  'speed',
  'splash',
  'ailment',
  'ailmentStacks',
  'ailmentDamagePct',
] as const;

/** The simulation's ticks a second (TICK_RATE, src/sim/types.ts), which a fire's period counts. */
const TICKS_PER_SEC = 60;

/**
 * The enemy a seated row fires at, as a selector would give it: alive when the fire runs, so its
 * `do` is checked as on an event whose enemy a selector picked (E8).
 */
const FIRE_TARGET: TargetSelector = { pick: 'nearest' };

/**
 * A seated row's fires (SpawnDroneFires, E8): a period of one tick or more, finite; a range above
 * 0, finite; and a `do` that is a projectiles effect, not from 'player' (it starts where the row
 * stands), or a chainBolt, checked as that effect is anywhere else (effectIssues), on an enemy the
 * row picked.
 */
function firesIssues(
  fires: NonNullable<SpawnDroneSpec['fires']>,
  on: TriggerEventId,
  zonesRead: boolean,
): string[] {
  const issues: string[] = [];
  const { everySec, range } = fires;
  if (!(Number.isFinite(everySec) && everySec > 0 && Math.round(everySec * TICKS_PER_SEC) >= 1)) {
    issues.push(`fires.everySec must be finite with round(everySec × 60) >= 1 (got ${everySec})`);
  }
  if (range !== undefined && !(Number.isFinite(range) && range > 0)) {
    issues.push(`fires.range must be finite and > 0 (got ${range})`);
  }
  // The schema takes only the two kinds; data checked without it can still carry another.
  const fire = fires.do as EffectSpec;
  if (fire.kind !== 'projectiles' && fire.kind !== 'chainBolt') {
    issues.push(`fires.do must be a projectiles or chainBolt effect (got ${fire.kind})`);
    return issues;
  }
  if (fire.kind === 'projectiles' && fire.from === 'player') {
    issues.push("fires.do's projectiles start where the row stands: leave out from 'player'");
  }
  for (const problem of effectIssues(fire, on, FIRE_TARGET, false, zonesRead)) {
    issues.push(`fires.do ${problem}`);
  }
  return issues;
}

/** The damage modifiers a rule's module adds (src/sim/rules/), for the ★ check below. */
function ruleDamageModifiers(rule: RuleSpec): Modifier[] {
  switch (rule.id) {
    case 'overload':
      return rule.chainMore === undefined
        ? []
        : [{ stat: 'damage', kind: 'more', value: rule.chainMore, tags: ['chain', 'hit'] }];
    case 'glassCannon':
      return [{ stat: 'damage', kind: 'more', value: rule.damageMore }];
    case 'steadyAim':
    case 'eternalFlame':
    case 'farThrow':
    case 'volcano':
    case 'chainBlast':
    case 'icicle':
    case 'prism':
    case 'sixCoils':
    case 'frostflame':
    case 'absoluteZero':
    case 'gigantism':
    case 'blastSpirit':
    case 'poisonSlow':
    case 'lockBeacon':
    case 'cannon':
    case 'teslaTower':
    case 'bugSea':
    case 'hiveSplit':
    case 'swarmTune':
    case 'colossus':
    case 'hiveExpand':
    case 'hiveBuild':
    case 'queenRole':
    case 'hammerRole':
    case 'focusFire':
    case 'outpost':
    case 'selfDestruct':
    case 'interceptors':
    case 'swarmSurge':
    case 'royalJelly':
    case 'breed':
    case 'motherFactory':
    case 'pyreChain':
    case 'zoneTune':
    case 'flameBee':
    case 'frostBee':
    case 'thermalShock':
    case 'superconduct':
    case 'frostSentry':
    case 'plasma':
    case 'stormWeb':
    case 'hemorrhage':
    case 'bulletRain':
    case 'barrageFan':
    case 'barrageRing':
    case 'clusterShot':
    case 'barrageFocus':
    case 'shatterChain':
    case 'bulletHell':
    case 'frozenNoSplit':
    case 'chainFork':
    case 'chainRebound':
    case 'capacitor':
    case 'comboInertia':
    case 'endlessCombo':
    case 'afterimage':
    case 'compoundInterest':
    case 'fuse':
    case 'iceChain':
    case 'voltBee':
    case 'thunderZone':
    case 'permafrostGrowth':
    case 'frostBite':
    case 'eternalNight':
    case 'vortex':
    case 'stormEye':
    case 'lightningRods':
    case 'judgment':
      return [];
  }
}

/** What starArchetypeIssues reads of a node, M1's (TalentNode) or the web's (WebNode). */
export interface StarNode {
  readonly id: string;
  readonly kind: string;
  readonly modifiers: readonly Modifier[];
  readonly rules: readonly RuleSpec[];
}

/**
 * The archetype rule of an outer board's ★ (docs/v3/game-design-v3.md §2.2): on a keystone of
 * board 'outer.<o>', every damage modifier that adds damage (value > 0), those its rules add
 * included, carries one of the board's archetype tags (ARCHETYPE_TAGS) or is scoped to
 * 'outer.<o>'. Costs (value < 0) and every other node are exempt. Each issue starts with `at`;
 * content validation (src/data/web/validate.ts, V7) gives its own subject and file.
 */
export function starArchetypeIssues(node: StarNode, at = `talent '${node.id}'`): string[] {
  const source = sourceOfNode(node.id);
  if (node.kind !== 'keystone' || !source.startsWith('outer.')) return [];
  const board = source.slice('outer.'.length) as keyof typeof ARCHETYPE_TAGS;
  const tags = ARCHETYPE_TAGS[board] ?? [];
  const damage = [...node.modifiers, ...node.rules.flatMap(ruleDamageModifiers)];
  return damage
    .filter((mod) => mod.stat === 'damage' && mod.value > 0)
    .filter((mod) => mod.scope !== source && !tags.some((tag) => mod.tags?.includes(tag)))
    .map(
      (mod) =>
        `${at}: ★ damage modifier ${JSON.stringify(mod)} needs a tag of ` +
        `${source} (${tags.join(', ') || 'none'}) or scope '${source}'`,
    );
}
