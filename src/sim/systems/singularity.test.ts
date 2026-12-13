/**
 * 奇點, the final boss (src/sim/systems/singularity.ts): its three phases as shells, the shards'
 * armour, the summons of its second phase, the rage and reflection of its last, its kill on the
 * run's result, and its place at wave 100.
 */

import { describe, expect, it } from 'vitest';
import { num, toNumber } from '../../core/num';
import { bossOf, composeWave, reachableEnemies } from '../../data/compose';
import { V3_ENEMIES } from '../../data/enemiesV3';
import { V3_WAVES } from '../../data/wavesV3';
import { characterGameData } from '../../data';
import type { GameData } from '../../data/types';
import { hitWithPayload } from '../combat/hit';
import { createPayload, ROWS } from '../emitters/types';
import type { EmitterRuntime, Payload } from '../emitters/types';
import { eventsOf, makeStats, placedEnemies, TEST_V3_WAVES, v3TestData } from '../testing';
import { ARENA_HEIGHT, ARENA_WIDTH, DT, TICK_RATE } from '../types';
import type { SimEvent } from '../types';
import type { Enemy, RunContext } from './context';
import { REFLECTING, stepEnemyAi } from './enemyAi';
import { AI_SINGULARITY, ARMOURED } from './enemyRecord';
import type { EnemyV3 } from './enemyRecord';
import { moveEnemies } from './movement';

const SINGULARITY = V3_ENEMIES.singularity;
const PLAYER = { x: ARENA_WIDTH / 2, y: ARENA_HEIGHT / 2 };

function quiet(): GameData {
  return v3TestData({
    enemies: { triangle: { speed: 0 }, square: { speed: 0 }, pentagon: { speed: 0 } },
    waves: {
      rules: [{ enemy: 'triangle', fromWave: 1, base: 0, perWave: 0, maxCount: 0 }],
      eliteEvery: 1000,
      bossEvery: 1000,
      spawnDurationSec: 0,
      waveTimerSec: 1000,
      v3: {
        ...TEST_V3_WAVES.v3,
        affixes: [],
        treasure: { ...TEST_V3_WAVES.v3.treasure, fromWave: 999 },
      },
    },
  });
}

function placed(): { ctx: RunContext; boss: Enemy } {
  const ctx = placedEnemies(
    [{ x: PLAYER.x + 600, y: PLAYER.y, type: 'singularity', speed: SINGULARITY.speed, hp: 1000 }],
    {
      stats: makeStats({ damage: 10, critChance: 0, igniteChance: 0, maxLife: 100 }),
      data: quiet(),
    },
  );
  return { ctx, boss: ctx.enemies[0] as Enemy };
}

const record = (e: Enemy): EnemyV3 => e.v3 as EnemyV3;

function tick(ctx: RunContext): SimEvent[] {
  ctx.events.length = 0;
  stepEnemyAi(ctx);
  moveEnemies(ctx);
  const events = [...ctx.events];
  ctx.now++;
  ctx.state.tick++;
  return events;
}

function payload(ctx: RunContext, damage: number): Payload {
  const p = (ctx.emitters[0] as EmitterRuntime).payload;
  return createPayload({
    baseDamage: num(damage),
    tags: p.tags,
    source: p.source,
    jumpSource: p.jumpSource,
    flags: 0,
    rng: p.rng,
    chains: false,
    rollsAilments: false,
    canCrit: false,
    damageMode: ROWS,
    rowsOf: p,
  });
}

function hit(ctx: RunContext, boss: Enemy, damage: number): SimEvent[] {
  ctx.events.length = 0;
  hitWithPayload(ctx, boss, payload(ctx, damage), 0, 1, null, null, false, 0, -1);
  return [...ctx.events];
}

describe('奇點 (gd:725)', () => {
  it('is the final boss at wave 100, which the rotation goes on past', () => {
    expect(SINGULARITY).toMatchObject({ tough: true, boss: true });
    expect(bossOf(100, V3_WAVES)).toBe('singularity');
    expect(bossOf(90, V3_WAVES)).toBe('prism');
    expect(bossOf(110, V3_WAVES)).toBe('brood');
    expect(composeWave(100, V3_WAVES)).toContainEqual({ enemy: 'singularity', count: 1 });
    expect(reachableEnemies(characterGameData())).toContain('singularity');
  });

  it('spawns in its first phase: a third of its hp, three shells, armoured, with an AI', () => {
    const { boss } = placed();
    const v = record(boss);
    expect(v.ai).toBe(AI_SINGULARITY);
    expect(v.layersLeft).toBe(3);
    expect(v.defence & ARMOURED).toBe(ARMOURED);
  });

  it('halves hits while armoured, then breaks into phase 2, shedding the shards', () => {
    const { ctx, boss } = placed();
    hit(ctx, boss, 100);
    const armoured = 1000 - toNumber(boss.hp);
    expect(armoured).toBeGreaterThan(0);
    const events = hit(ctx, boss, 1e9);
    expect(boss.alive).toBe(true);
    expect(toNumber(boss.hp)).toBe(1000);
    expect(record(boss).layersLeft).toBe(2);
    expect(record(boss).defence & ARMOURED).toBe(0);
    expect(eventsOf([events], 'singularityPhase')).toEqual([
      expect.objectContaining({ phase: 2, enemyId: boss.id }),
    ]);
    hit(ctx, boss, 100);
    expect(1000 - toNumber(boss.hp)).toBeCloseTo(armoured * 2, 6);
  });

  it('summons its count from the pool every period in phase 2, walking on', () => {
    const { ctx, boss } = placed();
    hit(ctx, boss, 1e9);
    const period = SINGULARITY.behaviour.summon.periodSec * TICK_RATE;
    const start = ctx.now;
    const summons: number[] = [];
    while (ctx.now < start + period * 2 + 2) {
      const now = ctx.now;
      const events = tick(ctx);
      for (const e of eventsOf([events], 'summoned')) {
        summons.push(now - start);
        expect(e.count).toBe(SINGULARITY.behaviour.summon.count);
      }
    }
    expect(summons).toEqual([period, period * 2]);
    const pool = new Set<string>(SINGULARITY.behaviour.summon.pool);
    const children = ctx.enemies.filter((e) => e !== boss);
    expect(children).toHaveLength(SINGULARITY.behaviour.summon.count * 2);
    for (const child of children) expect(pool.has(child.type)).toBe(true);
    expect(boss.dist).toBeLessThan(600);
  });

  it('rages in phase 3: faster, reflecting every hit', () => {
    const { ctx, boss } = placed();
    hit(ctx, boss, 1e9);
    const events = hit(ctx, boss, 1e9);
    expect(eventsOf([events], 'singularityPhase')).toEqual([expect.objectContaining({ phase: 3 })]);
    const v = record(boss);
    expect(v.state & REFLECTING).toBe(REFLECTING);
    expect(v.baseStep).toBeCloseTo(SINGULARITY.speed * DT * SINGULARITY.behaviour.rage.speedMult);
    const life = ctx.player.life;
    const reflected = eventsOf([hit(ctx, boss, 10)], 'reflectHit');
    expect(reflected).toHaveLength(1);
    expect(life - ctx.player.life).toBeCloseTo(100 * SINGULARITY.behaviour.rage.lifePctPerHit);
  });

  it('dies at its last shell, and the run marks 奇點 beaten', () => {
    const { ctx, boss } = placed();
    expect(ctx.singularityKilled).toBe(false);
    hit(ctx, boss, 1e9);
    hit(ctx, boss, 1e9);
    hit(ctx, boss, 1e9);
    expect(boss.alive).toBe(false);
    expect(ctx.singularityKilled).toBe(true);
  });
});
