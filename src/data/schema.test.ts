import { describe, expect, it } from 'vitest';
import type { EmitterGrant, GrantKind } from './emitters';
import { ENEMIES } from './enemies';
import { parseGameData } from './index';
import type { RuleId, RuleSpec } from './rules';
import { RULE_IDS } from './rules';
import {
  ConditionSchema,
  ConversionSpecSchema,
  EffectSpecSchema,
  EmitterGrantSchema,
  GameDataSchema,
  GRANT_SCHEMAS,
  ModifierSchema,
  RuleSpecSchema,
  TargetConditionSchema,
  TriggerSpecSchema,
} from './schema';
import { TALENTS } from './talents';
import type { GameData, TalentNode, V3WaveRules } from './types';
import { WAVES } from './waves';
import { V3_WAVES } from './wavesV3';

type Mutable<T> = T extends readonly (infer U)[]
  ? Mutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;

const content = (): Mutable<GameData> =>
  structuredClone({ enemies: ENEMIES, waves: WAVES, talents: TALENTS }) as Mutable<GameData>;

function talentAt(data: Mutable<GameData>, id: string): [number, Mutable<TalentNode>] {
  const index = data.talents.findIndex((node) => node.id === id);
  const node = data.talents[index];
  if (node === undefined) throw new Error(`No talent '${id}'`);
  return [index, node];
}

const SAMPLE_RULES: { readonly [K in RuleId]: Extract<RuleSpec, { id: K }> } = {
  steadyAim: { id: 'steadyAim', everyNth: 3, critMultiplierMore: 0.5, counts: 'shot' },
  eternalFlame: { id: 'eternalFlame', durationMore: -0.5 },
  overload: { id: 'overload', chainCountMultiplier: 2, retentionPenalty: 0.15 },
  glassCannon: { id: 'glassCannon', damageMore: 1 },
  farThrow: { id: 'farThrow', every: 4 },
  volcano: { id: 'volcano', periodSec: 3, radiusMult: 3, damageMult: 5 },
  chainBlast: { id: 'chainBlast', radius: 40, damagePct: 0.5, perBomb: 2 },
  icicle: { id: 'icicle', every: 4, damagePct: 4 },
  prism: { id: 'prism', perPierce: 0.2, maxBonus: 2 },
  sixCoils: { id: 'sixCoils', coils: 6, targets: 2, damageMult: 0.55 },
  frostflame: { id: 'frostflame', frostPct: 0.3, burnCapBonus: 3, zoneSlow: 0.3 },
  absoluteZero: { id: 'absoluteZero', globalSlow: 0.3, bossGapSec: 1, attackSpeedMore: -0.25 },
  gigantism: { id: 'gigantism', sizeMult: 2 },
  blastSpirit: {
    id: 'blastSpirit',
    every: 4,
    lifeSec: 4,
    damagePct: 1,
    burnStacks: 3,
    burnDamagePct: 1,
    maxLive: 6,
  },
  poisonSlow: { id: 'poisonSlow', stacksPer: 5, slowPer: 0.02, max: 0.4 },
  lockBeacon: { id: 'lockBeacon' },
  cannon: { id: 'cannon', rateMult: 1 / 3, splash: 60 },
  teslaTower: { id: 'teslaTower', chains: 2 },
  bugSea: { id: 'bugSea', countMult: 2 },
  hiveSplit: { id: 'hiveSplit', every: 5, lifeSec: 6, damagePct: 2, maxLive: 8 },
  swarmTune: { id: 'swarmTune', turrets: 2, dockSecMult: 1 },
  colossus: { id: 'colossus', damagePerMissing: 0.5 },
  hiveExpand: { id: 'hiveExpand', drones: 3 },
  hiveBuild: { id: 'hiveBuild', turrets: 2 },
  queenRole: { id: 'queenRole', damageMult: 2, sizeMult: 1.5, followBonus: 0.2 },
  hammerRole: { id: 'hammerRole', damageMult: 5, speedMult: 0.4 },
  focusFire: { id: 'focusFire' },
  shatterChain: { id: 'shatterChain' },
  bulletHell: { id: 'bulletHell' },
  frozenNoSplit: { id: 'frozenNoSplit' },
  chainFork: { id: 'chainFork', branches: 2 },
  chainRebound: { id: 'chainRebound', bounces: 2 },
  capacitor: { id: 'capacitor', fromJump: 3, factor: 1.15 },
  comboInertia: { id: 'comboInertia', idleKeep: 0.75 },
  endlessCombo: { id: 'endlessCombo' },
  afterimage: { id: 'afterimage', delaySec: 0.3, damagePct: 0.5 },
  compoundInterest: { id: 'compoundInterest' },
  fuse: { id: 'fuse', burnStacks: 1, fraction: 0.5 },
  iceChain: { id: 'iceChain', frostPct: 0.15, frozenMore: 1 },
  voltBee: {
    id: 'voltBee',
    every: 15,
    lifeSec: 5,
    maxLive: 3,
    everySec: 1,
    jumps: 2,
    damagePct: 0.5,
  },
  thunderZone: { id: 'thunderZone', everySec: 0.5, damagePct: 0.5 },
  permafrostGrowth: { id: 'permafrostGrowth', growth: 0.05, maxGrowth: 0.5 },
  frostBite: { id: 'frostBite', gain: 0.5 },
  eternalNight: { id: 'eternalNight', freezeSec: 0.5, everySec: 10 },
  vortex: { id: 'vortex', branches: 3 },
  stormEye: { id: 'stormEye', every: 50, damagePct: 3 },
  lightningRods: { id: 'lightningRods', chance: 0.25, jumps: 3, damagePct: 1 },
  judgment: { id: 'judgment', everySec: 1, damagePct: 2 },
  outpost: { id: 'outpost', turretRadius: 220 },
  selfDestruct: { id: 'selfDestruct', radius: 80, damagePct: 1.5 },
  interceptors: { id: 'interceptors', count: 2, radius: 120 },
  swarmSurge: { id: 'swarmSurge', periodSec: 8, damageMult: 2 },
  royalJelly: { id: 'royalJelly', lifeMult: 1.5 },
  breed: { id: 'breed', chance: 0.2, lifeSec: 6, damagePct: 2, maxLive: 12 },
  motherFactory: { id: 'motherFactory', periodSec: 6, lifeSec: 4, damagePct: 2 },
  pyreChain: { id: 'pyreChain', depth: 3 },
  zoneTune: { id: 'zoneTune', durationMult: 2, damageMult: 1, radiusMult: 1.25 },
  flameBee: { id: 'flameBee', burnStacks: 2, blastRadius: 60, blastDamagePct: 1 },
  frostBee: { id: 'frostBee', frostPct: 0.12 },
  thermalShock: { id: 'thermalShock', burnStacks: 2, hitPct: 2 },
  superconduct: {
    id: 'superconduct',
    arcs: 3,
    arcDamagePct: 0.5,
    frostPct: 0.2,
    shockFrostMore: 0.5,
  },
  frostSentry: {
    id: 'frostSentry',
    chance: 0.25,
    lifeSec: 5,
    maxLive: 4,
    everySec: 0.5,
    range: 300,
    count: 3,
    spreadDeg: 30,
    damagePct: 0.3,
  },
  plasma: { id: 'plasma', arcsPerBlast: 3, arcDamagePct: 0.5, shockBurnMore: 0.3 },
  stormWeb: { id: 'stormWeb', damagePct: 0.1, periodSec: 0.25, pairPeriodSec: 0.5 },
  hemorrhage: { id: 'hemorrhage', maxStacks: 8 },
  bulletRain: { id: 'bulletRain', periodSec: 10, durationSec: 2, countMult: 3 },
  barrageFan: { id: 'barrageFan', spreadDeg: 30 },
  barrageRing: { id: 'barrageRing', every: 6, directions: 12 },
  clusterShot: { id: 'clusterShot', count: 3, chance: 1 },
  barrageFocus: { id: 'barrageFocus', bonus: 0.2, when: 'boss' },
};

describe('ModifierSchema', () => {
  it.each([
    { stat: 'critChance', kind: 'flat', value: 0.02 },
    { stat: 'damage', kind: 'flat', value: 5 },
    { stat: 'damage', kind: 'increased', value: 0.2, tags: ['burn'] },
    { stat: 'damage', kind: 'more', value: -0.3, tags: ['hit', 'crit'] },
    { stat: 'damage', kind: 'increased', value: 0.5, tags: ['minion', 'poison'] },
    { stat: 'damage', kind: 'more', value: -0.5, tags: ['hit'], notTags: ['crit'] },
    { stat: 'damage', kind: 'increased', value: 0.1, notTags: ['projectile', 'lightning'] },
    { stat: 'damage', kind: 'more', value: 0.04, scope: 'fusion.fire.poison' },
    { stat: 'damage', kind: 'increased', value: 0.2, scope: 'center', tags: ['hit'] },
    { stat: 'damage', kind: 'increased', value: 0.3, scope: 'outer.barrage' },
    { stat: 'damage', kind: 'more', value: 0.1, scope: 'outer' },
    { stat: 'igniteChance', kind: 'flat', value: 0.3, tags: ['crit'] },
    { stat: 'critChance', kind: 'increased', value: 0.5, notTags: ['chain'], scope: 'hub' },
    { stat: 'critMultiplier', kind: 'more', value: 0.2, tags: ['chain'] },
    { stat: 'igniteAlways', kind: 'flat', value: 1, tags: ['crit'] },
    { stat: 'critAlways', kind: 'flat', value: 1, tags: ['chain'] },
    { stat: 'critChance', kind: 'flat', value: 0.1, scaling: { per: 'chainJump' } },
    {
      stat: 'damage',
      kind: 'more',
      value: 0.2,
      tags: ['chain'],
      scaling: { per: 'chainJump', every: 2, curve: 'log10', cap: 0.5 },
    },
    {
      stat: 'damage',
      kind: 'increased',
      value: 0.1,
      scaling: { per: 'chainJump', curve: 'pow', exponent: 1.5 },
    },
    { stat: 'damage', kind: 'more', value: 0.05, scaling: { per: 'targetBurnStacks' } },
    { stat: 'critChance', kind: 'flat', value: 0.001, scaling: { per: 'targetDistance' } },
    { stat: 'damage', kind: 'increased', value: 1, scaling: { per: 'lifeLostPct', cap: 0.5 } },
    { stat: 'damage', kind: 'more', value: 0.02, scaling: { per: 'targetPoisonStacks' } },
    { stat: 'damage', kind: 'more', value: 0.1, scaling: { per: 'targetShockStacks' } },
    { stat: 'damage', kind: 'increased', value: 0.6, scaling: { per: 'targetFrost', every: 0.1 } },
    { stat: 'damage', kind: 'more', value: 0.15, when: [{ targetHas: 'frost' }] },
    { stat: 'damage', kind: 'more', value: 0.3, when: [{ targetHas: 'frozen' }], scope: 'fusion' },
    { stat: 'frostOnHit', kind: 'flat', value: 0.08 },
    { stat: 'frostOnHit', kind: 'flat', value: 0.1, tags: ['projectile'] },
    { stat: 'damage', kind: 'more', value: 0.3, when: [{ targetHas: 'burn' }] },
    { stat: 'damage', kind: 'more', value: 0.3, when: [{ targetHas: 'poison' }] },
    { stat: 'damage', kind: 'more', value: 0.2, when: [{ targetHas: 'bleed' }] },
    {
      stat: 'damage',
      kind: 'more',
      value: 0.2,
      when: [{ stacksAtLeast: { ailment: 'shock', stacks: 2 } }],
    },
    {
      stat: 'critChance',
      kind: 'flat',
      value: 0.2,
      tags: ['hit'],
      when: [{ targetKind: 'boss' }, { targetHpBelow: 0.5 }],
    },
    {
      stat: 'damage',
      kind: 'increased',
      value: 0.5,
      when: [{ stacksAtLeast: { ailment: 'burn', stacks: 3 } }],
      scaling: { per: 'chainJump' },
    },
    { stat: 'damage', kind: 'increased', value: 0.02, scaling: { per: 'comboStacks' } },
    { stat: 'attackSpeed', kind: 'increased', value: 0.1 },
    { stat: 'attackSpeed', kind: 'more', value: 0.03, scaling: { per: 'comboStacks' } },
    { stat: 'attackSpeed', kind: 'more', value: 0.5, tags: ['minion'], scope: 'outer.summon' },
  ])('accepts %o', (modifier) => {
    expect(ModifierSchema.parse(modifier)).toEqual(modifier);
  });

  it.each<[string, unknown]>([
    [
      'a tag on a stat that is not scoped',
      { stat: 'projectileCount', kind: 'increased', value: 1, tags: ['crit'] },
    ],
    ['a tag on a flat modifier', { stat: 'damage', kind: 'flat', value: 5, tags: ['burn'] }],
    ['empty tags', { stat: 'damage', kind: 'increased', value: 0.1, tags: [] }],
    ['duplicate tags', { stat: 'damage', kind: 'more', value: 0.1, tags: ['burn', 'burn'] }],
    ['an unknown tag', { stat: 'damage', kind: 'more', value: 0.1, tags: ['all'] }],
    [
      'notTags on a stat that is not scoped',
      { stat: 'chainCount', kind: 'increased', value: 1, notTags: ['crit'] },
    ],
    ['notTags on a flat modifier', { stat: 'damage', kind: 'flat', value: 5, notTags: ['burn'] }],
    ['empty notTags', { stat: 'damage', kind: 'increased', value: 0.1, notTags: [] }],
    ['duplicate notTags', { stat: 'damage', kind: 'more', value: 0.1, notTags: ['crit', 'crit'] }],
    [
      'a tag in both tags and notTags',
      { stat: 'damage', kind: 'more', value: 0.1, tags: ['hit', 'crit'], notTags: ['crit'] },
    ],
    [
      'a scope on a stat that is not scoped',
      { stat: 'burnDamage', kind: 'flat', value: 1, scope: 'hub' },
    ],
    ['a scope on a flat modifier', { stat: 'damage', kind: 'flat', value: 5, scope: 'center' }],
    ['an unknown outer board', { stat: 'damage', kind: 'more', value: 1, scope: 'outer.water' }],
    ['a node id as scope', { stat: 'damage', kind: 'more', value: 1, scope: 'outer.fire.a.b' }],
    [
      'a fusion without its board',
      { stat: 'damage', kind: 'more', value: 1, scope: 'fusion.fire' },
    ],
    ['a non-string scope', { stat: 'damage', kind: 'more', value: 1, scope: 0 }],
    [
      'a scaling on a stat that is not scoped',
      { stat: 'chainCount', kind: 'flat', value: 1, scaling: { per: 'chainJump' } },
    ],
    [
      'a scaling on a flat damage modifier',
      { stat: 'damage', kind: 'flat', value: 1, scaling: { per: 'chainJump' } },
    ],
    [
      'an unknown scaling variable',
      { stat: 'critChance', kind: 'flat', value: 0.1, scaling: { per: 'minionLife' } },
    ],
    [
      'an unknown scaling curve',
      { stat: 'critChance', kind: 'flat', value: 0.1, scaling: { per: 'chainJump', curve: 'exp' } },
    ],
    [
      'a pow curve without an exponent',
      { stat: 'critChance', kind: 'flat', value: 0.1, scaling: { per: 'chainJump', curve: 'pow' } },
    ],
    [
      'an exponent without the pow curve',
      { stat: 'critChance', kind: 'flat', value: 0.1, scaling: { per: 'chainJump', exponent: 2 } },
    ],
    [
      'an unknown scaling key',
      { stat: 'critChance', kind: 'flat', value: 0.1, scaling: { per: 'chainJump', step: 2 } },
    ],
    [
      'a frost stat that is not scoped with a tag',
      { stat: 'frostSlowCap', kind: 'flat', value: 0.2, tags: ['hit'] },
    ],
    [
      'conditions on a stat that is not scoped',
      { stat: 'projectileCount', kind: 'more', value: 0.1, when: [{ targetHas: 'burn' }] },
    ],
    [
      'conditions on flat damage',
      { stat: 'damage', kind: 'flat', value: 5, when: [{ targetKind: 'elite' }] },
    ],
    ['empty conditions', { stat: 'damage', kind: 'more', value: 0.1, when: [] }],
    [
      'a trigger condition on a modifier',
      { stat: 'damage', kind: 'more', value: 0.1, when: [{ chance: 0.5 }] },
    ],
    [
      'a kill condition on a modifier',
      { stat: 'damage', kind: 'more', value: 0.1, when: [{ victimHas: 'burn' }] },
    ],
    [
      'frost stacks, which it has none of',
      {
        stat: 'damage',
        kind: 'more',
        value: 0.1,
        when: [{ stacksAtLeast: { ailment: 'frost', stacks: 1 } }],
      },
    ],
    [
      'an ailment condition on a modifier',
      { stat: 'damage', kind: 'more', value: 0.1, when: [{ ailment: 'burn' }] },
    ],
    ['an unknown stat', { stat: 'armour', kind: 'flat', value: 1 }],
    ['an unknown kind', { stat: 'damage', kind: 'added', value: 1 }],
    ['an infinite value', { stat: 'damage', kind: 'flat', value: Infinity }],
    ['a NaN value', { stat: 'damage', kind: 'flat', value: Number.NaN }],
    ['an unknown key', { stat: 'damage', kind: 'flat', value: 1, tag: ['hit'] }],
  ])('rejects %s', (_label, modifier) => {
    expect(ModifierSchema.safeParse(modifier).success).toBe(false);
  });

  it('reports tag, scope and scaling errors on their fields', () => {
    const result = ModifierSchema.safeParse({
      stat: 'chainCount',
      kind: 'more',
      value: 1,
      tags: ['chain'],
    });
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['tags']]);
    const not = ModifierSchema.safeParse({
      stat: 'damage',
      kind: 'more',
      value: 1,
      tags: ['chain'],
      notTags: ['chain'],
    });
    expect(not.error?.issues.map((issue) => issue.path)).toEqual([['notTags']]);
    const scope = ModifierSchema.safeParse({
      stat: 'chainCount',
      kind: 'more',
      value: 1,
      scope: 'outer.lightning',
    });
    expect(scope.error?.issues.map((issue) => issue.path)).toEqual([['scope']]);
    const unknown = ModifierSchema.safeParse({
      stat: 'damage',
      kind: 'more',
      value: 1,
      scope: 'x',
    });
    expect(unknown.error?.issues.map((issue) => issue.path)).toEqual([['scope']]);
    const scaling = ModifierSchema.safeParse({
      stat: 'maxLife',
      kind: 'flat',
      value: 1,
      scaling: { per: 'chainJump' },
    });
    expect(scaling.error?.issues.map((issue) => issue.path)).toEqual([['scaling']]);
    const pow = ModifierSchema.safeParse({
      stat: 'damage',
      kind: 'more',
      value: 1,
      scaling: { per: 'chainJump', curve: 'pow' },
    });
    expect(pow.error?.issues.map((issue) => issue.path)).toEqual([['scaling', 'exponent']]);
  });

  it('takes powFactor with an exponent and rejects it without one, as pow', () => {
    const factor = {
      stat: 'damage',
      kind: 'more',
      value: 1,
      scaling: { per: 'chainJump', curve: 'powFactor', exponent: 0.12 },
    };
    expect(ModifierSchema.parse(factor)).toEqual(factor);
    const capped = { ...factor, scaling: { ...factor.scaling, every: 10, cap: 9 } };
    expect(ModifierSchema.parse(capped)).toEqual(capped);
    const missing = ModifierSchema.safeParse({
      ...factor,
      scaling: { per: 'chainJump', curve: 'powFactor' },
    });
    expect(missing.error?.issues.map((issue) => [issue.path, issue.message])).toEqual([
      [
        ['scaling', 'exponent'],
        "exponent is required with curve 'pow' or 'powFactor' and allowed only there",
      ],
    ]);
  });
});

describe('ConditionSchema', () => {
  it.each([
    { targetHas: 'burn' },
    { targetKind: 'normal' },
    { targetKind: 'elite' },
    { targetKind: 'boss' },
    { targetHpBelow: 0.3 },
    { stacksAtLeast: { ailment: 'burn', stacks: 4 } },
    { chance: 0.25 },
    { cooldownSec: 2 },
    ...['crit', 'nonCrit', 'primary', 'chainJump', 'signature'].map((hitIs) => ({ hitIs })),
    { victimHas: 'burn' },
    { killedBy: 'hit' },
    { killedBy: 'burn' },
    ...['poison', 'bleed', 'shock'].flatMap((ailment) => [
      { targetHas: ailment },
      { victimHas: ailment },
    ]),
    { stacksAtLeast: { ailment: 'poison', stacks: 10 } },
    { stacksAtLeast: { ailment: 'shock', stacks: 2 } },
    // 'max': the ailment's stack cap; validation rejects it for poison, which has none.
    ...['burn', 'poison', 'shock'].map((ailment) => ({
      stacksAtLeast: { ailment, stacks: 'max' },
    })),
    { killedBy: 'poison' },
    { killedBy: 'bleed' },
    ...['burn', 'poison', 'bleed', 'shock'].map((ailment) => ({ ailment })),
    ...['frost', 'frozen'].flatMap((ailment) => [{ targetHas: ailment }, { victimHas: ailment }]),
    // inZone names a source; validation rejects the classes the selector syntax also takes.
    { inZone: 'outer.fire' },
    { inZone: 'center' },
    { inZone: 'fusion.fire.ice' },
  ])('accepts %o', (condition) => {
    expect(ConditionSchema.parse(condition)).toEqual(condition);
  });

  it.each([
    // Frost is a meter, not stacks, and is never applied as an ailment.
    ...['frost', 'frozen'].flatMap((ailment) => [
      { stacksAtLeast: { ailment, stacks: 1 } },
      { ailment },
      { killedBy: ailment },
    ]),
    // Bleed keeps one bleed, so it has no stacks to count; shock kills nothing.
    { stacksAtLeast: { ailment: 'bleed', stacks: 1 } },
    { stacksAtLeast: { ailment: 'bleed', stacks: 'max' } },
    { stacksAtLeast: { ailment: 'burn', stacks: 'cap' } },
    { stacksAtLeast: { ailment: 'burn' } },
    { killedBy: 'shock' },
    { targetKind: 'minion' },
    { hitIs: 'dot' },
    { chance: 0.5, cooldownSec: 1 },
    { inZone: 'fire' },
    { inZone: 'outer.fire', radius: 50 },
    {},
  ])('rejects %o', (condition) => {
    expect(ConditionSchema.safeParse(condition).success).toBe(false);
  });

  it.each([
    { targetState: 'dashing' },
    { targetState: 'stopped' },
    // Validation keeps targetFrostAtLeast in (0, 1].
    { targetFrostAtLeast: 0.3 },
    { targetFrostAtLeast: 1 },
  ])('accepts the enemy state condition %o (docs/v3 C7 design §1.6)', (condition) => {
    expect(ConditionSchema.parse(condition)).toEqual(condition);
  });

  it.each([
    { targetState: 'charging' },
    { targetState: 'orbiting' },
    { targetState: 'dashing', targetFrostAtLeast: 0.3 },
    { targetFrostAtLeast: '0.3' },
    { targetFrostAtLeast: Infinity },
    { targetFrostAtLeast: { ailment: 'frost' } },
  ])('rejects the enemy state condition %o', (condition) => {
    expect(ConditionSchema.safeParse(condition).success).toBe(false);
  });

  it.each([{ comboAtLeast: 1 }, { comboAtLeast: 15 }, { comboAtLeast: 'full' }])(
    'accepts the combo condition %o (E14; validation keeps a count whole and at least 1)',
    (condition) => {
      expect(ConditionSchema.parse(condition)).toEqual(condition);
    },
  );

  it.each([
    { comboAtLeast: 'max' },
    { comboAtLeast: Number.NaN },
    { comboAtLeast: Infinity },
    { comboAtLeast: '5' },
    { comboAtLeast: 5, stacks: 5 },
    { comboAtLeast: { stacks: 5 } },
  ])('rejects the combo condition %o', (condition) => {
    expect(ConditionSchema.safeParse(condition).success).toBe(false);
  });

  it('accepts the aura condition { inAura: true } (E15), as a condition and in a modifier’s when', () => {
    expect(ConditionSchema.parse({ inAura: true })).toEqual({ inAura: true });
    expect(TargetConditionSchema.parse({ inAura: true })).toEqual({ inAura: true });
    // 弱化's modifier.
    const weaken = { stat: 'damage', kind: 'increased', value: 0.2, when: [{ inAura: true }] };
    expect(ModifierSchema.parse(weaken)).toEqual(weaken);
  });

  it.each([
    { inAura: false },
    { inAura: 'true' },
    { inAura: 1 },
    { inAura: null },
    { inAura: true, radius: 160 },
    { inAura: true, targetHas: 'burn' },
    { inAura: { source: 'outer.aura' } },
  ])('rejects the aura condition %o (E15: always true, alone)', (condition) => {
    // Plants z.boolean() for z.literal(true), and a loose object.
    expect(ConditionSchema.safeParse(condition).success).toBe(false);
    expect(
      ModifierSchema.safeParse({ stat: 'damage', kind: 'increased', value: 0.2, when: [condition] })
        .success,
    ).toBe(false);
  });

  it('keeps comboAtLeast off a modifier: Modifier.when takes target conditions only (E14)', () => {
    // Plants the condition among the target conditions, which a modifier's when takes.
    const result = ModifierSchema.safeParse({
      stat: 'damage',
      kind: 'more',
      value: 1,
      when: [{ comboAtLeast: 'full' }],
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([['when', 0]]);
    expect(
      ModifierSchema.safeParse({
        stat: 'damage',
        kind: 'more',
        value: 1,
        when: [{ targetHas: 'burn' }],
      }).success,
    ).toBe(true);
  });
});

describe('EffectSpecSchema', () => {
  it.each([
    { kind: 'applyAilment', ailment: 'burn' },
    {
      kind: 'applyAilment',
      ailment: 'burn',
      stacks: 2,
      damagePct: 0.5,
      radius: 120,
      maxTargets: 3,
    },
    { kind: 'spreadAilment', ailment: 'burn', radius: 250 },
    { kind: 'spreadAilment', ailment: 'burn', radius: 250, effect: 0.4 },
    ...['burn', 'poison'].map((ailment) => ({
      kind: 'spreadAilment',
      ailment,
      radius: 90,
      fill: true,
    })),
    ...['poison', 'bleed', 'shock'].map((ailment) => ({ kind: 'applyAilment', ailment })),
    { kind: 'applyAilment', ailment: 'poison', stacks: 3, damagePct: 0.5, radius: 80 },
    { kind: 'spreadAilment', ailment: 'poison', radius: 100 },
    {
      kind: 'spreadAilment',
      ailment: 'poison',
      radius: 200,
      effect: 0.5,
      stacks: 0.5,
      maxTargets: 3,
    },
    { kind: 'explode', radius: 90, damagePct: 0.5 },
    { kind: 'explode', radius: 90, damagePct: 2, maxTargets: 5, tags: ['strike'], element: 'cold' },
    { kind: 'nova', radius: 200, damagePct: 1 },
    { kind: 'nova', radius: 200, damagePct: 1, at: 'event', element: 'lightning' },
    { kind: 'nova', radius: 200, damagePct: 1, at: 'player' },
    { kind: 'push', distance: 60, radius: 150 },
    { kind: 'addFrost', amount: 0.2 },
    { kind: 'addFrost', amount: 0.1, radius: 200, maxTargets: 5 },
    { kind: 'addFrost', amount: 0.1, radius: 200, maxTargets: 2, order: 'nearest' },
    { kind: 'applyAilment', ailment: 'shock', radius: 150, maxTargets: 2, order: 'id' },
    { kind: 'explode', radius: 90, damagePct: 0.5, maxTargets: 2, order: 'nearest' },
    {
      kind: 'spreadAilment',
      ailment: 'poison',
      radius: 200,
      maxTargets: 3,
      order: 'nearest',
    },
    { kind: 'heal', lifePct: 0.05 },
    { kind: 'shield', lifePct: 0.02, capPct: 0.3 },
    { kind: 'shield', lifePct: 0.2 },
    { kind: 'gainShards', fraction: 0.5 },
    { kind: 'groundZone', radius: 60, durationSec: 2, damagePctPerSec: 0.2 },
    {
      kind: 'groundZone',
      radius: 80,
      durationSec: 3,
      damagePctPerSec: 0,
      ailment: 'poison',
      ailmentStacks: 2,
      ailmentDamagePct: 0.5,
      addFrostPerSec: 0.4,
      slow: 0.3,
      tags: ['area'],
      element: 'cold',
    },
    { kind: 'repeatAttack', count: 1, damagePct: 0.5 },
    { kind: 'repeatAttack', count: 2, damagePct: 0.3, timing: 'now' },
    { kind: 'repeatAttack', count: 4, damagePct: 1, timing: 'nextAttack' },
    { kind: 'detonate', ailment: 'burn' },
    { kind: 'detonate', ailment: 'poison', fraction: 0.5, damage: 2 },
    { kind: 'detonate', ailment: 'bleed', radius: 120, maxTargets: 3, order: 'nearest' },
    { kind: 'spreadAilment', ailment: 'poison', radius: 100, toSplitChildren: 0.5 },
    { kind: 'projectiles', count: 3, damagePct: 0.5, aim: 'target' },
    { kind: 'projectiles', count: 4, damagePct: 0.2, aim: 'distinct', from: 'player' },
    { kind: 'projectiles', count: 12, damagePct: 0.1, aim: 'radial', pierce: -1, bounce: 2 },
    // C6b.1: the barrage payload's count link.
    { kind: 'projectiles', count: 4, damagePct: 0.25, aim: 'radial', countStat: 'barrageCount' },
    {
      kind: 'projectiles',
      count: 5,
      damagePct: 0.3,
      aim: 'fan',
      from: 'event',
      pierce: 1,
      spreadDeg: 45,
      tags: ['chain'],
      element: 'lightning',
    },
    { kind: 'slashLine', length: 300, width: 24, damagePct: 0.5, toward: 'outward' },
    { kind: 'slashLine', length: 200, width: 30, damagePct: 1, toward: 'nearest', from: 'event' },
    { kind: 'slashLine', length: 250, width: 20, damagePct: 0.3, toward: 'along' },
    // FL: along a drone's flight.
    { kind: 'slashLine', length: 300, width: 24, damagePct: 1, toward: 'flight', from: 'target' },
    {
      kind: 'slashLine',
      length: 400,
      width: 40,
      damagePct: 0.8,
      toward: 'eventTarget',
      from: 'target',
      alwaysCrit: true,
      critScale: 1,
      tags: ['chain'],
    },
    { kind: 'coinHit', multiplier: 10 },
    { kind: 'coinHit', multiplier: 5, ignoreShield: true, ignoreArmour: false },
    { kind: 'execute' },
    { kind: 'chainBolt', jumps: 2, damagePct: 0.5 },
    { kind: 'chainBolt', jumps: 0, damagePct: 1, shockStacks: 1, from: 'eventTarget' },
    { kind: 'chainBolt', jumps: 31, damagePct: 0.2, shockStacks: 3, from: 'nearestToPoint' },
    // E7: the nearest other enemy, several bolts and a drawn arc.
    { kind: 'chainBolt', jumps: 0, damagePct: 0.5, from: 'nearestOther', bolts: 3, arc: true },
    { kind: 'chainBolt', jumps: 2, damagePct: 0.5, from: 'nearestToPoint', bolts: 2, arc: false },
    { kind: 'chainBolt', jumps: 1, damagePct: 0.5, bolts: 1, arc: true },
    { kind: 'comboStack', stacks: 1 },
    { kind: 'buff', stat: 'attackSpeed', more: 2, durationSec: 2 },
    { kind: 'buff', stat: 'attackSpeed', more: -0.3, durationSec: 0.5, tags: ['minion', 'hit'] },
    // E6: 熱震's 解凍.
    { kind: 'thaw' },
    // E15: ◆引力's pull to the aura's edge, and to a distance.
    { kind: 'pull', to: 'auraEdge' },
    { kind: 'pull', to: 0 },
    { kind: 'pull', to: 160 },
    // E17: ◆撒幣's and ◆買斷's spends, and one paid only while its target lives (G5);
    // validate.ts holds the fraction to (0, 1].
    { kind: 'spendShards', fraction: 0.001 },
    { kind: 'spendShards', fraction: 1 },
    { kind: 'spendShards', fraction: 0.002, liveTarget: true },
    // E17: 利息's payout at its defaults and with both fields; validate.ts holds rateStep to
    // >= 0, rateMax to (0, 1] and the effect to a waveCleared trigger of interest alone.
    { kind: 'interest' },
    { kind: 'interest', rateStep: 0.005, rateMax: 0.1 },
    { kind: 'interest', rateStep: 0 },
    // E9: 血河's bleed spread, behind the event enemy, with poison's cap and order.
    { kind: 'spreadAilment', ailment: 'bleed', radius: 60 },
    { kind: 'spreadAilment', ailment: 'bleed', radius: 60, behind: true },
    {
      kind: 'spreadAilment',
      ailment: 'bleed',
      radius: 80,
      effect: 0.5,
      behind: false,
      maxTargets: 2,
      order: 'nearest',
    },
  ])('accepts %o', (effect) => {
    expect(EffectSpecSchema.parse(effect)).toEqual(effect);
  });

  it.each<[string, unknown]>([
    [
      'spreadAilment burn with stacks',
      { kind: 'spreadAilment', ailment: 'burn', radius: 250, stacks: 0.5 },
    ],
    [
      'spreadAilment burn with maxTargets',
      { kind: 'spreadAilment', ailment: 'burn', radius: 250, maxTargets: 3 },
    ],
    [
      'spreadAilment burn with toSplitChildren',
      { kind: 'spreadAilment', ailment: 'burn', radius: 250, toSplitChildren: 0.5 },
    ],
    ...['frost', 'frozen'].map((ailment): [string, unknown] => [
      `applyAilment ${ailment}`,
      { kind: 'applyAilment', ailment },
    ]),
    ...['shock', 'frost'].map((ailment): [string, unknown] => [
      `spreadAilment ${ailment}`,
      { kind: 'spreadAilment', ailment, radius: 100 },
    ]),
    // E9: behind is the bleed spread's alone, which moves no stack count and splits nothing.
    ...['burn', 'poison'].map((ailment): [string, unknown] => [
      `spreadAilment ${ailment} with behind`,
      { kind: 'spreadAilment', ailment, radius: 100, behind: true },
    ]),
    [
      'spreadAilment bleed with stacks',
      { kind: 'spreadAilment', ailment: 'bleed', radius: 60, stacks: 0.5 },
    ],
    [
      'spreadAilment bleed with toSplitChildren',
      { kind: 'spreadAilment', ailment: 'bleed', radius: 60, toSplitChildren: 0.5 },
    ],
    // fill is for the two that can go uncapped; a bleed is one per enemy, or capped at 8.
    [
      'spreadAilment bleed with fill',
      { kind: 'spreadAilment', ailment: 'bleed', radius: 60, fill: true },
    ],
    [
      'spreadAilment burn with fill not a boolean',
      { kind: 'spreadAilment', ailment: 'burn', radius: 250, fill: 1 },
    ],
    [
      'spreadAilment bleed with behind not a boolean',
      { kind: 'spreadAilment', ailment: 'bleed', radius: 60, behind: 1 },
    ],
    [
      'spreadAilment bleed with behind undefined',
      { kind: 'spreadAilment', ailment: 'bleed', radius: 60, behind: undefined },
    ],
    ['spreadAilment bleed without a radius', { kind: 'spreadAilment', ailment: 'bleed' }],
    [
      'spreadAilment bleed at an unknown order',
      { kind: 'spreadAilment', ailment: 'bleed', radius: 60, order: 'farthest' },
    ],
    [
      'spreadAilment poison with an unknown key',
      { kind: 'spreadAilment', ailment: 'poison', radius: 100, targets: 3 },
    ],
    ['addFrost without an amount', { kind: 'addFrost', radius: 100 }],
    ['addFrost with an unknown key', { kind: 'addFrost', amount: 0.2, stacks: 1 }],
    ['detonate without an ailment', { kind: 'detonate', radius: 100 }],
    ...['shock', 'frost', 'frozen'].map((ailment): [string, unknown] => [
      `detonate ${ailment}, which deals no damage over time`,
      { kind: 'detonate', ailment },
    ]),
    ['detonate with an unknown key', { kind: 'detonate', ailment: 'burn', stacks: 2 }],
    ['detonate at an unknown order', { kind: 'detonate', ailment: 'burn', order: 'farthest' }],
    ['explode without a radius', { kind: 'explode', damagePct: 0.5 }],
    ['nova at an unknown point', { kind: 'nova', radius: 100, damagePct: 1, at: 'target' }],
    ['an element that is not one', { kind: 'nova', radius: 100, damagePct: 1, element: 'fire' }],
    ['an unknown key', { kind: 'heal', lifePct: 0.1, amount: 1 }],
    ['shield without lifePct', { kind: 'shield', capPct: 0.2 }],
    ['shield with an unknown key', { kind: 'shield', lifePct: 0.2, cap: 0.2 }],
    ['shield with capPct undefined', { kind: 'shield', lifePct: 0.2, capPct: undefined }],
    ['an unknown order', { kind: 'explode', radius: 90, damagePct: 1, order: 'farthest' }],
    ['order on a nova', { kind: 'nova', radius: 90, damagePct: 1, order: 'nearest' }],
    ['order on push', { kind: 'push', distance: 60, radius: 150, order: 'nearest' }],
    [
      'order on a burn spread',
      { kind: 'spreadAilment', ailment: 'burn', radius: 250, order: 'nearest' },
    ],
    [
      'groundZone with an unknown key',
      { kind: 'groundZone', radius: 60, durationSec: 2, damagePctPerSec: 0.2, maxTargets: 3 },
    ],
    [
      'groundZone applying frost as an ailment',
      { kind: 'groundZone', radius: 60, durationSec: 2, damagePctPerSec: 0, ailment: 'frost' },
    ],
    ['groundZone without a duration', { kind: 'groundZone', radius: 60, damagePctPerSec: 0.2 }],
    ['repeatAttack without a count', { kind: 'repeatAttack', damagePct: 0.5 }],
    ['repeatAttack without damagePct', { kind: 'repeatAttack', count: 1 }],
    [
      'repeatAttack at an unknown timing',
      { kind: 'repeatAttack', count: 1, damagePct: 0.5, timing: 'later' },
    ],
    [
      'repeatAttack with an unknown key',
      { kind: 'repeatAttack', count: 1, damagePct: 0.5, radius: 100 },
    ],
    ['projectiles without an aim', { kind: 'projectiles', count: 3, damagePct: 0.5 }],
    ['projectiles without a count', { kind: 'projectiles', damagePct: 0.5, aim: 'radial' }],
    ['projectiles without damagePct', { kind: 'projectiles', count: 3, aim: 'radial' }],
    [
      'projectiles at an unknown aim',
      { kind: 'projectiles', count: 3, damagePct: 0.5, aim: 'nearest' },
    ],
    [
      'projectiles from an unknown point',
      { kind: 'projectiles', count: 3, damagePct: 0.5, aim: 'radial', from: 'target' },
    ],
    [
      'projectiles with an unknown key',
      { kind: 'projectiles', count: 3, damagePct: 0.5, aim: 'radial', radius: 100 },
    ],
    ...(['projectileCount', 'barrage', 'chainCount'] as const).map(
      (countStat): [string, unknown] => [
        `projectiles linked to '${countStat}' (C6b.1)`,
        { kind: 'projectiles', count: 4, damagePct: 0.25, aim: 'radial', countStat },
      ],
    ),
    [
      'projectiles linked to no stat (C6b.1)',
      { kind: 'projectiles', count: 4, damagePct: 0.25, aim: 'radial', countStat: null },
    ],
    [
      'countStat on repeatAttack (C6b.1)',
      { kind: 'repeatAttack', count: 1, damagePct: 0.5, countStat: 'barrageCount' },
    ],
    [
      'countStat on a nova (C6b.1)',
      { kind: 'nova', radius: 90, damagePct: 1, countStat: 'barrageCount' },
    ],
    [
      'countStat on a slashLine (C6b.1)',
      {
        kind: 'slashLine',
        length: 300,
        width: 24,
        damagePct: 0.5,
        toward: 'outward',
        countStat: 'barrageCount',
      },
    ],
    [
      'countStat on a chainBolt (C6b.1)',
      { kind: 'chainBolt', jumps: 2, damagePct: 0.5, countStat: 'barrageCount' },
    ],
    [
      "slashLine toward 'player'",
      { kind: 'slashLine', length: 300, width: 24, damagePct: 0.5, toward: 'player' },
    ],
    ['slashLine without toward', { kind: 'slashLine', length: 300, width: 24, damagePct: 0.5 }],
    [
      'slashLine without length',
      { kind: 'slashLine', width: 24, damagePct: 0.5, toward: 'outward' },
    ],
    [
      'slashLine without width',
      { kind: 'slashLine', length: 300, damagePct: 0.5, toward: 'outward' },
    ],
    [
      'slashLine without damagePct',
      { kind: 'slashLine', length: 300, width: 24, toward: 'outward' },
    ],
    [
      'slashLine from an unknown point',
      {
        kind: 'slashLine',
        length: 300,
        width: 24,
        damagePct: 0.5,
        toward: 'outward',
        from: 'player',
      },
    ],
    [
      'slashLine with an element',
      {
        kind: 'slashLine',
        length: 300,
        width: 24,
        damagePct: 0.5,
        toward: 'outward',
        element: 'cold',
      },
    ],
    ['coinHit without a multiplier', { kind: 'coinHit' }],
    ['coinHit with tags', { kind: 'coinHit', multiplier: 10, tags: ['chain'] }],
    ['coinHit with shardCostPct (B4)', { kind: 'coinHit', multiplier: 10, shardCostPct: 0.1 }],
    ['chainBolt without jumps', { kind: 'chainBolt', damagePct: 0.5 }],
    ['chainBolt without damagePct', { kind: 'chainBolt', jumps: 2 }],
    ['chainBolt from the player', { kind: 'chainBolt', jumps: 2, damagePct: 0.5, from: 'player' }],
    ['chainBolt with an element', { kind: 'chainBolt', jumps: 2, damagePct: 0.5, element: 'cold' }],
    ['chainBolt with tags', { kind: 'chainBolt', jumps: 2, damagePct: 0.5, tags: ['area'] }],
    [
      'chainBolt with a chain policy field',
      { kind: 'chainBolt', jumps: 2, damagePct: 0.5, bounces: 1 },
    ],
    [
      "chainBolt from 'nearest' (E7)",
      { kind: 'chainBolt', jumps: 2, damagePct: 0.5, from: 'nearest' },
    ],
    [
      'chainBolt with bolts as a string (E7)',
      { kind: 'chainBolt', jumps: 2, damagePct: 0.5, bolts: '3' },
    ],
    [
      'chainBolt with an infinite bolts (E7)',
      { kind: 'chainBolt', jumps: 2, damagePct: 0.5, bolts: Infinity },
    ],
    ['chainBolt with arc 1 (E7)', { kind: 'chainBolt', jumps: 2, damagePct: 0.5, arc: 1 }],
    [
      'chainBolt with an arc undefined (E7)',
      { kind: 'chainBolt', jumps: 2, damagePct: 0.5, arc: undefined },
    ],
    ['comboStack without stacks', { kind: 'comboStack' }],
    ['comboStack with a cap (C6b.2)', { kind: 'comboStack', stacks: 1, cap: 20 }],
    ['buff without a stat', { kind: 'buff', more: 2, durationSec: 2 }],
    ['buff of damage', { kind: 'buff', stat: 'damage', more: 2, durationSec: 2 }],
    ['buff without more', { kind: 'buff', stat: 'attackSpeed', durationSec: 2 }],
    ['buff without durationSec', { kind: 'buff', stat: 'attackSpeed', more: 2 }],
    [
      'buff with an unknown tag',
      { kind: 'buff', stat: 'attackSpeed', more: 2, durationSec: 2, tags: ['summon'] },
    ],
    [
      'buff with an unknown key',
      { kind: 'buff', stat: 'attackSpeed', more: 2, durationSec: 2, stacks: 1 },
    ],
    ['thaw with a number (E6)', { kind: 'thaw', amount: 1 }],
    ['thaw with a radius (E6)', { kind: 'thaw', radius: 90 }],
    ['pull without to (E15)', { kind: 'pull' }],
    ['pull with an extra key (E15)', { kind: 'pull', to: 'auraEdge', radius: 90 }],
    ['pull to another string (E15)', { kind: 'pull', to: 'edge' }],
    ['pull to a number as a string (E15)', { kind: 'pull', to: '160' }],
    ['pull to NaN (E15)', { kind: 'pull', to: Number.NaN }],
    ['pull to Infinity (E15)', { kind: 'pull', to: Infinity }],
    ['spendShards without a fraction (E17)', { kind: 'spendShards' }],
    ['spendShards with an extra key (E17)', { kind: 'spendShards', fraction: 0.001, wallet: true }],
    ['spendShards with a fraction as a string (E17)', { kind: 'spendShards', fraction: '0.1%' }],
    ['spendShards with a NaN fraction (E17)', { kind: 'spendShards', fraction: Number.NaN }],
    ['spendShards with an infinite fraction (E17)', { kind: 'spendShards', fraction: Infinity }],
    [
      'spendShards with liveTarget false (G5)',
      { kind: 'spendShards', fraction: 0.001, liveTarget: false },
    ],
    ['interest with an extra key (E17)', { kind: 'interest', pool: true }],
    ['interest with a rate (E17)', { kind: 'interest', rate: 0.01 }],
    ['interest with a rateStep as a string (E17)', { kind: 'interest', rateStep: '0.5%' }],
    ['interest with a NaN rateStep (E17)', { kind: 'interest', rateStep: Number.NaN }],
    ['interest with an infinite rateMax (E17)', { kind: 'interest', rateMax: Infinity }],
    ['interest with a NaN rateMax (E17)', { kind: 'interest', rateMax: Number.NaN }],
  ])('rejects %s', (_label, effect) => {
    expect(EffectSpecSchema.safeParse(effect).success).toBe(false);
  });

  it('requires damagePctPerSec on a groundZone, saying how to write a zone without damage', () => {
    const result = EffectSpecSchema.safeParse({ kind: 'groundZone', radius: 60, durationSec: 2 });
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ['damagePctPerSec'],
        message: 'damagePctPerSec is required; use 0 for a zone that only applies its status terms',
      }),
    ]);
  });
});

describe('TriggerSpecSchema', () => {
  it('accepts a trigger with conditions and effects', () => {
    const trigger = {
      on: 'crit',
      when: [{ chance: 0.3 }, { targetHas: 'burn' }],
      do: [{ kind: 'explode', radius: 90, damagePct: 0.5 }],
    };
    expect(TriggerSpecSchema.parse(trigger)).toEqual(trigger);
    const periodic = { on: 'periodic', every: 8, do: [{ kind: 'heal', lifePct: 0.05 }] };
    expect(TriggerSpecSchema.parse(periodic)).toEqual(periodic);
  });

  it.each([
    { pick: 'nearest' },
    { pick: 'farthest', from: 'player', range: 400 },
    { pick: 'highestHp', excludeBoss: true },
    { pick: 'densest', from: 'event' },
    { pick: 'outermost', excludeEventTarget: false },
    { pick: 'player' },
    { pick: 'mostStacks', ailment: 'shock', range: 300, excludeEventTarget: true },
  ])('accepts the target selector %o', (target) => {
    const trigger = { on: 'periodic', every: 2, target, do: [{ kind: 'heal', lifePct: 0.05 }] };
    expect(TriggerSpecSchema.parse(trigger)).toEqual(trigger);
  });

  it.each<[string, unknown]>([
    ['no pick', {}],
    ['an unknown pick', { pick: 'random' }],
    ['a pick name alone', 'nearest'],
    ['an ailment without stacks', { pick: 'mostStacks', ailment: 'bleed' }],
    ['an unknown origin', { pick: 'nearest', from: 'target' }],
    ['an infinite range', { pick: 'nearest', range: Infinity }],
    ['an unknown key', { pick: 'nearest', maxTargets: 2 }],
  ])('rejects a target selector with %s', (_label, target) => {
    const trigger = { on: 'kill', target, do: [{ kind: 'heal', lifePct: 0.05 }] };
    expect(TriggerSpecSchema.safeParse(trigger).success).toBe(false);
  });

  it.each([
    ['an unknown event', { on: 'tick', do: [{ kind: 'heal', lifePct: 0.1 }] }],
    ['no effect list', { on: 'kill' }],
    ['an unknown effect', { on: 'kill', do: [{ kind: 'teleport' }] }],
    ['an unknown key', { on: 'kill', do: [], selector: { pick: 'nearest' } }],
  ])('rejects %s', (_label, trigger) => {
    expect(TriggerSpecSchema.safeParse(trigger).success).toBe(false);
  });
});

describe('the spread mark (E3)', () => {
  it('takes `spread` as a boolean on an applyAilment and on a target selector, a strike’s too', () => {
    const spark = {
      kind: 'applyAilment',
      ailment: 'burn',
      radius: 90,
      maxTargets: 2,
      order: 'nearest',
      spread: true,
    };
    expect(EffectSpecSchema.parse(spark)).toEqual(spark);
    // false parses; validation refuses it (src/data/validate.ts).
    expect(EffectSpecSchema.parse({ ...spark, spread: false })).toEqual({
      ...spark,
      spread: false,
    });
    const picked = {
      on: 'kill',
      target: { pick: 'farthest', range: 120, spread: true },
      do: [{ kind: 'applyAilment', ailment: 'shock' }],
    };
    expect(TriggerSpecSchema.parse(picked)).toEqual(picked);
    const strike = {
      ...SAMPLE_GRANTS.strike,
      target: { pick: 'farthest', range: 300, spread: true },
    };
    expect(EmitterGrantSchema.parse(strike)).toEqual(strike);
  });

  it.each<[string, unknown]>([
    ['a spreadAilment burn', { kind: 'spreadAilment', ailment: 'burn', radius: 250, spread: true }],
    [
      'a spreadAilment poison',
      { kind: 'spreadAilment', ailment: 'poison', radius: 90, spread: true },
    ],
    [
      'a spreadAilment bleed (E9)',
      { kind: 'spreadAilment', ailment: 'bleed', radius: 60, behind: true, spread: true },
    ],
    ['an explode', { kind: 'explode', radius: 90, damagePct: 0.5, spread: true }],
    [
      'a groundZone',
      { kind: 'groundZone', radius: 40, durationSec: 1, damagePctPerSec: 0.2, spread: true },
    ],
    [
      'an applyAilment, not a boolean',
      { kind: 'applyAilment', ailment: 'burn', radius: 90, spread: 1 },
    ],
    [
      'an applyAilment, a string',
      { kind: 'applyAilment', ailment: 'burn', radius: 90, spread: 'true' },
    ],
  ])('rejects `spread` on %s', (_label, effect) => {
    expect(EffectSpecSchema.safeParse(effect).success).toBe(false);
  });

  it('rejects a target selector’s `spread` that is not a boolean', () => {
    for (const spread of [1, 'true', null]) {
      const trigger = {
        on: 'kill',
        target: { pick: 'farthest', range: 120, spread },
        do: [{ kind: 'heal', lifePct: 0.05 }],
      };
      expect(TriggerSpecSchema.safeParse(trigger).success, String(spread)).toBe(false);
    }
  });
});

describe('ConversionSpecSchema', () => {
  it.each([
    ['to poison', { to: 'poison', fraction: 0.3 }],
    ['tagged, to an element', { tags: ['minion', 'crit'], to: 'cold', fraction: 0.5 }],
    ['to burn', { to: 'burn', fraction: 1 }],
    ['to bleed', { to: 'bleed', fraction: 0.1 }],
    ['to lightning', { to: 'lightning', fraction: 0.2 }],
  ])('accepts a conversion %s', (_label, conversion) => {
    expect(ConversionSpecSchema.parse(conversion)).toEqual(conversion);
  });

  it.each([
    ['an unknown target', { to: 'fire', fraction: 0.3 }],
    ['a target that is a hit', { to: 'hit', fraction: 0.3 }],
    ['no fraction', { to: 'poison' }],
    ['an unknown tag', { tags: ['drone'], to: 'poison', fraction: 0.3 }],
    ['an unknown key', { to: 'poison', fraction: 0.3, scope: 'center' }],
  ])('rejects %s', (_label, conversion) => {
    expect(ConversionSpecSchema.safeParse(conversion).success).toBe(false);
  });
});

const SAMPLE_GRANTS: { readonly [K in GrantKind]: Extract<EmitterGrant, { kind: K }> } = {
  thorns: { kind: 'thorns', damagePct: 2 },
  segment: {
    kind: 'segment',
    endpoints: 'shocked',
    links: 1,
    range: 150,
    damagePct: 0.2,
    shockStacks: 2,
    periodSec: 0.5,
  },
  strike: {
    kind: 'strike',
    name: 'thunderclap',
    periodSec: 2,
    target: { pick: 'highestHp', range: 400, excludeBoss: true },
    damagePct: 3,
    radius: 60,
    element: 'lightning',
    chainJumps: 3,
    shockStacks: 1,
  },
  drone: {
    kind: 'drone',
    drones: 3,
    turrets: 1,
    damagePct: 0.8,
    turretDamagePct: 0.4,
    name: 'sample',
  },
  aura: {
    kind: 'aura',
    damagePct: 0.3,
    everyNth: { n: 4, mult: 4 },
    corona: { periodSec: 8, damagePct: 1 },
  },
  orbit: { kind: 'orbit', ring: 1, count: 2, damagePct: 0.5, cooldownSec: 0.25, orbRadius: 16 },
  barrage: { kind: 'barrage', damagePct: 0.25 },
  goldRing: { kind: 'goldRing', radius: 200, dropPct: 0.5 },
};

describe('EmitterGrantSchema', () => {
  it('accepts every grant kind with its fields, through its own schema too', () => {
    for (const kind of Object.keys(GRANT_SCHEMAS) as GrantKind[]) {
      const grant = SAMPLE_GRANTS[kind];
      expect(EmitterGrantSchema.parse(grant)).toEqual(grant);
      expect(GRANT_SCHEMAS[kind].parse(grant)).toEqual(grant);
    }
    expect(EmitterGrantSchema.parse({ kind: 'thorns' })).toEqual({ kind: 'thorns' });
    const bare = { kind: 'segment', endpoints: 'shocked' };
    expect(EmitterGrantSchema.parse(bare)).toEqual(bare);
    // C5.8's endpoints and pairing period; validate.ts holds the period to 0 or more.
    for (const between of [
      { kind: 'segment', endpoints: 'drones' },
      { kind: 'segment', endpoints: 'summons', pairPeriodSec: 0.5 },
      { kind: 'segment', endpoints: 'drones', pairPeriodSec: -1 },
    ]) {
      expect(EmitterGrantSchema.parse(between)).toEqual(between);
      expect(GRANT_SCHEMAS.segment.parse(between)).toEqual(between);
    }
    const strike = {
      kind: 'strike',
      name: 'lightningStrike',
      periodSec: 1,
      target: { pick: 'nearest' },
      damagePct: 2,
    };
    expect(EmitterGrantSchema.parse(strike)).toEqual(strike);
    // validate.ts rejects the 'player' pick and a jump count outside 0..8, not the schema.
    const unchecked = { ...strike, target: { pick: 'player' }, chainJumps: 9.5 };
    expect(EmitterGrantSchema.parse(unchecked)).toEqual(unchecked);
  });

  it.each([
    ['an unknown kind', { kind: 'spikes' }],
    ['a damage share that is not a number', { kind: 'thorns', damagePct: '3' }],
    ['a damage share that is not finite', { kind: 'thorns', damagePct: Infinity }],
    ['an unknown key', { kind: 'thorns', radius: 40 }],
    ['a segment without endpoints', { kind: 'segment', links: 2 }],
    ['a segment between unknown endpoints', { kind: 'segment', endpoints: 'enemies' }],
    [
      'a segment pairing period that is not finite',
      { kind: 'segment', endpoints: 'drones', pairPeriodSec: Infinity },
    ],
    [
      'a segment pairing period that is not a number',
      { kind: 'segment', endpoints: 'summons', pairPeriodSec: '0.5' },
    ],
    ['a segment range that is not finite', { kind: 'segment', endpoints: 'shocked', range: NaN }],
    ['a segment with an unknown key', { kind: 'segment', endpoints: 'shocked', radius: 40 }],
    ['a strike without a name', { ...SAMPLE_GRANTS.strike, name: undefined }],
    ['a strike without a period', { ...SAMPLE_GRANTS.strike, periodSec: undefined }],
    ['a strike without a target', { ...SAMPLE_GRANTS.strike, target: undefined }],
    ['a strike without a damage share', { ...SAMPLE_GRANTS.strike, damagePct: undefined }],
    ['a strike with a pick name alone', { ...SAMPLE_GRANTS.strike, target: 'nearest' }],
    ['a strike with an unknown pick', { ...SAMPLE_GRANTS.strike, target: { pick: 'random' } }],
    ['a strike of a fire element', { ...SAMPLE_GRANTS.strike, element: 'fire' }],
    ['a strike jump count that is not finite', { ...SAMPLE_GRANTS.strike, chainJumps: Infinity }],
    ['a strike radius that is not a number', { ...SAMPLE_GRANTS.strike, radius: '60' }],
    ['a strike with an unknown key', { ...SAMPLE_GRANTS.strike, links: 2 }],
  ])('rejects %s', (_label, grant) => {
    expect(EmitterGrantSchema.safeParse(grant).success).toBe(false);
  });

  it("takes a strike's targets as a number and its tags as damage tags (E16)", () => {
    const hedgehog = {
      kind: 'strike',
      name: 'hedgehog',
      periodSec: 1,
      target: { pick: 'nearest', range: 200 },
      targets: 6,
      damagePct: 0.75,
      tags: ['thorns'],
    };
    expect(EmitterGrantSchema.parse(hedgehog)).toEqual(hedgehog);
    expect(GRANT_SCHEMAS.strike.parse(hedgehog)).toEqual(hedgehog);
    // validate.ts holds the targets to [1, 8] and the tags to delivery tags, not the schema.
    const unchecked = { ...hedgehog, targets: 9.5, tags: ['hit', 'burn', 'hit'] };
    expect(EmitterGrantSchema.parse(unchecked)).toEqual(unchecked);
  });

  it.each([
    ['targets that are NaN', { targets: NaN }],
    ['targets that are not finite', { targets: Infinity }],
    ['targets that are not a number', { targets: '6' }],
    ['a tag that is not a damage tag', { tags: ['spikes'] }],
    ['tags that are not a list', { tags: 'thorns' }],
    ['an extra key', { thorns: true }],
  ])("rejects a strike's %s (E16)", (_label, fields) => {
    const grant = { ...SAMPLE_GRANTS.strike, ...fields };
    expect(EmitterGrantSchema.safeParse(grant).success).toBe(false);
    expect(GRANT_SCHEMAS.strike.safeParse(grant).success).toBe(false);
  });

  it('accepts a drone grant with any of its fields left out', () => {
    for (const grant of [
      { kind: 'drone' },
      { kind: 'drone', drones: 2 },
      { kind: 'drone', turrets: 2 },
      { kind: 'drone', damagePct: 1.5, name: 'b' },
      { kind: 'drone', turrets: 1, turretDamagePct: 0.6 },
      // validate.ts rejects counts that are not whole numbers or outside 1..24, not the schema.
      { kind: 'drone', drones: 0.5 },
      { kind: 'drone', drones: 99 },
      { kind: 'drone', drones: 20, turrets: 5 },
    ]) {
      expect(EmitterGrantSchema.parse(grant)).toEqual(grant);
      expect(GRANT_SCHEMAS.drone.parse(grant)).toEqual(grant);
    }
  });

  it('accepts aura and orbit grants with any of their fields left out', () => {
    for (const grant of [
      { kind: 'aura' },
      { kind: 'aura', damagePct: 0.5 },
      { kind: 'aura', everyNth: { n: 4, mult: 4 } },
      { kind: 'aura', corona: { periodSec: 8, damagePct: 1 } },
      { kind: 'orbit' },
      { kind: 'orbit', count: 2 },
      { kind: 'orbit', ring: 1, cooldownSec: 1 },
      // validate.ts rejects a ring other than 0 or 1, a count that is not whole and an everyNth.n
      // below 2, not the schema.
      { kind: 'orbit', ring: 2, count: 1.5 },
      { kind: 'aura', everyNth: { n: 1.5, mult: 0 }, corona: { periodSec: 0.1, damagePct: 0 } },
    ] as const) {
      expect(EmitterGrantSchema.parse(grant)).toEqual(grant);
      expect(GRANT_SCHEMAS[grant.kind].parse(grant)).toEqual(grant);
    }
  });

  it.each([
    ['an aura with an unknown key', { kind: 'aura', radius: 160 }],
    ['an aura damage share that is not finite', { kind: 'aura', damagePct: Infinity }],
    ['an everyNth without its multiplier', { kind: 'aura', everyNth: { n: 4 } }],
    ['an everyNth with an unknown key', { kind: 'aura', everyNth: { n: 4, mult: 4, every: 2 } }],
    ['an everyNth that is a number', { kind: 'aura', everyNth: 4 }],
    ['a corona without its period', { kind: 'aura', corona: { damagePct: 1 } }],
    [
      'a corona share that is not a number',
      { kind: 'aura', corona: { periodSec: 8, damagePct: '1' } },
    ],
    ['an orbit with an unknown key', { kind: 'orbit', revPerSec: 2 }],
    ['an orbit ring that is not a number', { kind: 'orbit', ring: 'outer' }],
    ['an orbit count that is not finite', { kind: 'orbit', count: Infinity }],
    ['an orbit cooldown that is not finite', { kind: 'orbit', cooldownSec: NaN }],
  ])('rejects %s', (_label, grant) => {
    expect(EmitterGrantSchema.safeParse(grant).success).toBe(false);
  });

  it.each([
    ['a turret count that is not finite', { kind: 'drone', turrets: Infinity }],
    ['a turret count that is not a number', { kind: 'drone', turrets: '1' }],
    ['a turret damage share that is not finite', { kind: 'drone', turretDamagePct: NaN }],
    ['a drone count that is not finite', { kind: 'drone', drones: Infinity }],
    ['a drone count that is not a number', { kind: 'drone', drones: '3' }],
    ['a drone damage share that is not finite', { kind: 'drone', damagePct: NaN }],
    ['a drone grant name that is not a string', { kind: 'drone', drones: 3, name: 7 }],
    ['a drone grant with an unknown key', { kind: 'drone', drones: 3, radius: 40 }],
  ])('rejects %s', (_label, grant) => {
    expect(EmitterGrantSchema.safeParse(grant).success).toBe(false);
    expect(GRANT_SCHEMAS.drone.safeParse(grant).success).toBe(false);
  });
});

describe('RuleSpecSchema', () => {
  it('accepts every rule id with its parameters', () => {
    for (const id of RULE_IDS) {
      expect(RuleSpecSchema.parse(SAMPLE_RULES[id])).toEqual(SAMPLE_RULES[id]);
    }
    const chainMore = { ...SAMPLE_RULES.overload, chainMore: 3.5 };
    expect(RuleSpecSchema.parse(chainMore)).toEqual(chainMore);
    const perAttack = { ...SAMPLE_RULES.steadyAim, counts: 'attack' };
    expect(RuleSpecSchema.parse(perAttack)).toEqual(perAttack);
  });

  it.each([
    ['a rule that became data', { id: 'critsAlwaysIgnite', nonCritHitMore: -0.5 }],
    [
      'Pandemic, which became data',
      { id: 'pandemic', spreadRadius: 250, spreadEffect: 0.4, hitMore: -0.3 },
    ],
    ['a missing parameter', { id: 'steadyAim', everyNth: 3 }],
    ['a missing choice', { id: 'steadyAim', everyNth: 3, critMultiplierMore: 0.5 }],
    [
      'an unknown choice',
      { id: 'steadyAim', everyNth: 3, critMultiplierMore: 0.5, counts: 'volley' },
    ],
    ['a parameter of another rule', { id: 'glassCannon', damageMore: 1, durationMore: 1 }],
    ['a lob form missing a parameter', { id: 'volcano', periodSec: 3, radiusMult: 3 }],
    ['a lob form with the params name', { id: 'farThrow', farThrowEvery: 4 }],
    [
      'a lob form with its compiled fields',
      { id: 'chainBlast', radius: 40, damagePct: 0.5, perBomb: 2, trigger: 1, effect: 0 },
    ],
    ['a fan form missing a parameter', { id: 'icicle', every: 4 }],
    ['a fan form with the params names', { id: 'icicle', icicleEvery: 4, icicleDamagePct: 4 }],
    [
      'a fan form with a parameter of another',
      { id: 'prism', perPierce: 0.2, maxBonus: 2, every: 4 },
    ],
    ['a fan form parameter that is not a number', { id: 'prism', perPierce: '0.2', maxBonus: 2 }],
    ['a fan form with an unknown key', { id: 'icicle', every: 4, damagePct: 4, perPierce: 0.2 }],
    ['an arc form missing a parameter', { id: 'sixCoils', coils: 6, targets: 2 }],
    [
      'an arc form with the params name',
      { id: 'sixCoils', coils: 6, targets: 2, damageMult: 0.55, arc: null },
    ],
    [
      'an arc form parameter that is not a number',
      { id: 'sixCoils', coils: 6, targets: '2', damageMult: 0.55 },
    ],
    ['巨大化 without its sizeMult (E1)', { id: 'gigantism' }],
    ['巨大化 with a sizeMult that is not a number (E1)', { id: 'gigantism', sizeMult: '2' }],
    ['巨大化 with an unknown key (E1)', { id: 'gigantism', sizeMult: 2, countMult: 0.5 }],
    ['巨大化 with a sizeMult that is not finite (E1)', { id: 'gigantism', sizeMult: Infinity }],
    ['a non-numeric parameter', { id: 'eternalFlame', durationMore: '-0.5' }],
    [
      'an undefined optional parameter',
      { id: 'overload', chainCountMultiplier: 2, retentionPenalty: 0.2, chainMore: undefined },
    ],
  ])('rejects %s', (_label, rule) => {
    expect(RuleSpecSchema.safeParse(rule).success).toBe(false);
  });
});

describe('GameDataSchema', () => {
  it('parses the real content unchanged and freezes it', () => {
    const data = GameDataSchema.parse(content());
    expect(data).toEqual(content());
    expect(Object.isFrozen(data.talents)).toBe(true);
    expect(Object.isFrozen(data.enemies.pentagon.splitInto)).toBe(true);
    expect(Object.isFrozen(data.talents[0]?.links)).toBe(true);
  });

  it('requires every enemy id and rejects unknown ones', () => {
    const missing = content();
    Reflect.deleteProperty(missing.enemies, 'shard');
    expect(GameDataSchema.safeParse(missing).success).toBe(false);

    const unknown = { ...content(), enemies: { ...ENEMIES, circle: ENEMIES.square } };
    expect(GameDataSchema.safeParse(unknown).success).toBe(false);
  });

  it('accepts triggers and conversions on a talent, and requires both lists', () => {
    const triggers = content();
    Object.assign(talentAt(triggers, 'vitality')[1], {
      triggers: [{ on: 'kill', do: [{ kind: 'gainShards', fraction: 0.2 }] }],
    });
    expect(GameDataSchema.safeParse(triggers).success).toBe(true);

    const conversions = content();
    Object.assign(talentAt(conversions, 'vitality')[1], {
      conversions: [{ to: 'poison', fraction: 0.3 }],
    });
    expect(GameDataSchema.safeParse(conversions).success).toBe(true);

    const bad = content();
    Object.assign(talentAt(bad, 'vitality')[1], { conversions: [{ to: 'fire', fraction: 0.3 }] });
    expect(GameDataSchema.safeParse(bad).success).toBe(false);

    for (const list of ['triggers', 'conversions']) {
      const missing = content();
      Reflect.deleteProperty(talentAt(missing, 'vitality')[1], list);
      expect(GameDataSchema.safeParse(missing).success, list).toBe(false);
    }
  });

  it('accepts emitter grants on a talent, and requires the list', () => {
    const grants = content();
    Object.assign(talentAt(grants, 'vitality')[1], { emitters: [{ kind: 'thorns' }] });
    expect(GameDataSchema.safeParse(grants).success).toBe(true);

    const bad = content();
    Object.assign(talentAt(bad, 'vitality')[1], { emitters: [{ kind: 'nova' }] });
    expect(GameDataSchema.safeParse(bad).success).toBe(false);

    const missing = content();
    Reflect.deleteProperty(talentAt(missing, 'vitality')[1], 'emitters');
    expect(GameDataSchema.safeParse(missing).success).toBe(false);
  });

  it('rejects unknown talent kinds and archetypes', () => {
    const kind = content();
    Object.assign(talentAt(kind, 'vitality')[1], { kind: 'mastery' });
    expect(GameDataSchema.safeParse(kind).success).toBe(false);

    const archetype = content();
    Object.assign(talentAt(archetype, 'vitality')[1], { archetype: 'summon' });
    expect(GameDataSchema.safeParse(archetype).success).toBe(false);
  });
});

describe('enemy defs and the v3 wave block (docs/v3 C7 design §1.2)', () => {
  /** The content character runs receive: the enemies with the v3 wave table. */
  const v3Content = (): Mutable<GameData> =>
    structuredClone({ enemies: ENEMIES, waves: V3_WAVES, talents: TALENTS }) as Mutable<GameData>;
  const V3_IDS = [
    'shielder',
    'regenerator',
    'dasher',
    'shooter',
    'summoner',
    'treasure',
    'onion',
  ] as const;

  it('parses the v3 content unchanged and freezes its behaviours and v3 block', () => {
    const data = GameDataSchema.parse(v3Content());
    expect(data).toEqual(v3Content());
    expect(Object.isFrozen(data.enemies.onion.behaviour)).toBe(true);
    expect(Object.isFrozen(data.waves.v3?.treasure)).toBe(true);
    expect(Object.isFrozen(data.waves.v3?.affixes[0])).toBe(true);
  });

  it('requires tough and boss on every def, so that no default can leak', () => {
    for (const flag of ['tough', 'boss'] as const) {
      for (const id of ['square', 'hexagon', 'boss', 'shielder', 'onion'] as const) {
        const data = v3Content();
        Reflect.deleteProperty(data.enemies[id], flag);
        expect(GameDataSchema.safeParse(data).success, `${id} without ${flag}`).toBe(false);
      }
    }
  });

  it('rejects an unknown key in every behaviour and in the burst, and an unknown kind', () => {
    for (const id of V3_IDS) {
      const data = v3Content();
      const behaviour = data.enemies[id].behaviour;
      if (behaviour === undefined) throw new Error(`${id} has no behaviour`);
      Object.assign(behaviour, { extra: 1 });
      expect(GameDataSchema.safeParse(data).success, id).toBe(false);
    }
    const burst = v3Content();
    const layers = burst.enemies.onion.behaviour;
    if (layers?.kind !== 'layers') throw new Error('the onion has no layers');
    Object.assign(layers.burst, { extra: 1 });
    expect(GameDataSchema.safeParse(burst).success).toBe(false);
    const kind = v3Content();
    Object.assign(kind.enemies.dasher, { behaviour: { kind: 'teleport', dist: 100 } });
    expect(GameDataSchema.safeParse(kind).success).toBe(false);
  });

  it('rejects an unknown key in the v3 block, an affix entry and the treasure schedule', () => {
    const parts: ((v3: Mutable<V3WaveRules>) => object)[] = [
      (v3) => v3,
      (v3) => v3.affixes[0] as object,
      (v3) => v3.treasure,
    ];
    for (const [i, part] of parts.entries()) {
      const data = v3Content();
      const v3 = data.waves.v3;
      if (v3 === undefined) throw new Error('no v3 block');
      Object.assign(part(v3), { extra: 1 });
      expect(GameDataSchema.safeParse(data).success, `part ${i}`).toBe(false);
    }
  });
});

describe('parseGameData schema errors', () => {
  it('rejects a tag on a stat that is not scoped, naming the path', () => {
    const data = content();
    const [i, node] = talentAt(data, 'keenEye');
    const m = node.modifiers.length;
    node.modifiers.push({ stat: 'projectileCount', kind: 'more', value: 0.1, tags: ['crit'] });
    expect(() => parseGameData(data)).toThrow(
      `talents.${i}.modifiers.${m}.tags: tags are only allowed on scoped stats, and not on flat damage`,
    );
  });

  it('rejects a tag on a flat damage modifier', () => {
    const data = content();
    const [i, node] = talentAt(data, 'keenEye');
    const m = node.modifiers.length;
    node.modifiers.push({ stat: 'damage', kind: 'flat', value: 2, tags: ['hit'] });
    expect(() => parseGameData(data)).toThrow(`talents.${i}.modifiers.${m}.tags: tags are only`);
  });

  it('rejects an unknown rule id', () => {
    const data = content();
    const [i, node] = talentAt(data, 'glassCannon');
    Object.assign(node, { rules: [{ id: 'glasCannon', damageMore: 1 }] });
    expect(() => parseGameData(data)).toThrow(`talents.${i}.rules.0.id: Invalid discriminator`);
  });
});

describe('the per-tick variables and killShards (C6b.3)', () => {
  const coin = { kind: 'coinHit', multiplier: 10, ignoreShield: true } as const;

  it.each(['shardsHeld', 'enemiesInAura'])('takes %s as a scaling’s per, on any curve', (per) => {
    for (const mod of [
      {
        stat: 'damage',
        kind: 'more',
        value: 1,
        scaling: { per, curve: 'powFactor', exponent: 0.06 },
      },
      { stat: 'damage', kind: 'increased', value: 0.02, scaling: { per, cap: 0.2 } },
      { stat: 'critChance', kind: 'flat', value: 0.01, scaling: { per, every: 5, curve: 'log10' } },
    ]) {
      expect(ModifierSchema.parse(mod)).toEqual(mod);
    }
    expect(
      ModifierSchema.safeParse({
        stat: 'damage',
        kind: 'more',
        value: 1,
        scaling: { per: 'shardHeld' },
      }).success,
    ).toBe(false);
  });

  it('takes a trigger’s killShards as a finite number, and refuses NaN, Infinity, a string and an unknown key', () => {
    const trigger = { on: 'explode', do: [coin], killShards: 0.01 };
    expect(TriggerSpecSchema.parse(trigger)).toEqual(trigger);
    for (const killShards of [Number.NaN, Infinity, -Infinity, '1%', null]) {
      const result = TriggerSpecSchema.safeParse({ ...trigger, killShards });
      expect(
        result.error?.issues.map((issue) => issue.path),
        String(killShards),
      ).toEqual([['killShards']]);
    }
    const typo = TriggerSpecSchema.safeParse({ on: 'explode', do: [coin], killShard: 0.01 });
    expect(typo.error?.issues.map((issue) => [issue.code, issue.path])).toEqual([
      ['unrecognized_keys', []],
    ]);
  });
});
