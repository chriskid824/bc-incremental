/**
 * swarm: 蜂巢's attack as a signature emitter, a drone emitter (src/sim/systems/drones.ts). Its 3
 * drones dock around the player and fly out each at the enemy nearest to it, 3 impacts a sortie:
 * each impact is a center hit of 40% of the damage stat, tagged hit, minion and area, on every
 * enemy within 40 of its target, the target its primary hit, whose chain follows; it is one
 * attack and one shot for steadyAim, and raises the droneImpact center event at its target. Its
 * turret sits between two drones and fires 2 times a second at the base attack speed, each firing
 * projectileCount − 1 homing shots of 75% of the damage stat, tagged hit, minion and projectile,
 * at the nearest enemies: a firing is one attack and each of its shots one shot for steadyAim,
 * and each shot's arrival is a primary hit, whose chain follows. The run reads its drones' and
 * turret's numbers from its SwarmParams (CompiledBuild.signature.swarm), which its rules change,
 * never from its emitter's spec: E4's roles of single drones (蜂后, 重錘), its turret's seat 90
 * from the player (前哨's 220) and its drones' drawn size (巨像) among them.
 */

import type { SignatureSpec } from '../../data/rules';
import { TAG } from '../../data/tags';
import type { SignatureModule } from './module';

export const swarm: SignatureModule<Extract<SignatureSpec, { id: 'swarm' }>> = {
  id: 'swarm',
  emitter: () => ({
    kind: 'drone',
    signature: true,
    source: 'center',
    // 40%, not C5.R's 200%, since its drones go at the enemies nearest to them and on to the next
    // at once (Hoshi 2026-12-13): they impact about 2.8 times as often (npm run balance).
    damagePct: 0.4,
    tags: TAG.hit | TAG.minion | TAG.area,
    chains: true,
    rollsAilments: true,
    canCrit: true,
    // DroneSpec's counts, which the run reads from SwarmParams instead (D17).
    drones: 3,
    turrets: 1,
    // 75%, not C5.R's 80%: the engineer's attack speed ranks reach the turret since 98ceeba, and
    // its drones' nearest pick, so the hive's 10-min front ran a wave and more ahead of the
    // pacing target (npm run checks: 18 of 15 ±15%); its 24 starter ranks still beat wave 5's
    // elite in 85-88% of runs (2026-12-13).
    turretDamagePct: 0.75,
  }),
  compile(b) {
    // A turret's firing is projectileCount − 1 shots: one at the base projectileCount of 2 (F16).
    b.offsetStat('projectileCount', -1);
    b.signature().swarm = {
      drones: 3,
      turrets: 1,
      speed: 600,
      dockSec: 0.5,
      cooldownSec: 0.5,
      impacts: 3,
      splash: 40,
      turretDamagePct: 0.75,
      // No role, the turret's seat and the drones' size as ever: E4's modules change them.
      roles: [],
      turretRadius: 90,
      sizeMult: 1,
      // No 自爆協議, 攔截守衛 or 蜂潮 (E5): their rules set them.
      lastImpact: null,
      guards: null,
      surge: null,
    };
  },
};
