/**
 * zod schemas for the data files. Each schema's output type must equal the interface it
 * mirrors (checked at compile time by `exact`), so the interfaces stay the source of truth.
 * Schemas check shape, enums and finiteness; cross-references and value ranges are checked
 * by `validateGameData` (src/data/validate.ts). `.readonly()` also freezes parsed values.
 */

import { z } from 'zod';
import type { EmitterGrant, GrantKind } from './emitters';
import type { RuleSpec } from './rules';
import { isSourceSelector } from './sources';
import type { SourceSelector } from './sources';
import { isScopedStat, STAT_IDS } from './stats';
import type { Modifier, ModifierKind, StatId } from './stats';
import { DAMAGE_TAGS } from './tags';
import {
  APPLIED_AILMENTS,
  BUFF_STATS,
  CONVERSION_TARGETS,
  DETONATE_AILMENTS,
  HELD_AILMENTS,
  HIT_KINDS,
  KILL_KINDS,
  SCALING_CURVES,
  SCALING_VARS,
  SELECTOR_ORIGINS,
  STACK_AILMENTS,
  TARGET_IS_PICKS,
  TARGET_KINDS,
  TARGET_ORDERS,
  TARGET_PICKS,
  TARGET_STATES,
  TRIGGER_EVENTS,
} from './triggers';
import type {
  ChainBoltSpec,
  Condition,
  ConversionSpec,
  EffectSpec,
  ProjectilesSpec,
  ScalingSpec,
  TargetCondition,
  TargetSelector,
  TriggerSpec,
} from './triggers';
import { ENEMY_IDS } from './types';
import type {
  EnemyBehaviour,
  EnemyDef,
  EnemyShape,
  GameData,
  SpawnRule,
  TalentKind,
  TalentNode,
  V3WaveRules,
  WaveTable,
} from './types';

/**
 * True when A and B are the same type. The identity check catches readonly differences;
 * mutual assignability catches `prop?: T | undefined` vs `prop?: T`, which the identity
 * check ignores under exactOptionalPropertyTypes.
 */
type Equals<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? [A] extends [B]
      ? [B] extends [A]
        ? true
        : false
      : false
    : false;

/** Identity that fails typecheck unless the schema's output type is exactly `T`. */
export const exact =
  <T>() =>
  <S extends z.ZodType>(schema: S & (Equals<z.output<S>, T> extends true ? unknown : never)): S =>
    schema;

export const MODIFIER_KINDS = ['flat', 'increased', 'more'] as const satisfies ModifierKind[];
export const ENEMY_SHAPES = [
  'triangle',
  'square',
  'pentagon',
  'hexagon',
  'octagon',
  'circle',
  'cross',
  'rhombus',
  'trapezoid',
  'ring',
  'diamond',
  'onion',
  'brood',
  'prism',
  'singularity',
] as const satisfies EnemyShape[];
export const TALENT_KINDS = [
  'start',
  'small',
  'notable',
  'keystone',
  'repeatable',
] as const satisfies TalentKind[];
export const TALENT_ARCHETYPES = [
  'none',
  'crit',
  'dot',
  'chain',
  'hybrid',
] as const satisfies TalentNode['archetype'][];

/** z.number() rejects NaN and ±Infinity in zod v4. */
const finite = z.number();

/**
 * Scoped stats take tags, notTags, a scope, conditions and a scaling; flat damage stays untagged
 * in StatBlock.values.
 */
const taggable = (m: { readonly stat: StatId; readonly kind: ModifierKind }): boolean =>
  isScopedStat(m.stat) && !(m.stat === 'damage' && m.kind === 'flat');

export const SourceSelectorSchema = z.custom<SourceSelector>(
  (value) => typeof value === 'string' && isSourceSelector(value),
  { message: 'must be a source class or a source id (src/data/sources.ts)' },
);

export const ScalingSpecSchema = exact<ScalingSpec>()(
  z
    .strictObject({
      per: z.enum(SCALING_VARS),
      every: finite.exactOptional(),
      curve: z.enum(SCALING_CURVES).exactOptional(),
      exponent: finite.exactOptional(),
      cap: finite.exactOptional(),
    })
    .refine((s) => (s.curve === 'pow' || s.curve === 'powFactor') === (s.exponent !== undefined), {
      message: "exponent is required with curve 'pow' or 'powFactor' and allowed only there",
      path: ['exponent'],
    })
    .readonly(),
);

export const TargetConditionSchema = exact<TargetCondition>()(
  z.union([
    z.strictObject({ targetHas: z.enum(HELD_AILMENTS) }).readonly(),
    z.strictObject({ targetKind: z.enum(TARGET_KINDS) }).readonly(),
    z.strictObject({ targetHpBelow: finite }).readonly(),
    z
      .strictObject({
        stacksAtLeast: z
          .strictObject({
            ailment: z.enum(STACK_AILMENTS),
            stacks: z.union([finite, z.literal('max')]),
          })
          .readonly(),
      })
      .readonly(),
    z.strictObject({ inZone: SourceSelectorSchema }).readonly(),
    z.strictObject({ targetState: z.enum(TARGET_STATES) }).readonly(),
    z.strictObject({ targetFrostAtLeast: finite }).readonly(),
    z.strictObject({ targetIs: z.enum(TARGET_IS_PICKS) }).readonly(),
    // E15: always true; there is no false form.
    z.strictObject({ inAura: z.literal(true) }).readonly(),
  ]),
);

export const ConditionSchema = exact<Condition>()(
  z.union([
    TargetConditionSchema,
    z.strictObject({ chance: finite }).readonly(),
    z.strictObject({ cooldownSec: finite }).readonly(),
    z.strictObject({ hitIs: z.enum(HIT_KINDS) }).readonly(),
    z.strictObject({ victimHas: z.enum(HELD_AILMENTS) }).readonly(),
    z.strictObject({ killedBy: z.enum(KILL_KINDS) }).readonly(),
    z.strictObject({ ailment: z.enum(APPLIED_AILMENTS) }).readonly(),
    // Validation keeps a number whole and at least 1.
    z.strictObject({ comboAtLeast: z.union([finite, z.literal('full')]) }).readonly(),
  ]),
);

export const ModifierSchema = exact<Modifier>()(
  z
    .strictObject({
      stat: z.enum(STAT_IDS),
      kind: z.enum(MODIFIER_KINDS),
      value: finite,
      tags: z.array(z.enum(DAMAGE_TAGS)).readonly().exactOptional(),
      notTags: z.array(z.enum(DAMAGE_TAGS)).readonly().exactOptional(),
      scope: SourceSelectorSchema.exactOptional(),
      when: z.array(TargetConditionSchema).readonly().exactOptional(),
      scaling: ScalingSpecSchema.exactOptional(),
    })
    .refine((m) => m.tags === undefined || taggable(m), {
      message: 'tags are only allowed on scoped stats, and not on flat damage',
      path: ['tags'],
    })
    .refine((m) => m.tags === undefined || m.tags.length > 0, {
      message: 'tags must not be empty; omit the field instead',
      path: ['tags'],
    })
    .refine((m) => m.tags === undefined || new Set(m.tags).size === m.tags.length, {
      message: 'tags must be unique',
      path: ['tags'],
    })
    .refine((m) => m.notTags === undefined || taggable(m), {
      message: 'notTags are only allowed on scoped stats, and not on flat damage',
      path: ['notTags'],
    })
    .refine((m) => m.notTags === undefined || m.notTags.length > 0, {
      message: 'notTags must not be empty; omit the field instead',
      path: ['notTags'],
    })
    .refine((m) => m.notTags === undefined || new Set(m.notTags).size === m.notTags.length, {
      message: 'notTags must be unique',
      path: ['notTags'],
    })
    .refine((m) => !(m.notTags ?? []).some((tag) => m.tags?.includes(tag) === true), {
      message: 'notTags must not repeat a tag from tags',
      path: ['notTags'],
    })
    .refine((m) => m.scope === undefined || taggable(m), {
      message: 'scope is only allowed on scoped stats, and not on flat damage',
      path: ['scope'],
    })
    .refine((m) => m.when === undefined || taggable(m), {
      message: 'conditions are only allowed on scoped stats, and not on flat damage',
      path: ['when'],
    })
    .refine((m) => m.when === undefined || m.when.length > 0, {
      message: 'when must not be empty; omit the field instead',
      path: ['when'],
    })
    .refine((m) => m.scaling === undefined || taggable(m), {
      message: 'scaling is only allowed on scoped stats, and not on flat damage',
      path: ['scaling'],
    })
    .readonly(),
);

/** Which of the enemies within an effect's radius its maxTargets keeps (TARGET_ORDERS). */
const order = z.enum(TARGET_ORDERS).exactOptional();

/** Fields of an explode's, a nova's or projectiles' hits (src/data/triggers.ts DamagePart). */
const damagePart = {
  damagePct: finite,
  tags: z.array(z.enum(DAMAGE_TAGS)).readonly().exactOptional(),
  element: z.enum(['cold', 'lightning']).exactOptional(),
};

/**
 * A projectiles effect's and a chainBolt's: members of EffectSpecSchema, and what a seated row
 * fires (SpawnDroneFires.do, E8).
 */
const ProjectilesSpecSchema = exact<ProjectilesSpec>()(
  z
    .strictObject({
      kind: z.literal('projectiles'),
      count: finite,
      aim: z.enum(['target', 'distinct', 'radial', 'fan']),
      from: z.enum(['event', 'player']).exactOptional(),
      pierce: finite.exactOptional(),
      bounce: finite.exactOptional(),
      spreadDeg: finite.exactOptional(),
      countStat: z.literal('barrageCount').exactOptional(),
      ...damagePart,
    })
    .readonly(),
);
const ChainBoltSpecSchema = exact<ChainBoltSpec>()(
  z
    .strictObject({
      kind: z.literal('chainBolt'),
      jumps: finite,
      damagePct: finite,
      shockStacks: finite.exactOptional(),
      from: z.enum(['eventTarget', 'nearestToPoint', 'nearestOther']).exactOptional(),
      bolts: finite.exactOptional(),
      arc: z.boolean().exactOptional(),
    })
    .readonly(),
);

export const EffectSpecSchema = exact<EffectSpec>()(
  z.discriminatedUnion('kind', [
    z
      .strictObject({
        kind: z.literal('applyAilment'),
        ailment: z.enum(APPLIED_AILMENTS),
        stacks: finite.exactOptional(),
        damagePct: finite.exactOptional(),
        radius: finite.exactOptional(),
        maxTargets: finite.exactOptional(),
        order,
        // validate.ts takes it only as true beside a radius; a spreadAilment, always a spread,
        // takes none.
        spread: z.boolean().exactOptional(),
      })
      .readonly(),
    // A burn spread may move records, which M1's spread copies whole to every enemy in range:
    // only a poison spread takes a stack fraction, a target cap and a share for split children,
    // and only a bleed spread (E9) a target cap and `behind`. `fill` is for the two whose stacks
    // can go uncapped.
    z.discriminatedUnion('ailment', [
      z
        .strictObject({
          kind: z.literal('spreadAilment'),
          ailment: z.literal('burn'),
          radius: finite,
          effect: finite.exactOptional(),
          fill: z.boolean().exactOptional(),
        })
        .readonly(),
      z
        .strictObject({
          kind: z.literal('spreadAilment'),
          ailment: z.literal('poison'),
          radius: finite,
          effect: finite.exactOptional(),
          stacks: finite.exactOptional(),
          maxTargets: finite.exactOptional(),
          order,
          fill: z.boolean().exactOptional(),
          toSplitChildren: finite.exactOptional(),
        })
        .readonly(),
      z
        .strictObject({
          kind: z.literal('spreadAilment'),
          ailment: z.literal('bleed'),
          radius: finite,
          effect: finite.exactOptional(),
          behind: z.boolean().exactOptional(),
          maxTargets: finite.exactOptional(),
          order,
        })
        .readonly(),
    ]),
    z
      .strictObject({
        kind: z.literal('explode'),
        radius: finite,
        maxTargets: finite.exactOptional(),
        order,
        ...damagePart,
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('nova'),
        radius: finite,
        at: z.enum(['player', 'event']).exactOptional(),
        ...damagePart,
      })
      .readonly(),
    z.strictObject({ kind: z.literal('push'), distance: finite, radius: finite }).readonly(),
    z
      .strictObject({
        kind: z.literal('addFrost'),
        amount: finite,
        radius: finite.exactOptional(),
        maxTargets: finite.exactOptional(),
        order,
        at: z.literal('player').exactOptional(),
      })
      .readonly(),
    z.strictObject({ kind: z.literal('heal'), lifePct: finite }).readonly(),
    z
      .strictObject({
        kind: z.literal('shield'),
        lifePct: finite,
        capPct: finite.exactOptional(),
      })
      .readonly(),
    z.strictObject({ kind: z.literal('gainShards'), fraction: finite }).readonly(),
    z
      .strictObject({
        kind: z.literal('groundZone'),
        radius: finite,
        durationSec: finite,
        // Required, so that a zone without damage says so (0) rather than by omission.
        damagePctPerSec: z.number({
          error: (issue) =>
            issue.input === undefined
              ? 'damagePctPerSec is required; use 0 for a zone that only applies its status terms'
              : undefined,
        }),
        ailment: z.enum(APPLIED_AILMENTS).exactOptional(),
        ailmentStacks: finite.exactOptional(),
        ailmentDamagePct: finite.exactOptional(),
        addFrostPerSec: finite.exactOptional(),
        slow: finite.exactOptional(),
        tags: damagePart.tags,
        element: damagePart.element,
        maxLive: finite.exactOptional(),
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('spawnDrone'),
        lifeSec: finite,
        // Required, as a zone's damagePctPerSec is.
        damagePct: z.number({
          error: (issue) =>
            issue.input === undefined
              ? 'damagePct is required; use 0 for a row that only applies its ailment'
              : undefined,
        }),
        count: finite.exactOptional(),
        impacts: finite.exactOptional(),
        maxLive: finite.exactOptional(),
        aim: z.enum(['nearest', 'outer']).exactOptional(),
        speed: finite.exactOptional(),
        splash: finite.exactOptional(),
        ailment: z.enum(APPLIED_AILMENTS).exactOptional(),
        ailmentStacks: finite.exactOptional(),
        ailmentDamagePct: finite.exactOptional(),
        tags: damagePart.tags,
        element: damagePart.element,
        // A seated row (E8); validate.ts keeps the two together and the row's own terms out.
        seat: z.literal(true).exactOptional(),
        fires: z
          .strictObject({
            everySec: finite,
            range: finite.exactOptional(),
            do: z.discriminatedUnion('kind', [ProjectilesSpecSchema, ChainBoltSpecSchema]),
          })
          .readonly()
          .exactOptional(),
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('repeatAttack'),
        count: finite,
        damagePct: finite,
        timing: z.enum(['now', 'nextAttack']).exactOptional(),
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('detonate'),
        ailment: z.enum(DETONATE_AILMENTS),
        fraction: finite.exactOptional(),
        damage: finite.exactOptional(),
        radius: finite.exactOptional(),
        maxTargets: finite.exactOptional(),
        order,
      })
      .readonly(),
    ProjectilesSpecSchema,
    z
      .strictObject({
        kind: z.literal('slashLine'),
        length: finite,
        width: finite,
        damagePct: finite,
        toward: z.enum(['outward', 'nearest', 'eventTarget', 'along', 'flight']),
        from: z.enum(['event', 'target']).exactOptional(),
        alwaysCrit: z.boolean().exactOptional(),
        critScale: finite.exactOptional(),
        tags: damagePart.tags,
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('coinHit'),
        multiplier: finite,
        ignoreShield: z.boolean().exactOptional(),
        ignoreArmour: z.boolean().exactOptional(),
      })
      .readonly(),
    ChainBoltSpecSchema,
    z.strictObject({ kind: z.literal('comboStack'), stacks: finite }).readonly(),
    z
      .strictObject({
        kind: z.literal('buff'),
        stat: z.enum(BUFF_STATS),
        more: finite,
        durationSec: finite,
        tags: z.array(z.enum(DAMAGE_TAGS)).readonly().exactOptional(),
      })
      .readonly(),
    z.strictObject({ kind: z.literal('execute') }).readonly(),
    z.strictObject({ kind: z.literal('thaw') }).readonly(),
    z
      .strictObject({ kind: z.literal('pull'), to: z.union([z.literal('auraEdge'), finite]) })
      .readonly(),
    // E17: validate.ts holds the fraction to (0, 1] and liveTarget (lead ruling G5; true or
    // left out, as a seated row's seat) to a coinHit's contexts.
    z
      .strictObject({
        kind: z.literal('spendShards'),
        fraction: finite,
        liveTarget: z.literal(true).exactOptional(),
      })
      .readonly(),
    // E17: validate.ts holds rateStep to >= 0, rateMax to (0, 1] and the effect to a waveCleared
    // trigger of interest effects alone (runsAtClear).
    z
      .strictObject({
        kind: z.literal('interest'),
        rateStep: finite.exactOptional(),
        rateMax: finite.exactOptional(),
      })
      .readonly(),
  ]),
);

export const TargetSelectorSchema = exact<TargetSelector>()(
  z
    .strictObject({
      pick: z.enum(TARGET_PICKS),
      ailment: z.enum(STACK_AILMENTS).exactOptional(),
      from: z.enum(SELECTOR_ORIGINS).exactOptional(),
      range: finite.exactOptional(),
      excludeEventTarget: z.boolean().exactOptional(),
      excludeBoss: z.boolean().exactOptional(),
      // validate.ts takes it only as true beside a range.
      spread: z.boolean().exactOptional(),
    })
    .readonly(),
);

export const TriggerSpecSchema = exact<TriggerSpec>()(
  z
    .strictObject({
      on: z.enum(TRIGGER_EVENTS),
      every: finite.exactOptional(),
      when: z.array(ConditionSchema).readonly().exactOptional(),
      target: TargetSelectorSchema.exactOptional(),
      do: z.array(EffectSpecSchema).readonly(),
      killShards: finite.exactOptional(),
    })
    .readonly(),
);

export const ConversionSpecSchema = exact<ConversionSpec>()(
  z
    .strictObject({
      tags: z.array(z.enum(DAMAGE_TAGS)).readonly().exactOptional(),
      to: z.enum(CONVERSION_TARGETS),
      fraction: finite,
    })
    .readonly(),
);

export const RuleSpecSchema = exact<RuleSpec>()(
  z.discriminatedUnion('id', [
    z
      .strictObject({
        id: z.literal('steadyAim'),
        everyNth: finite,
        critMultiplierMore: finite,
        counts: z.enum(['shot', 'attack']),
      })
      .readonly(),
    z.strictObject({ id: z.literal('eternalFlame'), durationMore: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('overload'),
        chainCountMultiplier: finite,
        retentionPenalty: finite,
        chainMore: finite.exactOptional(),
      })
      .readonly(),
    z.strictObject({ id: z.literal('glassCannon'), damageMore: finite }).readonly(),
    z.strictObject({ id: z.literal('farThrow'), every: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('volcano'),
        periodSec: finite,
        radiusMult: finite,
        damageMult: finite,
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('chainBlast'),
        radius: finite,
        damagePct: finite,
        perBomb: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('icicle'), every: finite, damagePct: finite }).readonly(),
    z.strictObject({ id: z.literal('prism'), perPierce: finite, maxBonus: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('sixCoils'),
        coils: finite,
        targets: finite,
        damageMult: finite,
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('frostflame'),
        frostPct: finite,
        burnCapBonus: finite,
        zoneSlow: finite,
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('absoluteZero'),
        globalSlow: finite,
        bossGapSec: finite,
        attackSpeedMore: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('gigantism'), sizeMult: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('blastSpirit'),
        every: finite,
        lifeSec: finite,
        damagePct: finite,
        burnStacks: finite,
        burnDamagePct: finite,
        maxLive: finite,
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('poisonSlow'),
        stacksPer: finite,
        slowPer: finite,
        max: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('lockBeacon') }).readonly(),
    z.strictObject({ id: z.literal('cannon'), rateMult: finite, splash: finite }).readonly(),
    z.strictObject({ id: z.literal('teslaTower'), chains: finite }).readonly(),
    z.strictObject({ id: z.literal('bugSea'), countMult: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('hiveSplit'),
        every: finite,
        lifeSec: finite,
        damagePct: finite,
        maxLive: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('swarmTune'), turrets: finite, dockSecMult: finite }).readonly(),
    z.strictObject({ id: z.literal('colossus'), damagePerMissing: finite }).readonly(),
    z.strictObject({ id: z.literal('hiveExpand'), drones: finite }).readonly(),
    z.strictObject({ id: z.literal('hiveBuild'), turrets: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('queenRole'),
        damageMult: finite,
        sizeMult: finite,
        followBonus: finite,
      })
      .readonly(),
    z
      .strictObject({ id: z.literal('hammerRole'), damageMult: finite, speedMult: finite })
      .readonly(),
    z.strictObject({ id: z.literal('focusFire') }).readonly(),
    z.strictObject({ id: z.literal('outpost'), turretRadius: finite }).readonly(),
    z.strictObject({ id: z.literal('selfDestruct'), radius: finite, damagePct: finite }).readonly(),
    z.strictObject({ id: z.literal('interceptors'), count: finite, radius: finite }).readonly(),
    z
      .strictObject({ id: z.literal('swarmSurge'), periodSec: finite, damageMult: finite })
      .readonly(),
    z.strictObject({ id: z.literal('royalJelly'), lifeMult: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('breed'),
        chance: finite,
        lifeSec: finite,
        damagePct: finite,
        maxLive: finite,
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('motherFactory'),
        periodSec: finite,
        lifeSec: finite,
        damagePct: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('pyreChain'), depth: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('zoneTune'),
        durationMult: finite,
        damageMult: finite,
        radiusMult: finite,
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('flameBee'),
        burnStacks: finite,
        blastRadius: finite,
        blastDamagePct: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('frostBee'), frostPct: finite }).readonly(),
    z
      .strictObject({ id: z.literal('thermalShock'), burnStacks: finite, hitPct: finite })
      .readonly(),
    z
      .strictObject({
        id: z.literal('superconduct'),
        arcs: finite,
        arcDamagePct: finite,
        frostPct: finite,
        shockFrostMore: finite,
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('frostSentry'),
        chance: finite,
        lifeSec: finite,
        maxLive: finite,
        everySec: finite,
        range: finite,
        count: finite,
        spreadDeg: finite,
        damagePct: finite,
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('plasma'),
        arcsPerBlast: finite,
        arcDamagePct: finite,
        shockBurnMore: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('hemorrhage'), maxStacks: finite }).readonly(),
    z.strictObject({ id: z.literal('shatterChain') }).readonly(),
    z.strictObject({ id: z.literal('bulletHell') }).readonly(),
    z.strictObject({ id: z.literal('frozenNoSplit') }).readonly(),
    z.strictObject({ id: z.literal('chainFork'), branches: finite }).readonly(),
    z.strictObject({ id: z.literal('chainRebound'), bounces: finite }).readonly(),
    z.strictObject({ id: z.literal('capacitor'), fromJump: finite, factor: finite }).readonly(),
    z.strictObject({ id: z.literal('comboInertia'), idleKeep: finite }).readonly(),
    z.strictObject({ id: z.literal('endlessCombo') }).readonly(),
    z.strictObject({ id: z.literal('afterimage'), delaySec: finite, damagePct: finite }).readonly(),
    z.strictObject({ id: z.literal('compoundInterest') }).readonly(),
    z.strictObject({ id: z.literal('fuse'), burnStacks: finite, fraction: finite }).readonly(),
    z.strictObject({ id: z.literal('iceChain'), frostPct: finite, frozenMore: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('voltBee'),
        every: finite,
        lifeSec: finite,
        maxLive: finite,
        everySec: finite,
        jumps: finite,
        damagePct: finite,
      })
      .readonly(),
    z
      .strictObject({ id: z.literal('thunderZone'), everySec: finite, damagePct: finite })
      .readonly(),
    z
      .strictObject({ id: z.literal('permafrostGrowth'), growth: finite, maxGrowth: finite })
      .readonly(),
    z.strictObject({ id: z.literal('frostBite'), gain: finite }).readonly(),
    z
      .strictObject({ id: z.literal('eternalNight'), freezeSec: finite, everySec: finite })
      .readonly(),
    z.strictObject({ id: z.literal('vortex'), branches: finite }).readonly(),
    z.strictObject({ id: z.literal('stormEye'), every: finite, damagePct: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('lightningRods'),
        chance: finite,
        jumps: finite,
        damagePct: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('judgment'), everySec: finite, damagePct: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('bulletRain'),
        periodSec: finite,
        durationSec: finite,
        countMult: finite,
      })
      .readonly(),
    z.strictObject({ id: z.literal('barrageFan'), spreadDeg: finite }).readonly(),
    z.strictObject({ id: z.literal('barrageRing'), every: finite, directions: finite }).readonly(),
    z.strictObject({ id: z.literal('clusterShot'), count: finite, chance: finite }).readonly(),
    z
      .strictObject({
        id: z.literal('barrageFocus'),
        bonus: finite,
        when: z.enum(['boss', 'lastAlive']),
      })
      .readonly(),
    z
      .strictObject({
        id: z.literal('stormWeb'),
        damagePct: finite,
        periodSec: finite,
        pairPeriodSec: finite,
      })
      .readonly(),
  ]),
);

/**
 * The schema of each emitter grant kind (src/data/emitters.ts). Typed over the kinds, so a new
 * kind needs its entry here; EmitterGrantSchema joins them. They live here rather than in
 * emitters.ts, which the simulation imports, so that zod stays out of the simulation's modules.
 */
export const GRANT_SCHEMAS = {
  thorns: z
    .strictObject({ kind: z.literal('thorns'), damagePct: finite.exactOptional() })
    .readonly(),
  // validate.ts holds links to 1 or 2, the range above 0 and pairPeriodSec to 0 or more, above
  // 0 only between drones or summons.
  segment: z
    .strictObject({
      kind: z.literal('segment'),
      endpoints: z.enum(['shocked', 'drones', 'summons']),
      links: finite.exactOptional(),
      range: finite.exactOptional(),
      damagePct: finite.exactOptional(),
      shockStacks: finite.exactOptional(),
      periodSec: finite.exactOptional(),
      pairPeriodSec: finite.exactOptional(),
    })
    .readonly(),
  // Any selector; validate.ts rejects the 'player' pick, which has no enemy to strike, and holds
  // the target to the rules of a periodic trigger's, the targets to an integer in [1, 8] and the
  // tags to delivery tags, unique and not empty, as an effect's.
  strike: z
    .strictObject({
      kind: z.literal('strike'),
      name: z.string(),
      periodSec: finite,
      target: TargetSelectorSchema,
      targets: finite.exactOptional(),
      damagePct: finite,
      tags: z.array(z.enum(DAMAGE_TAGS)).readonly().exactOptional(),
      radius: finite.exactOptional(),
      element: z.enum(['cold', 'lightning']).exactOptional(),
      chainJumps: finite.exactOptional(),
      shockStacks: finite.exactOptional(),
    })
    .readonly(),
  // validate.ts holds each count to a whole number, drones + turrets to [1, 24] and both
  // shares above 0.
  drone: z
    .strictObject({
      kind: z.literal('drone'),
      drones: finite.exactOptional(),
      turrets: finite.exactOptional(),
      damagePct: finite.exactOptional(),
      turretDamagePct: finite.exactOptional(),
      name: z.string().exactOptional(),
    })
    .readonly(),
  // validate.ts holds everyNth.n to a whole number of at least 2, the corona's period to at
  // least one pulse and every share above 0.
  aura: z
    .strictObject({
      kind: z.literal('aura'),
      damagePct: finite.exactOptional(),
      everyNth: z.strictObject({ n: finite, mult: finite }).readonly().exactOptional(),
      corona: z.strictObject({ periodSec: finite, damagePct: finite }).readonly().exactOptional(),
    })
    .readonly(),
  // validate.ts holds the ring to 0 or 1, the count to a whole number, the cooldown to at least
  // a tick and the share and the orb's radius above 0.
  orbit: z
    .strictObject({
      kind: z.literal('orbit'),
      ring: finite.exactOptional(),
      count: finite.exactOptional(),
      damagePct: finite.exactOptional(),
      cooldownSec: finite.exactOptional(),
      orbRadius: finite.exactOptional(),
    })
    .readonly(),
  // validate.ts holds the share above 0.
  barrage: z
    .strictObject({ kind: z.literal('barrage'), damagePct: finite.exactOptional() })
    .readonly(),
  // validate.ts holds both above 0 (goldRingIssues).
  goldRing: z
    .strictObject({ kind: z.literal('goldRing'), radius: finite, dropPct: finite })
    .readonly(),
} as const satisfies { readonly [K in GrantKind]: z.ZodType<Extract<EmitterGrant, { kind: K }>> };

export const EmitterGrantSchema = exact<EmitterGrant>()(
  z.discriminatedUnion('kind', [
    GRANT_SCHEMAS.thorns,
    GRANT_SCHEMAS.segment,
    GRANT_SCHEMAS.strike,
    GRANT_SCHEMAS.drone,
    GRANT_SCHEMAS.aura,
    GRANT_SCHEMAS.orbit,
    GRANT_SCHEMAS.barrage,
    GRANT_SCHEMAS.goldRing,
  ]),
);

export const EnemyBehaviourSchema = exact<EnemyBehaviour>()(
  z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('shield'), blockBelowPct: finite }).readonly(),
    z.strictObject({ kind: z.literal('regen'), lifePctPerSec: finite }).readonly(),
    z
      .strictObject({
        kind: z.literal('dash'),
        chargeDist: finite,
        chargeSec: finite,
        dashMult: finite,
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('shoot'),
        stopDist: finite,
        periodSec: finite,
        bulletSpeed: finite,
        bulletDamage: finite,
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('summon'),
        stopDist: finite,
        periodSec: finite,
        enemy: z.enum(ENEMY_IDS),
        count: finite,
        keepWalking: z.boolean().exactOptional(),
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('treasure'),
        orbitDist: finite,
        orbitSec: finite,
        fleeMult: finite,
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('layers'),
        layers: finite,
        burst: z.strictObject({ enemy: z.enum(ENEMY_IDS), count: finite }).readonly(),
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('reflect'),
        periodSec: finite,
        activeSec: finite,
        lifePctPerHit: finite,
        maxLifePctPerSec: finite,
      })
      .readonly(),
    z
      .strictObject({
        kind: z.literal('singularity'),
        layers: finite,
        summon: z
          .strictObject({
            periodSec: finite,
            count: finite,
            pool: z.array(z.enum(ENEMY_IDS)).readonly(),
          })
          .readonly(),
        rage: z
          .strictObject({ speedMult: finite, lifePctPerHit: finite, maxLifePctPerSec: finite })
          .readonly(),
      })
      .readonly(),
  ]),
);

export const EnemyDefSchema = exact<EnemyDef>()(
  z
    .strictObject({
      id: z.enum(ENEMY_IDS),
      shape: z.enum(ENEMY_SHAPES),
      hpMult: finite,
      speed: finite,
      radius: finite,
      contactDamage: finite,
      dropMult: finite,
      cores: finite,
      splitInto: z
        .strictObject({ enemy: z.enum(ENEMY_IDS), count: finite })
        .readonly()
        .exactOptional(),
      color: finite,
      tough: z.boolean(),
      boss: z.boolean(),
      behaviour: EnemyBehaviourSchema.exactOptional(),
    })
    .readonly(),
);

export const SpawnRuleSchema = exact<SpawnRule>()(
  z
    .strictObject({
      enemy: z.enum(ENEMY_IDS),
      fromWave: finite,
      base: finite,
      perWave: finite,
      minCount: finite.exactOptional(),
      maxCount: finite,
    })
    .readonly(),
);

export const V3WaveRulesSchema = exact<V3WaveRules>()(
  z
    .strictObject({
      enemyCap: finite,
      bossRotation: z.array(z.enum(ENEMY_IDS)).readonly(),
      affixes: z.array(z.strictObject({ fromWave: finite, count: finite }).readonly()).readonly(),
      treasure: z
        .strictObject({ enemy: z.enum(ENEMY_IDS), fromWave: finite, every: finite })
        .readonly(),
      finalBoss: z
        .strictObject({ wave: finite, enemy: z.enum(ENEMY_IDS) })
        .readonly()
        .exactOptional(),
    })
    .readonly(),
);

export const WaveTableSchema = exact<WaveTable>()(
  z
    .strictObject({
      rules: z.array(SpawnRuleSchema).readonly(),
      eliteEvery: finite,
      bossEvery: finite,
      spawnDurationSec: finite,
      waveTimerSec: finite,
      v3: V3WaveRulesSchema.exactOptional(),
    })
    .readonly(),
);

export const TalentNodeSchema = exact<TalentNode>()(
  z
    .strictObject({
      id: z.string(),
      kind: z.enum(TALENT_KINDS),
      pos: z.strictObject({ x: finite, y: finite }).readonly(),
      links: z.array(z.string()).readonly(),
      shardCostFactor: finite.exactOptional(),
      coreCost: finite.exactOptional(),
      repeat: z.strictObject({ baseShards: finite, growth: finite }).readonly().exactOptional(),
      modifiers: z.array(ModifierSchema).readonly(),
      rules: z.array(RuleSpecSchema).readonly(),
      triggers: z.array(TriggerSpecSchema).readonly(),
      conversions: z.array(ConversionSpecSchema).readonly(),
      emitters: z.array(EmitterGrantSchema).readonly(),
      archetype: z.enum(TALENT_ARCHETYPES),
      nameKey: z.string(),
      descKey: z.string().exactOptional(),
    })
    .readonly(),
);

export const GameDataSchema = exact<GameData>()(
  z
    .strictObject({
      enemies: z.record(z.enum(ENEMY_IDS), EnemyDefSchema).readonly(),
      waves: WaveTableSchema,
      talents: z.array(TalentNodeSchema).readonly(),
    })
    .readonly(),
);
