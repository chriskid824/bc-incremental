/**
 * B4's rule modules: 雷塔's chain-shape notables (chainShape.ts) and hand cores (teslaFusions.ts),
 * the combo and greed outers' rules (comboRules.ts, greed.ts) and the two aura overrides
 * (auraFusions.ts), compiled, and the hand cores run on squares.
 */

import { describe, expect, it } from 'vitest';
import type { RuleSpec, SignatureSpec } from '../../data/rules';
import type { StatId } from '../../data/stats';
import { TAG } from '../../data/tags';
import { compileBuild } from '../build/compile';
import { createSimulation } from '../simulation';
import { makeConfig, makeStats, makeTestData } from '../testing';
import { NO_INPUT } from '../types';
import type { SimEvent } from '../types';

const ARC: SignatureSpec = { id: 'triphaseArc' };
const ICE: SignatureSpec = { id: 'iceFan' };

const FUSE: RuleSpec = { id: 'fuse', burnStacks: 1, fraction: 0.5 };
const ICE_CHAIN: RuleSpec = { id: 'iceChain', frostPct: 0.15, frozenMore: 1 };
const BEE: RuleSpec = {
  id: 'voltBee',
  every: 15,
  lifeSec: 5,
  maxLive: 3,
  everySec: 1,
  jumps: 2,
  damagePct: 0.5,
};

/** `n` squares a wave that walk in, with hp × hpMult. */
function squares(n: number, hpMult: number) {
  return makeTestData({
    enemies: { square: { hpMult } },
    waves: {
      rules: [{ enemy: 'square', fromWave: 1, base: n, perWave: 0, maxCount: n }],
      eliteEvery: 1000,
      bossEvery: 1000,
      spawnDurationSec: 0,
      waveTimerSec: 1000,
    },
  });
}

/** The events of a run of `rules` on `signature`, `ticks` long, on tough squares. */
function run(
  signature: SignatureSpec,
  rules: readonly RuleSpec[],
  ticks: number,
  stats: Partial<Record<StatId, number>> = {},
): SimEvent[] {
  const sim = createSimulation(
    makeConfig({
      stats: makeStats({ maxLife: 1e12, ...stats }),
      signature,
      rules,
      maxTicks: ticks,
    }),
    squares(8, 1e12),
  );
  const events: SimEvent[] = [];
  while (!sim.state.finished) events.push(...sim.step(NO_INPUT));
  return events;
}

const count = (events: readonly SimEvent[], type: SimEvent['type']): number =>
  events.filter((e) => e.type === type).length;
/** Hits carrying every tag of `mask`. */
const hitsWith = (events: readonly SimEvent[], mask: number): number =>
  events.filter((e) => e.type === 'hit' && (e.tags & mask) === mask).length;

describe("雷塔's chain shape (◆分岔, ◆回彈, ◆蓄電)", () => {
  it('writes the chain policy', () => {
    expect(compileBuild(makeStats(), [], ARC).chainPolicy).toBeNull();
    const policy = compileBuild(
      makeStats(),
      [
        { id: 'chainFork', branches: 2 },
        { id: 'chainRebound', bounces: 2 },
        { id: 'capacitor', fromJump: 3, factor: 1.15 },
      ],
      ARC,
    ).chainPolicy;
    expect(policy).toMatchObject({
      branchFirst: 2,
      branchLater: 2,
      bounces: 2,
      decay: [{ from: 3, factor: 1.15 }],
    });
  });

  it('forks into more jump hits than a plain chain', () => {
    const plain = run(ARC, [], 900);
    const forked = run(ARC, [{ id: 'chainFork', branches: 2 }], 900);
    expect(count(forked, 'hit')).toBeGreaterThan(count(plain, 'hit'));
  });
});

describe('the combo and greed rules', () => {
  it('set their build flags', () => {
    const plain = compileBuild(makeStats(), [], ARC).flags;
    expect([plain.comboIdleKeep, plain.comboHitKeep, plain.comboEcho, plain.interestHeld]).toEqual([
      0,
      0.5,
      null,
      false,
    ]);
    const flags = compileBuild(
      makeStats(),
      [
        { id: 'comboInertia', idleKeep: 0.75 },
        { id: 'endlessCombo' },
        { id: 'afterimage', delaySec: 0.3, damagePct: 0.5 },
        { id: 'compoundInterest' },
      ],
      ARC,
    ).flags;
    expect(flags.comboIdleKeep).toBe(0.75);
    expect(flags.comboCap).toBe(Infinity);
    expect(flags.comboHitKeep).toBe(0);
    expect(flags.comboFull).toBe(20);
    expect(flags.comboEcho).toEqual({ delaySec: 0.3, damagePct: 0.5 });
    expect(flags.interestHeld).toBe(true);
  });
});

describe('fuse (雷火「引信」)', () => {
  it('compiles the per-jump burn and the last jump detonate', () => {
    const specs = compileBuild(makeStats(), [FUSE], ARC).effects.map((fx) => fx.spec);
    expect(specs).toContainEqual(
      expect.objectContaining({ kind: 'applyAilment', ailment: 'burn', stacks: 1 }),
    );
    expect(specs).toContainEqual(
      expect.objectContaining({ kind: 'detonate', ailment: 'burn', fraction: 0.5 }),
    );
  });

  it('burns the jumped enemies and detonates', () => {
    const stats = { igniteChance: 0 };
    const plain = run(ARC, [], 600, stats);
    const fused = run(ARC, [FUSE], 600, stats);
    expect(count(plain, 'ignite')).toBe(0);
    expect(count(fused, 'ignite')).toBeGreaterThan(0);
    expect(hitsWith(fused, TAG.trigger)).toBeGreaterThan(0);
  });

  it('is a compile error in a run of another signature', () => {
    expect(() => compileBuild(makeStats(), [FUSE], ICE)).toThrow(
      "rule 'fuse' needs the triphaseArc signature, but this run's signature is 'iceFan'",
    );
  });
});

describe('iceChain (雷冰「冰鏈」)', () => {
  it('chills on each jump until enemies freeze', () => {
    const plain = run(ARC, [], 900);
    const chained = run(ARC, [ICE_CHAIN], 900);
    expect(count(plain, 'freeze')).toBe(0);
    expect(count(chained, 'freeze')).toBeGreaterThan(0);
  });
});

describe('voltBee (雷靈「電蜂」)', () => {
  it('compiles a seated lightning row that casts a 2-jump chain', () => {
    const specs = compileBuild(makeStats(), [BEE], ARC).effects.map((fx) => fx.spec);
    expect(specs).toContainEqual(
      expect.objectContaining({
        kind: 'spawnDrone',
        lifeSec: 5,
        damagePct: 0,
        maxLive: 3,
        seat: true,
        element: 'lightning',
        fires: expect.objectContaining({
          everySec: 1,
          do: expect.objectContaining({ kind: 'chainBolt', jumps: 2, damagePct: 0.5 }),
        }),
      }),
    );
  });

  it('seats bees that cast, and no impacts', () => {
    const plain = run(ARC, [], 900);
    const bees = run(ARC, [BEE], 900);
    expect(count(bees, 'impact')).toBe(0);
    expect(hitsWith(bees, TAG.trigger)).toBeGreaterThan(hitsWith(plain, TAG.trigger));
  });
});

describe('the aura overrides (雷域, 永凍)', () => {
  it('compile on any signature: a zone bolt, and a growth with no effect', () => {
    const bolt = compileBuild(
      makeStats(),
      [{ id: 'thunderZone', everySec: 0.5, damagePct: 0.5 }],
      ARC,
    ).effects.map((fx) => fx.spec);
    expect(bolt).toContainEqual(
      expect.objectContaining({ kind: 'chainBolt', jumps: 0, damagePct: 0.5, shockStacks: 1 }),
    );
    const growth = compileBuild(
      makeStats(),
      [{ id: 'permafrostGrowth', growth: 0.05, maxGrowth: 0.5 }],
      ICE,
    );
    expect(growth.effects).toHaveLength(compileBuild(makeStats(), [], ICE).effects.length);
  });
});
