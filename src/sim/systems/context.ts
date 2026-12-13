/**
 * Run context: everything the systems of one run share (docs/v3/implementation-plan-v3.md
 * §2.15). Built once per run by createRunContext: the config-derived constants, the seeded
 * RNG streams, the entity arrays, SimState, the events buffer and the run's counters. Every
 * system is a plain function taking the context as its first parameter.
 */

import type { Num } from '../../core/num';
import { mul, toNumber, ZERO } from '../../core/num';
import type { Rng } from '../../core/rng';
import { createStreams } from '../../core/rng';
import { reachableEnemies } from '../../data/compose';
import { TAG, tagMask } from '../../data/tags';
import { ENEMY_IDS } from '../../data/types';
import type { EnemyDef, EnemyId, GameData } from '../../data/types';
import { doomed } from '../ailments/apply';
import { BOSS_SLOW_CAP_OFFSET } from '../ailments/frost';
import { RingPool } from '../ailments/rings';
import { compileBuild } from '../build/compile';
import type { CompiledBuild } from '../build/compile';
import { statAt, staticInput } from '../build/eval';
import type { EvalInput } from '../build/eval';
import type { ModTable } from '../build/modTable';
import { SCOPED_INDEX } from '../build/modTable';
import { auraReach, countOf, goldRingRadius, sizeOf } from '../build/size';
import {
  ailmentCredit,
  jumpCredit,
  MAX_SOURCES,
  rowKey,
  SOURCE_CLASS_ORDINAL,
} from '../build/sources';
import type { AttributionPolicy, SourceTable } from '../build/sources';
import { SUMMON_CAP } from '../caps';
import { createCenterEventState, FREEZE_PAYLOADS } from '../effects/centerEvents';
import type { CenterEventState } from '../effects/centerEvents';
import { REPEAT } from '../effects/flags';
import { createEffectEntry, createEffectQueue } from '../effects/queue';
import type { EffectEntry, EffectQueue, PendingKill, TriggerState } from '../effects/queue';
import { createSelectionScratch, selectable, strikeSelector } from '../effects/select';
import type { SelectionScratch } from '../effects/select';
import { EVENT } from '../effects/types';
import type { CompiledEffect, CompiledTrigger } from '../effects/types';
import { droneLayout } from '../emitters/drone';
import {
  ALWAYS_IGNITES,
  barrageRider,
  coronaPayload,
  createEmitterRuntime,
  createOrbMemory,
  createPayload,
  emitterInterval,
  emitterPayload,
  iciclePayload,
  IGNORE_ARMOUR,
  IGNORE_SHIELD,
  PRESCALED,
  ROWS,
  SIGNATURE,
  readsCadence,
  SLOT_HIT,
  SLOT_HIT_CRIT,
  shotsInFlight,
  slotRow,
} from '../emitters/types';
import type { ChainBudget, EmitterRuntime, OrbitSpec, Payload } from '../emitters/types';
import type { SpatialGrid } from '../grid';
import type {
  CenterEventScratch,
  HitScratch,
  KillScratch,
  ShotScratch,
  TestModule,
} from '../rules';
import { FOCUS_RANGE, isCovered } from '../targeting';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  DRONE_KIND_TURRET,
  DT,
  MAX_RUN_SECONDS,
  TICK_RATE,
} from '../types';
import type {
  CounterId,
  EnemyState,
  OrbitView,
  PlayerRingsView,
  PlayerState,
  ProjectileState,
  RunConfig,
  RunResult,
  SimEvent,
  SimState,
} from '../types';
import type { EnemyV3 } from './enemyRecord';
import { createEnemyGrid } from './grid';
import { LIGHTNING_RODS } from '../rules/ascendancyB5';
import { createShotPool } from './shots';
import type { ShotHits, ShotPool } from './shots';
import {
  compilePolicy,
  createAffixState,
  createBulletPool,
  createChainState,
  createComboState,
  createDronePool,
  createEnemyAiState,
  createLobState,
  createPlayerDefence,
  createPulseAcc,
  createRepeatState,
  createSegmentState,
  createSplitState,
  createZonePool,
} from './systemState';
import type { ComboLayout, DroneLayout, SystemState } from './systemState';

const DAMAGE = SCOPED_INDEX.damage;
const CRIT_MULTIPLIER = SCOPED_INDEX.critMultiplier;
const ATTACK_SPEED = SCOPED_INDEX.attackSpeed;
const FUSION = SOURCE_CLASS_ORDINAL.fusion;

const HALF_WIDTH = ARENA_WIDTH / 2;
const HALF_HEIGHT = ARENA_HEIGHT / 2;

/** Enemies the shots' box query scratch holds at first (RunContext.candidates). */
const SHOT_SCRATCH = 256;

export interface WaveRecord {
  readonly wave: number;
  /** Enemies of the wave in (shuffled) spawn order. */
  readonly queue: readonly EnemyDef[];
  released: number;
  /**
   * Where the queue's enemies counted in enemyCapDelayed end: the enemy cap has held back those
   * before it that are not released yet (src/sim/systems/spawn.ts). 0 while none waited.
   */
  delayed: number;
  readonly startTick: number;
  /** Released enemies of this wave, split children included, that are still alive. */
  alive: number;
  /** Every enemy is released and gone, killed or not. */
  cleared: boolean;
  /** One of its enemies, split children included, reached the player. */
  leaked: boolean;
  readonly stdHp: number;
  readonly shardsPerStd: number;
}

export interface BurnStack {
  dps: Num;
  /** Tick the stack was applied, and the (possibly fractional) tick it ends. */
  start: number;
  end: number;
  /** Trigger depth of what applied it (src/sim/ailments/records.ts). */
  depth: number;
  /** Source credited with its damage (ailmentCredit), and that source's class. */
  source: number;
  cls: number;
}

export interface Enemy extends EnemyState {
  readonly def: EnemyDef;
  readonly rec: WaveRecord;
  /**
   * Unit vector from the player towards the enemy; the enemy walks it inwards. The enemy AI step
   * turns an orbiting treasure's (src/sim/systems/enemyAi.ts).
   */
  ux: number;
  uy: number;
  /** Distance from the player along (ux, uy). */
  dist: number;
  /**
   * Distance covered per tick, inwards; the enemy AI step sets a v3 behaviour's: 0 while it stands,
   * a dash's, and below 0 for a fleeing treasure, which walks out.
   */
  stepDist: number;
  /** Player radius + enemy radius. */
  readonly contactDist: number;
  readonly burns: BurnStack[];
  /** Damage of stacks that ended or were replaced since the last burn tick. */
  burnPending: Num;
  /**
   * burnPending by the source class of its stacks (center, outer, fusion), kept only when the
   * build's burns can have more than one credit (RunContext.burnMixed); fusion's goes to
   * burnFusionCredit.
   */
  burnPendC: Num;
  burnPendO: Num;
  burnPendF: Num;
  /** The first fusion source whose burn record landed on it; −1 before any. */
  burnFusionCredit: number;
  /** Earliest end tick among the active stacks; Infinity when there are none. */
  burnNextEnd: number;
  /**
   * The last burn tick the ailments system stepped this enemy on (−1 before any), stacks or
   * not: a stack replaced later in that tick has already been paid up to now (addBurn).
   */
  burnSteppedAt: number;
  /**
   * Its DoT rings (src/sim/ailments/rings.ts) by ailment and source class: burn's center, outer
   * and fusion rings, then poison's; −1 for none.
   */
  readonly rings: Int32Array;
  /** Rings it holds; 0 skips them in the DoT step and in doomed. */
  dotRings: number;
  /** Live stacks of its poison rings. */
  poisonStacks: number;
  /**
   * The latest tick a stack in its burn or poison rings ends at; 0 for none. The ailment is held
   * while it is ahead of now (presence, as for burn records), though a ring lasts until its last
   * step.
   */
  burnRingEnd: number;
  poisonRingEnd: number;
  /**
   * Its bleed (src/sim/ailments/bleed.ts), the strongest one applied: damage per second, the
   * tick it started and the tick it ends (0 for none), the credited source, the damage of the
   * bleed it replaced since the last step, and its moving ticks since the last step.
   */
  bleedDps: Num;
  bleedStart: number;
  bleedUntil: number;
  bleedSource: number;
  bleedPending: Num;
  bleedMovedTicks: number;
  /** Shock stacks (src/sim/ailments/shock.ts), all of which wear off at shockUntil. */
  shockStacks: number;
  shockUntil: number;
  /**
   * Its chill meter (src/sim/ailments/frost.ts), 0 to 1 and 0 while frozen (read it through
   * frostMeter); the tick its freeze ends (0 for none); the tick before which frost adds
   * nothing; and the source of the frost that froze it, which its shatter is credited from.
   */
  frost: number;
  frozenUntil: number;
  frostLockUntil: number;
  frostApplier: number;
  /**
   * The slow of the zones it stands in (src/sim/systems/zones.ts), the strongest that is still
   * live, and the tick it lapses.
   */
  zoneSlow: number;
  zoneSlowUntil: number;
  /**
   * The source index of the last zone that marked it for inZone (−1 before any), and the tick
   * the mark lapses.
   */
  zoneSource: number;
  zoneUntil: number;
  /** Serial of the last attack that hit this enemy, so chains skip it. */
  hitMark: number;
  /**
   * Serial of the last segment judgement that marked it to hit (SegmentState.serial,
   * src/sim/systems/segments.ts), so each judgement hits it once.
   */
  segMark: number;
  /** Projectiles in flight towards this enemy (see src/sim/targeting.ts). */
  inbound: number;
  /** Serial of the last volley that targeted this enemy. */
  volleyMark: number;
  /**
   * The tick a fan round's cones aimed at this enemy can reach it (fanTarget,
   * src/sim/emitters/fan.ts); 0 before any.
   */
  fanCoverUntil: number;
  /** An elite or boss: a focus target once within FOCUS_RANGE (src/sim/targeting.ts). */
  readonly tough: boolean;
  /** A boss (targetKind); `tough` without it is an elite. */
  readonly boss: boolean;
  /**
   * Lowest trigger depth of any ailment applied to it, MAX_DEPTH before any: the depth of its
   * damage over time and of a kill by it.
   */
  ailDepth: number;
  /** Depth of the damage that killed it: the hit's, or ailDepth for damage over time. */
  killDepth: number;
  /** What killed it (killedBy): a KILL_KINDS ordinal (src/sim/effects/flags.ts). */
  killKind: number;
  /** Its v3 record (src/sim/systems/enemyRecord.ts): on every enemy of a v3 run, else null. */
  readonly v3: EnemyV3 | null;
}

export interface Projectile extends ProjectileState {
  target: Enemy;
  /** The damage it delivers: its emitter's payload. */
  readonly payload: Payload;
  /** Trigger depth and origin of its damage: 0 and −1 for an emitter's shots. */
  readonly depth: number;
  readonly origin: number;
}

export interface RunContext {
  // ---- Run inputs and constants ----
  readonly data: GameData;
  /**
   * The build compiled for this run (src/sim/build/compile.ts): final stat values, ModTable,
   * sources, flags, the signature attack's parameters and the rule modules' hooks.
   */
  readonly build: CompiledBuild;
  readonly spawnRng: Rng;
  readonly splitRng: Rng;
  readonly combatRng: Rng;
  readonly dropsRng: Rng;
  /** Trigger chance conditions, rolled at dispatch. */
  readonly triggerRng: Rng;
  /** Rolls inside the hits of triggered effects. */
  readonly effectsRng: Rng;
  readonly startWaveNumber: number;
  readonly waveCap: number;
  readonly maxTicks: number;
  readonly spawnTicks: number;
  readonly waveTimerTicks: number;

  // ---- Damage sources (src/sim/build/sources.ts) ----
  /** The run's source ids; index 0 is 'center'. The same object as build.sources. */
  readonly sources: SourceTable;
  /** Who ailment damage is credited to (build.attribution); in M1 every ailment is the center's. */
  readonly attribution: AttributionPolicy;
  /**
   * Source credited with the damage of burn records: the one credit any burn of the build can
   * have (in M1 the signature attack's), unless burnMixed.
   */
  readonly burnCredit: number;
  /**
   * The build's burns can have more than one credit (a fusion's effect that ignites, say): burn
   * records keep their damage per source class (src/sim/ailments/records.ts).
   */
  readonly burnMixed: boolean;

  // ---- Derived stats, clamped as documented in src/data/stats.ts ----
  /**
   * Scoped stats (damage multiplier, crit and ignite chances, crit multiplier) per tag mask and
   * source (rowKey), from the build's scoped and rule-added modifiers, filled on first use; read
   * through statAt (src/sim/build/eval.ts). The same object as build.table.
   */
  readonly table: ModTable;
  readonly burnDamage: number;
  readonly burnTicks: number;
  readonly burnCap: number;
  /** Extra burn stacks on an enemy holding frost (BuildFlags.frostBurnCap, 霜焰); 0 without. */
  readonly frostBurnCap: number;
  /** Burns live in DoT rings (BuildFlags.burnRings, eternalFlame) rather than records. */
  readonly burnRings: boolean;
  readonly poisonDamage: number;
  readonly poisonTicks: number;
  readonly bleedDamage: number;
  readonly bleedTicks: number;
  readonly bleedStationaryMult: number;
  readonly bleedMoveMult: number;
  readonly shockEffect: number;
  readonly shockCap: number;
  readonly shockTicks: number;
  /**
   * Some hit can poison, bleed or shock: the scoped chance or always stat of one of them is not
   * 0 somewhere. Without it, hits skip those rolls, which would draw nothing.
   */
  readonly rollsDots: boolean;
  /**
   * Frost (src/sim/ailments/frost.ts): the slow at a full meter, a normal enemy's and a boss's,
   * and the slow every enemy has (BuildFlags.globalSlow), each 0 to 1; ticks a freeze lasts,
   * then frost adds nothing for frostImmuneTicks; ticks a boss's filled meter stays locked; the
   * extra damage a frozen enemy takes.
   */
  readonly frostSlowCap: number;
  readonly bossFrostSlowCap: number;
  readonly globalSlow: number;
  readonly freezeTicks: number;
  readonly frostImmuneTicks: number;
  readonly bossFrostLockTicks: number;
  readonly frozenDamageTaken: number;
  /** A shatter's share of the victim's max life, and its radius as the build sizes it (sizeOf). */
  readonly shatterDamage: number;
  readonly shatterRadius: number;
  /**
   * Some hit adds frost: frostOnHit or a modifier of it is not 0 somewhere. Without it, hits
   * skip reading it.
   */
  readonly hitsFrost: boolean;
  /**
   * The build has damage conversions (src/sim/combat/convert.ts). Without them, hits skip
   * looking for their rows' conversion parts.
   */
  readonly converts: boolean;
  /**
   * An attack's chain jumps, and its projectiles (the volley's, the lob's bombs, the fan's cones,
   * a turret's shots), after the signature's and the rules' changes, as the build counts them
   * (countOf, src/sim/build/size.ts: halved under 巨大化); the one place each is read.
   */
  readonly chainCount: number;
  readonly chainRetention: number;
  readonly projectileCount: number;
  readonly chainRangeSq: number;
  readonly projectileStep: number;
  readonly shardGain: number;
  readonly coreGain: number;
  /**
   * Average primary hit of the signature attack, for overkill tracking (docs/GDD.md §2.2): its
   * payload's hit and crit rows, crits with the crit row's multiplier.
   */
  readonly expectedHit: number;
  /**
   * Damage a projectile in flight is expected to deal, for targeting: the signature attack's
   * non-crit primary hit when the signature sends shots in flight (volley, lob, fan;
   * shotsInFlight), ZERO otherwise. Only a volley counts its shots in Enemy.inbound, so only a
   * volley's targeting reads it today.
   */
  readonly projectileEstimate: Num;

  // ---- Emitters (src/sim/emitters/) ----
  /**
   * The build's emitters with their payloads and counters; index 0 is the signature attack. The
   * emitter stage walks them in this order, skipping the kinds another stage runs
   * (src/sim/systems/emitters.ts).
   */
  readonly emitters: readonly EmitterRuntime[];
  /**
   * The thorns emitters, in emitter order, which the contact stage runs
   * (src/sim/systems/contact.ts); the segment stage's are in sys.segments.
   */
  readonly thornsEmitters: readonly EmitterRuntime[];

  // ---- Triggers and effects (src/sim/effects/) ----
  /**
   * The input of every stat read and condition check (src/sim/build/eval.ts): hits set its
   * target and chain jump; the contact step sets the player's life fraction once per tick, and
   * the globals step the shards held, the enemies in the aura and the highest-hp enemy's id
   * (src/sim/systems/globals.ts).
   */
  readonly evalInput: EvalInput;
  /** Per trigger index: nthAttack counts, cooldowns, periodic firings. */
  readonly triggerState: TriggerState;
  readonly effectQueue: EffectQueue;
  /**
   * Per effect index, the payload of its hits (explode, nova, detonate, projectiles, slashLine,
   * coinHit, chainBolt) or of the hit its ailments count as (applyAilment), on the effects
   * stream; null for the others. A repeatAttack's repeats take theirs from sys.repeat.
   */
  readonly effectPayloads: readonly (Payload | null)[];
  /** Some hit or crit trigger or onHit hook listens: the hit path dispatches. */
  readonly hitListeners: boolean;
  /** Some ailmentApplied trigger listens: applications dispatch. */
  readonly appliedListeners: boolean;
  /** The shatter triggers, recorded with a frozen victim's shatter, in order. */
  readonly shatterTriggers: Int32Array;
  /**
   * Per credited source index, the payload of shatter hits credited to it, filled on first use
   * (src/sim/effects/execute.ts).
   */
  readonly shatterPayloads: (Payload | null)[];
  /**
   * The freeze payload limit (src/sim/effects/centerEvents.ts); null when no fusion's trigger or
   * hook listens to freezes.
   */
  readonly freezeLimiter: FreezeLimiter | null;
  /**
   * Who listens to each center event, whether its list is read, and the freeze list's query
   * scratch (src/sim/effects/centerEvents.ts).
   */
  readonly centerEvents: CenterEventState;
  /** Triggers on kill or diedWithAilment that run at the kill (transfers), in trigger order. */
  readonly killInline: Int32Array;
  /** The other triggers on kill or diedWithAilment, recorded as pending kills, in order. */
  readonly killPending: Int32Array;
  /** Kills take a snapshot of their flags: kill triggers or onKill hooks exist. */
  readonly killListeners: boolean;
  /** This tick's pending kills: pendingKills[0 .. pendingCount), reused objects. */
  readonly pendingKills: PendingKill[];
  pendingCount: number;
  /** The entry the effect phase runs, and the one a kill's transfer triggers run. */
  readonly effectEntry: EffectEntry;
  readonly inlineEntry: EffectEntry;
  /** Ticks in a row that ended with effects left past the budget. */
  budgetStreak: number;
  /**
   * The enemy the last trigger selector picked (src/sim/effects/select.ts), null for 'player':
   * written by the dispatch gates and read by the same firing right after.
   */
  selected: Enemy | null;
  /** The selection in progress, which selAccept reads (src/sim/effects/select.ts). */
  readonly selection: SelectionScratch;

  // ---- Systems with state of their own (src/sim/systems/systemState.ts) ----
  /**
   * One member per system: the pulse tally, the zone pool, the lob, the repeats, a kill's
   * transfers to its split children, the segments, the general chain path's levels and the
   * drones.
   */
  readonly sys: SystemState;

  // ---- Entities and public state ----
  readonly enemies: Enemy[];
  /** The volley's homing projectiles; every other projectile is in the shot pool. */
  readonly projectiles: Projectile[];
  /** The shot pool (src/sim/systems/shots.ts), also SimState.shots. */
  readonly shots: ShotPool;
  readonly player: PlayerState;
  readonly state: SimState;
  /** Events of the current tick; step() clears it at the start of each tick. */
  readonly events: SimEvent[];
  /** The enemies sorted into cells, rebuilt every tick after movement (systems/grid.ts). */
  readonly grid: SpatialGrid<Enemy>;
  /** The kill the onKill hooks see, refilled at every kill (killEnemy in death.ts). */
  readonly killScratch: KillScratch;
  /** The hit modifyDamage and onHit hooks see (src/sim/combat/hit.ts). */
  readonly hitScratch: HitScratch;
  /** The center event onCenterEvent hooks see (src/sim/effects/centerEvents.ts). */
  readonly centerScratch: CenterEventScratch;
  /** The attack the onAttack hooks see, reset at every attack (countAttack in volley.ts). */
  readonly shotScratch: ShotScratch;
  /** The current attack's chain budget, reset at every attack (src/sim/combat/chain.ts). */
  readonly chainBudget: ChainBudget;
  /**
   * The spreads' scratch list for the targets of one spread (spreadAilment,
   * src/sim/ailments/); only spreads may use it. A kill spreads ailments, so a query whose
   * targets can die needs a list of its own.
   */
  readonly spreadTargets: Enemy[];
  /** The effect executors' scratch list for area targets (src/sim/effects/execute.ts). */
  readonly effectTargets: Enemy[];
  /**
   * The largest radius of an enemy type the run can spawn (reachableEnemies) that is not tough: a
   * straight shot looks for the enemies it can reach in its path's box padded by this
   * (src/sim/systems/shots.ts), and for the tough ones apart.
   */
  readonly shotPad: number;
  /**
   * Grid source indices of a box query's candidates (SpatialGrid.boxIndices), read before any of
   * them is hit; grown by its users to hold every enemy.
   */
  candidates: Int32Array;
  /** The enemies one straight shot's step hits, in hit order (src/sim/systems/shots.ts). */
  readonly shotHits: ShotHits;
  /** The DoT rings of every enemy (src/sim/ailments/rings.ts). */
  readonly rings: RingPool;
  /** The step's damage per credited source of one ailment (src/sim/systems/ailments.ts). */
  readonly dotParts: DotParts;
  /** The parts of the converted hit being dealt (src/sim/combat/convert.ts). */
  readonly hitParts: HitParts;
  /**
   * Some bleed has taken an enemy's slot this run (src/sim/ailments/bleed.ts): until then no
   * enemy bleeds, and movement skips counting bleeding enemies' moves.
   */
  bleedApplied: boolean;
  /**
   * Some frost has reached an enemy's meter this run (src/sim/ailments/frost.ts): until then,
   * without a global slow, movement skips slowing enemies.
   */
  frostApplied: boolean;

  // ---- Waves ----
  /** Started waves that are not cleared yet, in wave order. */
  readonly open: WaveRecord[];
  current: WaveRecord | null;
  /** The start wave, once started; it decides RunResult.clearedStartWave. */
  startRec: WaveRecord | null;

  // ---- Counters ----
  /** The current tick (state.tick). */
  now: number;
  nextEnemyId: number;
  nextProjectileId: number;
  /** Serial of the current attack's chain; enemies it already hit carry it (hitMark). */
  attackSerial: number;
  lastBurnTick: number;
  enemiesDirty: boolean;
  projectilesDirty: boolean;

  // ---- Run tallies (RunResult) ----
  kills: number;
  /** 奇點 was killed this run (RunResult.beatSingularity; src/sim/systems/singularity.ts). */
  singularityKilled: boolean;
  overkillTicks: number;
  damageHit: Num;
  damageCrit: Num;
  damageChain: Num;
  damageBurn: Num;
  damagePoison: Num;
  damageBleed: Num;
  /** Damage dealt per source index (RunResult.damageBySource); see tally in combat/hit.ts. */
  readonly bySource: Num[];
  maxHit: Num;
  /** Contact hits and damage per enemy type (RunResult.damageTakenBy). */
  readonly taken: Record<EnemyId, { hits: number; damage: number }>;
  killedBy: EnemyId | null;
  /** RunResult.counters. */
  readonly counters: Record<CounterId, number>;
  runResult: RunResult | null;

  // ---- Target predicates for grid queries (src/sim/targeting.ts), bound once per run ----
  /**
   * Worth a projectile: not covered by the projectiles in flight, and the burns already on it
   * will not kill it.
   */
  readonly shootable: (enemy: Enemy) => boolean;
  /**
   * shootable for later projectiles of a volley: they spread over other enemies than the
   * volley's earlier ones, except onto a focus target.
   */
  readonly shootableInVolley: (enemy: Enemy) => boolean;
  /** Not hit by the current attack yet, so a chain jump can reach it. */
  readonly chainable: (enemy: Enemy) => boolean;
  /** Accepted by the current trigger selection (selectable in src/sim/effects/select.ts). */
  readonly selAccept: (enemy: Enemy) => boolean;
}

/**
 * The freeze payload limit's state: which triggers (by trigger index) and onCenterEvent hooks
 * (by hook index) are a fusion's, and a ring of the ticks of the last freezes whose fusion
 * payloads ran, `count` of them, the oldest at `next` once full.
 */
export interface FreezeLimiter {
  readonly fusionTrigger: Uint8Array;
  readonly fusionHook: Uint8Array;
  readonly ticks: Float64Array;
  next: number;
  count: number;
}

/**
 * One ailment's damage of one DoT step on one enemy, split by the sources it is credited to:
 * source[0 .. n) and amount[0 .. n).
 */
export interface DotParts {
  n: number;
  readonly source: Int32Array;
  readonly amount: Num[];
}

/**
 * The parts of one converted hit before takenMult and the hooks, in its row's part order: tags
 * mask[0 .. n) and amount[0 .. n), which add up to total.
 */
export interface HitParts {
  n: number;
  readonly mask: Int32Array;
  readonly amount: Num[];
  total: Num;
}

/** Stats that let a hit poison, bleed or shock (RunContext.rollsDots). */
const DOT_ROLL_STATS = [
  'poisonChance',
  'bleedChance',
  'shockChance',
  'poisonAlways',
  'bleedAlways',
  'shockAlways',
] as const;

/** Whole part plus a chance for one more, e.g. 2.3 → 2 or 3 (30%). */
export function rollCount(value: number, roll: (chance: number) => boolean): number {
  const whole = Math.floor(value);
  return whole + (value > whole && roll(value - whole) ? 1 : 0);
}

export const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** Elites and bosses close to the player draw every shot until covered. */
export const focused = (enemy: Enemy): boolean => enemy.tough && enemy.dist <= FOCUS_RANGE;

/**
 * Elites and bosses at any distance: a turret's focus targets under 鎖定信標
 * (BuildFlags.summonEliteFirst, src/sim/systems/drones.ts turretStep).
 */
export const toughFocus = (enemy: Enemy): boolean => enemy.tough;

/**
 * The block a 守護 elite lends the enemies around it (AffixState.guardBlockPct, docs/v3 C7
 * design §2.7): 「盾兵的護盾」, so the run data's shielder shield threshold, 0 for data whose
 * shielder has no shield behaviour.
 */
function guardBlockOf(data: GameData): number {
  const behaviour = data.enemies.shielder.behaviour;
  return behaviour?.kind === 'shield' ? behaviour.blockBelowPct : 0;
}

/**
 * The payload of an effect that hits (explode, nova, detonate, projectiles, slashLine, coinHit,
 * chainBolt), applies an ailment (applyAilment), makes a zone (groundZone) or spawns timed rows
 * (spawnDrone), on the effects stream: its tags and source, no flags, no chain policy, never
 * chaining from an attack (a chainBolt's executor runs its chain, chainGeneral). An applied
 * ailment's damage is that of a hit of the payload, so only its burn row is read. A zone's
 * pulses aggregate their hits, which crit and roll ailments as any hit does, before the zone
 * applies its own terms (src/sim/systems/zones.ts); a zone without damage hits nothing, so its
 * payload rolls none. A timed row's impacts hit as a drone's do, without aggregating
 * (src/sim/systems/drones.ts), and a row without damage (damagePct 0) rolls none either. A
 * detonate's hits deal the damage it hands them as it is (PRESCALED, base 1): no crit, no
 * ailment, no damage row, so its payload draws nothing. A slashLine's base damage is × (1 +
 * critScale × `critChance`), the build's crit chance read once here (A21); a coinHit's payload
 * carries its bypass bits; a chainBolt's shocks each enemy its jumps hit by its shockStacks
 * (Payload.shockOnHit), raises no chainJump, and credits its jumps by the build's `attribution`
 * (jumpCredit: a center chainBolt's to outer.lightning on 熔核, 霜晶 and 蜂巢; docs/v3 C6 design
 * D8).
 */
function effectPayload(
  fx: CompiledEffect,
  rng: Rng,
  critChance: number,
  attribution: AttributionPolicy,
): Payload | null {
  const spec = fx.spec;
  // A shatter's payload depends on its credit (RunContext.shatterPayloads).
  if (fx.tags === 0 || spec.kind === 'shatter') return null;
  const zone = spec.kind === 'groundZone';
  const rows = spec.kind === 'spawnDrone';
  const detonate = spec.kind === 'detonate';
  const hits = spec.kind !== 'applyAilment' && !detonate;
  const critScale = spec.kind === 'slashLine' ? (spec.critScale ?? 0) : 0;
  const coin = spec.kind === 'coinHit';
  return createPayload({
    baseDamage: critScale > 0 ? mul(fx.baseDamage, 1 + critScale * critChance) : fx.baseDamage,
    tags: fx.tags,
    source: fx.source,
    jumpSource: spec.kind === 'chainBolt' ? jumpCredit(attribution, fx.source) : fx.source,
    flags: 0,
    rng,
    chains: false,
    rollsAilments: hits && (!zone || spec.damagePctPerSec > 0) && (!rows || spec.damagePct > 0),
    canCrit: hits,
    damageMode: detonate ? PRESCALED : ROWS,
    aggregate: zone,
    bypass: coin
      ? (spec.ignoreShield === true ? IGNORE_SHIELD : 0) |
        (spec.ignoreArmour === true ? IGNORE_ARMOUR : 0)
      : 0,
    shockOnHit: spec.kind === 'chainBolt' ? (spec.shockStacks ?? 0) : 0,
  });
}

/**
 * The payload of a repeatAttack effect's repeats (RunContext.sys.repeat): repeatPayload at the
 * effect's damagePct. Null for every other effect.
 */
function effectRepeatPayload(fx: CompiledEffect, signature: Payload, rng: Rng): Payload | null {
  const spec = fx.spec;
  return spec.kind === 'repeatAttack' ? repeatPayload(signature, spec.damagePct, rng) : null;
}

/**
 * The payload of a repeat of the signature attack at `share` of its damage (a repeatAttack
 * effect's, and 殘影's echoes, RunContext.sys.repeat): the signature payload's at that share, on
 * the effects stream, flagged SIGNATURE and REPEAT. Its tags, sources and chain policy are the
 * signature's, so it shares its rows. A lob's carries its own fire zone's payload, the
 * signature's 火地 at the same share on the effects stream, which rolls ailments and always
 * ignites as 火地 does, flagged REPEAT too: its pulse hits and their kills fire no repeat (rule
 * 7, Hoshi's Q5/F1).
 */
function repeatPayload(signature: Payload, share: number, rng: Rng): Payload {
  const zone = signature.zoneVariant;
  return createPayload({
    baseDamage: mul(signature.baseDamage, share),
    tags: signature.tags,
    source: signature.source,
    jumpSource: signature.jumpSource,
    flags: SIGNATURE | REPEAT,
    rng,
    chains: signature.chains,
    rollsAilments: signature.rollsAilments,
    canCrit: signature.canCrit,
    damageMode: signature.damageMode,
    policy: signature.policy,
    zoneVariant:
      zone === null
        ? null
        : createPayload({
            baseDamage: mul(zone.baseDamage, share),
            tags: zone.tags,
            source: zone.source,
            flags: ALWAYS_IGNITES | REPEAT,
            rng,
            chains: false,
            rollsAilments: true,
            canCrit: zone.canCrit,
            damageMode: zone.damageMode,
            aggregate: true,
            rowsOf: zone,
          }),
    rowsOf: signature,
  });
}

/**
 * The combo state's layout (ComboLayout) for a run of `build` with `emitters` and the drone
 * rows of `drones`. Each emitter that reads cadence (readsCadence) takes its combo factor at 0
 * stacks from its payload's hit row (SLOT_HIT, filled here), as a hit of it reads that row, only
 * when the build has an attackSpeed modifier per instance (StatBlock.scoped), so no other build
 * fills a row earlier than it did; the emitters whose row holds a scaled one join `scaled`. Each
 * buff effect, in effect order, takes a slot: its factor 1 + more, its window in whole ticks, and
 * the emitters it takes, those that read cadence and whose payload carries all of its tags.
 */
function comboLayout(
  build: CompiledBuild,
  emitters: readonly EmitterRuntime[],
  drones: DroneLayout,
): ComboLayout {
  const count = emitters.length;
  const comboFactor = new Float64Array(count).fill(1);
  const scaled: number[] = [];
  if (build.mods.some((mod) => mod.stat === ATTACK_SPEED)) {
    const table = build.table;
    const atStart = staticInput();
    for (const em of emitters) {
      if (!readsCadence(em.spec)) continue;
      // Row first: filling it may grow, and so replace, the table's arrays.
      const row = slotRow(build, em.payload, SLOT_HIT);
      comboFactor[em.index] = statAt(table, row, ATTACK_SPEED, atStart);
      if (table.dynamic(row, ATTACK_SPEED)) scaled.push(em.index);
    }
  }
  const effects = build.effects;
  const buffSlot = new Int32Array(effects.length).fill(-1);
  const mult: number[] = [];
  const ticks: number[] = [];
  const masks: number[] = [];
  effects.forEach((fx, i) => {
    const spec = fx.spec;
    if (spec.kind !== 'buff') return;
    buffSlot[i] = mult.length;
    mult.push(1 + spec.more);
    ticks.push(Math.round(spec.durationSec * TICK_RATE));
    masks.push(tagMask(spec.tags ?? []));
  });
  const buffMatch = new Uint8Array(mult.length * count);
  masks.forEach((all, b) => {
    for (const em of emitters) {
      if (readsCadence(em.spec) && (em.payload.tags & all) === all) {
        buffMatch[b * count + em.index] = 1;
      }
    }
  });
  // A swarm's drones pick only enemies inside the arena, its turrets any alive one.
  let turret = false;
  for (let r = 0; r < drones.rows; r++) {
    if (drones.kind[r] === DRONE_KIND_TURRET && drones.owner[r] === 0) turret = true;
  }
  return {
    ticks: build.flags.combo || mult.length !== 0,
    inArenaOnly: (emitters[0] as EmitterRuntime).spec.kind === 'drone' && !turret,
    comboFactor,
    scaled: Int32Array.from(scaled),
    buffSlot,
    buffMult: Float64Array.from(mult),
    buffTicks: Float64Array.from(ticks),
    buffMatch,
  };
}

/**
 * Builds the context of one run; the config must already be validated. testModules are for
 * tests only (src/sim/rules/module.ts).
 */
/**
 * The run's rings round the player (SimState.rings, E19) for `build` with `emitters`: the aura's
 * reach while an aura emitter is there, the gold ring, the full combo while the combo counts,
 * and each orbit emitter's ring with its orbs (OrbMemory.n), none of 0 orbs.
 */
function playerRings(build: CompiledBuild, emitters: readonly EmitterRuntime[]): PlayerRingsView {
  const orbits: OrbitView[] = [];
  let aura = false;
  for (const em of emitters) {
    if (em.spec.kind === 'aura') aura = true;
    if (em.spec.kind !== 'orbit' || em.orbs === null || em.orbs.n <= 0) continue;
    const spec = em.spec as OrbitSpec;
    orbits.push({
      radius: spec.radius,
      count: em.orbs.n,
      revPerSec: spec.revPerSec,
      orbRadius: spec.orbRadius,
    });
  }
  const flags = build.flags;
  return {
    auraRadius: aura ? auraReach(build) : 0,
    goldRingRadius: goldRingRadius(build),
    comboFull: flags.combo ? (flags.comboFull ?? flags.comboCap) : 0,
    orbits,
    rods: flags.lightningRods ? LIGHTNING_RODS : [],
  };
}

export function createRunContext(
  config: RunConfig,
  data: GameData,
  testModules: readonly TestModule[] = [],
): RunContext {
  const build = compileBuild(
    config.stats,
    config.rules,
    config.signature,
    testModules,
    config.character ?? null,
  );
  const { values, flags, signature, sources, attribution, table } = build;
  const {
    spawn: spawnRng,
    split: splitRng,
    combat: combatRng,
    drops: dropsRng,
    trigger: triggerRng,
    effects: effectsRng,
    affixes: affixesRng,
    barrage: barrageRng,
  } = createStreams(config.seed);
  const startWaveNumber = config.startWave;

  // The build's chain policy, compiled once for this run's chainRetention: the signature payload
  // carries it, and its repeats (repeatPayload).
  const chainRetention = clamp01(values.chainRetention);
  const policy =
    build.chainPolicy === null ? null : compilePolicy(build.chainPolicy, chainRetention);

  // Emitters fire on the combat stream; the emitter stage runs those of the kinds it steps, the
  // contact stage the thorns, the segment stage the segments and the drone stage the drones. A
  // strike picks its target as a periodic trigger does, from the player, its range × the spread
  // factor when node data marks it (spreadSelector, E3) and a thorns-tagged one's × the thorns
  // factor (strikeSelector, E16), one product; a fan's icicle cones (冰柱) and an
  // aura's corona (日冕) take a payload of their own; an orbit's orbs, counted once for the run
  // and none of 巨大化's four counts (not halved), each remember the enemies they hit. The
  // signature carries the barrage rider (E10a), whose hits roll on the barrage stream.
  const emitters = build.emitters.map((spec, index) => {
    const payload = emitterPayload(build, spec, combatRng, index === 0 ? policy : null);
    return createEmitterRuntime(
      spec,
      payload,
      index,
      emitterInterval(build, spec),
      spec.kind === 'strike'
        ? strikeSelector(
            spec.target,
            build.flags.spreadFactor,
            (spec.tags & TAG.thorns) === 0 ? 1 : build.flags.thornsFactor,
          )
        : null,
      spec.kind === 'fan'
        ? iciclePayload(build, payload)
        : spec.kind === 'aura'
          ? coronaPayload(build, spec, payload)
          : null,
      spec.kind === 'orbit' ? createOrbMemory(spec.count + Math.floor(values.orbitCount)) : null,
      index === 0 ? barrageRider(build, barrageRng) : null,
    );
  });
  // The drone emitters' summons, placed once in emitter order up to the summon cap, which only a
  // test module raises; the drone stage flies them (src/sim/systems/drones.ts).
  let summonCap = SUMMON_CAP;
  for (const module of testModules) summonCap = Math.max(summonCap, module.summonCap ?? 0);
  const layout = droneLayout(build, emitters, summonCap, combatRng, policy);
  const thornsEmitters = emitters.filter((em) => em.spec.kind === 'thorns');
  const signatureEmitter = emitters[0] as EmitterRuntime;
  const signaturePayload = signatureEmitter.payload;
  const combo = comboLayout(build, emitters, layout);
  // 冰霜's and the buffs' factors start at 1, so each cadence starts at its combo factor.
  for (const em of emitters) em.cadence = combo.comboFactor[em.index] as number;

  // Derived stats, clamped as documented in src/data/stats.ts. The estimates read the signature
  // payload's primary hit rows (rows first: filling one may grow the table's arrays).
  const hitRow = slotRow(build, signaturePayload, SLOT_HIT);
  const critRow = slotRow(build, signaturePayload, SLOT_HIT_CRIT);
  const estimate = staticInput();
  const hitMult = statAt(table, hitRow, DAMAGE, estimate);
  const critHitMult = statAt(table, critRow, DAMAGE, estimate);
  const critMultiplier = statAt(table, critRow, CRIT_MULTIPLIER, estimate);
  const forceCritEvery = signature.forceCritEvery;
  const averageCrit = forceCritEvery > 0 ? 1 / forceCritEvery : clamp01(values.critChance);
  const expectedHit =
    toNumber(signaturePayload.baseDamage) *
    ((1 - averageCrit) * hitMult + averageCrit * critMultiplier * critHitMult);

  const projectileEstimate = shotsInFlight(signatureEmitter.spec)
    ? mul(signaturePayload.baseDamage, hitMult)
    : ZERO;

  const enemies: Enemy[] = [];
  const projectiles: Projectile[] = [];
  const shots = createShotPool();
  const zones = createZonePool(build);
  // Its turrets' targets go through ctx.shootable, read once ctx exists.
  const drones = createDronePool(layout, (enemy) => ctx.shootable(enemy));
  // The pairs a segment keeps are sized by the pool's slots.
  const segments = createSegmentState(
    emitters.filter((em) => em.spec.kind === 'segment'),
    drones.rows,
  );
  const bullets = createBulletPool(
    ENEMY_IDS,
    values.reflectBullets > 0,
    values.orbitBlocksBullets > 0 ? emitters.filter((em) => em.spec.kind === 'orbit') : [],
  );
  let shotPad = 0;
  for (const id of reachableEnemies(data)) {
    const def = data.enemies[id];
    if (!def.tough) shotPad = Math.max(shotPad, def.radius);
  }
  const maxLife = flags.maxLife ?? values.maxLife;
  const player = {
    x: HALF_WIDTH,
    y: HALF_HEIGHT,
    life: maxLife,
    maxLife,
    shield: 0,
  };
  const state: SimState = {
    tick: 0,
    wave: startWaveNumber,
    highestWaveReached: 0,
    highestWaveCleared: 0,
    player,
    enemies,
    projectiles,
    shots,
    shotCount: 0,
    zones,
    zoneCount: 0,
    segments,
    drones,
    droneCount: drones.count,
    bullets,
    bulletCount: 0,
    shards: ZERO,
    shardsSpent: ZERO,
    interestShards: ZERO,
    interestPayouts: 0,
    comboStacks: 0,
    rings: playerRings(build, emitters),
    cores: 0,
    finished: false,
    sources: sources.names,
  };
  // Triggers: per-trigger state, the kill lists, and the payloads of effects that hit.
  const { triggers, triggersOn, effects, hooks } = build;
  const nextPeriodic = new Float64Array(triggers.length);
  for (const t of triggers) {
    if (t.periodTicks > 0) nextPeriodic[t.index] = t.periodTicks + (t.index % t.periodTicks);
  }
  const killTriggers = [
    ...(triggersOn[EVENT.kill] as Int32Array),
    ...(triggersOn[EVENT.diedWithAilment] as Int32Array),
  ]
    .sort((a, b) => a - b)
    .map((i) => triggers[i] as CompiledTrigger);
  const killInline = Int32Array.from(killTriggers.filter((t) => t.inline).map((t) => t.index));
  const killPending = Int32Array.from(killTriggers.filter((t) => !t.inline).map((t) => t.index));
  const critChance = clamp01(values.critChance);
  const effectPayloads = effects.map((fx) =>
    effectPayload(fx, effectsRng, critChance, attribution),
  );
  const repeatPayloads = effects.map((fx) => effectRepeatPayload(fx, signaturePayload, effectsRng));
  // 殘影's echoes: a payload and a delay only for a build that sets comboEcho (lead ruling E3).
  const comboEcho = flags.comboEcho;
  const echo =
    comboEcho === null
      ? null
      : {
          payload: repeatPayload(signaturePayload, comboEcho.damagePct, effectsRng),
          ticks: Math.max(1, Math.round(comboEcho.delaySec * TICK_RATE)),
        };
  // Who burn damage can be credited to: the applier of every payload whose hits ignite, an
  // emitter's zone payload among them (Payload.zoneVariant) and the barrage rider's, and of every
  // applyAilment, groundZone and spawnDrone burn. A repeat's payloads have the signature's
  // sources.
  const burnCredits = new Set<number>();
  for (const emitter of emitters) {
    const p = emitter.payload;
    if (p.rollsAilments) burnCredits.add(ailmentCredit(sources, attribution, 'burn', p.source));
    const zone = p.zoneVariant;
    if (zone !== null && zone.rollsAilments) {
      burnCredits.add(ailmentCredit(sources, attribution, 'burn', zone.source));
    }
    const rider = emitter.barrage;
    if (rider !== null) {
      burnCredits.add(ailmentCredit(sources, attribution, 'burn', rider.payload.source));
    }
  }
  effects.forEach((fx, i) => {
    const p = effectPayloads[i];
    const spec = fx.spec;
    const burns =
      (spec.kind === 'applyAilment' || spec.kind === 'groundZone' || spec.kind === 'spawnDrone') &&
      spec.ailment === 'burn';
    if (p !== undefined && p !== null && (p.rollsAilments || burns)) {
      burnCredits.add(ailmentCredit(sources, attribution, 'burn', p.source));
    }
  });
  const burnCredit =
    burnCredits.size === 1
      ? ([...burnCredits][0] as number)
      : ailmentCredit(sources, attribution, 'burn', signaturePayload.source);
  const rollsDots = DOT_ROLL_STATS.some(
    (stat) => values[stat] !== 0 || build.mods.some((mod) => mod.stat === SCOPED_INDEX[stat]),
  );
  const hitListeners =
    (triggersOn[EVENT.hit] as Int32Array).length !== 0 ||
    (triggersOn[EVENT.crit] as Int32Array).length !== 0 ||
    hooks.onHit.length !== 0;
  const hitsFrost =
    values.frostOnHit !== 0 || build.mods.some((mod) => mod.stat === SCOPED_INDEX.frostOnHit);
  // The freeze payload limit gates the fusions' triggers and hooks on freeze.
  const fusionOf = (t: CompiledTrigger): number => (sources.cls[t.source] === FUSION ? 1 : 0);
  const fusionTrigger = Uint8Array.from(triggers, fusionOf);
  const fusionHook = Uint8Array.from(build.hookOwners.onCenterEvent, (i) =>
    fusionOf(triggers[i] as CompiledTrigger),
  );
  const freezeFusions =
    (triggersOn[EVENT.freeze] as Int32Array).some((i) => fusionTrigger[i] === 1) ||
    fusionHook.includes(1);
  const frostSlowCap = clamp01(values.frostSlowCap);

  const taken = {} as Record<EnemyId, { hits: number; damage: number }>;
  for (const id of ENEMY_IDS) taken[id] = { hits: 0, damage: 0 };
  // One literal in COUNTER_IDS order, so the object keeps a hidden class past 20 keys
  // (simulation.perf.test.ts; docs/v3 C5 design §0.4, CD12).
  const counters: Record<CounterId, number> = {
    effectsRun: 0,
    effectQueuePeak: 0,
    effectBudgetTicks: 0,
    effectsDeferred: 0,
    effectsDropped: 0,
    triggerDepthCapped: 0,
    freezePayloadsLimited: 0,
    effectBudgetStreakMax: 0,
    chainHitCapped: 0,
    chainHitsPeak: 0,
    projectilesCapped: 0,
    zonesEvicted: 0,
    repeatChargesDropped: 0,
    extraJumpsCapped: 0,
    centerEventsCapped: 0,
    summonCapped: layout.refused,
    orbMemoryFull: 0,
    enemyCapDelayed: 0,
    enemySpawnsSkipped: 0,
    barrageCapped: 0,
  };

  const ctx: RunContext = {
    data,
    build,
    spawnRng,
    splitRng,
    combatRng,
    dropsRng,
    triggerRng,
    effectsRng,
    startWaveNumber,
    waveCap: config.waveCap ?? Infinity,
    maxTicks: config.maxTicks ?? MAX_RUN_SECONDS * TICK_RATE,
    spawnTicks: data.waves.spawnDurationSec * TICK_RATE,
    waveTimerTicks: data.waves.waveTimerSec * TICK_RATE,

    sources,
    attribution,
    burnCredit,
    burnMixed: burnCredits.size > 1,

    table,
    burnDamage: values.burnDamage,
    burnTicks: Math.max(0, values.burnDuration * TICK_RATE),
    burnCap: Math.max(1, Math.floor(values.burnMaxStacks)),
    frostBurnCap: Math.max(0, Math.floor(flags.frostBurnCap)),
    burnRings: flags.burnRings,
    poisonDamage: values.poisonDamage,
    poisonTicks: Math.max(0, values.poisonDuration * TICK_RATE),
    bleedDamage: values.bleedDamage,
    bleedTicks: Math.max(0, values.bleedDuration * TICK_RATE),
    bleedStationaryMult: values.bleedStationaryMult,
    bleedMoveMult: flags.bleedMoveMult,
    shockEffect: values.shockEffect,
    shockCap: Math.max(0, Math.floor(values.shockMaxStacks)),
    shockTicks: Math.max(0, values.shockDuration * TICK_RATE),
    rollsDots,
    frostSlowCap,
    bossFrostSlowCap: clamp01(values.frostSlowCap - BOSS_SLOW_CAP_OFFSET),
    globalSlow: clamp01(flags.globalSlow),
    freezeTicks: Math.max(0, values.freezeDuration * TICK_RATE),
    frostImmuneTicks: Math.max(0, flags.frostImmuneTicks),
    bossFrostLockTicks: Math.max(0, flags.bossLockTicks, flags.bossMinGapTicks),
    frozenDamageTaken: values.frozenDamageTaken,
    shatterDamage: values.shatterDamage,
    shatterRadius: sizeOf(build, Math.max(0, values.shatterRadius)),
    hitsFrost,
    converts: build.conversions.length !== 0,
    chainCount: countOf(build, Math.max(0, values.chainCount)),
    chainRetention,
    projectileCount: countOf(build, Math.max(1, values.projectileCount)),
    chainRangeSq: Math.max(0, values.chainRange) ** 2,
    projectileStep: values.projectileSpeed * DT,
    shardGain: values.shardGain,
    coreGain: Math.max(0, values.coreGain),
    expectedHit,
    projectileEstimate,

    emitters,
    thornsEmitters,

    // Its run is this context, set once the literal is built.
    evalInput: {
      now: 0,
      target: null,
      chainJump: 0,
      playerLifeFrac: 1,
      comboStacks: 0,
      shardsHeld: 0,
      enemiesInAura: 0,
      highestHpId: 0,
      minionCount: 0,
      ctx: null,
    },
    triggerState: {
      count: new Int32Array(triggers.length),
      readyAt: new Float64Array(triggers.length),
      nextPeriodic,
      capSerial: new Int32Array(triggers.length),
      capCount: new Int32Array(triggers.length),
    },
    effectQueue: createEffectQueue(),
    effectPayloads,
    hitListeners,
    appliedListeners: (triggersOn[EVENT.ailmentApplied] as Int32Array).length !== 0,
    shatterTriggers: triggersOn[EVENT.shatter] as Int32Array,
    shatterPayloads: new Array<Payload | null>(MAX_SOURCES).fill(null),
    freezeLimiter: freezeFusions
      ? {
          fusionTrigger,
          fusionHook,
          ticks: new Float64Array(FREEZE_PAYLOADS),
          next: 0,
          count: 0,
        }
      : null,
    centerEvents: createCenterEventState(build),
    killInline,
    killPending,
    killListeners: killInline.length !== 0 || killPending.length !== 0 || hooks.onKill.length !== 0,
    pendingKills: [],
    pendingCount: 0,
    effectEntry: createEffectEntry(),
    inlineEntry: createEffectEntry(),
    budgetStreak: 0,
    selected: null,
    selection: createSelectionScratch(),
    sys: {
      pulse: createPulseAcc(),
      zones,
      lob: createLobState(),
      repeat: createRepeatState(repeatPayloads, echo),
      split: createSplitState(build),
      segments,
      chain: createChainState(chainRetention),
      drones,
      // A v3 run reads enemyRegen on the untagged center row, filled once here.
      enemyAi: createEnemyAiState(
        data.waves.v3 !== undefined,
        data.waves.v3?.enemyCap ?? Infinity,
        data.waves.v3 !== undefined ? table.row(rowKey(0, 0)) : -1,
        values.toughDropMult,
        values.treasureRate,
        values.dashRepel,
        values.bossHoldSec,
        values.shieldPoolSec,
        ENEMY_IDS,
      ),
      defence: createPlayerDefence(
        values,
        maxLife,
        effects.some((fx) => fx.kind === 'shield'),
      ),
      bullets,
      affixes: createAffixState(affixesRng, guardBlockOf(data)),
      combo: createComboState(combo, emitters.length),
    },

    enemies,
    projectiles,
    shots,
    player,
    state,
    events: [],
    grid: createEnemyGrid(),
    killScratch: { origin: -1, depth: 0, x: 0, y: 0, flags: 0 },
    hitScratch: {
      target: null as unknown as Enemy,
      x: 0,
      y: 0,
      mask: 0,
      source: 0,
      crit: false,
      chainIndex: 0,
      depth: 0,
      origin: -1,
      flags: 0,
      amount: ZERO,
    },
    centerScratch: {
      event: 0,
      depth: 0,
      origin: -1,
      flags: 0,
      target: null,
      x: 0,
      y: 0,
      radius: 0,
      list: [],
      listCount: 0,
      fromX: 0,
      fromY: 0,
      value: ZERO,
    },
    shotScratch: { forceCrit: false },
    chainBudget: { hits: 0, extraJumps: 0, centerEvents: 0 },
    spreadTargets: [],
    effectTargets: [],
    shotPad,
    candidates: new Int32Array(SHOT_SCRATCH),
    shotHits: { t: new Float64Array(SHOT_SCRATCH), enemies: [] },
    rings: new RingPool(),
    dotParts: { n: 0, source: new Int32Array(6), amount: new Array<Num>(6).fill(ZERO) },
    // A hit row has the share that stays a hit and one part per conversion at most.
    hitParts: {
      n: 0,
      mask: new Int32Array(1 + build.conversions.length),
      amount: new Array<Num>(1 + build.conversions.length).fill(ZERO),
      total: ZERO,
    },
    bleedApplied: false,
    frostApplied: false,

    open: [],
    current: null,
    startRec: null,

    now: 0,
    nextEnemyId: 1,
    nextProjectileId: 1,
    attackSerial: 0,
    lastBurnTick: 0,
    enemiesDirty: false,
    projectilesDirty: false,

    kills: 0,
    singularityKilled: false,
    overkillTicks: 0,
    damageHit: ZERO,
    damageCrit: ZERO,
    damageChain: ZERO,
    damageBurn: ZERO,
    damagePoison: ZERO,
    damageBleed: ZERO,
    bySource: new Array<Num>(MAX_SOURCES).fill(ZERO),
    maxHit: ZERO,
    taken,
    killedBy: null,
    counters,
    runResult: null,

    shootable: (enemy) => !isCovered(enemy, projectileEstimate) && !doomed(ctx, enemy),
    // The volley is the signature attack's, the only emitter that fires volleys.
    shootableInVolley: (enemy) =>
      !isCovered(enemy, projectileEstimate) &&
      !((enemy.volleyMark === signatureEmitter.volley && !focused(enemy)) || doomed(ctx, enemy)),
    chainable: (enemy) => enemy.hitMark !== ctx.attackSerial,
    selAccept: (enemy) => selectable(ctx, enemy),
  };
  // A modifier's conditions, checked in stat reads, ask this run's stack caps ('max').
  ctx.evalInput.ctx = ctx;
  return ctx;
}
