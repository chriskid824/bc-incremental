/**
 * Public contract of the run simulation (docs/ARCHITECTURE.md §3–4).
 * The simulation is pure and deterministic: same build + same RunConfig + same input
 * sequence gives the same events and result.
 */

import type { Num } from '../core/num';
import type { Vec2 } from '../core/vec';
import type { EnemyId } from '../data/types';
import type { RuleSpec, SignatureSpec } from '../data/rules';
import type { CharacterId } from '../data/sources';
import type { SourcedRule, StatBlock } from '../data/stats';
import type { EnemyV3 } from './systems/enemyRecord';

export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

/** Logical arena size; the renderer scales it to the screen. The player sits at the center. */
export const ARENA_WIDTH = 1920;
export const ARENA_HEIGHT = 1080;

/** Player collision radius in arena units; an enemy touches the player at this + its radius. */
export const PLAYER_RADIUS = 30;

/** Hard cap on run length (docs/GDD.md §2.1). */
export const MAX_RUN_SECONDS = 180;

/** Full auto is the only mode (docs/GDD.md §2.3); InputFrame is kept for future input. */
export type ControlMode = 'auto';

/** Player input for one tick, in arena coordinates. The simulation does not read it yet. */
export interface InputFrame {
  readonly cursor: Vec2 | null;
  readonly activate: boolean;
}

export const NO_INPUT: InputFrame = { cursor: null, activate: false };

/**
 * A v3 character's run (docs/v3 C6 design D7): its character, which sets the attribution and
 * the center's jump credit (src/sim/build/sources.ts), and its owned nodes' rules, each compiled
 * at its board's source.
 */
export interface CharacterRun {
  readonly id: CharacterId;
  /** The owned nodes' rules, sourced (docs/v3 C6 design D9); RunConfig.rules stays empty. */
  readonly rules: readonly SourcedRule[];
}

export interface RunConfig {
  readonly seed: number;
  readonly stats: StatBlock;
  readonly rules: readonly RuleSpec[];
  /** The signature attack; M1_SIGNATURE (src/data/rules.ts) when omitted. */
  readonly signature?: SignatureSpec;
  /**
   * A v3 character's run, with rules empty and the character's signature
   * (CHARACTER_SIGNATURE); an M1 run when omitted. Never derived from the signature.
   */
  readonly character?: CharacterRun;
  /** First wave of the run (docs/GDD.md §2.2). */
  readonly startWave: number;
  readonly mode: ControlMode;
  /** Optional hard wave cap (demo / M1 prototype). The run ends once this wave is cleared. */
  readonly waveCap?: number;
  /** Defaults to MAX_RUN_SECONDS × TICK_RATE. */
  readonly maxTicks?: number;
  /**
   * The shards the player's wallet held when the run started (webRunConfig, src/meta/web/
   * build.ts), finite and at least 0; 0 when omitted, as on every M1 run. Only shardsHeld reads
   * it (src/sim/systems/globals.ts), × the walletWeight stat (E17, weighWallet), which leaves
   * this field as it is: the run's own shards stay in SimState.shards, and no spend takes from
   * it (spendShards).
   */
  readonly walletShards?: Num;
}

export interface EnemyState {
  readonly id: number;
  readonly type: EnemyId;
  /** Wave this enemy belongs to. */
  readonly wave: number;
  x: number;
  y: number;
  /** Position at the previous tick, for render interpolation. */
  prevX: number;
  prevY: number;
  hp: Num;
  readonly maxHp: Num;
  readonly radius: number;
  /** Number of active burn stacks. */
  burnStacks: number;
  alive: boolean;
  /** Its v3 record, which the renderer and calibration read; null on every enemy of an M1 run. */
  readonly v3: EnemyV3View | null;
}

/** The read-only view of an enemy's v3 record (src/sim/systems/enemyRecord.ts). */
export type EnemyV3View = Readonly<EnemyV3>;

export interface ProjectileState {
  readonly id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  /**
   * Enemy id the projectile homes on. An attack picks the alive enemy nearest to the player
   * that projectiles already in flight are not expected to kill, an elite or boss within
   * FOCUS_RANGE first (src/sim/targeting.ts), else the nearest alive one.
   * If the target dies first, the projectile retargets by the same rule measured from its own
   * position; it fizzles only when no enemy is alive.
   */
  targetId: number;
  /** A steadyAim shot: every hit of it crits. */
  readonly steady: boolean;
  alive: boolean;
}

/**
 * The shot pool (src/sim/systems/shots.ts): every projectile but the volley's homing ones, in
 * typed arrays reused from tick to tick. Slots 0 .. SimState.shotCount − 1 hold the shots in
 * flight, in id order.
 */
export interface ShotPoolState {
  readonly id: Int32Array;
  /** How it moves: 0 straight, 1 homing, 2 lobbed (MOTION_*). */
  readonly motion: Uint8Array;
  /** Its position; a lobbed shot's landing point. */
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Its velocity per tick; a lobbed shot's launch point. */
  readonly vx: Float64Array;
  readonly vy: Float64Array;
  /** The tick it expires; a lobbed shot's landing tick. */
  readonly until: Int32Array;
  /**
   * A lobbed shot's form (LOB_*, src/sim/emitters/lob.ts; land() reads LOB_VOLCANO for its
   * blast), or, for drawing only, FAN_FORM_SINGLE on the one cone of 冰柱's round or 稜鏡's
   * (src/sim/emitters/fan.ts); 0 for the others. Read it with `motion`: 1 is LOB_VOLCANO on a
   * lobbed shot and FAN_FORM_SINGLE on a straight one.
   */
  readonly form: Uint8Array;
  /**
   * The tick it was launched (spawnShot writes ctx.now for every shot). A lobbed shot lands at
   * `until`, so its flight's progress at tick t is (t − launched) / (until − launched): 0 on its
   * launch tick, 1 on its landing tick (lobProgress, src/render/simViews.ts). For render only:
   * nothing in the sim reads it.
   */
  readonly launched: Int32Array;
  /**
   * The fan round a fan's cone belongs to (its serial, from 1); −1 for every other shot, but
   * SPLIT_ROUND (−2) for a barrage rider's shot that splits (src/sim/systems/shots.ts). The
   * pool's own array, read only (V2): render tells a cone from a small shot by it.
   */
  readonly round: Int32Array;
  /**
   * Its payload's damage tags and source index (SimState.sources), as its hits carry them; null
   * for a shot that has ended until the pool compacts. The pool's own array, read only (V2):
   * render draws a shot in its element's or its source's look.
   */
  readonly payload: readonly (PayloadView | null)[];
}

/**
 * What render may read of a payload (V2): its hits' damage tags (src/data/tags.ts) and the index
 * of the source they are credited to, in SimState.sources.
 */
export interface PayloadView {
  readonly tags: number;
  readonly source: number;
}

/**
 * The zone pool (src/sim/systems/zones.ts): the ground zones in typed arrays reused from tick to
 * tick. Slots 0 .. SimState.zoneCount − 1 hold the live zones, in id order.
 */
export interface ZonePoolState {
  readonly id: Int32Array;
  /** Its center. */
  readonly x: Float64Array;
  readonly y: Float64Array;
  readonly radiusSq: Float64Array;
  /** The tick it was created, and the tick it ends. */
  readonly created: Int32Array;
  readonly expiresAt: Int32Array;
  /** 1: a signature zone (the signature attack's own), 0: an effect zone (groundZone). */
  readonly signature: Uint8Array;
  /**
   * The record of the zone in each slot: slot s's zone keeps its terms at record[s] from its
   * creation to its end, while its slot moves as older zones end (ZonePool, src/sim/systems/
   * systemState.ts). Indexed by slot, like the arrays above.
   */
  readonly record: Uint8Array;
  /**
   * The slow each zone holds on the enemies in it (0 for none), indexed by record, not by slot:
   * the zone in slot s holds slow[record[s]] (zoneSlowAt, src/render/simViews.ts). Past the live
   * records, stale.
   */
  readonly slow: Float64Array;
  /**
   * By record, as `slow` (V2, read only, for render's zone looks; src/render/simViews.ts): the
   * source index each zone's hits and terms are credited to (SimState.sources), the frost it adds
   * a pulse (0 for none), the ailment it applies (APPLIED_AILMENTS ordinal, −1 for none), the
   * multiplier of its hits (0: it hits nothing) and its payload's tags and source. Past the live
   * records, stale.
   */
  readonly source: Int16Array;
  readonly frost: Float64Array;
  readonly ailment: Int8Array;
  readonly scale: Float64Array;
  readonly payload: readonly PayloadView[];
}

/**
 * SegmentLinesState.pool: the pool a segment's endpoint ids name. 'enemies' for a shocked
 * segment's (SimState.enemies, EnemyState.id), 'drones' for a segment between drones or summons
 * (SimState.drones, DroneViewState.id).
 */
export type SegmentEndPool = 'enemies' | 'drones';

/**
 * The links of a segment emitter's last judgement (src/sim/systems/segments.ts): link i joins
 * (x1[i], y1[i]) and (x2[i], y2[i]), its endpoints' positions at the judgement, for i < count;
 * past count, stale. count is 0 after a judgement that found fewer than 2 endpoints, and before
 * the first. The judgement may replace the arrays as they grow, so a reader takes them from
 * SimState.segments each frame.
 */
export interface SegmentLinesState {
  readonly count: number;
  readonly x1: Float64Array;
  readonly y1: Float64Array;
  readonly x2: Float64Array;
  readonly y2: Float64Array;
  /**
   * The ids of link i's two endpoints, (x1[i], y1[i])'s in id1[i] and (x2[i], y2[i])'s in
   * id2[i], in the pool `pool` names, written with the coordinates; past count, stale. Render
   * looks them up to draw each end where its endpoint is drawn while it lives (src/render/
   * segmentLines.ts); nothing in the sim reads them.
   */
  readonly id1: Int32Array;
  readonly id2: Int32Array;
  /** The pool id1 and id2 name, fixed for the run by the emitter's endpoints. */
  readonly pool: SegmentEndPool;
}

/** The segments (src/sim/systems/segments.ts) as render and tools read them. */
export interface SegmentViewState {
  /** One per segment emitter, in CompiledBuild.emitters order. */
  readonly lines: readonly SegmentLinesState[];
}

/**
 * DroneViewState.kind: a drone, a turret (a slot that stays in its seat and fires), or a spirit,
 * a timed row a spawnDrone effect appended (C5.7): it dashes and impacts as a drone does, but
 * has no emitter, dock or seat, and leaves when its time is up or its impacts are spent; or a
 * sentry, a seated row (E8: 冰晶哨, 電蜂), a timed row that stands where it appeared, in
 * DRONE_FIXED, and fires its effect's fires.do at the enemy nearest to it until its time is up.
 * The timed rows' kinds come last (≥ DRONE_KIND_SPIRIT).
 */
export const DRONE_KIND_DRONE = 0;
export const DRONE_KIND_TURRET = 1;
export const DRONE_KIND_SPIRIT = 2;
export const DRONE_KIND_SENTRY = 3;
/**
 * DroneViewState.mode: a drone docked at its dock, dashing at its target, hovering where it lost
 * its target, or under 蟲海 where its spent sortie ended, until it may pick again, or flying home
 * to dock; a turret fixed in its seat, as a sentry where it stands (E8); a guard (攔截守衛, E5)
 * orbiting the player on its orbit point, its docked state, which it enters again where it left
 * its orbit. A spirit only dashes or hovers.
 */
export const DRONE_DOCKED = 0;
export const DRONE_DASH = 1;
export const DRONE_HOVER = 2;
export const DRONE_RETURN = 3;
export const DRONE_FIXED = 4;
export const DRONE_GUARD = 5;

/**
 * The drone pool (src/sim/systems/drones.ts) as render and tools read it: the summons of every
 * drone emitter, placed once for the run, then the timed rows as they come and go, in typed
 * arrays. Slots 0 .. SimState.droneCount − 1 hold them in id order.
 */
export interface DroneViewState {
  /** Its entity id, 1 up in slot order: the order the stage steps them in; never reused. */
  readonly id: Int32Array;
  /** DRONE_KIND_*. */
  readonly kind: Uint8Array;
  /** DRONE_DOCKED and the other modes. */
  readonly mode: Uint8Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Its position at the previous tick, for render interpolation and heading. */
  readonly prevX: Float64Array;
  readonly prevY: Float64Array;
  /**
   * The id of the enemy a drone dashes at, or that its sortie ended on while it flies home or,
   * under 蟲海, hovers to pick again, or of a turret's last firing's first target; −1 none.
   */
  readonly targetId: Int32Array;
  /** Its emitter's index in CompiledBuild.emitters; −1 for a timed row (a spirit or sentry). */
  readonly owner: Int16Array;
  /**
   * A drone's dock index k of its emitter's drones, or a turret's index j of its turrets; −1 for
   * a timed row.
   */
  readonly seat: Int16Array;
  /**
   * The size its body is drawn at (E4): the swarm's SwarmParams.sizeMult × its drone's role's
   * sizeMult (巨像, 蜂后), 1 for every other row, turrets, granted drones and spirits alike. Render
   * reads it (src/render/drones.ts); nothing in the sim does, so the impact splash and every
   * output stay as they are.
   */
  readonly size: Float64Array;
}

/**
 * The enemy bullet pool (src/sim/systems/bullets.ts) as render and tools read it: the shooters'
 * bullets in flight, in typed arrays. Slots 0 .. SimState.bulletCount − 1 hold them in id order.
 * The pool grows by replacing its arrays, so a reader takes them from SimState.bullets each tick.
 */
export interface BulletViewState {
  /** Its id, 1 up in the order the bullets were fired: the order the stage steps them in. */
  readonly id: Int32Array;
  readonly x: Float64Array;
  readonly y: Float64Array;
  /** Its position at the previous tick, for render interpolation and its trail. */
  readonly prevX: Float64Array;
  readonly prevY: Float64Array;
}

export interface PlayerState {
  readonly x: number;
  readonly y: number;
  life: number;
  readonly maxLife: number;
  /**
   * Life-like points that take contact damage before life (src/sim/systems/contact.ts
   * damagePlayer); the `shield` effect grants them. 0 unless the build has one.
   */
  shield: number;
}

export interface SimState {
  tick: number;
  /** Wave currently spawning or most recently started. */
  wave: number;
  /** Highest wave whose spawning has started this run. */
  highestWaveReached: number;
  /**
   * Highest wave whose enemies, split children included, are all spawned and gone this run,
   * whether killed or removed on reaching the player.
   */
  highestWaveCleared: number;
  readonly player: PlayerState;
  /** Dense arrays; dead entries may be reused or compacted by the simulation. */
  readonly enemies: EnemyState[];
  readonly projectiles: ProjectileState[];
  /** The other projectiles; the first shotCount slots are in flight. */
  readonly shots: ShotPoolState;
  shotCount: number;
  /** The ground zones; the first zoneCount slots are live. */
  readonly zones: ZonePoolState;
  zoneCount: number;
  /** The segments' links of their last judgements. */
  readonly segments: SegmentViewState;
  /** The drones; the first droneCount slots hold them, docked from tick 0. */
  readonly drones: DroneViewState;
  droneCount: number;
  /** The enemy bullets; the first bulletCount slots are in flight. None in an M1 run. */
  readonly bullets: BulletViewState;
  bulletCount: number;
  /**
   * Currencies collected so far this run (before skip compensation, which meta adds); shards less
   * what spendShards spent (E17), and never the interest, which has its own pool.
   */
  shards: Num;
  /**
   * The run's shards that spendShards effects spent (E17, lead ruling 27), 0 at the start: the
   * sum of every spend's SimState.shards × fraction, in Num and unrounded.
   */
  shardsSpent: Num;
  /**
   * The run's interest pool (利息, gd:501; E17), 0 at the start: the sum of every interest
   * payout (InterestSpec), in Num and unrounded. It never goes into `shards`; shardsHeld counts it
   * only under ◆複利 (BuildFlags.interestHeld), and the settlement credits it to the wallet beside
   * them (RunResult.interestShards).
   */
  interestShards: Num;
  /** The interest payouts so far this run (E17): n, which each payout's rate rises with. */
  interestPayouts: number;
  /**
   * The run's combo stacks now (ComboState.stacks, E19): what the renderer and the HUD read; 0
   * while BuildFlags.combo is off.
   */
  comboStacks: number;
  /** What the renderer draws round the player that no event carries (E19), fixed for the run. */
  readonly rings: PlayerRingsView;
  cores: number;
  finished: boolean;
  /**
   * Damage source ids by index (src/sim/build/sources.ts), as hit events' `source` refers to
   * them; index 0 is 'center'. A run may number more sources as it goes.
   */
  readonly sources: readonly string[];
}

/**
 * The run's rings round the player (E19), set once when the run starts, as the build sizes
 * them: the aura's reach (auraReach, src/sim/build/size.ts) while the build has an aura emitter,
 * 金山's gold ring (goldRingRadius), the combo's full stacks (BuildFlags.comboFull, Infinity
 * never), and each orbit emitter's ring, whose orb o of count sits at the angle
 * 2π × (revPerSec × tick / TICK_RATE + o / count) (src/sim/emitters/orbit.ts). 0, 0, 0 and []
 * when the build has none of them; and 避雷針's rods.
 */
export interface PlayerRingsView {
  readonly auraRadius: number;
  readonly goldRingRadius: number;
  readonly comboFull: number;
  readonly orbits: readonly OrbitView[];
  /** 避雷針's corner rods (LIGHTNING_RODS), none without it. */
  readonly rods: readonly { readonly x: number; readonly y: number }[];
}

/** One orbit emitter's ring (PlayerRingsView.orbits). */
export interface OrbitView {
  readonly radius: number;
  readonly count: number;
  readonly revPerSec: number;
  readonly orbRadius: number;
}

export type EndReason = 'death' | 'timeout' | 'waveCap';

export type SimEvent =
  | { readonly type: 'waveStarted'; readonly wave: number }
  /** Every enemy of the wave is gone, killed or not (see SimState.highestWaveCleared). */
  | { readonly type: 'waveCleared'; readonly wave: number }
  | { readonly type: 'enemySpawned'; readonly enemyId: number; readonly enemy: EnemyId }
  /** `targetId` is the first target; see ProjectileState.targetId for retargeting. */
  | { readonly type: 'attack'; readonly projectileId: number; readonly targetId: number }
  | {
      readonly type: 'hit';
      readonly targetId: number;
      readonly x: number;
      readonly y: number;
      readonly amount: Num;
      /** The instance's damage tags (src/data/tags.ts). */
      readonly tags: number;
      /** Index of the source it is credited to, in SimState.sources. */
      readonly source: number;
      readonly crit: boolean;
      /** 0 for the primary hit, n for the nth chain jump. */
      readonly chainIndex: number;
      /** Chain jump source position (for drawing the arc); null for the primary hit. */
      readonly fromX: number | null;
      readonly fromY: number | null;
    }
  /** A burn stack landed; `stacks` is the target's burn stacks now. */
  | { readonly type: 'ignite'; readonly targetId: number; readonly stacks: number }
  /**
   * Poison, bleed or shock landed; `stacks` is the target's stacks of it now (bleed: 1 in the
   * strongest-only slot, under bleedRings the stacks it holds).
   */
  | {
      readonly type: 'ailmentApplied';
      readonly targetId: number;
      readonly ailment: 'poison' | 'bleed' | 'shock';
      readonly stacks: number;
    }
  /** A burning enemy passed its burn stacks to `targets` enemies nearby (spreadAilment). */
  | {
      readonly type: 'burnSpread';
      readonly enemyId: number;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly targets: number;
    }
  | {
      readonly type: 'burnTick';
      readonly targetId: number;
      readonly x: number;
      readonly y: number;
      readonly amount: Num;
    }
  /**
   * A poisoned enemy passed its poison stacks to `targets` enemies nearby (spreadAilment), or a
   * bleeding one its bleed (血河, E9): `targets` counts the enemies that took it, 0 when every
   * enemy offered kept a stronger bleed or as many stacks; one per run of the effect whose
   * enemy held the ailment, none otherwise.
   */
  | {
      readonly type: 'ailmentSpread';
      readonly ailment: 'poison' | 'bleed';
      readonly enemyId: number;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly targets: number;
    }
  /** A damage-over-time step of poison or bleed, as burnTick is burn's. */
  | {
      readonly type: 'dotTick';
      readonly ailment: 'poison' | 'bleed';
      readonly targetId: number;
      readonly x: number;
      readonly y: number;
      readonly amount: Num;
    }
  /**
   * An enemy's chill meter filled (src/sim/ailments/frost.ts): it froze, or, a boss, its meter
   * emptied without freezing.
   */
  | { readonly type: 'freeze'; readonly targetId: number; readonly boss: boolean }
  /** A frozen enemy died at (x, y) and shattered over `radius`. */
  | { readonly type: 'shatter'; readonly x: number; readonly y: number; readonly radius: number }
  /**
   * An explode or nova effect (src/sim/effects/execute.ts) went off at (x, y) over `radius`,
   * before its hits.
   */
  | {
      readonly type: 'burst';
      readonly kind: 'explode' | 'nova';
      readonly x: number;
      readonly y: number;
      readonly radius: number;
    }
  /**
   * A bomb of the signature attack (src/sim/emitters/lob.ts), shot `id`, was lobbed from
   * (fromX, fromY) to land at (x, y) on tick `landAt`; `form` is its ShotPoolState.form.
   */
  | {
      readonly type: 'lob';
      readonly id: number;
      readonly fromX: number;
      readonly fromY: number;
      readonly x: number;
      readonly y: number;
      readonly landAt: number;
      readonly form: number;
    }
  /**
   * A bomb exploded at (x, y) over `radius`, after its hits and its chain: it hit `count`
   * enemies, the one nearest the point (`primaryId`) as its primary hit; −1 when it hit none.
   */
  | {
      readonly type: 'explosion';
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly primaryId: number;
      readonly count: number;
    }
  /**
   * A ground zone appeared at (x, y), credited to `source`; it lasts until tick `expiresAt`. A
   * signature zone is the signature attack's own.
   */
  | {
      readonly type: 'zone';
      readonly id: number;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly expiresAt: number;
      readonly source: number;
      readonly signature: boolean;
    }
  /** A ground zone ended: it expired, or a newer one evicted it at a cap (src/sim/caps.ts). */
  | { readonly type: 'zoneEnd'; readonly id: number; readonly evicted: boolean }
  /**
   * One pulse, whose hits raise no hit events: `hits` enemies hit for `total` damage in all,
   * `crits` the ids of those it crit. `id` is the zone's for kind 'zone', and the emitter's index
   * (CompiledBuild.emitters) for kind 'segment', one per judgement that found 2 endpoints or
   * more, and for kind 'aura', one per pulse or corona of an aura that hit anything.
   */
  | {
      readonly type: 'pulse';
      readonly kind: 'zone' | 'aura' | 'segment';
      readonly id: number;
      readonly hits: number;
      readonly total: Num;
      readonly crits: readonly number[];
    }
  /**
   * A slashLine effect (src/sim/effects/execute.ts) cut along the line from (x1, y1) to (x2, y2),
   * `width` wide, before its hits.
   */
  | {
      readonly type: 'slash';
      readonly x1: number;
      readonly y1: number;
      readonly x2: number;
      readonly y2: number;
      readonly width: number;
    }
  /** A coinHit effect struck enemy `targetId` at (x, y), before its hit. */
  | { readonly type: 'coin'; readonly x: number; readonly y: number; readonly targetId: number }
  /**
   * A discharge of the signature arc (src/sim/emitters/arc.ts) from its coil `coil` struck enemy
   * `targetId`, before its hit; a discharge at two targets raises one for each, from the next
   * coil.
   */
  | { readonly type: 'discharge'; readonly coil: number; readonly targetId: number }
  /**
   * Drone `droneId` (DroneViewState.id) impacted enemy `targetId` at (x, y), its center, after
   * its hits: `count` enemies were alive within `radius` of the point as it struck, the target
   * among them, and each that was still alive took one hit (none from a spirit of damagePct 0).
   * `droneId` −1: a repeat's impact, or a turret shot's 加農砲 splash around its target (C5.9).
   */
  | {
      readonly type: 'impact';
      readonly droneId: number;
      readonly x: number;
      readonly y: number;
      readonly radius: number;
      readonly targetId: number;
      readonly count: number;
    }
  /**
   * Turret `droneId` (DroneViewState.id) at (x, y) fired homing shots of the shot pool
   * (src/sim/systems/drones.ts), the first at enemy `targetId`: `count` is the shots the firing
   * tried, those PROJECTILE_CAP refused included (the projectilesCapped counter).
   */
  | {
      readonly type: 'turretFire';
      readonly droneId: number;
      readonly x: number;
      readonly y: number;
      readonly targetId: number;
      readonly count: number;
    }
  /**
   * Timed row `droneId` (DroneViewState.id) left the drone pool at (x, y): its time was up
   * ('time') or its impacts were spent ('spent'). Its slot is dropped at the stage's end.
   */
  | {
      readonly type: 'droneExpire';
      readonly droneId: number;
      readonly x: number;
      readonly y: number;
      readonly cause: 'time' | 'spent';
    }
  /**
   * 蜂潮 (SwarmParams.surge, E5): `count` swarm drones were sent at once at enemy `targetId` at
   * (x, y), its center, the densest enemy, their next impact on it × the surge's damageMult.
   */
  | {
      readonly type: 'droneSurge';
      readonly x: number;
      readonly y: number;
      readonly targetId: number;
      readonly count: number;
    }
  | {
      readonly type: 'enemyKilled';
      readonly enemyId: number;
      readonly enemy: EnemyId;
      readonly x: number;
      readonly y: number;
      readonly shards: Num;
      readonly cores: number;
    }
  | {
      readonly type: 'playerHit';
      readonly enemyId: number;
      readonly damage: number;
      readonly lifeLeft: number;
    }
  | { readonly type: 'runEnded'; readonly reason: EndReason }
  /**
   * The player's shield took `amount` of a contact's or a bullet's damage, before life (and
   * before that hit's playerHit or bulletHit); `shieldLeft` remains. Never in an M1 run.
   */
  | { readonly type: 'shieldAbsorbed'; readonly amount: number; readonly shieldLeft: number }
  /**
   * A contact or a bullet brought life to 0 with an extra life left: life is back at `lifeLeft`
   * (REVIVE_LIFE_FRAC of max life) with `livesLeft` remaining. It follows that hit's playerHit or
   * bulletHit, whose lifeLeft is 0. Never in an M1 run.
   */
  | { readonly type: 'revive'; readonly lifeLeft: number; readonly livesLeft: number }
  /**
   * The enemy's defences blocked a hit in full (src/sim/combat/defend.ts blockedHit): `amount`,
   * its damage after takenMult and the modifyDamage hooks, dealt nothing, and it raised no hit
   * event or trigger. A pulse's blocked hits raise none. Never in an M1 run.
   */
  | {
      readonly type: 'hitBlocked';
      readonly targetId: number;
      readonly x: number;
      readonly y: number;
      readonly amount: Num;
      readonly crit: boolean;
    }
  /**
   * A dasher began charging its dash (CHARGING | STOPPED, src/sim/systems/enemyAi.ts): it stands
   * for its charge, then dashes. Never in an M1 run.
   */
  | { readonly type: 'dasherCharge'; readonly enemyId: number }
  /** A dasher's charge ended and its dash began (DASHING). Never in an M1 run. */
  | { readonly type: 'dasherDash'; readonly enemyId: number }
  /**
   * A fleeing treasure left the arena at (x, y): gone without a kill or drops, and without a leak.
   * Never in an M1 run.
   */
  | {
      readonly type: 'treasureEscaped';
      readonly enemyId: number;
      readonly x: number;
      readonly y: number;
    }
  /**
   * Shooter `enemyId` fired bullet `bulletId` (BulletViewState.id) from (x, y), its position,
   * straight at the player (src/sim/systems/bullets.ts). Never in an M1 run.
   */
  | {
      readonly type: 'bulletFired';
      readonly bulletId: number;
      readonly enemyId: number;
      readonly x: number;
      readonly y: number;
    }
  /**
   * Bullet `bulletId` of shooter `enemyId`, of type `enemy`, reached the player while alive, in
   * a contact's playerHit place (src/sim/systems/contact.ts damagePlayer): `damage` reached life
   * past the shield, contactDamageTaken aside, leaving `lifeLeft` (0 on a hit that revives). It
   * is not a leak. Never in an M1 run.
   */
  | {
      readonly type: 'bulletHit';
      readonly bulletId: number;
      readonly enemyId: number;
      readonly enemy: EnemyId;
      readonly damage: number;
      readonly lifeLeft: number;
    }
  /**
   * 節奏閃避 (C7b): bullet `bulletId` of shooter `enemyId`, of type `enemy`, reached the player
   * at bulletDodgeCombo combo stacks or more with the dodge ready, and is gone without a hit
   * (src/sim/systems/bullets.ts): no damage, no shield spent, no tally, no bulletHit or heroHit.
   * Never in an M1 run.
   */
  | {
      readonly type: 'bulletDodged';
      readonly bulletId: number;
      readonly enemyId: number;
      readonly enemy: EnemyId;
    }
  /**
   * 攔截軌道 (C7b): bullet `bulletId` of shooter `enemyId`, of type `enemy`, touched an orb of an
   * orbit emitter and is gone (src/sim/systems/bullets.ts). Never in an M1 run.
   */
  | {
      readonly type: 'bulletBlocked';
      readonly bulletId: number;
      readonly enemyId: number;
      readonly enemy: EnemyId;
    }
  /**
   * Summoner `enemyId` summoned: `count` of its children spawned, the rest skipped at the enemy
   * cap (enemySpawnsSkipped), so 0 when the cap skipped them all. Never in an M1 run.
   */
  | { readonly type: 'summoned'; readonly enemyId: number; readonly count: number }
  /**
   * The 元素護盾 of elite `targetId` broke: hits have taken WARD_BREAK_PCT of its max life off it
   * (src/sim/combat/defend.ts), so ailments applied to it from now on are not shrunk. Once per
   * ward, pushed by `defend` for the hit that broke it, before that hit's own `hit` event. Never
   * in an M1 run.
   */
  | { readonly type: 'wardBroken'; readonly targetId: number }
  /**
   * Onion `enemyId` at (x, y) lost a shell to a lethal hit or damage-over-time step, with
   * `layersLeft` remaining (src/sim/systems/onion.ts): pushed after the damage's own hit,
   * burnTick or dotTick event (a pulse's hit has none) and after its burst's enemySpawned events.
   * While shells remain it lives on at full life; at 0 its enemyKilled follows. Never in an M1
   * run.
   */
  | {
      readonly type: 'onionLayer';
      readonly enemyId: number;
      readonly layersLeft: number;
      readonly x: number;
      readonly y: number;
    }
  /**
   * 奇點 `enemyId` broke a shell and began `phase` (2: summons, 3: rage and reflection) at (x, y)
   * (src/sim/systems/singularity.ts). Never in an M1 run.
   */
  | {
      readonly type: 'singularityPhase';
      readonly enemyId: number;
      readonly phase: number;
      readonly x: number;
      readonly y: number;
    }
  /**
   * 稜鏡 `enemyId` began a reflect window (REFLECTING, src/sim/systems/enemyAi.ts), or ended one.
   * Never in an M1 run.
   */
  | { readonly type: 'reflectStarted'; readonly enemyId: number }
  | { readonly type: 'reflectEnded'; readonly enemyId: number }
  /**
   * A hit on 稜鏡 `enemyId`, of type `enemy`, while it reflected dealt the player its bounded
   * reflection (src/sim/systems/prism.ts) through damagePlayer: `damage` reached life past the
   * shield, leaving `lifeLeft` (0 on a hit that revives). Pushed right after that hit's own `hit`
   * event (a pulse's hit has none). It is not a leak. Never in an M1 run.
   */
  | {
      readonly type: 'reflectHit';
      readonly enemyId: number;
      readonly enemy: EnemyId;
      readonly damage: number;
      readonly lifeLeft: number;
    };

/**
 * Damage totals by kind of instance, for balance reporting: burn, poison and bleed by their
 * kind tag; any other instance is crit if it crit, else chain if it is a chain jump, else hit.
 */
export interface DamageBreakdown {
  readonly hit: Num;
  readonly crit: Num;
  readonly burn: Num;
  readonly chain: Num;
  readonly poison: Num;
  readonly bleed: Num;
}

/**
 * Run counters for the effect, freeze and chain budgets and the spec caps (RunResult.counters,
 * src/sim/caps.ts). They stay 0 until the systems that count them exist
 * (docs/v3/implementation-plan-v3.md §2.4–§2.6, §6); new ones are appended.
 */
export const COUNTER_IDS = [
  /** Effects run from the effect queue. */
  'effectsRun',
  /** Most entries the effect queue held at once. */
  'effectQueuePeak',
  /** Ticks that ended with effects still queued past the per-tick budget. */
  'effectBudgetTicks',
  /** Σ entries carried over to the next tick by the budget. */
  'effectsDeferred',
  /** Entries dropped at the queue's hard cap. */
  'effectsDropped',
  /** Trigger events not dispatched because they came at the maximum depth. */
  'triggerDepthCapped',
  /** Freezes past the rate limit, which froze without running their triggers. */
  'freezePayloadsLimited',
  /** Most ticks in a row that ended with effects carried over (effectBudgetTicks' longest run). */
  'effectBudgetStreakMax',
  /** Chain jumps refused because their attack had dealt CHAIN_HIT_CAP hits. */
  'chainHitCapped',
  /** Most hits one attack dealt, its primary hit included (a gauge). */
  'chainHitsPeak',
  /** Projectiles not fired because PROJECTILE_CAP were already in flight. */
  'projectilesCapped',
  /** Ground zones a newer one evicted at ZONE_CAP, ZONE_SOURCE_CAP or SIGNATURE_ZONE_CAP. */
  'zonesEvicted',
  /** Repeats dropped because REPEAT_CHARGE_CAP were already waiting for the next attack. */
  'repeatChargesDropped',
  /**
   * Extra-jump rolls not made and bounces refused because their attack had added
   * EXTRA_JUMP_CAP jumps.
   */
  'extraJumpsCapped',
  /**
   * chainJump trigger firings refused, drawing nothing, because the trigger had fired
   * CHAIN_JUMP_EVENT_CAP times in the attack.
   */
  'centerEventsCapped',
  /** Drones not placed because the run had placed its summon cap of them (SUMMON_CAP). */
  'summonCapped',
  /**
   * Enemies an orb forgot, oldest first, to remember one more it hit while it remembered
   * ORB_MEMORY of them; each may be hit by that orb again before its cooldown ends.
   */
  'orbMemoryFull',
  /**
   * Wave enemies whose release a v3 run's enemy cap delayed, each counted once, at the first
   * tick it waited (src/sim/systems/spawn.ts releaseEnemies).
   */
  'enemyCapDelayed',
  /**
   * Enemy-made spawns the enemy cap refused (spawnOrSkip, src/sim/systems/spawn.ts): split
   * children, and from C7.4b, C7.6 and C7.7 summons, 增殖 children and onion bursts.
   */
  'enemySpawnsSkipped',
  /**
   * Barrage rider shots not fired because SMALL_SHOT_CAP projectiles were already in flight
   * (src/sim/systems/barrage.ts), one for each shot of an attack's that was refused.
   */
  'barrageCapped',
] as const;
export type CounterId = (typeof COUNTER_IDS)[number];

/**
 * Enemies of one type that reached the player, and their contact damage; or, in
 * RunResult.bulletTakenBy, the bullets of one type's shooters that hit the player and their
 * damage.
 */
export interface ContactTally {
  readonly hits: number;
  readonly damage: number;
}

export interface RunResult {
  readonly startWave: number;
  readonly highestWaveReached: number;
  /** See SimState.highestWaveCleared: enemies that reached the player count as gone. */
  readonly highestWaveCleared: number;
  /**
   * True only when the start wave was cleared by killing: all of its enemies spawned and every
   * one of them, split children included, was killed; none reached the player. Stricter than
   * highestWaveCleared, which also counts a wave whose enemies reached the player. Skip
   * compensation requires it (docs/GDD.md §2.2).
   */
  readonly clearedStartWave: boolean;
  readonly endReason: EndReason;
  readonly ticks: number;
  readonly shards: Num;
  /**
   * The run's interest pool at its end (SimState.interestShards, E17), 0 without an interest
   * effect: the settlement credits it to the wallet beside `shards` (src/meta/settle.ts).
   */
  readonly interestShards: Num;
  readonly cores: number;
  readonly kills: number;
  /**
   * 奇點 was killed (gd:727 「擊敗奇點＝破關」); absent otherwise, so a run without it reads as
   * every run did before it.
   */
  readonly beatSingularity?: true;
  /** Damage dealt, split by kind of instance. `hit` counts non-crit primary hits only. */
  readonly damage: DamageBreakdown;
  /**
   * Damage dealt per source id, in SimState.sources order, every numbered source present. Its
   * total is the breakdown's, summed in another order.
   */
  readonly damageBySource: Readonly<Record<string, Num>>;
  /** Budget and cap counters, every id present. */
  readonly counters: Readonly<Record<CounterId, number>>;
  /** Largest single damage instance this run. */
  readonly maxHit: Num;
  /** Seconds spent in waves where the enemies' standard HP was ≤ 1/10 of the average hit. */
  readonly overkillSeconds: number;
  /** Enemies that reached the player (one playerHit event each); bullets are not leaks. */
  readonly leaks: number;
  /**
   * Their total contact damage, as in the playerHit events (what reached life past
   * contactDamageTaken and the shield): the hit that brings life to 0 counts in full, so this
   * can exceed max life.
   */
  readonly damageTaken: number;
  /** leaks and damageTaken by enemy type; every type is present, zero if it never got through. */
  readonly damageTakenBy: Readonly<Record<EnemyId, ContactTally>>;
  /**
   * The bullets that hit the player and their damage, as in the bulletHit events, by their
   * shooter's type; every type is present, zero in a run without shooters (an M1 run's).
   */
  readonly bulletTakenBy: Readonly<Record<EnemyId, ContactTally>>;
  /**
   * The hits 稜鏡 reflected onto the player and their damage, as in the reflectHit events, by the
   * reflecting enemy's type; every type is present, zero in a run without one (an M1 run's).
   */
  readonly reflectTakenBy: Readonly<Record<EnemyId, ContactTally>>;
  /**
   * Type of the enemy whose contact, bullet or reflected hit brought life to 0 with no extra life
   * left; null unless endReason is 'death'.
   */
  readonly killedBy: EnemyId | null;
}

export interface Simulation {
  readonly state: Readonly<SimState>;
  /**
   * Advance one tick. Returns the events produced this tick. The returned array is reused
   * between calls; copy it if you need to keep it.
   */
  step(input: InputFrame): readonly SimEvent[];
  /** Available once state.finished is true. */
  result(): RunResult;
}
