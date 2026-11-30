import { readdirSync, readFileSync } from 'node:fs';
import { posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { add, mul, num, ZERO } from '../../core/num';
import type { Num } from '../../core/num';
import { loadGameData } from '../../data';
import type { RuleSpec } from '../../data/rules';
import type { CharacterId, OuterId } from '../../data/sources';
import { NO_EXTRAS } from '../../data/stats';
import type { Modifier } from '../../data/stats';
import { TAG } from '../../data/tags';
import { ENEMY_IDS } from '../../data/types';
import { assembleWeb } from '../../data/web/assemble';
import { FULL_SCOPE } from '../../data/web/scope';
import { fixtureContent } from '../../data/web/testing';
import type { AssembledWeb, NodeEffects, WebNode } from '../../data/web/types';
import { applyPoison } from '../../sim/ailments/apply';
import { compileBuild, signatureRows } from '../../sim/build/compile';
import { statAt, staticInput } from '../../sim/build/eval';
import type { EvalInput } from '../../sim/build/eval';
import { modTableFor, SCOPED_INDEX } from '../../sim/build/modTable';
import { CENTER, rowKey } from '../../sim/build/sources';
import type { TestModule } from '../../sim/rules';
import { createSimulation } from '../../sim/simulation';
import type { Enemy } from '../../sim/systems/context';
import { PANDEMIC_TRIGGER, placedEnemies } from '../../sim/testing';
import { COUNTER_IDS, NO_INPUT } from '../../sim/types';
import type { RunResult } from '../../sim/types';
import { settleRun } from '../settle';
import { computeStatBlock } from '../stats';
import { fixtureData } from '../testing';
import { settleWebRun, webBuild, webRunConfig, webStartWave } from './build';
import { unlockInvestment } from './invest';
import { DEFAULT_WEB_ECONOMY } from './price';
import { buy, emptyProgress } from './rules';
import type { CharacterProgress } from './types';

const content = fixtureContent();
/** fire's web with two coefs off 1, so coef shows where it goes. */
const fire = assembleWeb(content, 'fire', FULL_SCOPE, {
  coefs: { 'fire.poison': 0.5, 'fire.ice': 0.75 },
});
const account = { singularityBeaten: false };

const owning = (ranks: Readonly<Record<string, number>>): CharacterProgress => ({
  ...emptyProgress('fire'),
  ranks,
});

/** `web` with `id`'s effects replaced by `effects`. */
function withEffects(web: AssembledWeb, id: string, effects: Partial<NodeEffects>): AssembledWeb {
  const node = web.byId.get(id) as WebNode;
  const changed: WebNode = { ...node, effects: { ...node.effects, ...effects } };
  const nodes = web.nodes.map((other) => (other.id === id ? changed : other));
  return { ...web, nodes, byId: new Map(nodes.map((other) => [other.id, other])) };
}

const relative = (a: number, b: number): number => Math.abs(a - b) / Math.abs(b);

const R1 = 'fire.center.alpha.r1';
const ETERNAL_FLAME: RuleSpec = { id: 'eternalFlame', durationMore: -0.5 };
/** fire.ice's rule, which the ice archetype lends its hand cores (F26). */
const STEADY_AIM = (fire.byId.get('fusion.fire.ice.core') as WebNode).effects.rules[0] as RuleSpec;

describe('webBuild (§5.1)', () => {
  it('keeps the base 10% ignite on 熔核 only; elsewhere a burn needs the fire outer', () => {
    const summon = assembleWeb(content, 'summon', FULL_SCOPE);
    const ignite = (web: AssembledWeb, character: CharacterId): number =>
      webBuild(web, { ...emptyProgress(character), ranks: {} }).stats.values.igniteChance;
    expect(ignite(fire, 'fire')).toBeCloseTo(0.1, 12);
    expect(ignite(summon, 'summon')).toBe(0);
  });

  it('sets coef only on fusion boards’ triggers and rules', () => {
    let web = withEffects(fire, R1, { triggers: [PANDEMIC_TRIGGER], rules: [ETERNAL_FLAME] });
    web = withEffects(web, 'outer.poison.main.entry', { triggers: [PANDEMIC_TRIGGER] });
    const progress = owning({
      [R1]: 1,
      'outer.poison.main.entry': 1,
      'fusion.fire.poison.core': 1,
      'fusion.fire.ice.core': 1,
    });
    const run = webBuild(web, progress);
    const poisonCore = fire.byId.get('fusion.fire.poison.core') as WebNode;
    expect(poisonCore.effects.triggers).toHaveLength(2);
    expect(run.stats.triggers).toEqual([
      { source: 'center', spec: PANDEMIC_TRIGGER },
      { source: 'outer.poison', spec: PANDEMIC_TRIGGER },
      ...poisonCore.effects.triggers.map((spec) => ({
        source: 'fusion.fire.poison',
        spec,
        coef: 0.5,
      })),
    ]);
    expect(run.stats.triggers.slice(0, 2).every((trigger) => !('coef' in trigger))).toBe(true);
    expect(run.character).toEqual({
      id: 'fire',
      rules: [
        { source: 'center', spec: ETERNAL_FLAME, coef: 1 },
        { source: 'fusion.fire.ice', spec: STEADY_AIM, coef: 0.75 },
      ],
    });
  });

  it('puts a rule in once whatever its node’s rank, with its board’s source', () => {
    let web = withEffects(fire, R1, { rules: [ETERNAL_FLAME] });
    web = withEffects(web, 'hub.defense.r1', { rules: [STEADY_AIM] });
    const run = webBuild(web, owning({ [R1]: 3, 'hub.defense.r1': 2 }));
    expect(run.character.rules).toEqual([
      { source: 'center', spec: ETERNAL_FLAME, coef: 1 },
      { source: 'hub', spec: STEADY_AIM, coef: 1 },
    ]);
  });

  it('gives a rank-3 conditional node one entry per modifier and the damage of three copies (P4)', () => {
    const poisoned: Modifier[] = [
      { stat: 'damage', kind: 'increased', value: 0.1, when: [{ targetHas: 'poison' }] },
      { stat: 'damage', kind: 'more', value: 0.2, when: [{ targetHas: 'poison' }] },
      { stat: 'critChance', kind: 'flat', value: 0.05, when: [{ targetHas: 'poison' }] },
    ];
    const web = withEffects(fire, R1, { modifiers: poisoned });
    const merged = webBuild(web, owning({ [R1]: 3 })).stats;
    const unmerged = computeStatBlock([...poisoned, ...poisoned, ...poisoned], NO_EXTRAS);
    expect(merged.scoped).toHaveLength(3);
    expect(unmerged.scoped).toHaveLength(9);
    const ctx = placedEnemies([{ x: 200, y: 0 }]);
    const enemy = ctx.enemies[0] as Enemy;
    const S = SCOPED_INDEX;
    const ev: EvalInput = {
      now: ctx.now,
      target: enemy,
      chainJump: 0,
      playerLifeFrac: 1,
      comboStacks: 0,
      shardsHeld: 0,
      enemiesInAura: 0,
      highestHpId: 0,
      minionCount: 0,
      ctx: null,
    };
    const tables = [modTableFor(merged), modTableFor(unmerged)] as const;
    const row = tables.map((table) => table.row(rowKey(TAG.hit, CENTER)));
    const read = (i: 0 | 1, stat: number): number => statAt(tables[i], row[i] as number, stat, ev);
    // Without poison the conditions fail and both read the base.
    expect([read(0, S.damage), read(1, S.damage)]).toEqual([1, 1]);
    applyPoison(ctx, enemy, num(1), ctx.now + 60, 0, CENTER, 1);
    for (const stat of [S.damage, S.critChance]) {
      expect(relative(read(0, stat), read(1, stat))).toBeLessThan(1e-12);
    }
    expect(relative(read(0, S.damage), (1 + 0.3) * 1.2 ** 3)).toBeLessThan(1e-12);
  });

  it('repeats a scaled modifier per rank, its cap applying per copy (P4)', () => {
    const scaled: Modifier = {
      stat: 'critChance',
      kind: 'flat',
      value: 0.05,
      scaling: { per: 'chainJump', cap: 0.1 },
    };
    const run = webBuild(withEffects(fire, R1, { modifiers: [scaled] }), owning({ [R1]: 3 }));
    expect(run.stats.scoped).toEqual([scaled, scaled, scaled]);
    expect(run.stats.scoped[0]).toBe(scaled);
  });

  it('merges flat and increased as value × r and compounds more (F54)', () => {
    const mods: Modifier[] = [
      { stat: 'maxLife', kind: 'flat', value: 10 },
      { stat: 'attackSpeed', kind: 'increased', value: 0.1 },
      { stat: 'attackSpeed', kind: 'more', value: 0.5 },
      { stat: 'damage', kind: 'more', value: 0.5 },
    ];
    const web = withEffects(fire, R1, { modifiers: mods });
    const merged = webBuild(web, owning({ [R1]: 3 })).stats;
    const unmerged = computeStatBlock([...mods, ...mods, ...mods], NO_EXTRAS);
    expect(merged.scoped).toEqual([{ stat: 'damage', kind: 'more', value: 1.5 ** 3 - 1 }]);
    expect(merged.values.maxLife).toBe(unmerged.values.maxLife);
    expect(relative(merged.values.attackSpeed, unmerged.values.attackSpeed)).toBeLessThan(1e-12);
    expect(relative(merged.values.attackSpeed, 4 * 1.3 * 1.5 ** 3)).toBeLessThan(1e-12);
    // At rank 1 a modifier goes in as it is written.
    const one = webBuild(web, owning({ [R1]: 1 })).stats;
    expect(one.scoped[0]).toBe(mods[3]);
  });

  it('adds triggers and conversions once per rank and emitter grants once', () => {
    const web = withEffects(fire, R1, {
      triggers: [PANDEMIC_TRIGGER],
      conversions: [{ to: 'poison', fraction: 0.1 }],
      emitters: [{ kind: 'thorns' }],
    });
    const stats = webBuild(web, owning({ [R1]: 3 })).stats;
    expect(stats.triggers).toEqual(Array(3).fill({ source: 'center', spec: PANDEMIC_TRIGGER }));
    expect(stats.conversions).toEqual(
      Array(3).fill({ source: 'center', spec: { to: 'poison', fraction: 0.1 } }),
    );
    expect(stats.emitters).toEqual([{ source: 'center', grant: { kind: 'thorns' } }]);
  });

  it('skips the signature node’s effects', () => {
    const web = withEffects(fire, fire.root, {
      modifiers: [{ stat: 'maxLife', kind: 'flat', value: 10 }],
      triggers: [PANDEMIC_TRIGGER],
      emitters: [{ kind: 'thorns' }],
      rules: [ETERNAL_FLAME],
    });
    const bare = webBuild(fire, owning({}));
    expect(webBuild(web, owning({}))).toEqual(bare);
    expect(webBuild(web, owning({ [fire.root]: 1 }))).toEqual(bare);
    expect(bare.stats.values.maxLife).toBe(100);
    expect(bare.signature).toBe(fire.def.signature);
  });

  it('adds 5 % damage more per 迴響 ever earned, as one term, and nothing before any', () => {
    const bare = webBuild(fire, owning({ [R1]: 1 }));
    expect(webBuild(fire, { ...owning({ [R1]: 1 }), resonanceEarned: 0 })).toEqual(bare);
    const earned = webBuild(fire, {
      ...owning({ [R1]: 1 }),
      resonanceEarned: 11,
      // The balance does not matter: spending 迴響 never weakens (gd:778).
      wallet: { shards: ZERO, cores: 0, resonance: 0 },
    });
    const extra = earned.stats.scoped.filter(
      (mod) => !bare.stats.scoped.includes(mod) && mod.stat === 'damage',
    );
    expect(extra).toEqual([{ stat: 'damage', kind: 'more', value: 0.05 * 11 }]);
  });

  it('raises the greed payload’s held-shard bonus under ★守財奴’s shardExponent as it does 錢包’s: 0.06 to 0.09 each (E17, lead ruling 25a)', () => {
    // Planted bugs: the factor on unscoped modifiers alone (the payload's bonus is scoped to the
    // center), or on scoped ones alone; the payload's bonus left out of the build.
    const held = (exponent: number): Modifier => ({
      stat: 'damage',
      kind: 'more',
      value: 1,
      scaling: { per: 'shardsHeld', curve: 'powFactor', exponent },
    });
    const core = fire.byId.get('fusion.fire.greed.core') as WebNode;
    // The fixture's greed payload (C6b.3): a center damage more × shardsHeld^0.06.
    expect(core.effects.modifiers).toEqual([{ ...held(0.06), scope: 'center' }]);
    const ENTRY = 'outer.greed.main.entry';
    const STAR = 'outer.greed.main.star';
    let web = withEffects(fire, ENTRY, { modifiers: [held(0.06)] });
    web = withEffects(web, STAR, {
      modifiers: [{ stat: 'shardExponent', kind: 'more', value: 0.5 }],
    });
    const compiled = (ranks: Readonly<Record<string, number>>) => {
      const run = webBuild(web, owning(ranks));
      const build = compileBuild(run.stats, [], run.signature, [], run.character);
      const exponents = run.stats.scoped.flatMap((mod, i) =>
        mod.scaling?.per === 'shardsHeld'
          ? [[mod.scope ?? null, build.mods[i]?.scale?.exponent]]
          : [],
      );
      const hit = build.table.row(signatureRows(build).hit);
      const at = { ...staticInput(), shardsHeld: 1e4 };
      return { exponents, factor: statAt(build.table, hit, SCOPED_INDEX.damage, at) };
    };
    const owned = { [ENTRY]: 1, 'fusion.fire.greed.core': 1 };
    const plain = compiled(owned);
    const miser = compiled({ ...owned, [STAR]: 1 });
    expect(plain.exponents).toEqual([
      [null, 0.06],
      ['center', 0.06],
    ]);
    expect(miser.exponents).toEqual([
      [null, 0.09],
      ['center', 0.09],
    ]);
    expect(compiled({ 'fusion.fire.greed.core': 1, [STAR]: 1 }).exponents).toEqual([
      ['center', 0.09],
    ]);
    // A center hit at 1e4 held: × (1e4^0.06)^2 = 3.02 before, × (1e4^0.09)^2 = 5.25 under the
    // ★, so × 1e4^0.06 = 1.74 more: both bonuses reach the hit.
    expect(miser.factor / plain.factor).toBeCloseTo(1e4 ** 0.06, 10);
  });
});

describe('webRunConfig', () => {
  it('makes a character run: no M1 rules, the def’s signature, auto mode', () => {
    const run = webBuild(fire, owning({ [R1]: 2, 'fusion.fire.ice.core': 1 }));
    expect(webRunConfig(run, 7, 3)).toEqual({
      seed: 7,
      stats: run.stats,
      rules: [],
      signature: fire.def.signature,
      character: run.character,
      startWave: 3,
      mode: 'auto',
      // The wallet's shards, an empty wallet's 0 (C6b.3, G3).
      walletShards: 0,
    });
    expect('waveCap' in webRunConfig(run, 7, 3)).toBe(false);
    expect(webRunConfig(run, 7, 3, 40).waveCap).toBe(40);
  });

  it('starts the run with the wallet’s shards (C6b.3, G3)', () => {
    // Planted bug: webRunConfig dropping the wallet.
    const wallet = { shards: num(12345), cores: 2, resonance: 1 };
    const run = webBuild(fire, { ...owning({ [R1]: 1 }), wallet });
    expect(run.walletShards).toBe(num(12345));
    expect(webRunConfig(run, 7, 3).walletShards).toBe(num(12345));
    expect(webRunConfig(run, 7, 3, 40).walletShards).toBe(num(12345));
  });

  it('is what every character run’s config comes from, its run from webBuild (C6b.3, G3)', () => {
    // Every non-test caller in src/ and tools/ of webRunConfig, or of tools/balance's
    // cappedRunConfig, which passes its run on: the run argument is webBuild's or a name bound
    // to webBuild's (or a WebRun parameter), and nothing outside src/meta/web/build.ts writes
    // walletShards over it.
    const root = fileURLToPath(new URL('../../../', import.meta.url));
    const files = ['src', 'tools'].flatMap((dir) =>
      readdirSync(resolve(root, dir), { recursive: true, encoding: 'utf8' })
        .map((name) => posix.join(dir, name.replaceAll('\\', '/')))
        .filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts')),
    );
    const code = (source: string): string =>
      source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|\s)\/\/.*$/gm, '$1');
    /** The top-level arguments of the call whose `(` ends at `from`. */
    const args = (source: string, from: number): string[] => {
      const out: string[] = [];
      let depth = 0;
      let start = from;
      for (let i = from; i < source.length; i++) {
        const ch = source[i] as string;
        if (ch === ',' && depth === 0) {
          out.push(source.slice(start, i).trim());
          start = i + 1;
        } else if ('([{'.includes(ch)) {
          depth++;
        } else if (')]}'.includes(ch) && depth-- === 0) {
          return [...out, source.slice(start, i).trim()];
        }
      }
      throw new Error('unclosed call');
    };
    const callers: string[] = [];
    for (const file of files) {
      const source = code(readFileSync(resolve(root, file), 'utf8'));
      if (file !== 'src/meta/web/build.ts') {
        expect(/\bwalletShards\s*:/.test(source) && /RunConfig/.test(source), file).toBe(false);
      }
      for (const match of source.matchAll(/(?<!function )\b(webRunConfig|cappedRunConfig)\(/g)) {
        const all = args(source, (match.index as number) + match[0].length);
        const run = (match[1] === 'webRunConfig' ? all[0] : all[1]) as string;
        const fromBuild =
          run.startsWith('webBuild(') ||
          new RegExp(`\\b${run}\\s*=\\s*webBuild\\(|\\b${run}\\s*:\\s*WebRun\\b`).test(source);
        expect(fromBuild, `${file}: ${match[1]}(${all.join(', ')})`).toBe(true);
        callers.push(`${file} ${match[1]}`);
      }
    }
    // A new caller shows here, to be read.
    expect(callers.sort()).toEqual([
      'src/app/replay/build.ts webRunConfig',
      'src/app/v3/run.ts webRunConfig',
      'src/meta/web/calibrate.ts webRunConfig',
      'src/meta/web/dps.ts webRunConfig',
      'src/meta/web/fuzz.ts webRunConfig',
      'tools/balance/v3/checks/c7.ts cappedRunConfig',
      'tools/balance/v3/measures.ts webRunConfig',
      'tools/balance/v3/session.ts cappedRunConfig',
      'tools/balance/v3/testWave.ts webRunConfig',
      'tools/balance/v3/visit.ts cappedRunConfig',
      'tools/balance/v3/visit.ts webRunConfig',
    ]);
  });

  it('credits the greed fusion’s kills × 1.01 on a character run, and no other kill (C6b.3, G4)', () => {
    // Planted bugs: the kill bonus on every kill, or none on the fusion's trigger.
    const web = assembleWeb(content, 'fire', FULL_SCOPE);
    const invested = unlockInvestment(web, account, 'greed');
    const rich = { ...invested, wallet: { shards: num(1e40), cores: 9, resonance: 0 } };
    const bought = buy(web, rich, account, 'fusion.fire.greed.core');
    const run = webBuild(web, { ...bought, wallet: { ...bought.wallet, shards: ZERO } });
    expect(run.stats.triggers.filter((t) => t.spec.killShards === 0.01)).toHaveLength(1);
    const kills = { greed: 0, other: 0 };
    const credit = new Map<number, Num>();
    const watch: TestModule = (b) =>
      void b.hook('onKill', (ctx, victim, kill) => {
        const trigger = kill.origin < 0 ? undefined : ctx.build.triggers[kill.origin];
        const greed =
          trigger !== undefined && ctx.build.sources.names[trigger.source] === 'fusion.fire.greed';
        kills[greed ? 'greed' : 'other']++;
        let drop = mul(mul(num(victim.def.dropMult), victim.rec.shardsPerStd), ctx.shardGain);
        if (victim.v3 !== null) drop = mul(drop, victim.v3.dropScale);
        credit.set(victim.id, greed ? mul(drop, 1.01) : drop);
      });
    const sim = createSimulation({ ...webRunConfig(run, 1, 10), maxTicks: 3600 }, loadGameData(), [
      watch,
    ]);
    while (!sim.state.finished) {
      for (const event of sim.step(NO_INPUT)) {
        if (event.type === 'enemyKilled') {
          expect(event.shards, `kill of ${event.enemyId}`).toBe(credit.get(event.enemyId));
        }
      }
    }
    // Seed 1 from wave 10: 5 kills by the coin, 42 by the rest.
    expect(kills.greed).toBeGreaterThan(0);
    expect(kills.other).toBeGreaterThan(kills.greed);
  });

  /** A template fusion and a hand fusion of each character: 固定投入, then the core. */
  const BUILDS: readonly (readonly [CharacterId, OuterId, OuterId])[] = [
    ['fire', 'poison', 'ice'],
    ['ice', 'crit', 'fire'],
    ['lightning', 'poison', 'summon'],
    ['summon', 'crit', 'lightning'],
  ];

  it.each(BUILDS)('runs %s’s builds of %s and %s for 600 ticks', (c, template, hand) => {
    const web = assembleWeb(content, c, FULL_SCOPE);
    const data = loadGameData();
    for (const outer of [template, hand]) {
      const invested = unlockInvestment(web, account, outer);
      const id = `fusion.${c}.${outer}.core`;
      const progress = buy(
        web,
        { ...invested, wallet: { shards: num(1e40), cores: 9, resonance: 0 } },
        account,
        id,
      );
      const run = webBuild(web, progress);
      expect(run.character.rules.length, outer).toBe(outer === hand ? 1 : 0);
      const sim = createSimulation(webRunConfig(run, 1, 1), data);
      for (let tick = 0; tick < 600; tick++) sim.step(NO_INPUT);
      expect(sim.state.finished, `${c}.${outer}`).toBe(false);
      expect(sim.state.tick, `${c}.${outer}`).toBe(600);
    }
  });
});

function runResult(overrides: Partial<RunResult> = {}): RunResult {
  return {
    startWave: 5,
    highestWaveReached: 18,
    highestWaveCleared: 17,
    clearedStartWave: true,
    endReason: 'death',
    ticks: 3600,
    shards: num(50),
    interestShards: ZERO,
    cores: 2,
    kills: 30,
    damage: { hit: ZERO, crit: ZERO, burn: ZERO, chain: ZERO, poison: ZERO, bleed: ZERO },
    damageBySource: { center: ZERO },
    counters: Object.fromEntries(COUNTER_IDS.map((id) => [id, 0])) as RunResult['counters'],
    maxHit: num(10),
    overkillSeconds: 0,
    leaks: 0,
    damageTaken: 0,
    damageTakenBy: Object.fromEntries(
      ENEMY_IDS.map((id) => [id, { hits: 0, damage: 0 }]),
    ) as RunResult['damageTakenBy'],
    bulletTakenBy: Object.fromEntries(
      ENEMY_IDS.map((id) => [id, { hits: 0, damage: 0 }]),
    ) as RunResult['bulletTakenBy'],
    reflectTakenBy: Object.fromEntries(
      ENEMY_IDS.map((id) => [id, { hits: 0, damage: 0 }]),
    ) as RunResult['reflectTakenBy'],
    killedBy: null,
    ...overrides,
  };
}

describe('settleWebRun (§5.1, D21)', () => {
  const data = fixtureData();
  const stats = computeStatBlock([{ stat: 'shardGain', kind: 'increased', value: 1 }], NO_EXTRAS);
  const progress: CharacterProgress = {
    ...owning({ [R1]: 1 }),
    wallet: { shards: num(100), cores: 3, resonance: 7 },
    spent: { shards: num(180), cores: 0, resonance: 0 },
    bestWave: 20,
    cycleBest: 12,
    prestiges: 1,
    resonanceEarned: 7,
    ascendancy: 'path-one',
    runs: 5,
  };

  it.each([
    ['below the best wave', 18, 20],
    ['past the best wave', 25, 25],
  ] as const)('equals settleRun on the copied fields, a run %s', (_name, reached, best) => {
    const result = runResult({ highestWaveReached: reached });
    const frozen = Object.freeze(structuredClone(progress));
    const settled = settleWebRun(frozen, result, data, stats);
    const meta = { shards: progress.wallet.shards, cores: 3, maxWave: 12, runs: 5 };
    const settlement = settleRun(meta, result, data, stats, DEFAULT_WEB_ECONOMY);
    expect(settled).toEqual({
      progress: {
        ...progress,
        wallet: { shards: meta.shards, cores: meta.cores, resonance: 7 },
        cycleBest: reached,
        runs: 6,
        bestWave: best,
      },
      settlement,
    });
    expect(settlement.skipShards).not.toBe(ZERO);
    expect(frozen).toEqual(progress);
  });

  it('starts and settles a run at walletWeight 1.5 on the unweighted wallet (E17, lead ruling G1)', () => {
    // Planted bugs: ◆金庫's weight reaching WebRun.walletShards, the run's config or the
    // settlement, which add the run's shards to the wallet as it is.
    const vault = withEffects(fire, R1, {
      modifiers: [{ stat: 'walletWeight', kind: 'flat', value: 0.5 }],
    });
    const run = webBuild(vault, progress);
    expect(run.stats.values.walletWeight).toBe(1.5);
    expect(run.walletShards).toBe(num(100));
    expect(webRunConfig(run, 7, 3).walletShards).toBe(num(100));
    const plain = webBuild(fire, progress);
    expect(plain.stats.values.walletWeight).toBe(1);
    const result = runResult({ highestWaveReached: 18 });
    const weighed = settleWebRun(progress, result, data, run.stats);
    expect(weighed).toEqual(settleWebRun(progress, result, data, plain.stats));
    // The wallet settleRun credits from 100, unweighted.
    const meta = { shards: num(100), cores: 3, maxWave: 12, runs: 5 };
    settleRun(meta, result, data, plain.stats, DEFAULT_WEB_ECONOMY);
    expect(weighed.progress.wallet.shards).toBe(meta.shards);
  });

  it('credits the wallet shards + interestShards (E17, lead ruling G5)', () => {
    // Planted bug: the pool left out of a web run's wallet.
    const result = runResult({ highestWaveReached: 18, interestShards: num(6.5) });
    const settled = settleWebRun(progress, result, data, stats);
    const meta = { shards: num(100), cores: 3, maxWave: 12, runs: 5 };
    const settlement = settleRun(meta, result, data, stats, DEFAULT_WEB_ECONOMY);
    expect(settled.settlement).toEqual(settlement);
    expect(settled.settlement.interestFromRun).toBe(num(6.5));
    expect(settled.progress.wallet.shards).toBe(meta.shards);
    const dry = settleWebRun(progress, runResult({ highestWaveReached: 18 }), data, stats);
    expect(settled.progress.wallet.shards).toBe(
      add(num(100), add(num(56.5), settlement.skipShards)),
    );
    expect(dry.progress.wallet.shards).toBe(add(num(100), add(num(50), settlement.skipShards)));
  });
});

describe('webStartWave', () => {
  it('reads this cycle’s best, not the all-time best (F43)', () => {
    const progress = { ...emptyProgress('fire'), bestWave: 40, cycleBest: 10 };
    expect(webStartWave(progress)).toBe(5);
    expect(webStartWave({ ...progress, cycleBest: 0 })).toBe(1);
    expect(webStartWave(progress, { ...DEFAULT_WEB_ECONOMY, startWaveRatio: 1 })).toBe(10);
  });
});
