/**
 * Keystone and notable rule changes. Rules are enumerated in code with typed parameters;
 * data files can only reference rules defined here (docs/ARCHITECTURE.md §4.4).
 * Each rule is a module of the simulation (src/sim/rules/). A change that modifiers can
 * express (a tagged chance, an *Always stat, a scaling, notTags) is data instead, like the
 * bridge notables and Searing Crits, and so is one that triggers can express, like Pandemic's
 * spread on death (src/data/talents.ts).
 *
 * The v3 web's tables over rules and signatures live here too (docs/v3 C6 design §3.7, §4.2):
 * each character's signature, its center event and its forms; the rule fields a fusion's
 * coefficient scales; and the chain-policy rules a notable may hold. This module imports types
 * only, so the registries stay outside every value-import cycle.
 */

import type { CharacterId } from './sources';
import type { CenterEvent } from './triggers';

export type RuleSpec =
  /**
   * Every Nth shot crits, or every shot of every Nth attack (counts); no random crits; crit
   * multiplier gets an extra more multiplier.
   */
  | {
      readonly id: 'steadyAim';
      readonly everyNth: number;
      readonly critMultiplierMore: number;
      readonly counts: 'shot' | 'attack';
    }
  /** No burn stack cap; burn duration gets (1 + durationMore). */
  | { readonly id: 'eternalFlame'; readonly durationMore: number }
  /**
   * Chain count × chainCountMultiplier; chain retention reduced by retentionPenalty (absolute);
   * with chainMore, hits delivered by a chain ([chain, hit]) deal (1 + chainMore) more.
   */
  | {
      readonly id: 'overload';
      readonly chainCountMultiplier: number;
      readonly retentionPenalty: number;
      readonly chainMore?: number;
    }
  /** All damage gets (1 + damageMore); max life becomes 1. */
  | { readonly id: 'glassCannon'; readonly damageMore: number }
  /**
   * 遠投 (magmaBomb): every `every`th bomb is thrown at the farthest enemy in the arena instead
   * of a crowded spot. Of several instances, the smallest `every`.
   */
  | { readonly id: 'farThrow'; readonly every: number }
  /**
   * 火山 (magmaBomb): the bombs are thrown every periodSec at the base attack speed instead, each
   * of radiusMult × the radius (its fire zone too) and damageMult × the damage of its explosion
   * hits. The first instance's.
   */
  | {
      readonly id: 'volcano';
      readonly periodSec: number;
      readonly radiusMult: number;
      readonly damageMult: number;
    }
  /**
   * 連環爆 (magmaBomb): an enemy a bomb's explosion kills explodes too, at most perBomb of them a
   * bomb: radius and damagePct of the damage stat. The first instance's.
   */
  | {
      readonly id: 'chainBlast';
      readonly radius: number;
      readonly damagePct: number;
      readonly perBomb: number;
    }
  /**
   * 冰柱 (iceFan): every `every`th round fires one cone of damagePct of the damage stat at its
   * target instead of the fan. Of several instances, the smallest `every`; the first instance's
   * damagePct.
   */
  | { readonly id: 'icicle'; readonly every: number; readonly damagePct: number }
  /**
   * 稜鏡 (iceFan): every round fires one cone at its target that passes through every enemy on
   * its line; each enemy it passed adds perPierce to the factor of its later hits, at most
   * maxBonus. The first instance's.
   */
  | { readonly id: 'prism'; readonly perPierce: number; readonly maxBonus: number }
  /**
   * 六線圈 (triphaseArc): `coils` discharges a second at the base attack speed instead of three,
   * each at `targets` enemies (1 or 2; two distinct ones, picked before either is hit, share one
   * chain) for damageMult × its damage. The first instance's.
   */
  | {
      readonly id: 'sixCoils';
      readonly coils: number;
      readonly targets: number;
      readonly damageMult: number;
    }
  /**
   * 霜焰 (magmaBomb, 火冰's hand core): each bomb explosion adds frostPct chill to the enemies it
   * hits; an enemy holding frost carries burnCapBonus more burn stacks; the fire zones slow the
   * enemies in them by zoneSlow. Frost and the cap bonus add up over instances, the slow takes
   * the largest.
   */
  | {
      readonly id: 'frostflame';
      readonly frostPct: number;
      readonly burnCapBonus: number;
      readonly zoneSlow: number;
    }
  /**
   * 絕對零度 (the ice outer's ★ and 霜晶's): every enemy always carries globalSlow, a freeze leaves
   * no immunity, a boss's freeze events stay at least bossGapSec apart, and attack speed gets
   * (1 + attackSpeedMore). The largest slow and gap; the attack speed factors multiply.
   */
  | {
      readonly id: 'absoluteZero';
      readonly globalSlow: number;
      readonly bossGapSec: number;
      readonly attackSpeedMore: number;
    }
  /**
   * 巨大化 (gd:268): every area radius the build creates, the bomb's included, and the projectiles'
   * hit radius × sizeMult; the four counts (projectiles, ice cones, chain jumps, drones) halved,
   * rounded down, at least 1 (src/sim/rules/gigantism.ts, src/sim/build/size.ts). The first
   * instance's.
   */
  | { readonly id: 'gigantism'; readonly sizeMult: number }
  /**
   * 爆靈 (magmaBomb, 火靈's hand core; gd:525): every `every`-th bomb explosion spawns a timed
   * spirit (spawnDrone) at the explosion that lives lifeSec, dashes at the nearest enemy and
   * impacts it once for damagePct of the damage stat, igniting burnStacks burn stacks on the
   * enemies in its splash, each as a hit of burnDamagePct of the damage stat would ignite it; at
   * most maxLive of one instance's spirits at once. Each instance counts its own bombs.
   */
  | {
      readonly id: 'blastSpirit';
      readonly every: number;
      readonly lifeSec: number;
      readonly damagePct: number;
      readonly burnStacks: number;
      readonly burnDamagePct: number;
      readonly maxLive: number;
    }
  /**
   * 神經毒 (gd:389 「每 5 層毒減速 2%，最多 40%」): an enemy is slowed by slowPer for every
   * stacksPer of its live poison stacks, at most max, as one more source of enemySlow
   * (src/sim/ailments/frost.ts), whose largest slow wins. The first instance's.
   */
  | {
      readonly id: 'poisonSlow';
      readonly stacksPer: number;
      readonly slowPer: number;
      readonly max: number;
    }
  /**
   * 鎖定信標 (the summon outer's answer, gd §4.10): drones and spirits take elites and bosses
   * first once they are in the arena, turrets at any distance (BuildFlags.summonEliteFirst).
   */
  | { readonly id: 'lockBeacon' }
  /**
   * 加農砲 (gd §4.10): turrets fire rateMult as often (BuildFlags.turretRateMult) and their shots
   * hit every enemy within splash of the target (turretSplash). Rates multiply, the largest splash.
   */
  | { readonly id: 'cannon'; readonly rateMult: number; readonly splash: number }
  /** 特斯拉塔 (gd §4.10): a turret's shot chains `chains` times (turretChains); they add up. */
  | { readonly id: 'teslaTower'; readonly chains: number }
  /**
   * 蟲海 (the summon outer's ★, shared with 蜂巢; gd:193): grant and swarm drones × countMult
   * (droneCountMult) and drones that ran out of impacts pick again instead of flying home
   * (dronesStay). The largest countMult.
   */
  | { readonly id: 'bugSea'; readonly countMult: number }
  /**
   * 分巢 (蜂巢's ◆, gd §1.5): every `every`-th kill spawns a timed drone (spawnDrone) at the
   * victim that lives lifeSec, dashes at the enemies farthest from the player and impacts them
   * for damagePct of the damage stat; at most maxLive of the instance's at once. Each instance
   * counts its own kills.
   */
  | {
      readonly id: 'hiveSplit';
      readonly every: number;
      readonly lifeSec: number;
      readonly damagePct: number;
      readonly maxLive: number;
    }
  /**
   * 量產 and 回收 (蜂巢's ◆, gd §1.5): the swarm gets `turrets` more turrets and its dock time ×
   * dockSecMult. Turrets add up, the factors multiply.
   */
  | { readonly id: 'swarmTune'; readonly turrets: number; readonly dockSecMult: number }
  /**
   * 巨像 (蜂巢's ★, gd:192): the swarm keeps one drone, and its impacts deal damagePerMissing more
   * (a more multiplier) for each drone it gave up, ascendancy drones included.
   */
  | { readonly id: 'colossus'; readonly damagePerMissing: number }
  /** 擴巢 (女王, gd §1.5): `drones` more in the swarm. */
  | { readonly id: 'hiveExpand'; readonly drones: number }
  /** 增建 (機械師, gd §1.5): `turrets` more in the swarm. */
  | { readonly id: 'hiveBuild'; readonly turrets: number }
  | {
      readonly id: 'queenRole';
      readonly damageMult: number;
      readonly sizeMult: number;
      readonly followBonus: number;
    }
  | { readonly id: 'hammerRole'; readonly damageMult: number; readonly speedMult: number }
  | { readonly id: 'focusFire' }
  | { readonly id: 'outpost'; readonly turretRadius: number }
  /** 自爆協議 (蜂巢 ◆, gd:183): a sortie's last impact explodes at radius for damagePct (E5). */
  | { readonly id: 'selfDestruct'; readonly radius: number; readonly damagePct: number }
  /** 攔截守衛 (蜂巢 ◆, gd:188): `count` drones orbit at radius and ram charging dashers (E5). */
  | { readonly id: 'interceptors'; readonly count: number; readonly radius: number }
  /** 蜂潮 (蜂巢 threshold, gd:194): every periodSec the swarm dives, ×damageMult (E5). */
  | { readonly id: 'swarmSurge'; readonly periodSec: number; readonly damageMult: number }
  /** 蜂王漿 (女王, gd §1.5): the ascendancy's timed drones live lifeMult as long. */
  | { readonly id: 'royalJelly'; readonly lifeMult: number }
  /**
   * 繁衍 (女王's final, gd §1.5): a kill spawns, with this chance, a timed drone at the victim
   * that lives lifeSec and impacts for damagePct of the damage stat; at most maxLive at once.
   */
  | {
      readonly id: 'breed';
      readonly chance: number;
      readonly lifeSec: number;
      readonly damagePct: number;
      readonly maxLive: number;
    }
  /**
   * 母艦工廠 (機械師's final, gd §1.5): every periodSec each of the swarm's turrets spawns a timed
   * drone at its seat that lives lifeSec and impacts for damagePct of the damage stat.
   */
  | {
      readonly id: 'motherFactory';
      readonly periodSec: number;
      readonly lifeSec: number;
      readonly damagePct: number;
    }
  /**
   * 連環焚燒 (焚化者's final, gd §1.2): an enemy a 焚屍 detonation kills while it burns detonates
   * too, at most `depth` links of a chain.
   */
  | { readonly id: 'pyreChain'; readonly depth: number }
  /**
   * 熔流, 灼地 and 火海 (煉獄, gd §1.2): the bombs' fire zones last durationMult as long, deal
   * damageMult as much a second and are radiusMult as wide. The factors multiply.
   */
  | {
      readonly id: 'zoneTune';
      readonly durationMult: number;
      readonly damageMult: number;
      readonly radiusMult: number;
    }
  /**
   * 焰蜂 (蜂巢's 火召喚 hand core, gd §5.2): every drone impact ignites burnStacks burn stacks on
   * its target, and a burning enemy a signature hit kills explodes, blastRadius around it, for
   * blastDamagePct of the damage stat.
   */
  | {
      readonly id: 'flameBee';
      readonly burnStacks: number;
      readonly blastRadius: number;
      readonly blastDamagePct: number;
    }
  /**
   * 霜蜂 (蜂巢's 冰召喚 hand core, gd §5.2): every drone impact adds frostPct chill to its target,
   * and an impact on a frozen enemy that is no boss shatters it (an execute: the kill while
   * frozen is the shatter).
   */
  | { readonly id: 'frostBee'; readonly frostPct: number }
  /**
   * 熱震 (霜晶's 冰火 hand core, gd §5.2): a freeze ignites burnStacks burn stacks on the frozen
   * enemy (over the freeze's list), and a frozen enemy that is ignited takes a hit of hitPct of
   * the damage stat (src/sim/rules/frostFusions.ts).
   */
  | { readonly id: 'thermalShock'; readonly burnStacks: number; readonly hitPct: number }
  /**
   * 超導 (霜晶's 冰雷 hand core, gd §5.2): a freeze sends a chain bolt through `arcs` enemies near
   * the frozen one (arcDamagePct each, 1 shock stack) and adds frostPct chill to the `arcs`
   * nearest; a shocked enemy gains shockFrostMore more frost (the largest entry's).
   */
  | {
      readonly id: 'superconduct';
      readonly arcs: number;
      readonly arcDamagePct: number;
      readonly frostPct: number;
      readonly shockFrostMore: number;
    }
  /**
   * 冰晶哨 (霜晶's 冰靈 hand core, gd §5.2): a shatter leaves, with `chance`, a sentry standing where
   * it shattered for lifeSec (E8's seated row), at most maxLive at once; every everySec it fires a
   * fan of `count` cones (spreadDeg) of damagePct each at the nearest enemy within `range`.
   */
  | {
      readonly id: 'frostSentry';
      readonly chance: number;
      readonly lifeSec: number;
      readonly maxLive: number;
      readonly everySec: number;
      readonly range: number;
      readonly count: number;
      readonly spreadDeg: number;
      readonly damagePct: number;
    }
  /**
   * 電漿 (熔核's 火雷 hand core, gd §5.2): each bomb explosion sends a one-jump chain bolt of
   * arcDamagePct from each burning enemy it hit at the nearest enemy, at most arcsPerBlast a bomb;
   * a shocked enemy takes shockBurnMore more burn damage (src/sim/rules/lightningFusions.ts).
   */
  | {
      readonly id: 'plasma';
      readonly arcsPerBlast: number;
      readonly arcDamagePct: number;
      readonly shockBurnMore: number;
    }
  /**
   * 雷網蜂 (蜂巢's 雷召喚 hand core, gd §5.2): every pairPeriodSec each drone links to its nearest
   * other drone; every periodSec each enemy on a link takes a hit of damagePct and a shock stack.
   */
  /**
   * 大出血 (the bleed outer's ★, gd §4.3): bleeds stack, at most maxStacks an enemy (bleed rings),
   * and a moving enemy no longer bleeds ×3 (src/sim/rules/hemorrhage.ts).
   */
  | { readonly id: 'hemorrhage'; readonly maxStacks: number }
  /** ◆連鎖碎裂 (霜晶's center, E6): an enemy a shatter kills shatters too (src/sim/rules/shatterFlags.ts). */
  | { readonly id: 'shatterChain' }
  /**
   * ★子彈地獄 (the barrage outer's keystone, gd §4.11, E10a): the rider sends ×2 small shots and
   * they bounce off the arena's edge twice (src/sim/rules/bulletHell.ts).
   */
  | { readonly id: 'bulletHell' }
  /** ◆粉碎 (霜晶's center, E6): an enemy that dies frozen does not split. */
  | { readonly id: 'frozenNoSplit' }
  /**
   * ◆分岔 (雷塔's center, gd §1.4): every jump of the signature's chain splits in `branches`, at
   * every level (lead ruling 3), through the chain policy (src/sim/rules/chainShape.ts).
   */
  | { readonly id: 'chainFork'; readonly branches: number }
  /**
   * ◆回彈 (雷塔's center, gd §1.4): with no other enemy in reach the chain re-hits the enemy it
   * ends on, `bounces` times at most, sharing the +2 extra-jump cap.
   */
  | { readonly id: 'chainRebound'; readonly bounces: number }
  /**
   * ◆蓄電 (雷塔's center, gd §1.4; Hoshi's item 2 default A): from jump fromJump on, each jump
   * keeps `factor` of the jump before instead of chainRetention.
   */
  | { readonly id: 'capacitor'; readonly fromJump: number; readonly factor: number }
  /**
   * ◆慣性 (the combo outer, gd §4.5): without a target the stacks keep idleKeep of themselves each
   * idle second instead of clearing, never below 1 (src/sim/rules/comboRules.ts).
   */
  | { readonly id: 'comboInertia'; readonly idleKeep: number }
  /**
   * ★無盡連擊 (the combo outer, gd §4.5): the stacks have no cap, and a hit on you clears them.
   */
  | { readonly id: 'endlessCombo' }
  /**
   * 殘影 (the combo outer's threshold, gd §4.5): at full combo each attack leaves an afterimage that
   * repeats it delaySec later at damagePct (BuildFlags.comboEcho, C6b.4).
   */
  | { readonly id: 'afterimage'; readonly delaySec: number; readonly damagePct: number }
  /** ◆複利 (the greed outer, gd §4.12, E17b): interest counts toward the shards held. */
  | { readonly id: 'compoundInterest' }
  /**
   * 引信 (雷塔's 雷火 hand core, gd:529): each jump hit of the signature's chain burns its enemy
   * burnStacks stacks; at the end of each of the arc's own discharges whose chain made a jump hit,
   * a detonate of `fraction` of the burn left on the last jump hit's enemy (onChainEnd, E13).
   */
  | { readonly id: 'fuse'; readonly burnStacks: number; readonly fraction: number }
  /**
   * 冰鏈 (雷塔's 雷冰 hand core, gd:530): each jump hit of the signature's chain adds frostPct
   * chill; a jump onto a frozen enemy deals frozenMore more (jumps only, lead ruling 9).
   */
  | { readonly id: 'iceChain'; readonly frostPct: number; readonly frozenMore: number }
  /**
   * 電蜂 (雷塔's 雷靈 hand core, gd:531): every `every`-th signature jump hit (run-wide, ruling
   * 10) seats a bee at that jump's enemy for lifeSec, at most maxLive, that every everySec casts
   * a chain of `jumps` jumps at damagePct (E8's seated row).
   */
  | {
      readonly id: 'voltBee';
      readonly every: number;
      readonly lifeSec: number;
      readonly maxLive: number;
      readonly everySec: number;
      readonly jumps: number;
      readonly damagePct: number;
    }
  /**
   * 雷域's override (雷光, v2 雷暴環, gd:630): every everySec each of the fusion's own zones sends a
   * bolt of damagePct at the first enemy standing in it (src/sim/rules/auraFusions.ts).
   */
  | { readonly id: 'thunderZone'; readonly everySec: number; readonly damagePct: number }
  /**
   * 永凍's override (冰光, v2 永凍, gd:614): an enemy that shatters in one of the fusion's own zones
   * widens the zones the fusion lays this wave by `growth`, at most maxGrowth.
   */
  | { readonly id: 'permafrostGrowth'; readonly growth: number; readonly maxGrowth: number }
  /** 永冬's ◆霜蝕 (gd §1.3): a boss takes frost × (1 + gain) (src/sim/rules/ascendancyB5.ts). */
  | { readonly id: 'frostBite'; readonly gain: number }
  /** 永冬's 永夜: a boss can freeze for freezeSec, at most once every everySec. */
  | { readonly id: 'eternalNight'; readonly freezeSec: number; readonly everySec: number }
  /** 暴風眼's ◆渦流 (gd §1.4): the signature chain's first jump forks into `branches`. */
  | { readonly id: 'vortex'; readonly branches: number }
  /** 暴風眼's 風暴之眼: every `every` chain jumps, a bolt of damagePct on each shocked enemy. */
  | { readonly id: 'stormEye'; readonly every: number; readonly damagePct: number }
  /**
   * 避雷塔's ◆避雷針 and ◆導雷: a primary signature hit has `chance` to set off a chain of `jumps`
   * jumps from the corner rod nearest its target, its hits at damagePct.
   */
  | {
      readonly id: 'lightningRods';
      readonly chance: number;
      readonly jumps: number;
      readonly damagePct: number;
    }
  /** 避雷塔's 天罰: every everySec each shocked boss takes a bolt of damagePct from a rod. */
  | { readonly id: 'judgment'; readonly everySec: number; readonly damagePct: number }
  /**
   * 彈雨 (the barrage outer's threshold, gd §4.11, Q12 A): for the first durationSec of every
   * periodSec, the barrage rider's small shots are ×countMult (src/sim/rules/bulletRain.ts).
   */
  | {
      readonly id: 'bulletRain';
      readonly periodSec: number;
      readonly durationSec: number;
      readonly countMult: number;
    }
  /** ◆扇形 (the barrage outer, E10b): every small shot at one target, over spreadDeg. */
  | { readonly id: 'barrageFan'; readonly spreadDeg: number }
  /** ◆環射 (the barrage outer, E10b): every `every`-th attack fires `directions` shots round. */
  | { readonly id: 'barrageRing'; readonly every: number; readonly directions: number }
  /** ◆子母彈 (the barrage outer, E10b): a small shot's kill splits it into `count`, with `chance`. */
  | { readonly id: 'clusterShot'; readonly count: number; readonly chance: number }
  /** ◆聚焦 (the barrage outer, E10b): while `when` holds, every small shot at it, at 1 + bonus. */
  | {
      readonly id: 'barrageFocus';
      readonly bonus: number;
      readonly when: 'boss' | 'lastAlive';
    }
  | {
      readonly id: 'stormWeb';
      readonly damagePct: number;
      readonly periodSec: number;
      readonly pairPeriodSec: number;
    };

export type RuleId = RuleSpec['id'];

export const RULE_IDS: readonly RuleId[] = [
  'steadyAim',
  'eternalFlame',
  'overload',
  'glassCannon',
  'farThrow',
  'volcano',
  'chainBlast',
  'icicle',
  'prism',
  'sixCoils',
  'frostflame',
  'absoluteZero',
  'gigantism',
  'blastSpirit',
  'poisonSlow',
  'lockBeacon',
  'cannon',
  'teslaTower',
  'bugSea',
  'hiveSplit',
  'swarmTune',
  'colossus',
  'hiveExpand',
  'hiveBuild',
  'queenRole',
  'hammerRole',
  'focusFire',
  'outpost',
  'selfDestruct',
  'interceptors',
  'swarmSurge',
  'royalJelly',
  'breed',
  'motherFactory',
  'pyreChain',
  'zoneTune',
  'flameBee',
  'frostBee',
  'thermalShock',
  'superconduct',
  'frostSentry',
  'plasma',
  'stormWeb',
  'hemorrhage',
  'bulletRain',
  'barrageFan',
  'barrageRing',
  'clusterShot',
  'barrageFocus',
  'bulletHell',
  'shatterChain',
  'frozenNoSplit',
  'chainFork',
  'chainRebound',
  'capacitor',
  'comboInertia',
  'endlessCombo',
  'afterimage',
  'compoundInterest',
  'fuse',
  'iceChain',
  'voltBee',
  'thunderZone',
  'permafrostGrowth',
  'frostBite',
  'eternalNight',
  'vortex',
  'stormEye',
  'lightningRods',
  'judgment',
];

/**
 * A character's signature attack: the emitter at index 0 of the run (src/sim/rules/, SIGNATURES),
 * one member per signature, with its parameters.
 */
export type SignatureSpec =
  /** M1's volley of homing projectiles. */
  | { readonly id: 'm1Volley' }
  /**
   * 熔核's magma bombs: lobbed at the most crowded spots, they explode where they land and each
   * leaves a fire zone (src/sim/emitters/lob.ts).
   */
  | { readonly id: 'magmaBomb' }
  /**
   * 霜晶's ice-cone fan: rounds of straight cones spread over 30° about the target, each through
   * two enemies, that chill what they hit (src/sim/emitters/fan.ts).
   */
  | { readonly id: 'iceFan' }
  /**
   * 雷塔's three-phase arc: discharges that strike the volley's pick of target at any range and
   * chain on from it at once, every hit a lightning chain hit that shocks, its three coils taking
   * turns (src/sim/emitters/arc.ts).
   */
  | { readonly id: 'triphaseArc' }
  /**
   * 蜂巢's swarm: drones that fly out from their docks around the player at the enemies farthest
   * from it and impact them, each impact hitting every enemy within its splash
   * (src/sim/systems/drones.ts).
   */
  | { readonly id: 'swarm' };

export type SignatureId = SignatureSpec['id'];

/** The signature attack of runs that name none (RunConfig.signature). */
export const M1_SIGNATURE: SignatureSpec = { id: 'm1Volley' };

/** Each character's signature attack (CharacterDef.signature; implementation-plan-v3 §2.13). */
export const CHARACTER_SIGNATURE: Readonly<Record<CharacterId, Exclude<SignatureId, 'm1Volley'>>> =
  {
    fire: 'magmaBomb',
    ice: 'iceFan',
    lightning: 'triphaseArc',
    summon: 'swarm',
  };

/** The center event each character signature raises: the event of every template fusion core. */
export const SIGNATURE_EVENT: Readonly<Record<Exclude<SignatureId, 'm1Volley'>, CenterEvent>> = {
  magmaBomb: 'explode',
  iceFan: 'freeze',
  triphaseArc: 'chainJump',
  swarm: 'droneImpact',
};

/**
 * The form rules each signature takes (src/sim/rules/lobForms.ts, fanForms.ts, sixCoils.ts); web
 * validation rejects a form on another character's nodes.
 */
export const SIGNATURE_FORMS: Readonly<Record<SignatureId, readonly RuleId[]>> = {
  m1Volley: [],
  magmaBomb: ['farThrow', 'volcano', 'chainBlast'],
  iceFan: ['icicle', 'prism'],
  triphaseArc: ['sixCoils'],
  swarm: ['swarmTune', 'colossus'],
};

/** How a fusion's coef scales a rule field: pct and mult × coef, chance min(1, p × coef). */
export type CoefFieldKind = 'pct' | 'mult' | 'chance';

/**
 * The fields of each rule's spec that a fusion's coefficient scales, when the rule sits on a
 * fusion board (a hand fusion's core, or 冰光's and 雷光's added rules). A rule with no entry is
 * not scaled. Each hand module's entry lands with the module.
 */
export const RULE_COEF_FIELDS: {
  readonly [K in RuleId]?: Readonly<
    Partial<Record<keyof Extract<RuleSpec, { id: K }> & string, CoefFieldKind>>
  >;
} = {
  // 霜焰: the chill and the zone's slow scale; the burn cap bonus is a whole stack count.
  frostflame: { frostPct: 'chance', zoneSlow: 'chance' },
  // 焰蜂: the explosion's hit scales; the burn stacks and the radius are not shares.
  flameBee: { blastDamagePct: 'pct' },
  // 霜蜂: the chill scales; the shatter on a frozen enemy is all or nothing.
  frostBee: { frostPct: 'chance' },
  // 熱震: the ignited frozen enemy's hit scales; the burn stacks are a whole count.
  thermalShock: { hitPct: 'pct' },
  // 超導: the bolt and the chill scale; the arc count and the shocked frost factor do not.
  superconduct: { arcDamagePct: 'pct', frostPct: 'chance' },
  // 冰晶哨: the chance and the sentry's cones scale; its life and cap do not.
  frostSentry: { chance: 'chance', damagePct: 'pct' },
  // 電漿: the bolts and the shocked burn bonus scale; the arc cap is a whole count.
  plasma: { arcDamagePct: 'pct', shockBurnMore: 'pct' },
  // 雷網蜂: the link's hit scales; its timing does not.
  stormWeb: { damagePct: 'pct' },
  // 引信: the detonate's share scales; the burn stacks are a whole count.
  fuse: { fraction: 'chance' },
  // 冰鏈: the chill and the frozen bonus scale.
  iceChain: { frostPct: 'chance', frozenMore: 'pct' },
  // 電蜂: the bee's chain scales; its count, life and cap do not.
  voltBee: { damagePct: 'pct' },
  // 雷域: the zone bolt scales; its timing does not.
  thunderZone: { damagePct: 'pct' },
  // 永凍: the growth scales; its ceiling does not.
  permafrostGrowth: { growth: 'pct' },
};

/**
 * `spec` with the fields its `fields` entry lists scaled by `coef`: pct and mult × coef, chance
 * min(1, p × coef); a listed field the spec leaves out stays out. `spec` itself at coef 1 or for
 * an id with no entry. A fusion board's rules compile from the scaled spec, so a rule module never
 * sees the coefficient and can neither forget it nor apply it twice.
 */
export function scaleRuleSpec<S extends RuleSpec>(
  spec: S,
  coef: number,
  fields = RULE_COEF_FIELDS,
): S {
  const entry = fields[spec.id] as Readonly<Record<string, CoefFieldKind>> | undefined;
  if (coef === 1 || entry === undefined) return spec;
  const scaled: Record<string, unknown> = { ...spec };
  for (const [field, kind] of Object.entries(entry)) {
    const value = scaled[field];
    if (typeof value !== 'number') continue; // an optional field left out stays out
    scaled[field] = kind === 'chance' ? Math.min(1, value * coef) : value * coef;
  }
  return scaled as S;
}

/**
 * The rule ids web validation admits on a ◆ (kind notable or asc) beyond a center's forms: the
 * chain policies, which no data member can write, only a rule module through
 * BuildCompiler.chainPolicy. Each chain-policy module adds its id when it lands.
 */
export const POLICY_RULES: readonly RuleId[] = ['chainFork', 'chainRebound', 'capacitor', 'vortex'];

/**
 * The other rule ids web validation admits on a ◆ (kind notable or asc): a ◆ whose effect no data
 * member can write, only its rule module, as 神經毒's poison-stack slow (gd:389). Each such module
 * adds its id when it lands.
 */
export const NOTABLE_RULES: readonly RuleId[] = [
  'poisonSlow',
  'lockBeacon',
  'cannon',
  'teslaTower',
  'hiveSplit',
  'hiveExpand',
  'hiveBuild',
  'queenRole',
  'hammerRole',
  'focusFire',
  'outpost',
  'selfDestruct',
  'interceptors',
  'swarmSurge',
  'royalJelly',
  'zoneTune',
  'bulletRain',
  'barrageFan',
  'barrageRing',
  'clusterShot',
  'barrageFocus',
  'shatterChain',
  'frozenNoSplit',
  'frostBite',
  'lightningRods',
  'comboInertia',
  'afterimage',
  'compoundInterest',
];
