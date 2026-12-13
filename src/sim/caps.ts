/**
 * The simulation's spec caps (docs/v3/implementation-plan-v3.md §2.4–§2.6): fixed limits that
 * bound one attack's or one system's work. Each cap counts what it refuses in a RunResult
 * counter (COUNTER_IDS, src/sim/types.ts).
 */

/**
 * Hits of one attack, its primary hit and every chain jump together (src/sim/combat/chain.ts);
 * the jumps it refuses count in chainHitCapped.
 */
export const CHAIN_HIT_CAP = 32;
/**
 * Jumps the build's rules add to one attack's chain, extra jumps (跳電) and bounces (回彈)
 * together (src/sim/combat/policy.ts); an extra-jump roll not made and a bounce refused count
 * in extraJumpsCapped. They count against CHAIN_HIT_CAP too.
 */
export const EXTRA_JUMP_CAP = 2;
/**
 * Times one chainJump trigger fires in one attack (passes, src/sim/effects/dispatch.ts): after
 * that it passes over the attack's later jumps, drawing nothing, each counted in
 * centerEventsCapped.
 */
export const CHAIN_JUMP_EVENT_CAP = 3;
/**
 * Projectiles in flight at once: the volley's homing projectiles and the shot pool's shots
 * together (src/sim/systems/shots.ts). A spawn at the cap is refused and counted in
 * projectilesCapped.
 */
export const PROJECTILE_CAP = 512;
/**
 * The barrage rider's reserve (src/sim/systems/barrage.ts): a small shot is refused while
 * PROJECTILE_CAP − SMALL_SHOT_CAP or fewer slots are left, and counted in barrageCapped, so the
 * rider never starves the signature's own shots and the effects' of the last 128. Every other
 * spawn keeps PROJECTILE_CAP alone.
 */
export const SMALL_SHOT_CAP = 384;
/** Enemies a shot remembers having hit; it passes through them without hitting them again. */
export const SHOT_MEMORY = 16;
/** Ticks a small projectile lives: 2 s. */
export const SMALL_PROJECTILE_TICKS = 120;
/**
 * Enemies a center event's list holds at most (CenterEventScratch.list): a freeze's is the
 * frozen enemy and up to four others near it; explode's, which comes later in C4, the first of
 * the bomb's blast.
 */
export const LIST_MAX = 5;
/**
 * How far from a frozen enemy the others of its freeze's list are (raiseFreeze), before the build
 * sizes it (sizeOf, src/sim/build/size.ts).
 */
export const FREEZE_LIST_RADIUS = 90;
/**
 * Effect zones live at once (groundZone, src/sim/systems/zones.ts). A new zone past it evicts
 * the oldest effect zone, counted in zonesEvicted.
 */
export const ZONE_CAP = 64;
/**
 * Effect zones one source keeps at once; its next one evicts its own oldest. The zones of a
 * groundZone effect with maxLive (E11) count in that effect's own cap instead, at most this.
 */
export const ZONE_SOURCE_CAP = 16;
/** Signature zones live at once, apart from the effect zones; the next evicts the oldest. */
export const SIGNATURE_ZONE_CAP = 16;
/** Ticks between two pulses of a zone: four a second. */
export const PULSE_TICKS = 15;
/**
 * Repeats waiting for the signature attack's next own firing (repeatAttack with timing
 * 'nextAttack', src/sim/effects/execute.ts); one more is dropped and counted in
 * repeatChargesDropped.
 */
export const REPEAT_CHARGE_CAP = 8;
/**
 * Burn stacks that stacksAtLeast 'max' asks for under eternalFlame (BuildFlags.burnRings), where
 * burns live in DoT rings and no cap refuses one (burnCapOf, src/sim/ailments/records.ts).
 */
export const BURN_RINGS_MAX_STACKS = 5;
/**
 * Summons a run places: every drone emitter's drones, in emitter order (the drone pool,
 * src/sim/emitters/drone.ts). The rows past it are refused, counted in summonCapped; only a
 * test module raises it (TestModule.summonCap).
 */
export const SUMMON_CAP = 24;
/**
 * Enemies a drone remembers impacting, each until its same-enemy cooldown ends
 * (src/sim/systems/drones.ts): enough at any attack frequency, as the cooldown is at most
 * DRONE_COOLDOWN_MAX and a drone that leaves a live target picks next on its clock, at most once
 * every PICK_TICKS. Off its clock it picks only past a dead target, whose entry ends then
 * (2026-12-13), besides 蜂潮's surge and a guard's charge start.
 */
export const DRONE_MEMORY = 4;
/**
 * Ticks between two picks of one drone on its clock at the least: 0.5 s, whatever the attack
 * frequency. Past a dead target a drone picks again at once, off its clock (Hoshi 2026-12-13).
 */
export const PICK_TICKS = 30;
/** The longest same-enemy cooldown of a drone, in ticks, which keeps DRONE_MEMORY enough. */
export const DRONE_COOLDOWN_MAX = 90;
/**
 * Turns a second of a guard's orbit (攔截守衛, SwarmParams.guards; src/sim/systems/drones.ts),
 * whatever the attack frequency: its own angle advances by this a tick on its orbit only, and
 * holds while it is away (lead ruling K2-R1).
 */
export const GUARD_REV_PER_SEC = 0.5;
/**
 * Enemies one orb remembers having hit, each until its cooldown ends (src/sim/emitters/orbit.ts);
 * a power of two, so its ring buffer wraps with a mask. An orb that hits one more while it
 * remembers this many forgets the oldest, counted in orbMemoryFull, and may hit that one again
 * before its cooldown ends.
 */
export const ORB_MEMORY = 64;
/**
 * The fastest an orbit's ring turns, in turns a second (環繞球轉速, the orbitSpeed stat; lead
 * ruling 17 on gap-map E8 (d)): compileBuild clamps every orbit emitter's revPerSec to it once a
 * compile (src/sim/build/compile.ts orbitRevPerSec). An orb remembers each enemy it hit for its
 * cooldown (0.5 s at ORBIT_DEFAULTS.cooldownSec, which the speed leaves alone), so the faster it
 * turns, the more enemies it sweeps past in that time: the stress crowd needs at most 30 entries
 * an orb at 1 turn a second and 46 at 2 (docs/v3 C4 design D21 and §7.1), which ORB_MEMORY's
 * 64 holds.
 * The clamp keeps the memory within its size where validation could not, since a build's speed
 * is the sum of its ranks; src/sim/emitters/orbit.test.ts pins the relation.
 */
export const ORBIT_MAX_REV_PER_SEC = 2;
/**
 * The enemy cap is enforced (docs/v3 C7 design §1.8; D31): a v3 run holds at most its data's
 * enemyCap alive (src/sim/systems/spawn.ts), so the web fuzz fails a run that has more alive
 * after a tick (src/meta/web/fuzz.ts). It refuses nothing itself: the cap's counters are
 * enemyCapDelayed and enemySpawnsSkipped.
 */
export const ENEMY_CAP_ENFORCED = true;
