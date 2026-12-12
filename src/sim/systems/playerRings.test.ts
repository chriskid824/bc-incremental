import { describe, expect, it } from 'vitest';
import { ORBIT_DEFAULTS } from '../../data/emitters';
import type { SourcedEmitter } from '../../data/emitters';
import { BASE_STATS } from '../../data/stats';
import type { StatId } from '../../data/stats';
import type { TestModule } from '../rules';
import { createSimulation } from '../simulation';
import { makeConfig, makeStats, makeTestData } from '../testing';
import { NO_INPUT } from '../types';
import type { SimState } from '../types';

/**
 * SimState.rings and SimState.comboStacks (E19): what the renderer draws round the player that
 * no event carries, set once when the run starts, and the combo's stacks as they change.
 */
const stateOf = (
  grants: readonly SourcedEmitter[],
  values: Partial<Record<StatId, number>> = {},
  modules: readonly TestModule[] = [],
): SimState =>
  createSimulation(
    makeConfig({
      stats: makeStats(values, [], { triggers: [], conversions: [], emitters: grants }),
      maxTicks: 600,
    }),
    makeTestData(),
    modules,
  ).state;

describe('SimState.rings (E19)', () => {
  it('is empty without an aura, a gold ring, a combo or an orbit', () => {
    // Planted bug: the aura's reach shown for a build without an aura emitter.
    expect(stateOf([]).rings).toEqual({
      auraRadius: 0,
      goldRingRadius: 0,
      comboFull: 0,
      orbits: [],
      rods: [],
    });
    expect(stateOf([]).comboStacks).toBe(0);
  });

  it('carries the aura reach as the build sizes it, and the gold ring as written', () => {
    // Planted bugs: the aura's reach unsized; the gold ring sized.
    const rings = stateOf(
      [
        { source: 'outer.aura', grant: { kind: 'aura' } },
        { source: 'outer.greed', grant: { kind: 'goldRing', radius: 200, dropPct: 0.5 } },
      ],
      { areaSize: 1.5 },
    ).rings;
    expect(rings.auraRadius).toBeCloseTo(BASE_STATS.auraRadius * 1.5, 9);
    expect(rings.goldRingRadius).toBe(200);
  });

  it('carries each orbit emitter’s ring, its orbs counted with the orbitCount stat', () => {
    // Planted bugs: orbitCount left out; an orbit of no orbs listed.
    const rings = stateOf(
      [
        { source: 'outer.aura', grant: { kind: 'orbit', count: 2 } },
        { source: 'fusion.fire.aura', grant: { kind: 'orbit', count: 0, ring: 1 } },
      ],
      { orbitCount: 1 },
    ).rings;
    expect(rings.orbits).toHaveLength(2);
    expect(rings.orbits[0]).toMatchObject({
      radius: ORBIT_DEFAULTS.ringRadius[0],
      count: 3,
      orbRadius: ORBIT_DEFAULTS.orbRadius,
    });
    expect(rings.orbits[1]).toMatchObject({ radius: ORBIT_DEFAULTS.ringRadius[1], count: 1 });
    expect(
      stateOf([{ source: 'outer.aura', grant: { kind: 'orbit', count: 0 } }]).rings.orbits,
    ).toEqual([]);
  });

  it('mirrors the combo stacks as they change, with the full stacks in the view', () => {
    // Planted bug: comboStacks never written, or written only at the start.
    const counting: TestModule = (b) => {
      Object.assign(b.flags, { combo: true, comboCap: 5 });
    };
    const sim = createSimulation(
      makeConfig({ stats: makeStats({ maxLife: 1e12 }), maxTicks: 1200 }),
      makeTestData(),
      [counting],
    );
    expect(sim.state.rings.comboFull).toBe(5);
    let seen = 0;
    while (!sim.state.finished) {
      sim.step(NO_INPUT);
      seen = Math.max(seen, sim.state.comboStacks);
    }
    expect(seen).toBeGreaterThan(0);
    expect(seen).toBeLessThanOrEqual(5);
  });
});
