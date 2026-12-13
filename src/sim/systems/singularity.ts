/**
 * 奇點, the final boss (gd:725 「三階段：旋轉護盾片（要打碎才打得到本體）→ 每 5 秒召喚一組隨機敵人
 * → 狂暴並反射擊中傷害」): a def with a `singularity` behaviour spawns as the onion does, one shell's
 * share of its hpMult and its record's layersLeft at its layer count (3), and each shell is a
 * phase. Its shells break as the onion's do (onionBreak, src/sim/systems/onion.ts, which hands a
 * singularity here): a lethal hit or damage-over-time step with a shell left starts the next
 * phase at full life, the damage past the shell discarded, and the last one kills.
 *
 * - Phase 1 (layersLeft 3): its shield shards halve every hit (ARMOURED, from its record,
 *   src/sim/systems/enemyRecord.ts); it walks in.
 * - Phase 2 (layersLeft 2): the shards are gone; it walks in and every summon.periodSec of
 *   unfrozen time, from one period after the phase starts, summons summon.count enemies, each
 *   drawn from summon.pool on the split stream (stepSingularity, from the enemy AI step).
 * - Phase 3 (layersLeft 1): it rages, walking and hitting rage.speedMult × harder, and reflects
 *   every hit it takes for the rest of its life (REFLECTING, src/sim/systems/prism.ts, on the
 *   rage's budget).
 *
 * Each phase change pushes a singularityPhase event. Its kill is the run's 奇點 kill, which
 * RunResult.beatSingularity reports (src/sim/systems/runEnd.ts reads SystemState).
 */

import type { EnemyBehaviour } from '../../data/types';
import { periodTicks } from '../emitters/types';
import type { Enemy, RunContext } from './context';
import { ARMOURED, EXTRA_ORIGIN, REFLECTING } from './enemyRecord';
import type { EnemyV3 } from './enemyRecord';
import { spawnOrSkip } from './spawn';

type SingularityBehaviour = Extract<EnemyBehaviour, { readonly kind: 'singularity' }>;

const TAU = Math.PI * 2;

/** The phase (1, 2, 3) of a singularity with `layersLeft` shells, of `layers`. */
export function singularityPhase(layers: number, layersLeft: number): number {
  return layers - layersLeft + 1;
}

/**
 * A shell of `boss` broke (onionBreak's lethal tests): layersLeft goes down one and, with a shell
 * left, the next phase starts at full life: phase 2 sheds the shards' armour and arms its summon
 * timer a period ahead; phase 3 rages and reflects from now on. True when a shell remains, false
 * for the last, which the caller kills.
 */
export function singularityBreak(ctx: RunContext, boss: Enemy): boolean {
  const v = boss.v3 as EnemyV3;
  const behaviour = boss.def.behaviour as SingularityBehaviour;
  const layersLeft = --v.layersLeft;
  if (layersLeft <= 0) return false;
  const phase = singularityPhase(behaviour.layers, layersLeft);
  boss.hp = boss.maxHp;
  v.defence &= ~ARMOURED;
  if (phase === 2) {
    v.nextAct = ctx.now + periodTicks(1 / behaviour.summon.periodSec);
  } else {
    v.nextAct = Infinity;
    v.state |= REFLECTING;
    v.reflectSecStart = ctx.now;
    v.reflectSecSum = 0;
    v.contactMult = behaviour.rage.speedMult;
    v.baseStep *= behaviour.rage.speedMult;
    boss.stepDist = v.baseStep;
  }
  ctx.events.push({ type: 'singularityPhase', enemyId: boss.id, phase, x: boss.x, y: boss.y });
  return true;
}

/**
 * The AI step of a singularity (the enemy AI step, unfrozen): in phase 2, once its timer is due,
 * it summons and the timer moves a period on, or a period past now if it was more than a period
 * behind. Phases 1 and 3 only walk in.
 */
export function stepSingularity(ctx: RunContext, boss: Enemy, v: EnemyV3, now: number): void {
  if (now < v.nextAct) return;
  const behaviour = boss.def.behaviour as SingularityBehaviour;
  summonFrom(ctx, boss, behaviour.summon);
  const period = periodTicks(1 / behaviour.summon.periodSec);
  v.nextAct += period;
  if (v.nextAct <= now) v.nextAct = now + period;
}

/**
 * `summon.count` enemies around `boss`, each drawing its type from the pool and then its angle
 * on the split stream, placed on its rim and spawned through spawnOrSkip with EXTRA_ORIGIN, as
 * the summoner's (summon, src/sim/systems/enemyAi.ts). Pushes summoned with the number that
 * spawned.
 */
function summonFrom(ctx: RunContext, boss: Enemy, summon: SingularityBehaviour['summon']): void {
  const player = ctx.player;
  let spawned = 0;
  for (let i = 0; i < summon.count; i++) {
    const id = summon.pool[ctx.splitRng.int(summon.pool.length)] ?? summon.pool[0];
    const def = ctx.data.enemies[id as NonNullable<typeof id>];
    const angle = ctx.splitRng.range(0, TAU);
    const dx = boss.x + Math.cos(angle) * boss.radius - player.x;
    const dy = boss.y + Math.sin(angle) * boss.radius - player.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const added =
      dist > 0
        ? spawnOrSkip(ctx, def, boss.rec, dx / dist, dy / dist, dist, EXTRA_ORIGIN)
        : spawnOrSkip(ctx, def, boss.rec, 1, 0, 0, EXTRA_ORIGIN);
    if (added) spawned++;
  }
  ctx.events.push({ type: 'summoned', enemyId: boss.id, count: spawned });
}
