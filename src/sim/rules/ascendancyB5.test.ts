/**
 * B5's ascendancy rules for 霜晶 and 雷塔 (ascendancyB5.ts): compiled, and run on squares or a
 * placed boss.
 */

import { describe, expect, it } from 'vitest';
import type { RuleSpec, SignatureSpec } from '../../data/rules';
import { TAG } from '../../data/tags';
import { addFrost } from '../ailments/frost';
import { compileBuild } from '../build/compile';
import { runEffectQueue } from '../effects/execute';
import { runTickHooks } from '../systems/emitters';
import type { Enemy } from '../systems/context';
import { createSimulation } from '../simulation';
import { makeConfig, makeStats, makeTestData, placedEnemies } from '../testing';
import { ARENA_HEIGHT, ARENA_WIDTH, NO_INPUT, TICK_RATE } from '../types';
import type { SimEvent, SimState } from '../types';
import { LIGHTNING_RODS, nearestRod } from './ascendancyB5';

const ARC: SignatureSpec = { id: 'triphaseArc' };
const ICE: SignatureSpec = { id: 'iceFan' };

const RODS: RuleSpec = { id: 'lightningRods', chance: 1, jumps: 3, damagePct: 1 };

/** `n` tough squares that walk in. */
function squares(n: number) {
  return makeTestData({
    enemies: { square: { hpMult: 1e12 } },
    waves: {
      rules: [{ enemy: 'square', fromWave: 1, base: n, perWave: 0, maxCount: n }],
      eliteEvery: 1000,
      bossEvery: 1000,
      spawnDurationSec: 0,
      waveTimerSec: 1000,
    },
  });
}

/** The events and last state of a run of `rules` on `signature`, `ticks` long. */
function run(
  signature: SignatureSpec,
  rules: readonly RuleSpec[],
  ticks: number,
): { events: SimEvent[]; state: SimState } {
  const sim = createSimulation(
    makeConfig({ stats: makeStats({ maxLife: 1e12 }), signature, rules, maxTicks: ticks }),
    squares(8),
  );
  const events: SimEvent[] = [];
  while (!sim.state.finished) events.push(...sim.step(NO_INPUT));
  return { events, state: sim.state };
}

type Hit = Extract<SimEvent, { type: 'hit' }>;
const hits = (events: readonly SimEvent[]): Hit[] =>
  events.filter((e): e is Hit => e.type === 'hit');
const fromRod = (hit: Hit): boolean =>
  LIGHTNING_RODS.some((rod) => rod.x === hit.fromX && rod.y === hit.fromY);

describe('the rods', () => {
  it('stand at the four corners, the nearest one picked', () => {
    expect(LIGHTNING_RODS).toHaveLength(4);
    expect(nearestRod(0, 0)).toBe(LIGHTNING_RODS[0]);
    expect(nearestRod(ARENA_WIDTH, ARENA_HEIGHT)).toBe(LIGHTNING_RODS[3]);
  });
});

describe('霜晶 (frostBite, eternalNight)', () => {
  it('set their build flags', () => {
    const plain = compileBuild(makeStats(), [], ICE).flags;
    expect([plain.frostGainBoss, plain.bossFreezeTicks, plain.bossFreezeGapTicks]).toEqual([
      0, 0, 0,
    ]);
    const flags = compileBuild(
      makeStats(),
      [
        { id: 'frostBite', gain: 0.5 },
        { id: 'eternalNight', freezeSec: 0.5, everySec: 10 },
      ],
      ICE,
    ).flags;
    expect(flags.frostGainBoss).toBe(0.5);
    expect(flags.bossFreezeTicks).toBe(0.5 * TICK_RATE);
    expect(flags.bossFreezeGapTicks).toBe(10 * TICK_RATE);
  });

  it('eternalNight freezes a boss whose meter fills, then locks it for the gap', () => {
    const freezeOnce = (rules: readonly RuleSpec[]) => {
      const ctx = placedEnemies([{ x: 300, y: 300, type: 'boss' }], { rules, signature: ICE });
      const boss = ctx.enemies[0] as Enemy;
      addFrost(ctx, boss, 2, 0);
      return { now: ctx.now, frozenUntil: boss.frozenUntil, lock: boss.frostLockUntil };
    };
    const plain = freezeOnce([]);
    expect(plain.frozenUntil).toBeLessThanOrEqual(plain.now);
    const night = freezeOnce([{ id: 'eternalNight', freezeSec: 0.5, everySec: 10 }]);
    expect(night.frozenUntil).toBe(night.now + 0.5 * TICK_RATE);
    expect(night.lock).toBeGreaterThanOrEqual(night.now + 10 * TICK_RATE);
  });
});

describe('暴風眼 (vortex, stormEye)', () => {
  it('vortex forks the first jump', () => {
    const policy = compileBuild(makeStats(), [{ id: 'vortex', branches: 3 }], ARC).chainPolicy;
    expect(policy).toMatchObject({ branchFirst: 3 });
  });

  it("are compile errors in another signature's run", () => {
    for (const rule of [
      { id: 'vortex', branches: 3 },
      { id: 'stormEye', every: 50, damagePct: 3 },
      RODS,
      { id: 'judgment', everySec: 1, damagePct: 2 },
    ] as const) {
      expect(() => compileBuild(makeStats(), [rule], ICE)).toThrow(
        `rule '${rule.id}' needs the triphaseArc signature`,
      );
    }
  });

  it('stormEye drops bolts from above shocked enemies', () => {
    const { events } = run(ARC, [{ id: 'stormEye', every: 5, damagePct: 3 }], 900);
    const sky = hits(events).filter(
      (h) => (h.tags & TAG.trigger) !== 0 && h.fromX === h.x && h.fromY === h.y - 320,
    );
    expect(sky.length).toBeGreaterThan(0);
  });
});

describe('避雷塔 (lightningRods, judgment)', () => {
  it('lightningRods merges its instances and marks the run', () => {
    const build = compileBuild(
      makeStats(),
      [RODS, { id: 'lightningRods', chance: 0, jumps: 2, damagePct: 0 }],
      ARC,
    );
    expect(build.flags.lightningRods).toBe(true);
    expect(build.effects.map((fx) => fx.spec)).toContainEqual(
      expect.objectContaining({
        kind: 'chainBolt',
        jumps: 5,
        damagePct: 1,
        from: 'nearestToPoint',
      }),
    );
    expect(compileBuild(makeStats(), [], ARC).flags.lightningRods).toBe(false);
  });

  it('strikes from the rods, and the run shows them', () => {
    const plain = run(ARC, [], 600);
    expect(hits(plain.events).some(fromRod)).toBe(false);
    expect(plain.state.rings.rods).toHaveLength(0);
    const rods = run(ARC, [RODS], 600);
    expect(hits(rods.events).some(fromRod)).toBe(true);
    expect(rods.state.rings.rods).toHaveLength(4);
  });

  it('judgment strikes a shocked boss from its nearest rod each period', () => {
    const strike = (shocked: boolean): Hit[] => {
      const ctx = placedEnemies([{ x: 200, y: 200, type: 'boss' }], {
        rules: [{ id: 'judgment', everySec: 1, damagePct: 2 }],
        signature: ARC,
      });
      const boss = ctx.enemies[0] as Enemy;
      if (shocked) Object.assign(boss, { shockStacks: 1, shockUntil: 1e9 });
      ctx.now = TICK_RATE;
      runTickHooks(ctx);
      runEffectQueue(ctx);
      return hits(ctx.events);
    };
    expect(strike(false)).toHaveLength(0);
    const struck = strike(true);
    expect(struck).toHaveLength(1);
    expect(struck[0]).toMatchObject({ fromX: LIGHTNING_RODS[0]?.x, fromY: LIGHTNING_RODS[0]?.y });
  });
});
