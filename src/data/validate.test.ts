import { describe, expect, it } from 'vitest';
import type { EmitterGrant } from './emitters';
import { ENEMIES } from './enemies';
import { loadGameData, parseGameData } from './index';
import { TALENTS } from './talents';
import { isBehaviourModifier } from './stats';
import type { Modifier } from './stats';
import { CONDITION_CONTEXTS, TRIGGER_EVENTS } from './triggers';
import type {
  Condition,
  ConditionKey,
  ConversionSpec,
  EffectSpec,
  ScalingSpec,
  SlashLineSpec,
  TriggerSpec,
} from './triggers';
import type { GameData, TalentNode, V3WaveRules } from './types';
import {
  grantConflicts,
  MAX_KEYSTONES,
  needsDescKey,
  starArchetypeIssues,
  validateGameData,
} from './validate';
import type { GrantingNode } from './validate';
import { WAVES } from './waves';
import { V3_WAVES } from './wavesV3';

type Mutable<T> = T extends readonly (infer U)[]
  ? Mutable<U>[]
  : T extends object
    ? { -readonly [K in keyof T]: Mutable<T[K]> }
    : T;

const content = (): Mutable<GameData> =>
  structuredClone({ enemies: ENEMIES, waves: WAVES, talents: TALENTS }) as Mutable<GameData>;

function talent(data: Mutable<GameData>, id: string): Mutable<TalentNode> {
  const node = data.talents.find((n) => n.id === id);
  if (node === undefined) throw new Error(`No talent '${id}'`);
  return node;
}

function smallNode(id: string, links: string[]): Mutable<TalentNode> {
  return {
    id,
    kind: 'small',
    pos: { x: 600, y: 600 },
    links,
    modifiers: [],
    rules: [],
    triggers: [],
    conversions: [],
    emitters: [],
    archetype: 'none',
    nameKey: `talent.${id}.name`,
  };
}

/** Issues for a copy of the real content after `mutate`. */
function issuesAfter(mutate: (data: Mutable<GameData>) => void): string[] {
  const data = content();
  mutate(data);
  return validateGameData(data);
}

describe('real content', () => {
  it('loads and validates', () => {
    const data = loadGameData();
    expect(validateGameData(data)).toEqual([]);
    expect(loadGameData()).toBe(data);
  });

  it('has the M1 web v1 shape (docs/MILESTONES.md M1)', () => {
    const { talents } = loadGameData();
    expect(talents.length).toBeGreaterThanOrEqual(38);
    expect(talents.length).toBeLessThanOrEqual(46);
    const start = talents.filter((node) => node.kind === 'start');
    expect(start.map((node) => node.id)).toEqual(['start']);
    const repeatable = talents.find((node) => node.kind === 'repeatable');
    expect(repeatable?.links).toContain('start');
    for (const archetype of ['crit', 'dot', 'chain'] as const) {
      const nodes = talents.filter((node) => node.archetype === archetype);
      expect(nodes.filter((node) => node.kind === 'notable')).toHaveLength(2);
      expect(nodes.filter((node) => node.kind === 'keystone')).toHaveLength(1);
    }
    // One notable per bridge group.
    const bridges = talents.filter((node) => node.archetype === 'hybrid');
    expect(bridges.filter((node) => node.kind === 'notable')).toHaveLength(3);
  });

  it('keeps nodes far enough apart to click', () => {
    const { talents } = loadGameData();
    for (const a of talents) {
      for (const b of talents) {
        if (a === b) continue;
        const dist = Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y);
        expect(dist, `${a.id}–${b.id}`).toBeGreaterThanOrEqual(90);
      }
    }
  });

  it('uses distinct colors for M1’s enemy types and a shape of its own for each v3 type', () => {
    const defs = Object.values(loadGameData().enemies);
    const colors = defs.filter((def) => def.behaviour === undefined).map((def) => def.color);
    expect(colors).toHaveLength(6);
    expect(new Set(colors).size).toBe(colors.length);
    // The v3 types share one neutral outline (game-design-v3 §6), the treasure's gold aside:
    // their shapes tell them apart.
    for (const def of defs.filter((d) => d.behaviour !== undefined)) {
      expect(defs.filter((other) => other.shape === def.shape).map((d) => d.id)).toEqual([def.id]);
    }
  });
});

describe('validateGameData: talents', () => {
  it('accepts an unmodified copy', () => {
    expect(issuesAfter(() => {})).toEqual([]);
  });

  it('rejects an asymmetric link', () => {
    expect(issuesAfter((d) => talent(d, 'vitality').links.push('keenEye'))).toEqual([
      "talent 'vitality': links to 'keenEye' but 'keenEye' does not link back",
    ]);
  });

  it('rejects unreachable nodes', () => {
    const issues = issuesAfter((d) => {
      d.talents.push(smallNode('islandA', ['islandB']), smallNode('islandB', ['islandA']));
    });
    expect(issues).toEqual([
      "talent 'islandA': not reachable from the start node",
      "talent 'islandB': not reachable from the start node",
    ]);
  });

  it('rejects duplicate ids', () => {
    const issues = issuesAfter((d) => d.talents.push(structuredClone(talent(d, 'vitality'))));
    expect(issues).toEqual(["talents: duplicate id 'vitality'"]);
  });

  it('rejects two start nodes', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'vitality').kind = 'start';
    });
    expect(issues).toContain("talents: expected exactly one 'start' node, found 2");
  });

  it('rejects a missing start node', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'start').kind = 'small';
    });
    expect(issues).toEqual(["talents: expected exactly one 'start' node, found 0"]);
  });

  it('rejects a start node away from the origin', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'start').pos.x = 10;
    });
    expect(issues).toEqual(["talent 'start': start node must be at (0, 0)"]);
  });

  it('rejects links to unknown nodes, self links and duplicate links', () => {
    expect(issuesAfter((d) => talent(d, 'vitality').links.push('nowhere'))).toEqual([
      "talent 'vitality': links to unknown node 'nowhere'",
    ]);
    expect(issuesAfter((d) => talent(d, 'vitality').links.push('vitality'))).toEqual([
      "talent 'vitality': links to itself",
    ]);
    expect(issuesAfter((d) => talent(d, 'vitality').links.push('start'))).toEqual([
      "talent 'vitality': duplicate link to 'start'",
    ]);
  });

  it('rejects a repeatable node without repeat', () => {
    const issues = issuesAfter((d) => {
      delete talent(d, 'might').repeat;
    });
    expect(issues).toEqual(["talent 'might': repeatable node needs 'repeat'"]);
  });

  it('rejects repeat on a non-repeatable node', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'vitality').repeat = { baseShards: 10, growth: 1.5 };
    });
    expect(issues).toEqual(["talent 'vitality': only repeatable nodes may have 'repeat'"]);
  });

  it('rejects rules outside keystones and notables and keystones without rules', () => {
    expect(
      issuesAfter((d) => talent(d, 'vitality').rules.push({ id: 'glassCannon', damageMore: 1 })),
    ).toEqual([
      "talent 'vitality': only keystones and notables may have rules",
      "talent 'vitality': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
    ]);
    expect(
      issuesAfter((d) => {
        const node = talent(d, 'glassCannon');
        node.rules = [];
        delete node.descKey;
      }),
    ).toEqual([
      "talent 'glassCannon': keystone needs a rule, a trigger, a conversion, an emitter or a behaviour modifier",
    ]);
  });

  it('accepts a keystone whose behaviour is all modifiers (Searing Crits)', () => {
    const searing = talent(content(), 'searingCrits');
    expect(searing.kind).toBe('keystone');
    expect(searing.rules).toEqual([]);
    expect(
      issuesAfter((d) => {
        // Plain modifiers alone do not make a keystone.
        talent(d, 'searingCrits').modifiers = [{ stat: 'damage', kind: 'more', value: -0.5 }];
      }),
    ).toEqual([
      "talent 'searingCrits': keystone needs a rule, a trigger, a conversion, an emitter or a behaviour modifier",
      "talent 'searingCrits': descKey describes rules, triggers, conversions, emitters and behaviour modifiers; this node has none",
    ]);
  });

  it('accepts the Pandemic keystone through its trigger alone', () => {
    const pandemic = talent(content(), 'pandemic');
    expect(pandemic.kind).toBe('keystone');
    expect(pandemic.rules).toEqual([]);
    expect(pandemic.modifiers.filter(isBehaviourModifier)).toEqual([]);
    expect(pandemic.triggers).toHaveLength(1);
    expect(
      issuesAfter((d) => {
        talent(d, 'pandemic').triggers = [];
      }),
    ).toEqual([
      "talent 'pandemic': keystone needs a rule, a trigger, a conversion, an emitter or a behaviour modifier",
      "talent 'pandemic': descKey describes rules, triggers, conversions, emitters and behaviour modifiers; this node has none",
    ]);
  });

  it(`rejects more than ${MAX_KEYSTONES} keystones`, () => {
    const issues = issuesAfter((d) => {
      const hub = talent(d, 'vitality');
      const existing = d.talents.filter((node) => node.kind === 'keystone').length;
      for (let i = existing; i <= MAX_KEYSTONES; i++) {
        const id = `extraKeystone${i}`;
        hub.links.push(id);
        d.talents.push({
          ...smallNode(id, [hub.id]),
          kind: 'keystone',
          rules: [{ id: 'glassCannon', damageMore: 1 }],
          descKey: `talent.${id}.desc`,
        });
      }
    });
    expect(issues).toEqual([`talents: ${MAX_KEYSTONES + 1} keystones, at most 6 allowed`]);
  });

  it('rejects empty i18n keys', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'vitality').nameKey = '';
      talent(d, 'glassCannon').descKey = '';
    });
    expect(issues).toEqual([
      "talent 'glassCannon': empty descKey",
      "talent 'vitality': empty nameKey",
    ]);
  });

  it('requires a descKey exactly on nodes with rules or behaviour modifiers', () => {
    const issues = issuesAfter((d) => {
      delete talent(d, 'glassCannon').descKey;
      delete talent(d, 'staticFocus').descKey;
      talent(d, 'vitality').descKey = 'talent.vitality.desc';
      talent(d, 'keenEye').modifiers.push({
        stat: 'igniteChance',
        kind: 'flat',
        value: 0.1,
        tags: ['crit'],
      });
      talent(d, 'precision').modifiers.push({ stat: 'critAlways', kind: 'flat', value: 1 });
      talent(d, 'kindling').modifiers.push({
        stat: 'damage',
        kind: 'more',
        value: 0.1,
        notTags: ['crit'],
      });
      // Tags on damage only change a number the talent screen can show.
      talent(d, 'spark').modifiers.push({
        stat: 'damage',
        kind: 'more',
        value: 0.1,
        tags: ['chain'],
      });
    });
    expect(issues).toEqual([
      "talent 'glassCannon': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
      "talent 'vitality': descKey describes rules, triggers, conversions, emitters and behaviour modifiers; this node has none",
      "talent 'keenEye': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
      "talent 'precision': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
      "talent 'kindling': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
      "talent 'staticFocus': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
    ]);
  });

  it('rejects scaling parameters out of range', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'staticFocus').modifiers.push(
        { stat: 'critChance', kind: 'flat', value: 0.1, scaling: { per: 'chainJump', every: 0 } },
        {
          stat: 'damage',
          kind: 'more',
          value: 0.1,
          scaling: { per: 'chainJump', curve: 'pow', exponent: -1 },
        },
      );
    });
    expect(issues).toEqual([
      "talent 'staticFocus': modifiers[3] scaling.every must be > 0 (got 0)",
      "talent 'staticFocus': modifiers[4] scaling.exponent must be > 0 (got -1)",
    ]);
  });

  /** A powFactor damage more of value 1 at exponent 0.12, with `mod` and `scaling` over it. */
  const factor = (
    mod: Partial<Mutable<Modifier>> = {},
    scaling: Partial<ScalingSpec> = {},
  ): Mutable<Modifier> => ({
    stat: 'damage',
    kind: 'more',
    value: 1,
    ...mod,
    scaling: { per: 'chainJump', curve: 'powFactor', exponent: 0.12, ...scaling },
  });

  it('rejects powFactor off a more of value 1, with a cap below 1 or exponent <= 0', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'staticFocus').modifiers.push(
        factor({ kind: 'increased' }),
        factor({ value: 0.5 }),
        factor({}, { cap: 0.8 }),
        factor({}, { exponent: 0 }),
        factor({ stat: 'critChance', kind: 'flat' }),
        factor({ value: 2 }),
        factor({ kind: 'increased', value: 0.1 }, { cap: 0, exponent: -0.5 }),
      );
    });
    expect(issues).toEqual([
      "talent 'staticFocus': modifiers[3] kind must be 'more' with scaling.curve 'powFactor' (got 'increased')",
      "talent 'staticFocus': modifiers[4] value must be 1 with scaling.curve 'powFactor' (got 0.5)",
      "talent 'staticFocus': modifiers[5] scaling.cap must be >= 1 with curve 'powFactor' (got 0.8)",
      "talent 'staticFocus': modifiers[6] scaling.exponent must be > 0 (got 0)",
      "talent 'staticFocus': modifiers[7] kind must be 'more' with scaling.curve 'powFactor' (got 'flat')",
      "talent 'staticFocus': modifiers[8] value must be 1 with scaling.curve 'powFactor' (got 2)",
      "talent 'staticFocus': modifiers[9] scaling.exponent must be > 0 (got -0.5)",
      "talent 'staticFocus': modifiers[9] kind must be 'more' with scaling.curve 'powFactor' (got 'increased')",
      "talent 'staticFocus': modifiers[9] value must be 1 with scaling.curve 'powFactor' (got 0.1)",
      "talent 'staticFocus': modifiers[9] scaling.cap must be >= 1 with curve 'powFactor' (got 0)",
    ]);
  });

  it('accepts powFactor on a more of value 1, uncapped or capped at 1 or more', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'staticFocus').modifiers.push(
        factor(),
        factor({}, { cap: 1 }),
        factor({ tags: ['hit'], scope: 'center' }, { cap: 9, every: 10, exponent: 0.06 }),
      );
    });
    expect(issues).toEqual([]);
    // The other curves keep their caps below 1 and their other kinds and values.
    const others = issuesAfter((d) => {
      talent(d, 'staticFocus').modifiers.push(
        { stat: 'damage', kind: 'increased', value: 0.5, scaling: { per: 'chainJump', cap: 0.8 } },
        {
          stat: 'damage',
          kind: 'more',
          value: 0.1,
          scaling: { per: 'chainJump', curve: 'pow', exponent: 2, cap: 0.5 },
        },
      );
    });
    expect(others).toEqual([]);
  });

  it('rejects rule parameters out of range', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'steadyAim').rules = [
        { id: 'steadyAim', everyNth: 0, critMultiplierMore: -2, counts: 'shot' },
      ];
    });
    expect(issues).toEqual([
      "talent 'steadyAim': rule 'steadyAim' everyNth must be a positive integer (got 0)",
      "talent 'steadyAim': rule 'steadyAim' critMultiplierMore must be > -1 (got -2)",
    ]);
    const chainMore = issuesAfter((d) => {
      talent(d, 'overload').rules = [
        { id: 'overload', chainCountMultiplier: 2, retentionPenalty: 0.2, chainMore: -1 },
      ];
    });
    expect(chainMore).toEqual([
      "talent 'overload': rule 'overload' chainMore must be > -1 (got -1)",
    ]);
  });

  it('rejects lob form parameters out of range, and takes them at their edges', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'steadyAim').rules = [
        { id: 'farThrow', every: 1 },
        { id: 'volcano', periodSec: 0, radiusMult: 0.5, damageMult: 0 },
        { id: 'chainBlast', radius: 0, damagePct: -0.5, perBomb: 1.5 },
      ];
    });
    expect(issues).toEqual([
      "talent 'steadyAim': rule 'farThrow' farThrowEvery must be an integer >= 2 (got 1)",
      "talent 'steadyAim': rule 'volcano' volcano.periodSec must be > 0 (got 0)",
      "talent 'steadyAim': rule 'volcano' volcano.radiusMult must be >= 1 (got 0.5)",
      "talent 'steadyAim': rule 'volcano' volcano.damageMult must be > 0 (got 0)",
      "talent 'steadyAim': rule 'chainBlast' chainBlast.radius must be > 0 (got 0)",
      "talent 'steadyAim': rule 'chainBlast' chainBlast.damagePct must be >= 0 (got -0.5)",
      "talent 'steadyAim': rule 'chainBlast' chainBlast.perBomb must be a positive integer (got 1.5)",
    ]);
    expect(
      issuesAfter((d) => {
        talent(d, 'steadyAim').rules = [{ id: 'farThrow', every: 2.5 }];
      }),
    ).toEqual([
      "talent 'steadyAim': rule 'farThrow' farThrowEvery must be an integer >= 2 (got 2.5)",
    ]);
    expect(
      issuesAfter((d) => {
        talent(d, 'steadyAim').rules = [
          { id: 'farThrow', every: 2 },
          { id: 'volcano', periodSec: 0.01, radiusMult: 1, damageMult: 0.01 },
          { id: 'chainBlast', radius: 0.01, damagePct: 0, perBomb: 1 },
        ];
      }),
    ).toEqual([]);
  });

  it('rejects fan form parameters out of range, and takes them at their edges', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'steadyAim').rules = [
        { id: 'icicle', every: 1, damagePct: 0 },
        { id: 'prism', perPierce: -0.2, maxBonus: -1 },
      ];
    });
    expect(issues).toEqual([
      "talent 'steadyAim': rule 'icicle' icicle.every must be an integer >= 2 (got 1)",
      "talent 'steadyAim': rule 'icicle' icicle.damagePct must be > 0 (got 0)",
      "talent 'steadyAim': rule 'prism' prism.perPierce must be >= 0 (got -0.2)",
      "talent 'steadyAim': rule 'prism' prism.maxBonus must be >= 0 (got -1)",
    ]);
    expect(
      issuesAfter((d) => {
        talent(d, 'steadyAim').rules = [{ id: 'icicle', every: 4.5, damagePct: -1 }];
      }),
    ).toEqual([
      "talent 'steadyAim': rule 'icicle' icicle.every must be an integer >= 2 (got 4.5)",
      "talent 'steadyAim': rule 'icicle' icicle.damagePct must be > 0 (got -1)",
    ]);
    expect(
      issuesAfter((d) => {
        talent(d, 'steadyAim').rules = [
          { id: 'icicle', every: 2, damagePct: 0.01 },
          { id: 'prism', perPierce: 0, maxBonus: 0 },
        ];
      }),
    ).toEqual([]);
  });

  it('rejects arc form parameters out of range, and takes them at their edges', () => {
    const coils = (coils: number, targets: number, damageMult: number) =>
      issuesAfter((d) => {
        talent(d, 'steadyAim').rules = [{ id: 'sixCoils', coils, targets, damageMult }];
      });
    expect(coils(0, 3, 0)).toEqual([
      "talent 'steadyAim': rule 'sixCoils' sixCoils.coils must be a positive integer (got 0)",
      "talent 'steadyAim': rule 'sixCoils' sixCoils.targets must be 1 or 2 (got 3)",
      "talent 'steadyAim': rule 'sixCoils' sixCoils.damageMult must be > 0 (got 0)",
    ]);
    expect(coils(2.5, 1.5, -1)).toEqual([
      "talent 'steadyAim': rule 'sixCoils' sixCoils.coils must be a positive integer (got 2.5)",
      "talent 'steadyAim': rule 'sixCoils' sixCoils.targets must be 1 or 2 (got 1.5)",
      "talent 'steadyAim': rule 'sixCoils' sixCoils.damageMult must be > 0 (got -1)",
    ]);
    expect([coils(1, 1, 0.01), coils(6, 2, 0.55)]).toEqual([[], []]);
  });

  it('rejects a 巨大化 sizeMult below 1, and takes 1 and 2 (E1)', () => {
    const giant = (sizeMult: number) =>
      issuesAfter((d) => {
        talent(d, 'steadyAim').rules = [{ id: 'gigantism', sizeMult }];
      });
    expect([giant(0.5), giant(0), giant(Number.NaN)]).toEqual([
      ["talent 'steadyAim': rule 'gigantism' gigantism.sizeMult must be >= 1 (got 0.5)"],
      ["talent 'steadyAim': rule 'gigantism' gigantism.sizeMult must be >= 1 (got 0)"],
      ["talent 'steadyAim': rule 'gigantism' gigantism.sizeMult must be >= 1 (got NaN)"],
    ]);
    expect([giant(1), giant(2)]).toEqual([[], []]);
  });

  it('rejects invalid costs', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'precision').coreCost = 1.5;
      talent(d, 'inferno').shardCostFactor = -1;
      const might = talent(d, 'might');
      might.repeat = { baseShards: 0, growth: 0.9 };
    });
    expect(issues).toEqual([
      "talent 'might': repeat.baseShards must be > 0 (got 0)",
      "talent 'might': repeat.growth must be >= 1 (got 0.9)",
      "talent 'precision': coreCost must be a non-negative integer (got 1.5)",
      "talent 'inferno': shardCostFactor must be >= 0 (got -1)",
    ]);
  });
});

describe('validateGameData: enemies', () => {
  it('rejects splitInto pointing at itself', () => {
    const issues = issuesAfter((d) => {
      d.enemies.pentagon.splitInto = { enemy: 'pentagon', count: 3 };
    });
    expect(issues).toEqual(['enemies.pentagon: splitInto references itself']);
  });

  it('rejects split chains that loop', () => {
    const issues = issuesAfter((d) => {
      d.enemies.shard.splitInto = { enemy: 'pentagon', count: 1 };
    });
    expect(issues).toEqual([
      'enemies.pentagon: splitInto chain loops back to itself',
      'enemies.shard: splitInto chain loops back to itself',
    ]);
  });

  it('rejects a bad split count', () => {
    const issues = issuesAfter((d) => {
      d.enemies.pentagon.splitInto = { enemy: 'shard', count: 0 };
    });
    expect(issues).toEqual([
      'enemies.pentagon: splitInto.count must be a positive integer (got 0)',
    ]);
  });

  it('rejects a key that does not match the id', () => {
    const issues = issuesAfter((d) => {
      d.enemies.square.id = 'triangle';
    });
    expect(issues).toEqual(["enemies.square: id is 'triangle', expected 'square'"]);
  });

  it('rejects missing and unknown enemies', () => {
    const issues = issuesAfter((d) => {
      Reflect.deleteProperty(d.enemies, 'boss');
      Object.assign(d.enemies, { circle: { ...d.enemies.square, id: 'circle' } });
    });
    expect(issues).toEqual([
      "enemies: missing definition for 'boss'",
      'enemies.circle: unknown enemy id',
    ]);
  });

  it('rejects out-of-range stats', () => {
    const issues = issuesAfter((d) => {
      Object.assign(d.enemies.square, {
        hpMult: 0,
        speed: -1,
        radius: 0,
        contactDamage: -1,
        dropMult: -1,
        cores: 0.5,
        color: 0x1000000,
      });
    });
    expect(issues).toEqual([
      'enemies.square: hpMult must be > 0 (got 0)',
      'enemies.square: speed must be >= 0 (got -1)',
      'enemies.square: radius must be > 0 (got 0)',
      'enemies.square: contactDamage must be >= 0 (got -1)',
      'enemies.square: dropMult must be >= 0 (got -1)',
      'enemies.square: cores must be a non-negative integer (got 0.5)',
      'enemies.square: color must be an integer 0xRRGGBB (got 16777216)',
    ]);
  });
});

describe('validateGameData: waves', () => {
  it.each(['boss', 'hexagon'] as const)('rejects %s in spawn rules', (enemy) => {
    const issues = issuesAfter((d) => {
      d.waves.rules.push({ enemy, fromWave: 1, base: 1, perWave: 0, maxCount: 1 });
    });
    expect(issues).toEqual([
      `waves.rules[3] (${enemy}): '${enemy}' is added by eliteEvery/bossEvery, not spawn rules`,
    ]);
  });

  it('rejects out-of-range spawn rules', () => {
    const issues = issuesAfter((d) => {
      d.waves.rules[0] = { enemy: 'triangle', fromWave: 0, base: -1, perWave: -0.5, maxCount: 2.5 };
    });
    expect(issues).toEqual([
      'waves.rules[0] (triangle): fromWave must be a positive integer (got 0)',
      'waves.rules[0] (triangle): base must be >= 0 (got -1)',
      'waves.rules[0] (triangle): perWave must be >= 0 (got -0.5)',
      'waves.rules[0] (triangle): maxCount must be a non-negative integer (got 2.5)',
    ]);
  });

  it('rejects a minCount that is fractional or above maxCount', () => {
    const issues = issuesAfter((d) => {
      d.waves.rules[0] = {
        enemy: 'triangle',
        fromWave: 1,
        base: 1,
        perWave: 1,
        minCount: 1.5,
        maxCount: 5,
      };
      d.waves.rules[1] = {
        enemy: 'square',
        fromWave: 1,
        base: 1,
        perWave: 1,
        minCount: 6,
        maxCount: 5,
      };
    });
    expect(issues).toEqual([
      'waves.rules[0] (triangle): minCount must be an integer in 0..maxCount (got 1.5)',
      'waves.rules[1] (square): minCount must be an integer in 0..maxCount (got 6)',
    ]);
  });

  it('rejects non-positive or fractional wave settings', () => {
    const issues = issuesAfter((d) => {
      d.waves.eliteEvery = 0;
      d.waves.bossEvery = 2.5;
      d.waves.spawnDurationSec = 0;
      d.waves.waveTimerSec = -8;
    });
    expect(issues).toEqual([
      'waves: eliteEvery must be a positive integer (got 0)',
      'waves: bossEvery must be a positive integer (got 2.5)',
      'waves: spawnDurationSec must be > 0 (got 0)',
      'waves: waveTimerSec must be > 0 (got -8)',
    ]);
  });
});

describe('validateGameData: v3 enemies and waves (docs/v3 C7 design §1.2)', () => {
  /** A copy of the content character runs receive, with the v3 wave table, after `mutate`. */
  function v3IssuesAfter(mutate: (data: Mutable<GameData>, v3: Mutable<V3WaveRules>) => void) {
    const data = structuredClone({
      enemies: ENEMIES,
      waves: V3_WAVES,
      talents: TALENTS,
    }) as Mutable<GameData>;
    mutate(data, data.waves.v3 as Mutable<V3WaveRules>);
    return validateGameData(data);
  }

  it('accepts the v3 content, and an affix table left empty', () => {
    expect(v3IssuesAfter(() => {})).toEqual([]);
    expect(
      v3IssuesAfter((_, v3) => {
        v3.affixes = [];
      }),
    ).toEqual([]);
  });

  it('rejects a hexagon or the onion in rules, a non-boss id in the rotation, and a summon enemy with a behaviour', () => {
    const issues = v3IssuesAfter((d, v3) => {
      d.waves.rules.push({ enemy: 'hexagon', fromWave: 1, base: 1, perWave: 0, maxCount: 1 });
      d.waves.rules.push({ enemy: 'onion', fromWave: 1, base: 1, perWave: 0, maxCount: 1 });
      v3.bossRotation = ['onion', 'square', 'hexagon'];
      d.enemies.summoner.behaviour = {
        kind: 'summon',
        stopDist: 480,
        periodSec: 3,
        enemy: 'shooter',
        count: 2,
      };
    });
    expect(issues).toEqual([
      "enemies.summoner: behaviour.enemy 'shooter' must have no behaviour",
      "waves.rules[8] (hexagon): 'hexagon' is added by eliteEvery/bossEvery, not spawn rules",
      "waves.rules[9] (onion): 'onion' is added by eliteEvery/bossEvery, not spawn rules",
      "waves.v3.bossRotation[1]: 'square' must be a boss-flagged enemy",
      "waves.v3.bossRotation[2]: 'hexagon' must be a boss-flagged enemy",
    ]);
  });

  it('judges spawn rules by the flags, not the ids: a tough square is out, a plain hexagon and the treasure are in', () => {
    const issues = issuesAfter((d) => {
      d.enemies.square.tough = true;
      d.enemies.hexagon.tough = false;
      d.waves.rules.push({ enemy: 'hexagon', fromWave: 1, base: 1, perWave: 0, maxCount: 1 });
      d.waves.rules.push({ enemy: 'treasure', fromWave: 1, base: 1, perWave: 0, maxCount: 1 });
    });
    expect(issues).toEqual([
      // 奇點's summons must stay plain types.
      "enemies.singularity: behaviour.summon.pool 'square' must be neither tough nor a boss",
      "waves.rules[1] (square): 'square' is added by eliteEvery/bossEvery, not spawn rules",
    ]);
  });

  it('rejects a boss that is not tough', () => {
    const issues = v3IssuesAfter((d) => {
      d.enemies.onion.tough = false;
      d.enemies.boss.tough = false;
    });
    expect(issues).toEqual([
      'enemies.boss: a boss must be tough as well',
      'enemies.onion: a boss must be tough as well',
    ]);
  });

  it('rejects behaviour numbers that are not above 0, a shield of 1 and fractional layers or counts', () => {
    const issues = v3IssuesAfter((d) => {
      d.enemies.shielder.behaviour = { kind: 'shield', blockBelowPct: 1 };
      d.enemies.regenerator.behaviour = { kind: 'regen', lifePctPerSec: 0 };
      d.enemies.dasher.behaviour = { kind: 'dash', chargeDist: -1, chargeSec: 0, dashMult: 0 };
      d.enemies.shooter.behaviour = {
        kind: 'shoot',
        stopDist: 0,
        periodSec: -2,
        bulletSpeed: 0,
        bulletDamage: 0,
      };
      d.enemies.summoner.behaviour = {
        kind: 'summon',
        stopDist: 0,
        periodSec: 0,
        enemy: 'triangle',
        count: 1.5,
      };
      d.enemies.treasure.behaviour = { kind: 'treasure', orbitDist: 0, orbitSec: 0, fleeMult: 0 };
      d.enemies.onion.behaviour = {
        kind: 'layers',
        layers: 2.5,
        burst: { enemy: 'triangle', count: 0 },
      };
    });
    expect(issues).toEqual([
      'enemies.shielder: behaviour.blockBelowPct must be in (0, 1) (got 1)',
      'enemies.regenerator: behaviour.lifePctPerSec must be > 0 (got 0)',
      'enemies.dasher: behaviour.chargeDist must be > 0 (got -1)',
      'enemies.dasher: behaviour.chargeSec must be > 0 (got 0)',
      'enemies.dasher: behaviour.dashMult must be > 0 (got 0)',
      'enemies.shooter: behaviour.stopDist must be > 0 (got 0)',
      'enemies.shooter: behaviour.periodSec must be > 0 (got -2)',
      'enemies.shooter: behaviour.bulletSpeed must be > 0 (got 0)',
      'enemies.shooter: behaviour.bulletDamage must be > 0 (got 0)',
      'enemies.summoner: behaviour.stopDist must be > 0 (got 0)',
      'enemies.summoner: behaviour.periodSec must be > 0 (got 0)',
      'enemies.summoner: behaviour.count must be a positive integer (got 1.5)',
      'enemies.treasure: behaviour.orbitDist must be > 0 (got 0)',
      'enemies.treasure: behaviour.orbitSec must be > 0 (got 0)',
      'enemies.treasure: behaviour.fleeMult must be > 0 (got 0)',
      'enemies.onion: behaviour.layers must be a positive integer (got 2.5)',
      'enemies.onion: behaviour.burst.count must be a positive integer (got 0)',
    ]);
    expect(
      v3IssuesAfter((d) => {
        d.enemies.shielder.behaviour = { kind: 'shield', blockBelowPct: 0 };
      }),
    ).toEqual(['enemies.shielder: behaviour.blockBelowPct must be in (0, 1) (got 0)']);
  });

  it('rejects a reflect window that is not shorter than its period, and shares of life outside (0, 1]', () => {
    const issues = v3IssuesAfter((d) => {
      d.enemies.prism.behaviour = {
        kind: 'reflect',
        periodSec: 2,
        activeSec: 2,
        lifePctPerHit: 0,
        maxLifePctPerSec: 1.5,
      };
    });
    expect(issues).toEqual([
      'enemies.prism: behaviour.activeSec must be below periodSec (got 2 of 2)',
      'enemies.prism: behaviour.lifePctPerHit must be in (0, 1] (got 0)',
      'enemies.prism: behaviour.maxLifePctPerSec must be in (0, 1] (got 1.5)',
    ]);
    expect(
      v3IssuesAfter((d) => {
        d.enemies.prism.behaviour = {
          kind: 'reflect',
          periodSec: 0,
          activeSec: -1,
          lifePctPerHit: 1,
          maxLifePctPerSec: 1,
        };
      }),
    ).toEqual([
      'enemies.prism: behaviour.periodSec must be > 0 (got 0)',
      'enemies.prism: behaviour.activeSec must be > 0 (got -1)',
    ]);
  });

  it('rejects summons and bursts of a tough, boss, behaving or unknown type, so that spawns never recurse', () => {
    const issues = v3IssuesAfter((d) => {
      Reflect.deleteProperty(d.enemies, 'shard');
      d.enemies.summoner.behaviour = {
        kind: 'summon',
        stopDist: 480,
        periodSec: 3,
        enemy: 'hexagon',
        count: 2,
      };
      d.enemies.onion.behaviour = {
        kind: 'layers',
        layers: 3,
        burst: { enemy: 'onion', count: 12 },
      };
      d.enemies.dasher.behaviour = {
        kind: 'layers',
        layers: 1,
        burst: { enemy: 'shard', count: 1 },
      };
      d.enemies.regenerator.behaviour = {
        kind: 'summon',
        stopDist: 480,
        periodSec: 3,
        enemy: 'regenerator',
        count: 1,
      };
    });
    expect(issues).toEqual([
      "enemies: missing definition for 'shard'",
      "enemies.pentagon: splitInto references unknown enemy 'shard'",
      "enemies.regenerator: behaviour.enemy 'regenerator' must have no behaviour",
      "enemies.dasher: behaviour.burst.enemy references unknown enemy 'shard'",
      "enemies.summoner: behaviour.enemy 'hexagon' must be neither tough nor a boss",
      "enemies.onion: behaviour.burst.enemy 'onion' must be neither tough nor a boss",
    ]);
  });

  it('checks the v3 block: a whole cap, a rotation of bosses, ascending affixes of 1 to 8, the treasure’s schedule', () => {
    const issues = v3IssuesAfter((_, v3) => {
      v3.enemyCap = 0;
      v3.bossRotation = [];
      v3.affixes = [
        { fromWave: 0, count: 1 },
        { fromWave: 5, count: 1 },
        { fromWave: 5, count: 2 },
        { fromWave: 3, count: 9 },
        { fromWave: 60, count: 0 },
        { fromWave: 61, count: 8 },
      ];
      v3.treasure = { enemy: 'square', fromWave: 0, every: 2.5 };
    });
    expect(issues).toEqual([
      'waves.v3: enemyCap must be a positive integer (got 0)',
      'waves.v3: bossRotation must name a boss',
      'waves.v3.affixes[0]: fromWave must be a positive integer (got 0)',
      "waves.v3.affixes[2]: fromWave must be above the previous entry's (got 5)",
      "waves.v3.affixes[3]: fromWave must be above the previous entry's (got 3)",
      'waves.v3.affixes[3]: count must be an integer in 1..8 (got 9)',
      'waves.v3.affixes[4]: count must be an integer in 1..8 (got 0)',
      "waves.v3.treasure: 'square' must have the treasure behaviour",
      'waves.v3.treasure: fromWave must be a positive integer (got 0)',
      'waves.v3.treasure: every must be a positive integer (got 2.5)',
    ]);
    expect(
      v3IssuesAfter((_, v3) => {
        v3.enemyCap = 400.5;
        v3.treasure = { enemy: 'treasure', fromWave: 15, every: 0 };
      }),
    ).toEqual([
      'waves.v3: enemyCap must be a positive integer (got 400.5)',
      'waves.v3.treasure: every must be a positive integer (got 0)',
    ]);
  });

  it('rejects an enemy cap below 1, which would hold every wave enemy back for good (C7.5), and takes 1', () => {
    const capIssues = (enemyCap: number): string[] =>
      v3IssuesAfter((_, v3) => {
        v3.enemyCap = enemyCap;
      });
    expect(capIssues(0)).toEqual(['waves.v3: enemyCap must be a positive integer (got 0)']);
    expect(capIssues(-1)).toEqual(['waves.v3: enemyCap must be a positive integer (got -1)']);
    expect(capIssues(1)).toEqual([]);
  });
});

describe('trigger validation', () => {
  /** Issues of the real content with `triggers` on 'vitality', which then has its descKey. */
  const triggerIssues = (...triggers: TriggerSpec[]): string[] =>
    issuesAfter((d) => {
      const node = talent(d, 'vitality');
      node.triggers.push(...(triggers as Mutable<TriggerSpec>[]));
      node.descKey = 'talent.vitality.desc';
    });
  const at = "talent 'vitality': triggers[0]";
  const explode = { kind: 'explode', radius: 90, damagePct: 0.5 } as const;
  const heal = { kind: 'heal', lifePct: 0.05 } as const;

  it('accepts triggers on every wired event', () => {
    expect(
      triggerIssues(
        { on: 'hit', when: [{ hitIs: 'primary' }, { targetHpBelow: 0.3 }], do: [explode] },
        { on: 'crit', when: [{ chance: 0.3 }, { cooldownSec: 1 }], do: [explode] },
        { on: 'kill', when: [{ killedBy: 'burn' }, { hitIs: 'crit' }], do: [explode] },
        { on: 'kill', do: [{ kind: 'gainShards', fraction: 0.5 }] },
        {
          on: 'diedWithAilment',
          when: [{ victimHas: 'burn' }],
          do: [{ kind: 'spreadAilment', ailment: 'burn', radius: 250, effect: 0.4 }],
        },
        {
          on: 'nthAttack',
          every: 3,
          when: [{ stacksAtLeast: { ailment: 'burn', stacks: 2 } }],
          do: [{ kind: 'applyAilment', ailment: 'burn', stacks: 2 }],
        },
        { on: 'waveStart', do: [{ kind: 'nova', radius: 300, damagePct: 1 }] },
        { on: 'periodic', every: 8, do: [heal] },
        {
          on: 'heroHit',
          do: [{ kind: 'applyAilment', ailment: 'burn', radius: 200, maxTargets: 3 }],
        },
        {
          on: 'contact',
          when: [{ targetKind: 'boss' }],
          do: [{ kind: 'push', distance: 80, radius: 120 }],
        },
        {
          on: 'ailmentApplied',
          when: [{ ailment: 'shock' }, { stacksAtLeast: { ailment: 'shock', stacks: 3 } }],
          do: [{ kind: 'applyAilment', ailment: 'poison', stacks: 2 }],
        },
        {
          on: 'ailmentTick',
          every: 0.5,
          when: [{ ailment: 'poison' }, { targetHas: 'bleed' }],
          do: [{ kind: 'nova', radius: 80, damagePct: 0.2 }],
        },
        {
          on: 'kill',
          when: [{ victimHas: 'poison' }, { killedBy: 'poison' }],
          do: [
            {
              kind: 'spreadAilment',
              ailment: 'poison',
              radius: 200,
              effect: 0.5,
              stacks: 0.5,
              maxTargets: 3,
            },
          ],
        },
        {
          on: 'freeze',
          when: [{ targetKind: 'boss' }, { targetHas: 'shock' }],
          do: [{ kind: 'addFrost', amount: 0.5, radius: 90, maxTargets: 5 }, explode],
        },
        {
          on: 'shatter',
          when: [{ victimHas: 'burn' }, { hitIs: 'crit' }],
          do: [{ kind: 'nova', radius: 90, damagePct: 0.3, at: 'event' }],
        },
        { on: 'hit', when: [{ targetHas: 'frozen' }], do: [{ kind: 'addFrost', amount: 0.1 }] },
        {
          on: 'explode',
          when: [{ targetHas: 'burn' }, { cooldownSec: 0.5 }],
          do: [{ kind: 'applyAilment', ailment: 'poison', stacks: 2 }, explode],
        },
        {
          on: 'chainJump',
          when: [{ targetHas: 'shock' }, { cooldownSec: 0.5 }],
          do: [{ kind: 'applyAilment', ailment: 'shock', stacks: 1 }, explode],
        },
        {
          on: 'droneImpact',
          when: [{ targetHas: 'poison' }, { chance: 0.5 }],
          do: [{ kind: 'applyAilment', ailment: 'poison', stacks: 2 }, explode],
        },
      ),
    ).toEqual([]);
  });

  it('needs exactly one ailment condition on ailmentApplied and ailmentTick', () => {
    expect(triggerIssues({ on: 'ailmentApplied', do: [explode] })).toEqual([
      `${at} needs exactly one ailment condition on 'ailmentApplied' events`,
    ]);
    expect(
      triggerIssues({ on: 'ailmentTick', when: [{ targetHas: 'burn' }], do: [explode] }),
    ).toEqual([`${at} needs exactly one ailment condition on 'ailmentTick' events`]);
    expect(
      triggerIssues({
        on: 'ailmentApplied',
        when: [{ ailment: 'burn' }, { ailment: 'poison' }],
        do: [explode],
      }),
    ).toEqual([`${at} needs exactly one ailment condition on 'ailmentApplied' events`]);
    // Shock deals no damage over time, so no ailmentTick names it.
    expect(
      triggerIssues({ on: 'ailmentTick', when: [{ ailment: 'shock' }], do: [explode] }),
    ).toEqual([`${at} ailment 'shock' deals no damage over time, so it never ticks`]);
    expect(
      triggerIssues({ on: 'ailmentApplied', when: [{ ailment: 'shock' }], do: [explode] }),
    ).toEqual([]);
    // The condition reads the event's ailment, so only those two events have one.
    expect(triggerIssues({ on: 'hit', when: [{ ailment: 'burn' }], do: [explode] })).toEqual([
      `${at} when[0] ailment does not apply to 'hit' events`,
    ]);
  });

  it('rejects a chance condition on chainJump, whose triggers fire at a fixed chance (C9)', () => {
    expect(triggerIssues({ on: 'chainJump', when: [{ chance: 0.5 }], do: [heal] })).toEqual([
      `${at} when[0] chainJump triggers fire at 30% × the fusion coefficient; drop the chance condition`,
    ]);
  });

  it('rejects an event the simulation does not raise yet', () => {
    // C5.7 wired droneExpire, the last of TRIGGER_EVENTS: data checked without the schema can
    // still name another.
    const later = 'droneLaunch' as TriggerSpec['on'];
    expect(triggerIssues({ on: later, do: [heal] })).toEqual([
      `${at} event 'droneLaunch' is not raised by the simulation yet`,
    ]);
  });

  it('rejects a condition its event cannot check', () => {
    expect(triggerIssues({ on: 'hit', when: [{ victimHas: 'burn' }], do: [explode] })).toEqual([
      `${at} when[0] victimHas does not apply to 'hit' events`,
    ]);
    // A kill's victim is gone when its triggers run: they read what it held instead.
    expect(triggerIssues({ on: 'kill', when: [{ targetHas: 'burn' }], do: [explode] })).toEqual([
      `${at} when[0] targetHas does not apply to 'kill' events`,
    ]);
    expect(
      triggerIssues({
        on: 'nthAttack',
        when: [{ hitIs: 'crit' }, { killedBy: 'hit' }],
        do: [heal],
      }),
    ).toEqual([
      `${at} when[0] hitIs does not apply to 'nthAttack' events`,
      `${at} when[1] killedBy does not apply to 'nthAttack' events`,
    ]);
    expect(
      triggerIssues({ on: 'periodic', every: 5, when: [{ targetKind: 'boss' }], do: [heal] }),
    ).toEqual([`${at} when[0] targetKind does not apply to 'periodic' events`]);
  });

  it('takes comboAtLeast, a whole number of at least 1 or full, on every trigger event and never on a modifier (E14, lead ruling Z3)', () => {
    // Plants 'modifier' among its contexts, or the targeted events alone (a periodic or
    // waveStart ◆ could not ask for the stacks).
    expect(CONDITION_CONTEXTS.comboAtLeast).toEqual(TRIGGER_EVENTS);
    const named: Partial<Record<TriggerSpec['on'], Condition[]>> = {
      ailmentApplied: [{ ailment: 'burn' }],
      ailmentTick: [{ ailment: 'burn' }],
    };
    for (const stacks of [1, 15, 'full'] as const) {
      const triggers = TRIGGER_EVENTS.map((on): TriggerSpec => ({
        on,
        ...(on === 'periodic' ? { every: 1 } : {}),
        when: [...(named[on] ?? []), { comboAtLeast: stacks }],
        do: [heal],
      }));
      expect(triggerIssues(...triggers), `${stacks}`).toEqual([]);
    }
  });

  it('refuses a comboAtLeast of 0, 1.5, −1, NaN or max, and one on a modifier (E14)', () => {
    // Plants a count of 0 accepted, and the condition taken on a modifier.
    const counts = [0, 1.5, -1, Number.NaN, 'max'];
    expect(
      triggerIssues({
        on: 'nthAttack',
        every: 5,
        when: counts.map((n) => ({ comboAtLeast: n }) as unknown as Condition),
        do: [heal],
      }),
    ).toEqual(
      ['0', '1.5', '-1', 'NaN', "'max'"].map(
        (got, i) =>
          `${at} when[${i}] comboAtLeast must be a whole number >= 1 or 'full' (got ${got})`,
      ),
    );
    let index = -1;
    const onModifier = issuesAfter((d) => {
      const node = talent(d, 'vitality');
      index = node.modifiers.length;
      node.modifiers.push({
        stat: 'damage',
        kind: 'more',
        value: 1,
        when: [{ comboAtLeast: 'full' }],
      } as unknown as Mutable<Modifier>);
      node.descKey = 'talent.vitality.desc';
    });
    expect(onModifier).toEqual([
      `talent 'vitality': modifiers[${index}] when[0] comboAtLeast does not apply to modifiers`,
    ]);
  });

  it('takes inAura on a modifier and on the events with a target, as inZone, and on no other event (E15, lead ruling W2)', () => {
    /** The events with an enemy target (triggers.ts TARGETED), in CONDITION_CONTEXTS' order. */
    const TARGETED_EVENTS: readonly TriggerSpec['on'][] = [
      'explode',
      'chainJump',
      'droneImpact',
      'hit',
      'crit',
      'nthAttack',
      'contact',
      'ailmentApplied',
      'ailmentTick',
      'freeze',
    ];
    // Plants the condition accepted on an event its contexts leave out (kill, periodic).
    expect(CONDITION_CONTEXTS.inAura).toEqual(CONDITION_CONTEXTS.inZone);
    expect(CONDITION_CONTEXTS.inAura).toEqual(['modifier', ...TARGETED_EVENTS]);
    const named: Partial<Record<TriggerSpec['on'], Condition[]>> = {
      ailmentApplied: [{ ailment: 'burn' }],
      ailmentTick: [{ ailment: 'burn' }],
    };
    const on = (event: TriggerSpec['on']): TriggerSpec => ({
      on: event,
      ...(event === 'periodic' ? { every: 1 } : {}),
      ...(event === 'nthAttack' ? { every: 4 } : {}),
      when: [...(named[event] ?? []), { inAura: true }],
      do: [heal],
    });
    expect(triggerIssues(...TARGETED_EVENTS.map(on))).toEqual([]);
    const targetless = TRIGGER_EVENTS.filter((event) => !TARGETED_EVENTS.includes(event));
    expect(targetless).toEqual([
      'kill',
      'diedWithAilment',
      'shatter',
      'heroHit',
      'waveStart',
      'periodic',
      'droneExpire',
      'waveCleared',
    ]);
    for (const event of targetless) {
      expect(triggerIssues(on(event)), event).toEqual([
        `${at} when[0] inAura does not apply to '${event}' events`,
      ]);
    }
    // 弱化's modifier.
    expect(
      issuesAfter((d) => {
        const node = talent(d, 'vitality');
        node.modifiers.push({
          stat: 'damage',
          kind: 'increased',
          value: 0.2,
          when: [{ inAura: true }],
        });
        node.descKey = 'talent.vitality.desc';
      }),
    ).toEqual([]);
  });

  it('refuses an inAura that is not true, or that has another key beside it (E15)', () => {
    // Plants false read as true, and a second key read in its place (compileCondition reads
    // targetHas first).
    expect(
      triggerIssues({
        on: 'hit',
        when: [
          { inAura: false },
          { inAura: 'true' },
          { inAura: true, targetHas: 'burn' },
          { inAura: 1, radius: 50 },
        ] as unknown as Condition[],
        do: [heal],
      }),
    ).toEqual([
      `${at} when[0] inAura must be true (got false)`,
      `${at} when[1] inAura must be true (got true)`,
      `${at} when[2] inAura takes no other key (got inAura, targetHas)`,
      `${at} when[3] inAura must be true (got 1)`,
      `${at} when[3] inAura takes no other key (got inAura, radius)`,
    ]);
    let index = -1;
    const onModifier = issuesAfter((d) => {
      const node = talent(d, 'vitality');
      index = node.modifiers.length;
      node.modifiers.push({
        stat: 'damage',
        kind: 'increased',
        value: 0.2,
        when: [{ inAura: false }],
      } as unknown as Mutable<Modifier>);
      node.descKey = 'talent.vitality.desc';
    });
    expect(onModifier).toEqual([
      `talent 'vitality': modifiers[${index}] when[0] inAura must be true (got false)`,
    ]);
  });

  it('refuses on a modifier every condition CONDITION_CONTEXTS keeps off modifiers, not comboAtLeast alone (E14)', () => {
    // Plants the modifier check made for comboAtLeast alone: data checked without the schema
    // could carry any trigger condition on a modifier, where it would never hold.
    const off = (Object.keys(CONDITION_CONTEXTS) as ConditionKey[]).filter(
      (key) => !CONDITION_CONTEXTS[key].includes('modifier'),
    );
    expect(off).toEqual([
      'chance',
      'cooldownSec',
      'hitIs',
      'victimHas',
      'killedBy',
      'ailment',
      'comboAtLeast',
    ]);
    const when: Condition[] = [
      { chance: 0.5 },
      { cooldownSec: 1 },
      { hitIs: 'crit' },
      { victimHas: 'burn' },
      { killedBy: 'burn' },
      { ailment: 'burn' },
      { comboAtLeast: 3 },
    ];
    let index = -1;
    const issues = issuesAfter((d) => {
      const node = talent(d, 'vitality');
      index = node.modifiers.length;
      node.modifiers.push({
        stat: 'damage',
        kind: 'more',
        value: 1,
        when,
      } as unknown as Mutable<Modifier>);
      node.descKey = 'talent.vitality.desc';
    });
    expect(issues).toEqual(
      off.map(
        (key, i) =>
          `talent 'vitality': modifiers[${index}] when[${i}] ${key} does not apply to modifiers`,
      ),
    );
  });

  it('rejects condition values out of range and repeated chance or cooldown', () => {
    expect(
      triggerIssues({
        on: 'hit',
        when: [
          { chance: 0 },
          { chance: 1.5 },
          { cooldownSec: 0 },
          { targetHpBelow: 0 },
          { stacksAtLeast: { ailment: 'burn', stacks: 1.5 } },
        ],
        do: [explode],
      }),
    ).toEqual([
      `${at} when[0] chance must be in (0, 1] (got 0)`,
      `${at} when[1] chance must be in (0, 1] (got 1.5)`,
      `${at} when[2] cooldownSec must be > 0 (got 0)`,
      `${at} when[3] targetHpBelow must be in (0, 1] (got 0)`,
      `${at} when[4] stacksAtLeast.stacks must be a positive integer (got 1.5)`,
      `${at} at most one chance condition`,
    ]);
  });

  it('rejects a kill trigger that mixes transfers with other effects', () => {
    const spread = { kind: 'spreadAilment', ailment: 'burn', radius: 250 } as const;
    expect(triggerIssues({ on: 'diedWithAilment', do: [spread, explode] })).toEqual([
      `${at} mixes transfer and other effects on a kill event; split it into two triggers`,
    ]);
    expect(
      triggerIssues({ on: 'diedWithAilment', do: [spread] }, { on: 'kill', do: [explode] }),
    ).toEqual([]);
  });

  it('allows gainShards on kill events only', () => {
    const shards = { kind: 'gainShards', fraction: 0.5 } as const;
    expect(triggerIssues({ on: 'hit', do: [shards] })).toEqual([
      `${at} do[0] gainShards only runs on kill events (on hit)`,
    ]);
    expect(triggerIssues({ on: 'diedWithAilment', do: [shards] })).toEqual([]);
    expect(triggerIssues({ on: 'shatter', do: [shards] })).toEqual([
      `${at} do[0] gainShards only runs on kill events (on shatter)`,
    ]);
  });

  it('rejects effects that need the enemy on events without one', () => {
    expect(
      triggerIssues({ on: 'waveStart', do: [{ kind: 'applyAilment', ailment: 'burn' }] }),
    ).toEqual([
      `${at} do[0] applyAilment needs the event's enemy, which 'waveStart' events have not`,
    ]);
    expect(
      triggerIssues({
        on: 'periodic',
        every: 2,
        do: [{ kind: 'spreadAilment', ailment: 'burn', radius: 100 }],
      }),
    ).toEqual([
      `${at} do[0] spreadAilment needs the event's enemy, which 'periodic' events have not`,
    ]);
    // A kill trigger's queued effects run after the victim is gone.
    expect(triggerIssues({ on: 'kill', do: [{ kind: 'applyAilment', ailment: 'burn' }] })).toEqual([
      `${at} do[0] applyAilment needs a radius on 'kill' events, whose enemy is dead`,
    ]);
    // So do a shatter's, its transfers included: shatter triggers never run at the kill.
    expect(
      triggerIssues({
        on: 'shatter',
        do: [
          { kind: 'addFrost', amount: 0.5 },
          { kind: 'spreadAilment', ailment: 'burn', radius: 100 },
        ],
      }),
    ).toEqual([
      `${at} do[0] addFrost needs a radius on 'shatter' events, whose enemy is dead`,
      `${at} do[1] spreadAilment needs the event's enemy, which is gone when 'shatter' triggers run`,
    ]);
    expect(
      triggerIssues({ on: 'periodic', every: 1, do: [{ kind: 'addFrost', amount: 1 }] }),
    ).toEqual([`${at} do[0] addFrost needs the event's enemy, which 'periodic' events have not`]);
    // A touching enemy leaks (or dies) at its touch, before the contact trigger's effects run.
    expect(
      triggerIssues({
        on: 'contact',
        do: [
          { kind: 'applyAilment', ailment: 'burn' },
          { kind: 'spreadAilment', ailment: 'burn', radius: 100 },
        ],
      }),
    ).toEqual([
      `${at} do[0] applyAilment needs the event's enemy, which has left by the time it runs`,
      `${at} do[1] spreadAilment needs the event's enemy, which has left by the time it runs`,
    ]);
    expect(
      triggerIssues({
        on: 'heroHit',
        do: [{ kind: 'applyAilment', ailment: 'burn', radius: 150 }],
      }),
    ).toEqual([]);
    expect(
      triggerIssues({
        on: 'contact',
        do: [{ kind: 'applyAilment', ailment: 'burn', radius: 150 }],
      }),
    ).toEqual([]);
  });

  it('checks every per event', () => {
    expect(triggerIssues({ on: 'nthAttack', every: 1.5, do: [heal] })).toEqual([
      `${at} every must be a positive integer on nthAttack (got 1.5)`,
    ]);
    expect(triggerIssues({ on: 'nthAttack', every: 0, do: [heal] })).toEqual([
      `${at} every must be a positive integer on nthAttack (got 0)`,
    ]);
    expect(triggerIssues({ on: 'periodic', do: [heal] })).toEqual([
      `${at} every must be > 0 seconds on periodic (got undefined)`,
    ]);
    expect(triggerIssues({ on: 'periodic', every: 0, do: [heal] })).toEqual([
      `${at} every must be > 0 seconds on periodic (got 0)`,
    ]);
    expect(triggerIssues({ on: 'kill', every: 2, do: [explode] })).toEqual([
      `${at} every is only allowed on nthAttack, periodic and ailmentTick (on kill)`,
    ]);
    // ailmentTick counts damage-over-time steps of 0.25 s.
    const tick = (every: number) => ({
      on: 'ailmentTick' as const,
      every,
      when: [{ ailment: 'burn' as const }],
      do: [explode],
    });
    expect(triggerIssues(tick(0.25), tick(1), tick(2.75))).toEqual([]);
    expect(triggerIssues(tick(0.3))).toEqual([
      `${at} every must be a positive multiple of 0.25 seconds on ailmentTick (got 0.3)`,
    ]);
    expect(triggerIssues(tick(0))).toEqual([
      `${at} every must be a positive multiple of 0.25 seconds on ailmentTick (got 0)`,
    ]);
  });

  it("reports an effect's repeated tag that is no delivery tag: the list first, then each tag", () => {
    expect(
      triggerIssues({
        on: 'hit',
        do: [{ kind: 'nova', radius: 50, damagePct: 1, tags: ['hit', 'hit'] }],
      }),
    ).toEqual([
      `${at} do[0] tags must be unique and not empty; omit the field instead`,
      `${at} do[0] tag 'hit' is not an owner or geometry tag`,
      `${at} do[0] tag 'hit' is not an owner or geometry tag`,
    ]);
  });

  it('rejects effect parameters out of range', () => {
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { kind: 'explode', radius: 0, damagePct: -1, tags: ['burn'] },
          { kind: 'applyAilment', ailment: 'burn', stacks: 0, maxTargets: 2 },
          { kind: 'spreadAilment', ailment: 'burn', radius: 100, effect: 1.5 },
          { kind: 'push', distance: 0, radius: 100 },
          { kind: 'addFrost', amount: 0, maxTargets: 2 },
          { kind: 'addFrost', amount: 0.2, radius: -5, maxTargets: 1.5 },
          { kind: 'addFrost', amount: 0.3, at: 'player' },
        ],
      }),
    ).toEqual([
      `${at} do[0] radius must be > 0 (got 0)`,
      `${at} do[0] damagePct must be >= 0 (got -1)`,
      `${at} do[0] tag 'burn' is not an owner or geometry tag`,
      `${at} do[1] stacks must be a positive integer (got 0)`,
      `${at} do[1] maxTargets needs a radius`,
      `${at} do[2] effect must be in [0, 1] (got 1.5)`,
      `${at} do[3] distance must be > 0 (got 0)`,
      `${at} do[4] amount must be > 0 (got 0)`,
      `${at} do[4] maxTargets needs a radius`,
      `${at} do[5] radius must be > 0 (got -5)`,
      `${at} do[5] maxTargets must be a positive integer (got 1.5)`,
      `${at} do[6] at needs a radius`,
    ]);
    expect(triggerIssues({ on: 'hit', do: [] })).toEqual([`${at} needs at least one effect`]);
    expect(
      triggerIssues({
        on: 'kill',
        when: [{ victimHas: 'poison' }],
        do: [
          { kind: 'spreadAilment', ailment: 'poison', radius: 100, stacks: 1.5, maxTargets: 0 },
          { kind: 'spreadAilment', ailment: 'poison', radius: 100, stacks: 0 },
        ],
      }),
    ).toEqual([
      `${at} do[0] stacks must be in (0, 1] (got 1.5)`,
      `${at} do[0] maxTargets must be a positive integer (got 0)`,
      `${at} do[1] stacks must be in (0, 1] (got 0)`,
    ]);
  });

  it('takes 血河 (E9) and checks a bleed spread as a poison one, with behind its own', () => {
    // B3's data, on the ailmentTick it is written for.
    const bloodRiver = {
      on: 'ailmentTick',
      when: [{ ailment: 'bleed' }],
      every: 0.5,
      do: [{ kind: 'spreadAilment', ailment: 'bleed', radius: 60, behind: true }],
    } as const;
    const capped = {
      kind: 'spreadAilment',
      ailment: 'bleed',
      radius: 60,
      effect: 0.5,
      behind: false,
      maxTargets: 2,
      order: 'nearest',
    } as const;
    expect(
      triggerIssues(bloodRiver, { on: 'kill', when: [{ victimHas: 'bleed' }], do: [capped] }),
    ).toEqual([]);
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { kind: 'spreadAilment', ailment: 'bleed', radius: 0, maxTargets: 0 },
          { kind: 'spreadAilment', ailment: 'bleed', radius: 60, effect: 1.5, maxTargets: 2.5 },
          { kind: 'spreadAilment', ailment: 'bleed', radius: -1, effect: -0.5 },
        ],
      }),
    ).toEqual([
      `${at} do[0] radius must be > 0 (got 0)`,
      `${at} do[0] maxTargets must be a positive integer (got 0)`,
      `${at} do[1] effect must be in [0, 1] (got 1.5)`,
      `${at} do[1] maxTargets must be a positive integer (got 2.5)`,
      `${at} do[2] radius must be > 0 (got -1)`,
      `${at} do[2] effect must be in [0, 1] (got -0.5)`,
    ]);
    // A spread needs the event's enemy: 'periodic' has none to spread from.
    expect(triggerIssues({ ...bloodRiver, on: 'periodic', when: [], every: 1 })).toEqual([
      `${at} do[0] spreadAilment needs the event's enemy, which 'periodic' events have not`,
    ]);
    // The schema takes `behind` on a bleed spread alone; data checked without it still gets
    // the issue, on a burn or a poison spread.
    const behindOn = (ailment: 'burn' | 'poison'): TriggerSpec['do'][number] =>
      ({
        kind: 'spreadAilment',
        ailment,
        radius: 60,
        behind: true,
      }) as unknown as TriggerSpec['do'][number];
    expect(triggerIssues({ on: 'hit', do: [behindOn('burn'), behindOn('poison')] })).toEqual([
      `${at} do[0] behind filters a bleed spread only`,
      `${at} do[1] behind filters a bleed spread only`,
    ]);
  });

  it('takes toSplitChildren in (0, 1] on a poison spread that runs at the kill only', () => {
    const toChildren = (toSplitChildren: number) =>
      ({ kind: 'spreadAilment', ailment: 'poison', radius: 100, toSplitChildren }) as const;
    expect(
      triggerIssues(
        { on: 'kill', when: [{ victimHas: 'poison' }], do: [toChildren(1)] },
        { on: 'diedWithAilment', do: [toChildren(0.5), toChildren(0.25)] },
      ),
    ).toEqual([]);
    expect(
      triggerIssues({ on: 'kill', do: [toChildren(0), toChildren(1.5), toChildren(Number.NaN)] }),
    ).toEqual([
      `${at} do[0] toSplitChildren must be in (0, 1] (got 0)`,
      `${at} do[1] toSplitChildren must be in (0, 1] (got 1.5)`,
      `${at} do[2] toSplitChildren must be in (0, 1] (got NaN)`,
    ]);
    // The children appear at the kill: a trigger that runs later has none to give to.
    const notAtKill = `do[0] toSplitChildren runs at the kill: use it on an inline kill trigger`;
    expect(triggerIssues({ on: 'hit', do: [toChildren(0.5)] })).toEqual([`${at} ${notAtKill}`]);
    expect(triggerIssues({ on: 'kill', do: [toChildren(0.5), explode] })).toEqual([
      `${at} mixes transfer and other effects on a kill event; split it into two triggers`,
      `${at} ${notAtKill}`,
    ]);
    expect(triggerIssues({ on: 'shatter', do: [toChildren(0.5)] })).toContain(`${at} ${notAtKill}`);
    // The schema refuses it on a burn spread; data checked without it still gets the issue.
    const burn = { kind: 'spreadAilment', ailment: 'burn', radius: 100, toSplitChildren: 0.5 };
    expect(
      triggerIssues({ on: 'kill', do: [burn as unknown as TriggerSpec['do'][number]] }),
    ).toEqual([`${at} do[0] toSplitChildren moves poison only`]);
  });

  it('takes a spread mark only as true, on an applyAilment with a radius and a target with a range (E3)', () => {
    const spark = {
      kind: 'applyAilment',
      ailment: 'burn',
      radius: 90,
      maxTargets: 2,
      order: 'nearest',
      spread: true,
    } as const;
    const shock = { kind: 'applyAilment', ailment: 'shock' } as const;
    // 火星's form (gd:376) and a marked selector are valid.
    expect(
      triggerIssues(
        { on: 'diedWithAilment', when: [{ victimHas: 'burn' }], do: [spark] },
        { on: 'kill', target: { pick: 'farthest', range: 120, spread: true }, do: [shock] },
      ),
    ).toEqual([]);
    // The schema takes `spread` on an applyAilment alone; data checked without it still gets
    // the issue.
    const unmarkable = (effect: object): TriggerSpec['do'][number] =>
      effect as TriggerSpec['do'][number];
    expect(
      triggerIssues(
        { on: 'hit', do: [{ kind: 'applyAilment', ailment: 'burn', spread: true }] },
        { on: 'kill', do: [{ ...spark, spread: false }] },
        { on: 'kill', target: { pick: 'farthest', spread: true }, do: [shock] },
        { on: 'kill', target: { pick: 'farthest', range: 120, spread: false }, do: [shock] },
        {
          on: 'kill',
          do: [unmarkable({ kind: 'spreadAilment', ailment: 'burn', radius: 250, spread: true })],
        },
        {
          on: 'kill',
          do: [unmarkable({ kind: 'explode', radius: 90, damagePct: 0.5, spread: true })],
        },
        {
          on: 'kill',
          do: [unmarkable({ kind: 'addFrost', amount: 0.2, radius: 60, spread: true })],
        },
      ),
    ).toEqual([
      `${at} do[0] spread needs a radius: it marks the radius as a spread distance (spreadRadius)`,
      "talent 'vitality': triggers[1] do[0] spread must be true or left out (got false)",
      "talent 'vitality': triggers[2] target.spread needs target.range: it marks the range as a " +
        'spread distance (spreadRadius)',
      "talent 'vitality': triggers[3] target.spread must be true or left out (got false)",
      "talent 'vitality': triggers[4] do[0] spread is not needed: a spreadAilment always spreads, " +
        'its radius × spreadRadius; leave it out',
      "talent 'vitality': triggers[5] do[0] spread does not apply to explode: only an " +
        "applyAilment's radius and a target's range take it",
      "talent 'vitality': triggers[6] do[0] spread does not apply to addFrost: only an " +
        "applyAilment's radius and a target's range take it",
    ]);
  });

  it('accepts target selectors with every pick where they can run', () => {
    expect(
      triggerIssues(
        { on: 'hit', target: { pick: 'nearest', excludeEventTarget: true }, do: [explode] },
        {
          on: 'crit',
          target: { pick: 'nearest', from: 'player', range: 300, excludeBoss: true },
          do: [{ kind: 'applyAilment', ailment: 'shock', stacks: 2 }],
        },
        { on: 'periodic', every: 2, target: { pick: 'farthest' }, do: [explode] },
        {
          on: 'periodic',
          every: 2,
          target: { pick: 'mostStacks', ailment: 'poison' },
          do: [{ kind: 'spreadAilment', ailment: 'poison', radius: 150, maxTargets: 2 }],
        },
        { on: 'kill', target: { pick: 'highestHp', range: 400 }, do: [explode] },
        { on: 'nthAttack', every: 4, target: { pick: 'densest' }, do: [explode] },
        { on: 'heroHit', target: { pick: 'outermost' }, do: [{ kind: 'addFrost', amount: 1 }] },
        {
          on: 'shatter',
          target: { pick: 'player' },
          do: [{ kind: 'push', distance: 50, radius: 90 }],
        },
        // A selector's enemy stands in for one the event has not, or has lost.
        {
          on: 'contact',
          target: { pick: 'nearest', excludeEventTarget: true },
          do: [{ kind: 'applyAilment', ailment: 'burn' }],
        },
      ),
    ).toEqual([]);
  });

  it('rejects target selectors where they cannot run or scan too often', () => {
    expect(triggerIssues({ on: 'waveStart', target: { pick: 'nearest' }, do: [explode] })).toEqual([
      `${at} target is not allowed on 'waveStart' events; use a periodic trigger with a selector`,
    ]);
    // Transfers on a kill run at the kill, on the victim (CompiledTrigger.inline).
    expect(
      triggerIssues({
        on: 'diedWithAilment',
        target: { pick: 'nearest' },
        do: [{ kind: 'spreadAilment', ailment: 'burn', radius: 250 }],
      }),
    ).toEqual([
      `${at} target is not allowed on a kill trigger that runs at the kill; it always acts on the victim`,
    ]);
    const scans = (['farthest', 'highestHp', 'densest', 'outermost'] as const).flatMap((pick) =>
      (['hit', 'crit'] as const).map((on) => ({ on, target: { pick }, do: [explode] })),
    );
    const issues = triggerIssues(...scans);
    expect(issues).toHaveLength(scans.length);
    for (const issue of issues) expect(issue).toContain('scans every enemy');
    expect(triggerIssues({ on: 'hit', target: { pick: 'farthest' }, do: [explode] })).toEqual([
      `${at} target.pick 'farthest' scans every enemy on each 'hit' event; use 'nearest' here, or move the effect to a periodic trigger`,
    ]);
    expect(
      triggerIssues(
        {
          on: 'ailmentApplied',
          when: [{ ailment: 'burn' }],
          target: { pick: 'mostStacks', ailment: 'burn' },
          do: [explode],
        },
        {
          on: 'ailmentTick',
          when: [{ ailment: 'poison' }],
          target: { pick: 'highestHp' },
          do: [explode],
        },
      ),
    ).toEqual([
      `${at} target.pick 'mostStacks' scans every enemy on each 'ailmentApplied' event; use 'nearest' here, or move the effect to a periodic trigger`,
      "talent 'vitality': triggers[1] target.pick 'highestHp' scans every enemy on each 'ailmentTick' event; use 'nearest' here, or move the effect to a periodic trigger",
    ]);
  });

  it('checks a selector’s ailment, range and excluded event enemy', () => {
    expect(
      triggerIssues(
        { on: 'kill', target: { pick: 'mostStacks' }, do: [explode] },
        { on: 'kill', target: { pick: 'nearest', ailment: 'burn' }, do: [explode] },
        { on: 'kill', target: { pick: 'nearest', range: 0 }, do: [explode] },
        {
          on: 'periodic',
          every: 1,
          target: { pick: 'nearest', excludeEventTarget: true },
          do: [explode],
        },
      ),
    ).toEqual([
      `${at} target.pick 'mostStacks' needs target.ailment (burn, poison or shock)`,
      "talent 'vitality': triggers[1] target.ailment only applies to pick 'mostStacks'",
      "talent 'vitality': triggers[2] target.range must be > 0 (got 0)",
      "talent 'vitality': triggers[3] target.excludeEventTarget needs the event's enemy, which 'periodic' events have not",
    ]);
    // A 'player' pick gives the effects no enemy to act on.
    expect(
      triggerIssues({
        on: 'hit',
        target: { pick: 'player' },
        do: [
          { kind: 'applyAilment', ailment: 'burn' },
          { kind: 'spreadAilment', ailment: 'burn', radius: 100 },
          { kind: 'addFrost', amount: 0.5, radius: 100 },
        ],
      }),
    ).toEqual([
      `${at} do[0] applyAilment needs an enemy, which target.pick 'player' does not give`,
      `${at} do[1] spreadAilment needs an enemy, which target.pick 'player' does not give`,
    ]);
  });

  it('needs a radius for an order', () => {
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { kind: 'applyAilment', ailment: 'burn', order: 'nearest' },
          { kind: 'addFrost', amount: 0.2, order: 'id' },
          { kind: 'applyAilment', ailment: 'burn', radius: 100, maxTargets: 2, order: 'nearest' },
          { kind: 'addFrost', amount: 0.2, radius: 100, order: 'nearest' },
          { kind: 'explode', radius: 90, damagePct: 0.5, maxTargets: 3, order: 'nearest' },
        ],
      }),
    ).toEqual([
      `${at} do[0] order 'nearest' sorts the enemies a radius finds; add a radius or drop order`,
      `${at} do[1] order 'id' sorts the enemies a radius finds; add a radius or drop order`,
    ]);
    expect(
      triggerIssues({
        on: 'kill',
        when: [{ victimHas: 'poison' }],
        do: [
          {
            kind: 'spreadAilment',
            ailment: 'poison',
            radius: 100,
            maxTargets: 2,
            order: 'nearest',
          },
        ],
      }),
    ).toEqual([]);
  });

  it('accepts groundZone effects, and inZone conditions where a target is checked', () => {
    const zone = { kind: 'groundZone', radius: 60, durationSec: 2, damagePctPerSec: 0.2 } as const;
    expect(
      triggerIssues(
        { on: 'hit', when: [{ inZone: 'outer.fire' }], do: [zone] },
        { on: 'kill', do: [{ ...zone, damagePctPerSec: 0, ailment: 'poison', ailmentStacks: 2 }] },
        { on: 'periodic', every: 2, do: [{ ...zone, damagePctPerSec: 0, slow: 0.9 }] },
        { on: 'freeze', when: [{ inZone: 'center' }], do: [{ ...zone, addFrostPerSec: 0.5 }] },
        { on: 'crit', when: [{ inZone: 'fusion.fire.ice' }], do: [{ ...zone, radius: 400 }] },
      ),
    ).toEqual([]);
    expect(triggerIssues({ on: 'kill', when: [{ inZone: 'outer.fire' }], do: [explode] })).toEqual([
      `${at} when[0] inZone does not apply to 'kill' events`,
    ]);
  });

  it.each(['outer', 'fusion', 'hub', 'asc'] as const)(
    'rejects inZone on the source class %s, on a trigger and on a modifier (K18)',
    (selector) => {
      const problem = `inZone takes one source id (center, outer.<id>, fusion.<char>.<outer>), not '${selector}'`;
      expect(triggerIssues({ on: 'hit', when: [{ inZone: selector }], do: [explode] })).toEqual([
        `${at} when[0] ${problem}`,
      ]);
      let index = -1;
      expect(
        issuesAfter((d) => {
          const node = talent(d, 'vitality');
          index = node.modifiers.length;
          node.modifiers.push({
            stat: 'damage',
            kind: 'more',
            value: 0.1,
            when: [{ inZone: selector }],
          });
          node.descKey = 'talent.vitality.desc';
        }),
      ).toEqual([`talent 'vitality': modifiers[${index}] when[0] ${problem}`]);
    },
  );

  it('takes targetState and targetFrostAtLeast in (0, 1] where a target is checked, on a trigger and on a modifier (docs/v3 C7 design §1.6)', () => {
    expect(
      triggerIssues(
        { on: 'hit', when: [{ targetState: 'dashing' }], do: [heal] },
        {
          on: 'contact',
          when: [{ targetState: 'stopped' }, { targetFrostAtLeast: 1 }],
          do: [heal],
        },
        { on: 'freeze', when: [{ targetFrostAtLeast: 0.3 }], do: [heal] },
      ),
    ).toEqual([]);
    expect(
      triggerIssues({
        on: 'hit',
        when: [
          { targetFrostAtLeast: 0 },
          { targetFrostAtLeast: 1.2 },
          { targetFrostAtLeast: -0.3 },
        ],
        do: [heal],
      }),
    ).toEqual([
      `${at} when[0] targetFrostAtLeast must be in (0, 1] (got 0)`,
      `${at} when[1] targetFrostAtLeast must be in (0, 1] (got 1.2)`,
      `${at} when[2] targetFrostAtLeast must be in (0, 1] (got -0.3)`,
    ]);
    expect(
      triggerIssues({
        on: 'kill',
        when: [{ targetState: 'dashing' }, { targetFrostAtLeast: 0.5 }],
        do: [explode],
      }),
    ).toEqual([
      `${at} when[0] targetState does not apply to 'kill' events`,
      `${at} when[1] targetFrostAtLeast does not apply to 'kill' events`,
    ]);
    let index = -1;
    expect(
      issuesAfter((d) => {
        const node = talent(d, 'vitality');
        index = node.modifiers.length;
        node.modifiers.push(
          { stat: 'damage', kind: 'more', value: 1, when: [{ targetState: 'dashing' }] },
          { stat: 'damage', kind: 'more', value: 1, when: [{ targetFrostAtLeast: 1.5 }] },
        );
        node.descKey = 'talent.vitality.desc';
      }),
    ).toEqual([
      `talent 'vitality': modifiers[${index + 1}] when[0] targetFrostAtLeast must be in (0, 1] (got 1.5)`,
    ]);
  });

  it('rejects an enemyRegen modifier with tags, notTags or a scope: it is read on the untagged center row (docs/v3 C7 design §1.6)', () => {
    const problem =
      'enemyRegen takes no tags, notTags or scope: it is read on the untagged center row';
    const regen: Modifier = { stat: 'enemyRegen', kind: 'more', value: -0.8 };
    let index = -1;
    /** Issues of the real content with `mods` on 'vitality', with a descKey if it needs one. */
    const modifierIssues = (...mods: Modifier[]): string[] =>
      issuesAfter((d) => {
        const node = talent(d, 'vitality');
        index = node.modifiers.length;
        node.modifiers.push(...(mods as Mutable<Modifier>[]));
        if (needsDescKey(node)) node.descKey = 'talent.vitality.desc';
      });
    expect(
      modifierIssues(
        regen,
        { ...regen, when: [{ targetHas: 'frost' }] },
        { ...regen, kind: 'increased', scaling: { per: 'chainJump' } },
        { ...regen, tags: [] },
      ),
    ).toEqual([]);
    expect(
      modifierIssues(
        { ...regen, tags: ['hit'] },
        { ...regen, notTags: ['crit'] },
        { ...regen, scope: 'center' },
        { ...regen, scope: 'outer' },
      ),
    ).toEqual([0, 1, 2, 3].map((k) => `talent 'vitality': modifiers[${index + k}] ${problem}`));
    // The other scoped stats keep their tags and scopes.
    expect(
      modifierIssues(
        { stat: 'damage', kind: 'more', value: 0.1, tags: ['hit'], scope: 'center' },
        { stat: 'critChance', kind: 'flat', value: 0.1, notTags: ['crit'] },
      ),
    ).toEqual([]);
  });

  it('accepts repeatAttack effects of 1 to 4 repeats, now or at the next attack, on any event', () => {
    expect(
      triggerIssues(
        { on: 'hit', do: [{ kind: 'repeatAttack', count: 1, damagePct: 0.5 }] },
        { on: 'kill', do: [{ kind: 'repeatAttack', count: 4, damagePct: 0.2, timing: 'now' }] },
        {
          on: 'nthAttack',
          every: 3,
          do: [{ kind: 'repeatAttack', count: 2, damagePct: 1.5, timing: 'nextAttack' }],
        },
        { on: 'periodic', every: 2, do: [{ kind: 'repeatAttack', count: 3, damagePct: 0.01 }] },
      ),
    ).toEqual([]);
  });

  it('rejects repeatAttack parameters out of range', () => {
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { kind: 'repeatAttack', count: 0, damagePct: 0 },
          { kind: 'repeatAttack', count: 5, damagePct: -0.5 },
          { kind: 'repeatAttack', count: 1.5, damagePct: 0.5 },
          { kind: 'repeatAttack', count: Number.NaN, damagePct: Number.NaN },
          {
            kind: 'repeatAttack',
            count: 1,
            damagePct: 0.5,
            timing: 'later' as unknown as 'now',
          },
        ],
      }),
    ).toEqual([
      `${at} do[0] count must be an integer in [1, 4] (got 0)`,
      `${at} do[0] damagePct must be > 0 (got 0)`,
      `${at} do[1] count must be an integer in [1, 4] (got 5)`,
      `${at} do[1] damagePct must be > 0 (got -0.5)`,
      `${at} do[2] count must be an integer in [1, 4] (got 1.5)`,
      `${at} do[3] count must be an integer in [1, 4] (got NaN)`,
      `${at} do[3] damagePct must be > 0 (got NaN)`,
      `${at} do[4] timing must be 'now' or 'nextAttack' (got later)`,
    ]);
  });

  it('accepts comboStack and buff effects on any event, the player their target (C6b.2)', () => {
    expect(
      triggerIssues(
        { on: 'hit', do: [{ kind: 'comboStack', stacks: 1 }] },
        { on: 'kill', do: [{ kind: 'comboStack', stacks: 20 }] },
        { on: 'heroHit', do: [{ kind: 'comboStack', stacks: 3 }] },
        {
          on: 'periodic',
          every: 10,
          do: [{ kind: 'buff', stat: 'attackSpeed', more: 2, durationSec: 2, tags: ['minion'] }],
        },
        {
          on: 'waveStart',
          do: [{ kind: 'buff', stat: 'attackSpeed', more: -0.5, durationSec: 0.1 }],
        },
      ),
    ).toEqual([]);
  });

  it('rejects comboStack and buff parameters out of range (C6b.2)', () => {
    // Plants the bounds of either: [1, 20] whole stacks, more > −1, durationSec > 0, both finite.
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { kind: 'comboStack', stacks: 0 },
          { kind: 'comboStack', stacks: 21 },
          { kind: 'comboStack', stacks: 1.5 },
          { kind: 'comboStack', stacks: Number.NaN },
          { kind: 'buff', stat: 'attackSpeed', more: -1, durationSec: 0 },
          {
            kind: 'buff',
            stat: 'attackSpeed',
            more: Number.POSITIVE_INFINITY,
            durationSec: Number.POSITIVE_INFINITY,
          },
          { kind: 'buff', stat: 'attackSpeed', more: Number.NaN, durationSec: -2 },
          { kind: 'buff', stat: 'damage' as 'attackSpeed', more: 1, durationSec: 1, tags: [] },
          { kind: 'buff', stat: 'attackSpeed', more: 1, durationSec: 1, tags: ['hit', 'hit'] },
        ],
      }),
    ).toEqual([
      `${at} do[0] stacks must be an integer in [1, 20] (got 0)`,
      `${at} do[1] stacks must be an integer in [1, 20] (got 21)`,
      `${at} do[2] stacks must be an integer in [1, 20] (got 1.5)`,
      `${at} do[3] stacks must be an integer in [1, 20] (got NaN)`,
      `${at} do[4] more must be finite and > -1 (got -1)`,
      `${at} do[4] durationSec must be finite and > 0 (got 0)`,
      `${at} do[5] more must be finite and > -1 (got Infinity)`,
      `${at} do[5] durationSec must be finite and > 0 (got Infinity)`,
      `${at} do[6] more must be finite and > -1 (got NaN)`,
      `${at} do[6] durationSec must be finite and > 0 (got -2)`,
      `${at} do[7] stat must be 'attackSpeed' (got damage)`,
      `${at} do[7] tags must be unique and not empty; omit the field instead`,
      `${at} do[8] tags must be unique and not empty; omit the field instead`,
    ]);
  });

  it('takes a per-instance attackSpeed only as a more without conditions, scaled on comboStacks if at all (lead ruling K5)', () => {
    // Plants each refusal dropped: an increased, a condition, a scaling on another variable.
    const fast: Modifier = { stat: 'attackSpeed', kind: 'more', value: 0.5, tags: ['minion'] };
    let index = -1;
    /** Issues of the real content with `mods` on 'vitality', with a descKey if it needs one. */
    const modifierIssues = (...mods: Modifier[]): string[] =>
      issuesAfter((d) => {
        const node = talent(d, 'vitality');
        index = node.modifiers.length;
        node.modifiers.push(...(mods as Mutable<Modifier>[]));
        if (needsDescKey(node)) node.descKey = 'talent.vitality.desc';
      });
    expect(
      modifierIssues(
        fast,
        { ...fast, tags: [], scope: 'outer.summon' },
        { stat: 'attackSpeed', kind: 'more', value: 0.03, scaling: { per: 'comboStacks' } },
        { stat: 'attackSpeed', kind: 'increased', value: 0.2 },
        { stat: 'attackSpeed', kind: 'flat', value: 0.1 },
        { stat: 'attackSpeed', kind: 'more', value: -0.3 },
      ),
    ).toEqual([]);
    const m = (k: number): string => `talent 'vitality': modifiers[${index + k}]`;
    expect(
      modifierIssues(
        { ...fast, kind: 'increased' },
        { stat: 'attackSpeed', kind: 'flat', value: 0.1, notTags: ['crit'] },
        { ...fast, when: [{ targetHas: 'frost' }] },
        { ...fast, tags: [], scaling: { per: 'chainJump' } },
        { ...fast, kind: 'increased', scaling: { per: 'targetDistance', every: 10 } },
      ),
    ).toEqual([
      `${m(0)} attackSpeed with tags, notTags, a scope or a scaling must be kind 'more' (got 'increased'): it multiplies its emitters' cadence`,
      `${m(1)} attackSpeed with tags, notTags, a scope or a scaling must be kind 'more' (got 'flat'): it multiplies its emitters' cadence`,
      `${m(2)} attackSpeed takes no conditions: an emitter's cadence has no target`,
      `${m(3)} attackSpeed scales only on 'comboStacks' (got 'chainJump'): its emitters' cadence is recomputed only when the stacks change`,
      `${m(4)} attackSpeed with tags, notTags, a scope or a scaling must be kind 'more' (got 'increased'): it multiplies its emitters' cadence`,
      `${m(4)} attackSpeed scales only on 'comboStacks' (got 'targetDistance'): its emitters' cadence is recomputed only when the stacks change`,
    ]);
  });

  it('accepts a shield with and without its cap, and rejects a gain or cap that is not > 0', () => {
    expect(
      triggerIssues(
        { on: 'waveStart', do: [{ kind: 'shield', lifePct: 0.2, capPct: 0.2 }] },
        { on: 'freeze', do: [{ kind: 'shield', lifePct: 0.02, capPct: 0.3 }] },
        { on: 'periodic', every: 5, do: [{ kind: 'shield', lifePct: 0.1 }] },
      ),
    ).toEqual([]);
    expect(
      triggerIssues({
        on: 'waveStart',
        do: [
          { kind: 'shield', lifePct: 0, capPct: 0 },
          { kind: 'shield', lifePct: -0.2, capPct: -1 },
          { kind: 'shield', lifePct: Number.NaN, capPct: Number.NaN },
          { kind: 'shield', lifePct: 0.2, capPct: 0.1 },
        ],
      }),
    ).toEqual([
      `${at} do[0] lifePct must be > 0 (got 0)`,
      `${at} do[0] capPct must be > 0 (got 0)`,
      `${at} do[1] lifePct must be > 0 (got -0.2)`,
      `${at} do[1] capPct must be > 0 (got -1)`,
      `${at} do[2] lifePct must be > 0 (got NaN)`,
      `${at} do[2] capPct must be > 0 (got NaN)`,
    ]);
  });

  it('accepts detonates on a live target, and on a dead one with a radius and its victimHas', () => {
    const burn = { kind: 'detonate', ailment: 'burn' } as const;
    expect(
      triggerIssues(
        { on: 'hit', do: [burn, { ...burn, ailment: 'poison', fraction: 0.5, damage: 2 }] },
        { on: 'crit', do: [{ ...burn, radius: 80, maxTargets: 3, order: 'nearest' }] },
        { on: 'freeze', do: [{ ...burn, ailment: 'bleed', fraction: 1 }] },
        { on: 'kill', when: [{ victimHas: 'burn' }], do: [{ ...burn, radius: 120 }] },
        {
          on: 'diedWithAilment',
          when: [{ victimHas: 'poison' }],
          do: [heal, { kind: 'detonate', ailment: 'poison', radius: 60, damage: 0.5 }],
        },
        {
          on: 'shatter',
          when: [{ victimHas: 'bleed' }],
          do: [{ ...burn, ailment: 'bleed', radius: 90 }],
        },
        { on: 'periodic', every: 2, target: { pick: 'highestHp' }, do: [burn] },
        {
          on: 'hit',
          when: [
            { stacksAtLeast: { ailment: 'burn', stacks: 'max' } },
            { stacksAtLeast: { ailment: 'shock', stacks: 'max' } },
          ],
          do: [burn],
        },
      ),
    ).toEqual([]);
  });

  it('rejects detonate parameters out of range, and maxTargets or order without a radius', () => {
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { kind: 'detonate', ailment: 'burn', fraction: 0, damage: 0 },
          { kind: 'detonate', ailment: 'burn', fraction: 1.5, radius: -1 },
          { kind: 'detonate', ailment: 'burn', fraction: Number.NaN, radius: 50, maxTargets: 1.5 },
          { kind: 'detonate', ailment: 'poison', maxTargets: 2 },
          { kind: 'detonate', ailment: 'poison', order: 'nearest' },
        ],
      }),
    ).toEqual([
      `${at} do[0] fraction must be in (0, 1] (got 0)`,
      `${at} do[0] damage must be > 0 (got 0)`,
      `${at} do[1] fraction must be in (0, 1] (got 1.5)`,
      `${at} do[1] radius must be > 0 (got -1)`,
      `${at} do[2] fraction must be in (0, 1] (got NaN)`,
      `${at} do[2] maxTargets must be a positive integer (got 1.5)`,
      `${at} do[3] maxTargets and order need a radius`,
      `${at} do[4] maxTargets and order need a radius`,
    ]);
  });

  it('rejects a kill detonate without a radius, its victimHas, or one ailment, or with gainShards', () => {
    const burn = { kind: 'detonate', ailment: 'burn', radius: 100 } as const;
    expect(
      triggerIssues({
        on: 'kill',
        when: [{ victimHas: 'burn' }],
        do: [{ kind: 'detonate', ailment: 'burn' }],
      }),
    ).toEqual([`${at} do[0] detonate needs a radius on 'kill' events, whose enemy is dead`]);
    expect(
      triggerIssues({
        on: 'shatter',
        when: [{ victimHas: 'burn' }],
        do: [{ kind: 'detonate', ailment: 'burn' }],
      }),
    ).toEqual([`${at} do[0] detonate needs a radius on 'shatter' events, whose enemy is dead`]);
    expect(triggerIssues({ on: 'kill', do: [burn] })).toEqual([
      `${at} a kill trigger with detonate needs victimHas 'burn'`,
    ]);
    expect(
      triggerIssues({ on: 'diedWithAilment', when: [{ victimHas: 'poison' }], do: [burn] }),
    ).toEqual([`${at} a kill trigger with detonate needs victimHas 'burn'`]);
    expect(
      triggerIssues({
        on: 'kill',
        when: [{ victimHas: 'burn' }, { victimHas: 'bleed' }],
        do: [burn, { ...burn, ailment: 'bleed' }],
      }),
    ).toEqual([`${at} a kill trigger's detonates must name one ailment (got burn, bleed)`]);
    expect(
      triggerIssues({
        on: 'kill',
        when: [{ victimHas: 'burn' }],
        do: [{ kind: 'gainShards', fraction: 0.5 }, burn],
      }),
    ).toEqual([`${at} gainShards and detonate cannot share a kill trigger`]);
    // On a live target's event, none of these applies.
    expect(triggerIssues({ on: 'hit', do: [{ kind: 'detonate', ailment: 'bleed' }] })).toEqual([]);
  });

  it('rejects a detonate with no enemy to read', () => {
    const burn = { kind: 'detonate', ailment: 'burn' } as const;
    expect(triggerIssues({ on: 'periodic', every: 2, do: [burn] })).toEqual([
      `${at} do[0] detonate needs a target on 'periodic' events; add target {pick}`,
    ]);
    expect(triggerIssues({ on: 'heroHit', do: [{ ...burn, radius: 80 }] })).toEqual([
      `${at} do[0] detonate needs a target on 'heroHit' events; add target {pick}`,
    ]);
    expect(triggerIssues({ on: 'contact', do: [burn] })).toEqual([
      `${at} do[0] detonate needs the event's enemy, which has left by the time it runs`,
    ]);
    expect(
      triggerIssues({ on: 'periodic', every: 2, target: { pick: 'player' }, do: [burn] }),
    ).toEqual([`${at} do[0] detonate needs an enemy, which target.pick 'player' does not give`]);
  });

  it('accepts projectiles of 1 to 64, every aim, from either point, on wired events', () => {
    const shots = { kind: 'projectiles', count: 1, damagePct: 0.5 } as const;
    expect(
      triggerIssues(
        {
          on: 'hit',
          do: [
            { ...shots, aim: 'target' },
            { ...shots, count: 64, aim: 'fan' },
          ],
        },
        { on: 'crit', do: [{ ...shots, aim: 'distinct', from: 'player', pierce: -1 }] },
        { on: 'kill', do: [{ ...shots, count: 4, aim: 'radial', pierce: 2, bounce: 3 }] },
        { on: 'kill', do: [{ ...shots, count: 4, aim: 'radial', pierce: 0, bounce: 0 }] },
        {
          on: 'hit',
          do: [{ ...shots, aim: 'fan', spreadDeg: 60, tags: ['chain'], element: 'cold' }],
        },
        { on: 'periodic', every: 0.2, do: [{ ...shots, count: 12, aim: 'radial' }] },
        {
          on: 'periodic',
          every: 1,
          target: { pick: 'highestHp' },
          do: [
            { ...shots, aim: 'target' },
            { ...shots, aim: 'distinct', damagePct: 0 },
          ],
        },
        { on: 'waveStart', do: [{ ...shots, count: 8, aim: 'radial', from: 'player' }] },
      ),
    ).toEqual([]);
  });

  it('rejects projectiles parameters out of range, and spreadDeg off a fan', () => {
    const shots = { kind: 'projectiles', damagePct: 0.5, aim: 'radial' } as const;
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { ...shots, count: 0, damagePct: -0.5 },
          { ...shots, count: 65, pierce: -2, bounce: -1 },
          { ...shots, count: 1.5, pierce: 0.5, bounce: 1.5 },
          { ...shots, count: Number.NaN, pierce: Number.NaN, bounce: Number.NaN },
          { ...shots, count: 2, spreadDeg: 30 },
          { ...shots, count: 2, aim: 'target', spreadDeg: 30, tags: ['zone', 'zone'] },
        ],
      }),
    ).toEqual([
      `${at} do[0] count must be an integer in [1, 64] (got 0)`,
      `${at} do[0] damagePct must be >= 0 (got -0.5)`,
      `${at} do[1] count must be an integer in [1, 64] (got 65)`,
      `${at} do[1] pierce must be an integer >= -1 (-1: every enemy) (got -2)`,
      `${at} do[1] bounce must be a non-negative integer (got -1)`,
      `${at} do[2] count must be an integer in [1, 64] (got 1.5)`,
      `${at} do[2] pierce must be an integer >= -1 (-1: every enemy) (got 0.5)`,
      `${at} do[2] bounce must be a non-negative integer (got 1.5)`,
      `${at} do[3] count must be an integer in [1, 64] (got NaN)`,
      `${at} do[3] pierce must be an integer >= -1 (-1: every enemy) (got NaN)`,
      `${at} do[3] bounce must be a non-negative integer (got NaN)`,
      `${at} do[4] spreadDeg only applies to aim 'fan'`,
      `${at} do[5] spreadDeg only applies to aim 'fan'`,
      `${at} do[5] tags must be unique and not empty; omit the field instead`,
    ]);
  });

  it('checks a linked count as written, 1 to 64 like any other (C6b.1: the link is applied at compile)', () => {
    const linked = {
      kind: 'projectiles',
      damagePct: 0.25,
      aim: 'radial',
      countStat: 'barrageCount',
    } as const;
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { ...linked, count: 0 },
          { ...linked, count: 65 },
          { ...linked, count: 1.5 },
          { ...linked, count: 64 },
          { ...linked, count: 2, aim: 'distinct' },
        ],
      }),
    ).toEqual([
      `${at} do[0] count must be an integer in [1, 64] (got 0)`,
      `${at} do[1] count must be an integer in [1, 64] (got 65)`,
      `${at} do[2] count must be an integer in [1, 64] (got 1.5)`,
    ]);
  });

  it("rejects homing projectiles without a target on targetless events, but not 'radial' or a selector's", () => {
    const shots = { kind: 'projectiles', count: 2, damagePct: 0.5 } as const;
    expect(triggerIssues({ on: 'periodic', every: 1, do: [{ ...shots, aim: 'target' }] })).toEqual([
      `${at} do[0] projectiles aim 'target' needs a target on 'periodic' events; add target {pick} or use aim 'radial'`,
    ]);
    expect(triggerIssues({ on: 'heroHit', do: [{ ...shots, aim: 'distinct' }] })).toEqual([
      `${at} do[0] projectiles aim 'distinct' needs a target on 'heroHit' events; add target {pick} or use aim 'radial'`,
    ]);
    expect(
      triggerIssues({ on: 'waveStart', do: [{ ...shots, aim: 'target', from: 'player' }] }),
    ).toEqual([
      `${at} do[0] projectiles aim 'target' needs a target on 'waveStart' events; add target {pick} or use aim 'radial'`,
    ]);
    expect(
      triggerIssues(
        { on: 'periodic', every: 1, do: [{ ...shots, aim: 'radial' }] },
        { on: 'heroHit', target: { pick: 'nearest' }, do: [{ ...shots, aim: 'distinct' }] },
        {
          on: 'hit',
          do: [
            { ...shots, aim: 'target' },
            { ...shots, aim: 'distinct' },
          ],
        },
      ),
    ).toEqual([]);
  });

  it('accepts slashLine in every direction from either point, and coinHit, on wired events', () => {
    const cut = { kind: 'slashLine', length: 300, width: 24, damagePct: 0.5 } as const;
    expect(
      triggerIssues(
        {
          on: 'hit',
          do: [
            { ...cut, toward: 'outward' },
            { ...cut, toward: 'nearest', from: 'event', alwaysCrit: true, critScale: 1 },
            { ...cut, toward: 'eventTarget', from: 'target', critScale: 0, tags: ['chain'] },
            { kind: 'coinHit', multiplier: 10, ignoreShield: true, ignoreArmour: true },
          ],
        },
        { on: 'kill', do: [{ ...cut, toward: 'nearest' }] },
        { on: 'periodic', every: 1, do: [{ ...cut, toward: 'outward' }] },
        {
          on: 'periodic',
          every: 1,
          target: { pick: 'highestHp' },
          do: [
            { ...cut, toward: 'eventTarget' },
            { kind: 'coinHit', multiplier: 10 },
          ],
        },
        { on: 'heroHit', target: { pick: 'nearest' }, do: [{ kind: 'coinHit', multiplier: 2 }] },
        { on: 'waveStart', do: [{ ...cut, toward: 'nearest' }] },
      ),
    ).toEqual([]);
  });

  it('rejects slashLine and coinHit parameters out of range', () => {
    const cut = { kind: 'slashLine', toward: 'outward' } as const;
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { ...cut, length: 0, width: -1, damagePct: 0, critScale: -0.5 },
          { ...cut, length: Number.NaN, width: Number.NaN, damagePct: Number.NaN },
          { ...cut, length: 300, width: 24, damagePct: 0.5, tags: ['chain', 'chain'] },
          { kind: 'coinHit', multiplier: 0 },
          { kind: 'coinHit', multiplier: -2 },
        ],
      }),
    ).toEqual([
      `${at} do[0] length must be > 0 (got 0)`,
      `${at} do[0] width must be > 0 (got -1)`,
      `${at} do[0] damagePct must be > 0 (got 0)`,
      `${at} do[0] critScale must be >= 0 (got -0.5)`,
      `${at} do[1] length must be > 0 (got NaN)`,
      `${at} do[1] width must be > 0 (got NaN)`,
      `${at} do[1] damagePct must be > 0 (got NaN)`,
      `${at} do[2] tags must be unique and not empty; omit the field instead`,
      `${at} do[3] multiplier must be > 0 (got 0)`,
      `${at} do[4] multiplier must be > 0 (got -2)`,
    ]);
  });

  it("rejects a direction the simulation does not run, naming 'flight' among those it runs (FL)", () => {
    const cut = { kind: 'slashLine', length: 300, width: 24, damagePct: 0.5 } as const;
    const toward = (direction: string): SlashLineSpec =>
      ({ ...cut, toward: direction }) as unknown as SlashLineSpec;
    expect(
      triggerIssues({ on: 'droneImpact', do: [toward('sideways'), toward('player')] }),
    ).toEqual([
      `${at} do[0] toward must be 'outward', 'nearest', 'eventTarget', 'along' or 'flight' (got sideways)`,
      `${at} do[1] toward must be 'outward', 'nearest', 'eventTarget', 'along' or 'flight' (got player)`,
    ]);
  });

  it("takes toward 'flight' on droneImpact events alone, whose value is the drone's flight (FL, lead ruling F3)", () => {
    // Planted bug: validation accepting 'flight' on explode (or on any other event).
    const cut = { kind: 'slashLine', length: 300, width: 24, damagePct: 0.5 } as const;
    expect(
      triggerIssues({
        on: 'droneImpact',
        do: [
          { ...cut, toward: 'flight' },
          { ...cut, toward: 'flight', from: 'target', alwaysCrit: true },
        ],
      }),
    ).toEqual([]);
    const message =
      "toward 'flight' follows a drone's flight, which only 'droneImpact' events have";
    expect(
      triggerIssues(
        {
          on: 'explode',
          do: [
            { ...cut, toward: 'flight' },
            { ...cut, toward: 'flight', from: 'target' },
          ],
        },
        { on: 'hit', do: [{ ...cut, toward: 'flight' }] },
        { on: 'chainJump', do: [{ ...cut, toward: 'flight' }] },
        { on: 'freeze', do: [{ ...cut, toward: 'flight' }] },
        { on: 'droneExpire', do: [{ ...cut, toward: 'flight' }] },
      ),
    ).toEqual([
      `${at} do[0] ${message}`,
      `${at} do[1] ${message}`,
      `talent 'vitality': triggers[1] do[0] ${message}`,
      `talent 'vitality': triggers[2] do[0] ${message}`,
      `talent 'vitality': triggers[3] do[0] ${message}`,
      `talent 'vitality': triggers[4] do[0] ${message}`,
    ]);
    // 'along' keeps its chainJump rule on droneImpact too.
    expect(triggerIssues({ on: 'droneImpact', do: [{ ...cut, toward: 'along' }] })).toEqual([
      `${at} do[0] toward 'along' follows a chain jump, which only 'chainJump' events have`,
    ]);
  });

  it("takes toward 'along' on chainJump events alone, whose value is the jump's angle", () => {
    const cut = { kind: 'slashLine', length: 300, width: 24, damagePct: 0.5 } as const;
    expect(triggerIssues({ on: 'chainJump', do: [{ ...cut, toward: 'along' }] })).toEqual([]);
    expect(
      triggerIssues(
        {
          on: 'hit',
          do: [
            { ...cut, toward: 'along' },
            { ...cut, toward: 'along', from: 'target' },
          ],
        },
        { on: 'explode', do: [{ ...cut, toward: 'along' }] },
      ),
    ).toEqual([
      `${at} do[0] toward 'along' follows a chain jump, which only 'chainJump' events have`,
      `${at} do[1] toward 'along' follows a chain jump, which only 'chainJump' events have`,
      "talent 'vitality': triggers[1] do[0] toward 'along' follows a chain jump, which only 'chainJump' events have",
    ]);
  });

  it("rejects toward 'eventTarget' and coinHit without an enemy on targetless events, but not with a selector's", () => {
    const cut = { kind: 'slashLine', length: 300, width: 24, damagePct: 0.5 } as const;
    const coin = { kind: 'coinHit', multiplier: 10 } as const;
    expect(
      triggerIssues({
        on: 'periodic',
        every: 1,
        do: [{ ...cut, toward: 'eventTarget' }, coin, { ...cut, toward: 'outward' }],
      }),
    ).toEqual([
      `${at} do[0] toward 'eventTarget' needs the event's enemy, which 'periodic' events have not`,
      `${at} do[1] coinHit needs a target on 'periodic' events; add target {pick}`,
    ]);
    expect(
      triggerIssues({ on: 'heroHit', do: [{ ...cut, toward: 'eventTarget', from: 'target' }] }),
    ).toEqual([
      `${at} do[0] toward 'eventTarget' needs the event's enemy, which 'heroHit' events have not`,
    ]);
    expect(triggerIssues({ on: 'waveStart', do: [coin] })).toEqual([
      `${at} do[0] coinHit needs a target on 'waveStart' events; add target {pick}`,
    ]);
    expect(
      triggerIssues(
        {
          on: 'periodic',
          every: 2,
          target: { pick: 'farthest' },
          do: [{ ...cut, toward: 'eventTarget' }],
        },
        { on: 'heroHit', target: { pick: 'nearest' }, do: [coin] },
      ),
    ).toEqual([]);
  });

  it("accepts chainBolt from either start, from 'eventTarget' where a live enemy starts it", () => {
    const bolt = { kind: 'chainBolt', jumps: 2, damagePct: 0.5 } as const;
    const near = { ...bolt, from: 'nearestToPoint' } as const;
    expect(
      triggerIssues(
        {
          on: 'hit',
          do: [
            bolt,
            { ...bolt, jumps: 0, shockStacks: 1, from: 'eventTarget' },
            { ...bolt, jumps: 31, damagePct: 0, shockStacks: 3 },
            near,
          ],
        },
        { on: 'ailmentApplied', when: [{ ailment: 'shock' }], do: [bolt] },
        { on: 'freeze', do: [bolt] },
        { on: 'nthAttack', every: 3, do: [bolt] },
        { on: 'kill', do: [near] },
        { on: 'diedWithAilment', do: [near] },
        { on: 'shatter', do: [{ ...near, shockStacks: 2 }] },
        { on: 'contact', do: [near] },
        { on: 'heroHit', do: [near] },
        { on: 'periodic', every: 1, do: [near] },
        { on: 'waveStart', do: [near] },
        { on: 'periodic', every: 1, target: { pick: 'highestHp' }, do: [bolt] },
        { on: 'kill', target: { pick: 'nearest' }, do: [bolt] },
        { on: 'heroHit', target: { pick: 'nearest' }, do: [bolt] },
        { on: 'periodic', every: 1, target: { pick: 'player' }, do: [near] },
      ),
    ).toEqual([]);
  });

  it('rejects chainBolt jumps outside [0, 31] or not whole, a negative damagePct and shockStacks that is not a positive integer', () => {
    const bolt = { kind: 'chainBolt', damagePct: 0.5 } as const;
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { ...bolt, jumps: 32 },
          { ...bolt, jumps: -1 },
          { ...bolt, jumps: 1.5 },
          { ...bolt, jumps: Number.NaN },
          { ...bolt, jumps: 2, damagePct: -0.5, shockStacks: 0 },
          { ...bolt, jumps: 2, shockStacks: 1.5 },
        ],
      }),
    ).toEqual([
      `${at} do[0] jumps must be an integer in [0, 31] (got 32)`,
      `${at} do[1] jumps must be an integer in [0, 31] (got -1)`,
      `${at} do[2] jumps must be an integer in [0, 31] (got 1.5)`,
      `${at} do[3] jumps must be an integer in [0, 31] (got NaN)`,
      `${at} do[4] damagePct must be >= 0 (got -0.5)`,
      `${at} do[4] shockStacks must be a positive integer (got 0)`,
      `${at} do[5] shockStacks must be a positive integer (got 1.5)`,
    ]);
  });

  it("rejects chainBolt from 'eventTarget' on events without a live enemy, and with a 'player' pick", () => {
    const bolt = { kind: 'chainBolt', jumps: 2, damagePct: 0.5 } as const;
    const problem = (on: string): string =>
      `${at} do[0] chainBolt from 'eventTarget' needs a live enemy; on '${on}' events use from 'nearestToPoint'`;
    const events: TriggerSpec[] = [
      { on: 'periodic', every: 1, do: [bolt] },
      { on: 'waveStart', do: [{ ...bolt, from: 'eventTarget' }] },
      { on: 'heroHit', do: [bolt] },
      { on: 'kill', do: [bolt] },
      { on: 'diedWithAilment', do: [bolt] },
      { on: 'shatter', do: [bolt] },
      { on: 'contact', do: [bolt] },
    ];
    for (const trigger of events) {
      expect(triggerIssues(trigger), trigger.on).toEqual([problem(trigger.on)]);
    }
    expect(
      triggerIssues({
        on: 'periodic',
        every: 1,
        target: { pick: 'player' },
        do: [bolt, { ...bolt, from: 'eventTarget' }, { ...bolt, from: 'nearestToPoint' }],
      }),
    ).toEqual([
      `${at} do[0] chainBolt needs an enemy, which target.pick 'player' does not give`,
      `${at} do[1] chainBolt needs an enemy, which target.pick 'player' does not give`,
    ]);
  });

  it("accepts chainBolt from 'nearestOther' wherever 'nearestToPoint' is, bolts 1 to 3 from either, and arc from any start (E7)", () => {
    const bolt = { kind: 'chainBolt', jumps: 0, damagePct: 0.5 } as const;
    const other = { ...bolt, from: 'nearestOther' } as const;
    const three = { ...other, bolts: 3, arc: true } as const;
    expect(
      triggerIssues(
        {
          on: 'hit',
          do: [
            other,
            three,
            { ...other, bolts: 1, arc: false },
            { ...other, bolts: 2 },
            { ...bolt, from: 'nearestToPoint', bolts: 3, arc: true },
            { ...bolt, from: 'nearestToPoint', bolts: 2 },
            { ...bolt, bolts: 1, arc: true },
            { ...bolt, from: 'eventTarget', bolts: 1 },
          ],
        },
        { on: 'freeze', do: [three] },
        { on: 'kill', do: [other, { ...bolt, from: 'nearestToPoint', arc: true }] },
        { on: 'diedWithAilment', do: [three] },
        { on: 'shatter', do: [{ ...three, shockStacks: 2 }] },
        { on: 'contact', do: [other] },
        { on: 'heroHit', do: [other] },
        { on: 'periodic', every: 1, do: [three] },
        { on: 'waveStart', do: [other] },
        { on: 'explode', do: [three] },
        { on: 'chainJump', do: [other] },
        { on: 'droneImpact', do: [three] },
        { on: 'periodic', every: 1, target: { pick: 'highestHp' }, do: [three] },
        { on: 'periodic', every: 1, target: { pick: 'player' }, do: [three] },
      ),
    ).toEqual([]);
  });

  it("rejects chainBolt bolts outside [1, 3] or not whole, and bolts above 1 from 'eventTarget' (E7)", () => {
    const bolt = { kind: 'chainBolt', jumps: 0, damagePct: 0.5, from: 'nearestOther' } as const;
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { ...bolt, bolts: 0 },
          { ...bolt, bolts: 4 },
          { ...bolt, bolts: -1 },
          { ...bolt, bolts: 1.5 },
          { ...bolt, bolts: Number.NaN },
          { ...bolt, from: 'nearestToPoint', bolts: 5 },
        ],
      }),
    ).toEqual([
      `${at} do[0] bolts must be an integer in [1, 3] (got 0)`,
      `${at} do[1] bolts must be an integer in [1, 3] (got 4)`,
      `${at} do[2] bolts must be an integer in [1, 3] (got -1)`,
      `${at} do[3] bolts must be an integer in [1, 3] (got 1.5)`,
      `${at} do[4] bolts must be an integer in [1, 3] (got NaN)`,
      `${at} do[5] bolts must be an integer in [1, 3] (got 5)`,
    ]);
    const one = (bolts: number): string =>
      `${at} do[0] chainBolt from 'eventTarget' starts on one enemy; bolts ${bolts} needs from 'nearestToPoint' or 'nearestOther'`;
    const target = { kind: 'chainBolt', jumps: 2, damagePct: 0.5 } as const;
    expect(triggerIssues({ on: 'hit', do: [{ ...target, bolts: 2 }] })).toEqual([one(2)]);
    expect(
      triggerIssues({ on: 'hit', do: [{ ...target, from: 'eventTarget', bolts: 3, arc: true }] }),
    ).toEqual([one(3)]);
    // Out of range as well: both problems.
    expect(triggerIssues({ on: 'hit', do: [{ ...target, bolts: 4 }] })).toEqual([
      `${at} do[0] bolts must be an integer in [1, 3] (got 4)`,
      one(4),
    ]);
    // With a selector's enemy it still starts on one.
    expect(
      triggerIssues({
        on: 'periodic',
        every: 1,
        target: { pick: 'nearest' },
        do: [{ ...target, bolts: 2 }],
      }),
    ).toEqual([one(2)]);
  });

  it("rejects stacksAtLeast 'max' for poison, on a trigger and on a modifier", () => {
    const problem = "stacksAtLeast 'max' needs a stack cap, which poison has not; give a number";
    const max = { stacksAtLeast: { ailment: 'poison', stacks: 'max' } } as const;
    expect(triggerIssues({ on: 'hit', when: [max], do: [explode] })).toEqual([
      `${at} when[0] ${problem}`,
    ]);
    let index = -1;
    expect(
      issuesAfter((d) => {
        const node = talent(d, 'vitality');
        index = node.modifiers.length;
        node.modifiers.push({ stat: 'damage', kind: 'more', value: 0.1, when: [max] });
        node.descKey = 'talent.vitality.desc';
      }),
    ).toEqual([`talent 'vitality': modifiers[${index}] when[0] ${problem}`]);
  });

  it('rejects groundZone parameters out of range, and a zone that does nothing', () => {
    expect(
      triggerIssues({
        on: 'hit',
        do: [
          { kind: 'groundZone', radius: 0, durationSec: 0.2, damagePctPerSec: -1 },
          { kind: 'groundZone', radius: 401, durationSec: 1, damagePctPerSec: 0 },
          {
            kind: 'groundZone',
            radius: 60,
            durationSec: 1,
            damagePctPerSec: 0.1,
            ailmentStacks: 1.5,
            ailmentDamagePct: 0,
          },
          {
            kind: 'groundZone',
            radius: 60,
            durationSec: 1,
            damagePctPerSec: 0,
            addFrostPerSec: 0,
            slow: 0.95,
          },
          { kind: 'groundZone', radius: 60, durationSec: 1, damagePctPerSec: 0, slow: 0 },
          {
            kind: 'groundZone',
            radius: 1,
            durationSec: 0.25,
            damagePctPerSec: 0.1,
            tags: ['burn'],
          },
        ],
      }),
    ).toEqual([
      `${at} do[0] radius must be in [1, 400] (got 0)`,
      `${at} do[0] durationSec must be >= 0.25, one pulse (got 0.2)`,
      `${at} do[0] damagePctPerSec must be >= 0 (got -1)`,
      `${at} do[1] radius must be in [1, 400] (got 401)`,
      `${at} do[1] groundZone does nothing: give it damagePctPerSec > 0, ailment, addFrostPerSec or slow`,
      `${at} do[2] ailmentStacks must be a positive integer (got 1.5)`,
      `${at} do[2] ailmentDamagePct must be > 0 (got 0)`,
      `${at} do[2] ailmentStacks and ailmentDamagePct need ailment`,
      `${at} do[3] addFrostPerSec must be > 0 (got 0)`,
      `${at} do[3] slow must be in (0, 0.9] (got 0.95)`,
      `${at} do[4] slow must be in (0, 0.9] (got 0)`,
      `${at} do[5] tag 'burn' is not an owner or geometry tag`,
    ]);
  });

  it('accepts a zone that does nothing else on a node whose inZone condition reads it (docs/v3 C6 F24)', () => {
    const zone = { kind: 'groundZone', radius: 80, durationSec: 2, damagePctPerSec: 0 } as const;
    const nothing = `${at} do[0] groundZone does nothing: give it damagePctPerSec > 0, ailment, addFrostPerSec or slow`;
    const inZone: Modifier = {
      stat: 'damage',
      kind: 'increased',
      value: 0.2,
      when: [{ inZone: 'center' }],
    };
    /** The zone on 'vitality' and `mod` on talent `id`, each then with its descKey. */
    const zoneWith = (id: string, mod: Modifier): string[] =>
      issuesAfter((d) => {
        const node = talent(d, 'vitality');
        node.triggers.push({ on: 'hit', do: [zone] });
        node.descKey = 'talent.vitality.desc';
        talent(d, id).modifiers.push(mod as Mutable<Modifier>);
        talent(d, id).descKey = `talent.${id}.desc`;
      });
    expect(triggerIssues({ on: 'hit', do: [zone] })).toEqual([nothing]);
    // An inZone condition of the node: a modifier's, the zone's trigger's or another trigger's.
    expect(zoneWith('vitality', inZone)).toEqual([]);
    expect(triggerIssues({ on: 'hit', when: [{ inZone: 'center' }], do: [zone] })).toEqual([]);
    expect(
      triggerIssues(
        { on: 'hit', do: [zone] },
        { on: 'crit', when: [{ inZone: 'outer.fire' }], do: [explode] },
      ),
    ).toEqual([]);
    // Another condition does not read zones, and the rule is per node.
    expect(zoneWith('vitality', { ...inZone, when: [{ targetHas: 'burn' }] })).toEqual([nothing]);
    expect(zoneWith('vitality2', inZone)).toEqual([nothing]);
  });

  it('still checks the ranges and terms of a zone an inZone condition on its node reads (docs/v3 C6 F24)', () => {
    expect(
      triggerIssues({
        on: 'hit',
        when: [{ inZone: 'center' }],
        do: [
          { kind: 'groundZone', radius: 0, durationSec: 0.2, damagePctPerSec: -1 },
          { kind: 'groundZone', radius: 60, durationSec: 1, damagePctPerSec: 0, slow: 0.95 },
        ],
      }),
    ).toEqual([
      `${at} do[0] radius must be in [1, 400] (got 0)`,
      `${at} do[0] durationSec must be >= 0.25, one pulse (got 0.2)`,
      `${at} do[0] damagePctPerSec must be >= 0 (got -1)`,
      `${at} do[1] slow must be in (0, 0.9] (got 0.95)`,
    ]);
  });

  it('requires damagePctPerSec on a groundZone, through the schema and without it (L1)', () => {
    const l1 = 'damagePctPerSec is required; use 0 for a zone that only applies its status terms';
    const zone = { kind: 'groundZone', radius: 60, durationSec: 1, ailment: 'poison' };
    expect(
      triggerIssues({ on: 'hit', do: [zone as unknown as TriggerSpec['do'][number]] }),
    ).toEqual([`${at} do[0] ${l1}`]);
    const data = content();
    talent(data, 'vitality').triggers.push({
      on: 'hit',
      do: [zone],
    } as unknown as Mutable<TriggerSpec>);
    talent(data, 'vitality').descKey = 'talent.vitality.desc';
    expect(() => parseGameData(data)).toThrow(l1);
  });

  it('accepts a keystone whose behaviour is a trigger, and needs a descKey for one', () => {
    expect(
      issuesAfter((d) => {
        const node = talent(d, 'glassCannon');
        node.rules = [];
        node.triggers = [{ on: 'kill', do: [explode] }];
      }),
    ).toEqual([]);
    expect(
      issuesAfter((d) => talent(d, 'vitality').triggers.push({ on: 'kill', do: [explode] })),
    ).toEqual([
      "talent 'vitality': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
    ]);
  });

  it('takes killShards in (0, 1] and rejects 0, a negative, above 1, NaN and Infinity (C6b.3)', () => {
    const coin = { kind: 'coinHit', multiplier: 10, ignoreShield: true } as const;
    expect(
      triggerIssues(
        { on: 'hit', do: [coin], killShards: 0.01 },
        { on: 'kill', do: [explode], killShards: 1 },
        { on: 'periodic', every: 2, do: [heal], killShards: 1e-9 },
      ),
    ).toEqual([]);
    const bad = [0, -0.01, 1.01, Number.NaN, Infinity, -Infinity];
    expect(bad.map((killShards) => triggerIssues({ on: 'hit', do: [coin], killShards }))).toEqual([
      [`${at} killShards must be in (0, 1] (got 0)`],
      [`${at} killShards must be in (0, 1] (got -0.01)`],
      [`${at} killShards must be in (0, 1] (got 1.01)`],
      [`${at} killShards must be in (0, 1] (got NaN)`],
      [`${at} killShards must be in (0, 1] (got Infinity)`],
      [`${at} killShards must be in (0, 1] (got -Infinity)`],
    ]);
  });

  it('accepts thaw on the events whose enemy lives when it runs, and with a selector on the others (E6)', () => {
    const thaw = { kind: 'thaw' } as const;
    expect(
      triggerIssues(
        { on: 'hit', do: [thaw] },
        // 熱震's: on igniting a frozen enemy.
        { on: 'ailmentApplied', when: [{ ailment: 'burn' }, { targetHas: 'frozen' }], do: [thaw] },
        { on: 'freeze', do: [thaw] },
        { on: 'nthAttack', every: 3, do: [thaw] },
        { on: 'kill', target: { pick: 'nearest' }, do: [thaw] },
        { on: 'shatter', target: { pick: 'nearest' }, do: [thaw] },
        { on: 'periodic', every: 1, target: { pick: 'highestHp' }, do: [thaw] },
      ),
    ).toEqual([]);
  });

  it("rejects thaw on events without a live enemy, and with a 'player' pick (E6)", () => {
    const thaw = { kind: 'thaw' } as const;
    const problem = (on: string): string =>
      `${at} do[0] thaw needs a live enemy, which '${on}' events do not give; add target {pick}`;
    const events: TriggerSpec[] = [
      { on: 'periodic', every: 1, do: [thaw] },
      { on: 'waveStart', do: [thaw] },
      { on: 'heroHit', do: [thaw] },
      { on: 'kill', do: [thaw] },
      { on: 'diedWithAilment', do: [thaw] },
      { on: 'shatter', do: [thaw] },
      { on: 'contact', do: [thaw] },
    ];
    for (const trigger of events) {
      expect(triggerIssues(trigger), trigger.on).toEqual([problem(trigger.on)]);
    }
    expect(
      triggerIssues({ on: 'periodic', every: 1, target: { pick: 'player' }, do: [thaw] }),
    ).toEqual([`${at} do[0] thaw needs an enemy, which target.pick 'player' does not give`]);
  });

  it('accepts pull to the aura’s edge or a distance >= 0 on events with a live enemy, and with a selector on the others (E15)', () => {
    const edge = { kind: 'pull', to: 'auraEdge' } as const;
    expect(
      triggerIssues(
        { on: 'hit', do: [edge] },
        { on: 'freeze', do: [{ kind: 'pull', to: 0 }] },
        { on: 'nthAttack', every: 3, do: [{ kind: 'pull', to: 160 }] },
        { on: 'ailmentApplied', when: [{ ailment: 'shock' }], do: [{ kind: 'pull', to: 0.5 }] },
        // ◆引力 (gd:455): every 4 s, the farthest enemy but a boss.
        {
          on: 'periodic',
          every: 4,
          target: { pick: 'outermost', excludeBoss: true },
          do: [edge],
        },
        { on: 'kill', target: { pick: 'nearest' }, do: [edge] },
        { on: 'shatter', target: { pick: 'highestHp' }, do: [edge] },
      ),
    ).toEqual([]);
  });

  it("rejects a pull distance below 0, NaN, Infinity or not a number, on events without a live enemy, and with a 'player' pick (E15)", () => {
    // Planted bugs: a negative distance accepted; pull accepted on a context without a target.
    const bad: unknown[] = [-1, -0.001, -Infinity, Number.NaN, Infinity, 'edge', null, '160'];
    expect(
      bad.map((to) => triggerIssues({ on: 'hit', do: [{ kind: 'pull', to } as EffectSpec] })),
    ).toEqual([
      [`${at} do[0] to must be 'auraEdge' or a finite number >= 0 (got -1)`],
      [`${at} do[0] to must be 'auraEdge' or a finite number >= 0 (got -0.001)`],
      [`${at} do[0] to must be 'auraEdge' or a finite number >= 0 (got -Infinity)`],
      [`${at} do[0] to must be 'auraEdge' or a finite number >= 0 (got NaN)`],
      [`${at} do[0] to must be 'auraEdge' or a finite number >= 0 (got Infinity)`],
      [`${at} do[0] to must be 'auraEdge' or a finite number >= 0 (got edge)`],
      [`${at} do[0] to must be 'auraEdge' or a finite number >= 0 (got null)`],
      [`${at} do[0] to must be 'auraEdge' or a finite number >= 0 (got 160)`],
    ]);
    const pull = { kind: 'pull', to: 'auraEdge' } as const;
    const problem = (on: string): string =>
      `${at} do[0] pull needs a live enemy, which '${on}' events do not give; add target {pick}`;
    const events: TriggerSpec[] = [
      { on: 'periodic', every: 4, do: [pull] },
      { on: 'waveStart', do: [pull] },
      { on: 'heroHit', do: [pull] },
      { on: 'kill', do: [pull] },
      { on: 'diedWithAilment', do: [pull] },
      { on: 'shatter', do: [pull] },
      { on: 'contact', do: [pull] },
      { on: 'droneExpire', do: [pull] },
    ];
    for (const trigger of events) {
      expect(triggerIssues(trigger), trigger.on).toEqual([problem(trigger.on)]);
    }
    expect(
      triggerIssues({ on: 'periodic', every: 4, target: { pick: 'player' }, do: [pull] }),
    ).toEqual([`${at} do[0] pull needs an enemy, which target.pick 'player' does not give`]);
  });

  it('accepts spendShards with a fraction in (0, 1] on every trigger event, with or without a selector (E17)', () => {
    // Plants spendShards refused on a context it takes: it needs no enemy, as comboStack.
    const named: Partial<Record<TriggerSpec['on'], Condition[]>> = {
      ailmentApplied: [{ ailment: 'burn' }],
      ailmentTick: [{ ailment: 'burn' }],
    };
    for (const fraction of [0.001, 0.002, 1e-9, 1]) {
      const spend = { kind: 'spendShards', fraction } as const;
      const triggers = TRIGGER_EVENTS.flatMap((on): TriggerSpec[] => {
        const base = {
          on,
          ...(on === 'periodic' ? { every: 1 } : {}),
          ...(named[on] === undefined ? {} : { when: named[on] }),
        };
        // A waveStart or waveCleared trigger takes no selector at all.
        if (on === 'waveStart' || on === 'waveCleared') return [{ ...base, do: [spend] }];
        return [
          { ...base, do: [spend] },
          { ...base, target: { pick: 'player' }, do: [spend] },
          { ...base, target: { pick: 'nearest' }, do: [spend] },
        ];
      });
      expect(triggerIssues(...triggers), `${fraction}`).toEqual([]);
    }
    // ◆撒幣 (gd:500) and ◆買斷 (gd:502) as B4 writes them: nthAttack, hit and periodic.
    expect(
      triggerIssues(
        {
          on: 'nthAttack',
          every: 10,
          do: [
            { kind: 'spendShards', fraction: 0.001 },
            { kind: 'coinHit', multiplier: 10, ignoreShield: true, ignoreArmour: true },
          ],
        },
        {
          on: 'hit',
          when: [{ targetHpBelow: 0.15 }, { targetKind: 'normal' }],
          do: [{ kind: 'spendShards', fraction: 0.002 }, { kind: 'execute' }],
        },
        { on: 'periodic', every: 5, do: [{ kind: 'spendShards', fraction: 0.5 }] },
      ),
    ).toEqual([]);
  });

  it('refuses a spendShards fraction of 0, −0.1, 1.5, NaN or Infinity, and one with an extra key at load (E17)', () => {
    // Plants a fraction of 0 or above 1 accepted (a spend would take the shards below 0).
    const bad = [0, -0.1, 1.5, Number.NaN, Infinity, -0];
    expect(
      bad.map((fraction) => triggerIssues({ on: 'hit', do: [{ kind: 'spendShards', fraction }] })),
    ).toEqual(
      ['0', '-0.1', '1.5', 'NaN', 'Infinity', '0'].map((got) => [
        `${at} do[0] fraction must be finite and in (0, 1] (got ${got})`,
      ]),
    );
    // The schema refuses an extra key, as every strict effect.
    const data = content();
    const node = talent(data, 'vitality');
    node.descKey = 'talent.vitality.desc';
    node.triggers.push({
      on: 'hit',
      do: [{ kind: 'spendShards', fraction: 0.001, wallet: true } as unknown as EffectSpec],
    } as Mutable<TriggerSpec>);
    expect(() => parseGameData(data)).toThrow(/wallet/);
  });

  it('accepts a liveTarget spend where a coinHit goes, and refuses it on waveStart and on an enemyless event without a selector (G5)', () => {
    // Plants liveTarget accepted on waveStart, or on an enemyless event without a selector.
    const plain = { kind: 'spendShards', fraction: 0.002 } as const;
    const live = { ...plain, liveTarget: true } as const;
    const coin = { kind: 'coinHit', multiplier: 10 } as const;
    // ◆撒幣 (gd:500) and ◆買斷 (gd:502) as B4 writes them, and a periodic one with a selector.
    expect(
      triggerIssues(
        {
          on: 'nthAttack',
          every: 10,
          do: [
            { kind: 'spendShards', fraction: 0.001, liveTarget: true },
            { kind: 'coinHit', multiplier: 10, ignoreShield: true, ignoreArmour: true },
          ],
        },
        {
          on: 'hit',
          when: [{ targetHpBelow: 0.15 }, { targetKind: 'normal' }],
          do: [live, { kind: 'execute' }],
        },
        { on: 'periodic', every: 5, target: { pick: 'nearest' }, do: [live, coin] },
      ),
    ).toEqual([]);
    expect(triggerIssues({ on: 'waveStart', do: [live] })).toEqual([
      `${at} do[0] spendShards liveTarget needs a target on 'waveStart' events; add target {pick}`,
    ]);
    expect(triggerIssues({ on: 'periodic', every: 5, do: [live] })).toEqual([
      `${at} do[0] spendShards liveTarget needs a target on 'periodic' events; add target {pick}`,
    ]);
    // Exactly a coinHit's contexts: on every event, bare and with each selector it takes, the
    // flagged spend draws the coin's issue, in its own words, and the flagless one none.
    const named: Partial<Record<TriggerSpec['on'], Condition[]>> = {
      ailmentApplied: [{ ailment: 'burn' }],
      ailmentTick: [{ ailment: 'burn' }],
    };
    const word = (issue: string): string =>
      issue.replace('coinHit needs a target', 'spendShards liveTarget needs a target');
    let refused = 0;
    for (const on of TRIGGER_EVENTS) {
      const base = {
        on,
        ...(on === 'periodic' ? { every: 1 } : {}),
        ...(named[on] === undefined ? {} : { when: named[on] }),
      };
      const picks: (TriggerSpec['target'] | undefined)[] =
        on === 'waveStart' || on === 'waveCleared'
          ? [undefined]
          : [undefined, { pick: 'player' }, { pick: 'nearest' }];
      for (const target of picks) {
        const trigger = (effect: EffectSpec): TriggerSpec =>
          ({ ...base, ...(target === undefined ? {} : { target }), do: [effect] }) as TriggerSpec;
        const coinIssues = triggerIssues(trigger(coin)).map(word);
        expect(triggerIssues(trigger(live)), `${on} ${target?.pick}`).toEqual(coinIssues);
        expect(triggerIssues(trigger(plain))).toEqual([]);
        refused += coinIssues.length;
      }
    }
    // waveStart, periodic, heroHit, droneExpire and waveCleared, bare.
    expect(refused).toBe(5);
    // True or left out, as seat: false is refused in validation and at load.
    expect(
      triggerIssues({ on: 'hit', do: [{ ...live, liveTarget: false } as unknown as EffectSpec] }),
    ).toEqual([`${at} do[0] liveTarget must be true or left out (got false)`]);
    const data = content();
    const node = talent(data, 'vitality');
    node.descKey = 'talent.vitality.desc';
    node.triggers.push({
      on: 'hit',
      do: [{ ...live, liveTarget: false } as unknown as EffectSpec],
    } as Mutable<TriggerSpec>);
    expect(() => parseGameData(data)).toThrow(/liveTarget/);
  });

  it('accepts interest alone on waveCleared, once or twice, with the conditions waveStart takes, and no selector (E17, lead rulings G1 and G2)', () => {
    // Plants interest refused where it goes, or a waveCleared trigger taking a selector, whose
    // pick would query the grid after the death step's compact.
    const interest = { kind: 'interest' } as const;
    expect(
      triggerIssues(
        { on: 'waveCleared', do: [interest] },
        {
          on: 'waveCleared',
          do: [interest, { kind: 'interest', rateStep: 0, rateMax: 1 }],
        },
        { on: 'waveCleared', do: [{ kind: 'interest', rateStep: 0.01, rateMax: 1e-9 }] },
        {
          on: 'waveCleared',
          when: [{ chance: 0.5 }, { cooldownSec: 3 }, { comboAtLeast: 5 }],
          do: [interest],
        },
        // Another effect on waveCleared, in a trigger of its own, as on waveStart.
        { on: 'waveCleared', do: [heal] },
      ),
    ).toEqual([]);
    expect(
      triggerIssues(
        { on: 'waveCleared', target: { pick: 'nearest' }, do: [interest] },
        { on: 'waveCleared', when: [{ targetKind: 'boss' }], do: [interest] },
      ),
    ).toEqual([
      `${at} target is not allowed on 'waveCleared' events; use a periodic trigger with a selector`,
      "talent 'vitality': triggers[1] when[0] targetKind does not apply to 'waveCleared' events",
    ]);
  });

  it('refuses interest on every other event and beside any other effect (E17, lead ruling G2)', () => {
    // Plants interest accepted on a non-waveCleared event, or beside another effect.
    const interest = { kind: 'interest' } as const;
    const named: Partial<Record<TriggerSpec['on'], Condition[]>> = {
      ailmentApplied: [{ ailment: 'burn' }],
      ailmentTick: [{ ailment: 'burn' }],
    };
    const others = TRIGGER_EVENTS.filter((on) => on !== 'waveCleared');
    expect(others).toHaveLength(TRIGGER_EVENTS.length - 1);
    for (const on of others) {
      const trigger = {
        on,
        ...(on === 'periodic' || on === 'nthAttack' ? { every: 4 } : {}),
        ...(named[on] === undefined ? {} : { when: named[on] }),
        do: [interest],
      } as TriggerSpec;
      expect(triggerIssues(trigger), on).toEqual([
        `${at} do[0] interest runs only on 'waveCleared' events (got '${on}')`,
      ]);
    }
    for (const other of [heal, { kind: 'spendShards', fraction: 0.01 } as const]) {
      expect(triggerIssues({ on: 'waveCleared', do: [interest, other] })).toEqual([
        `${at} mixes interest and other effects; an interest trigger holds interest alone`,
      ]);
      expect(triggerIssues({ on: 'waveCleared', do: [other, interest, interest] })).toEqual([
        `${at} mixes interest and other effects; an interest trigger holds interest alone`,
      ]);
    }
  });

  it('refuses a rateStep of −0.1 or NaN, a rateMax of 0, 1.5 or NaN, and an extra key at load (E17, lead ruling G2)', () => {
    // Plants a negative step (a rate that falls below interestRate), a cap of 0 or above 1, or a
    // NaN, accepted.
    const steps = [-0.1, Number.NaN, -Infinity, Infinity];
    expect(
      steps.map((rateStep) =>
        triggerIssues({ on: 'waveCleared', do: [{ kind: 'interest', rateStep }] }),
      ),
    ).toEqual(
      ['-0.1', 'NaN', '-Infinity', 'Infinity'].map((got) => [
        `${at} do[0] rateStep must be finite and >= 0 (got ${got})`,
      ]),
    );
    const maxes = [0, 1.5, Number.NaN, -0.1, Infinity];
    expect(
      maxes.map((rateMax) =>
        triggerIssues({ on: 'waveCleared', do: [{ kind: 'interest', rateMax }] }),
      ),
    ).toEqual(
      ['0', '1.5', 'NaN', '-0.1', 'Infinity'].map((got) => [
        `${at} do[0] rateMax must be finite and in (0, 1] (got ${got})`,
      ]),
    );
    // The schema refuses a NaN and an extra key, as every strict effect.
    for (const effect of [
      { kind: 'interest', rateStep: Number.NaN },
      { kind: 'interest', rateMax: Number.NaN },
      { kind: 'interest', pool: true },
    ]) {
      const data = content();
      const node = talent(data, 'vitality');
      node.descKey = 'talent.vitality.desc';
      node.triggers.push({
        on: 'waveCleared',
        do: [effect as unknown as EffectSpec],
      } as Mutable<TriggerSpec>);
      expect(() => parseGameData(data), JSON.stringify(effect)).toThrow(
        'pool' in effect ? /pool/ : /rate/,
      );
    }
  });
});

describe('conversion validation', () => {
  /** Issues of the real content with `conversions` on 'vitality', which then has its descKey. */
  const conversionIssues = (...conversions: ConversionSpec[]): string[] =>
    issuesAfter((d) => {
      const node = talent(d, 'vitality');
      node.conversions.push(...(conversions as Mutable<ConversionSpec>[]));
      node.descKey = 'talent.vitality.desc';
    });
  const at = "talent 'vitality': conversions";

  it('accepts conversions to every target adding up to at most 1', () => {
    expect(
      conversionIssues(
        { to: 'poison', fraction: 0.3 },
        { tags: ['minion'], to: 'bleed', fraction: 0.2 },
        { tags: ['chain', 'crit'], to: 'cold', fraction: 0.25 },
        { to: 'lightning', fraction: 0.15 },
        { tags: ['hit'], to: 'burn', fraction: 0.1 },
      ),
    ).toEqual([]);
  });

  it("rejects a node's conversions adding up to more than 1", () => {
    expect(
      conversionIssues({ to: 'poison', fraction: 0.6 }, { to: 'bleed', fraction: 0.5 }),
    ).toEqual(["talent 'vitality': conversions add up to 1.1, more than 1"]);
  });

  it('accepts shares that add up to 1 in decimal but not in binary floating point', () => {
    expect(
      conversionIssues(
        { to: 'poison', fraction: 0.34 },
        { to: 'bleed', fraction: 0.56 },
        { to: 'cold', fraction: 0.1 },
      ),
    ).toEqual([]);
  });

  it('rejects a share of 0 or less and tags no hit carries', () => {
    expect(
      conversionIssues(
        { to: 'poison', fraction: 0 },
        { tags: [], to: 'poison', fraction: 0.1 },
        { tags: ['burn', 'projectile', 'projectile'], to: 'cold', fraction: 0.1 },
        { tags: ['poison'], to: 'bleed', fraction: -0.2 },
      ),
    ).toEqual([
      `${at}[0] fraction must be > 0 (got 0)`,
      `${at}[1] tags must be unique and not empty; omit the field instead`,
      `${at}[2] tags must be unique and not empty; omit the field instead`,
      `${at}[2] tag 'burn' is a damage-over-time kind, and only hits convert`,
      `${at}[3] fraction must be > 0 (got -0.2)`,
      `${at}[3] tag 'poison' is a damage-over-time kind, and only hits convert`,
    ]);
  });

  it('accepts a keystone whose behaviour is a conversion, and needs a descKey for one', () => {
    expect(
      issuesAfter((d) => {
        const node = talent(d, 'glassCannon');
        node.rules = [];
        node.conversions = [{ to: 'poison', fraction: 0.5 }];
      }),
    ).toEqual([]);
    expect(
      issuesAfter((d) => talent(d, 'vitality').conversions.push({ to: 'poison', fraction: 0.5 })),
    ).toEqual([
      "talent 'vitality': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
    ]);
  });
});

describe('emitter grant validation', () => {
  /**
   * The real content plus two leaf nodes off the start node, `first` and `second`, each with a
   * descKey and these grants.
   */
  type Leaf = { id: string; emitters: EmitterGrant[] };
  const withGrants = (first: Leaf, second: Leaf | null = null): Mutable<GameData> => {
    const d = content();
    const start = d.talents.find((node) => node.kind === 'start') as Mutable<TalentNode>;
    for (const leaf of second === null ? [first] : [first, second]) {
      start.links.push(leaf.id);
      d.talents.push({
        ...smallNode(leaf.id, [start.id]),
        emitters: leaf.emitters as Mutable<EmitterGrant>[],
        descKey: `talent.${leaf.id}.desc`,
      });
    }
    return d;
  };
  const grantIssues = (first: Leaf, second: Leaf | null = null): string[] =>
    validateGameData(withGrants(first, second));

  it('accepts thorns grants, with or without a damage share', () => {
    expect(grantIssues({ id: 'outer.thorns.spikes', emitters: [{ kind: 'thorns' }] })).toEqual([]);
    expect(
      grantIssues({ id: 'outer.thorns.spikes', emitters: [{ kind: 'thorns', damagePct: 0.5 }] }),
    ).toEqual([]);
  });

  it('rejects a damage share that is not above 0', () => {
    expect(
      grantIssues({
        id: 'outer.thorns.spikes',
        emitters: [
          { kind: 'thorns', damagePct: 0 },
          { kind: 'thorns', damagePct: -1 },
        ],
      }),
    ).toEqual([
      "talent 'outer.thorns.spikes': emitters[0] damagePct must be > 0 (got 0)",
      "talent 'outer.thorns.spikes': emitters[1] damagePct must be > 0 (got -1)",
      "talents: emitter thorns '' is granted twice by source 'outer.thorns' with different " +
        'fields; keep it on one node',
    ]);
  });

  it('rejects grants of one kind, source and key that differ, on one node or on two', () => {
    const conflict =
      "talents: emitter thorns '' is granted twice by source 'outer.thorns' with different " +
      'fields; keep it on one node';
    expect(
      grantIssues(
        { id: 'outer.thorns.spikes', emitters: [{ kind: 'thorns' }] },
        { id: 'outer.thorns.barbs', emitters: [{ kind: 'thorns', damagePct: 3 }] },
      ),
    ).toEqual([conflict]);
    expect(
      grantIssues({
        id: 'outer.thorns.spikes',
        emitters: [
          { kind: 'thorns', damagePct: 2 },
          { kind: 'thorns', damagePct: 4 },
        ],
      }),
    ).toEqual([conflict]);
    // A load error.
    const conflicting = withGrants(
      { id: 'outer.thorns.spikes', emitters: [{ kind: 'thorns' }] },
      { id: 'outer.thorns.barbs', emitters: [{ kind: 'thorns', damagePct: 3 }] },
    );
    expect(() => parseGameData(conflicting)).toThrow(conflict);
    // Equal grants are one emitter, and other sources have their own.
    expect(
      grantIssues(
        { id: 'outer.thorns.spikes', emitters: [{ kind: 'thorns', damagePct: 2 }] },
        { id: 'outer.thorns.barbs', emitters: [{ kind: 'thorns', damagePct: 2 }] },
      ),
    ).toEqual([]);
    expect(
      grantIssues(
        { id: 'outer.thorns.spikes', emitters: [{ kind: 'thorns', damagePct: 2 }] },
        { id: 'hub.barbs', emitters: [{ kind: 'thorns', damagePct: 4 }] },
      ),
    ).toEqual([]);
  });

  it('accepts segment grants between shocked enemies, with or without their fields', () => {
    const full: EmitterGrant = {
      kind: 'segment',
      endpoints: 'shocked',
      links: 1,
      range: 150,
      damagePct: 0.3,
      shockStacks: 2,
      periodSec: 0.5,
    };
    for (const grant of [{ kind: 'segment', endpoints: 'shocked' } as const, full]) {
      expect(grantIssues({ id: 'outer.lightning.web', emitters: [grant] })).toEqual([]);
    }
  });

  it('rejects segment links but 1 or 2, a range not above 0, and endpoints but shocked, drones or summons', () => {
    const segment = (fields: object): EmitterGrant =>
      ({ kind: 'segment', endpoints: 'shocked', ...fields }) as EmitterGrant;
    expect(
      grantIssues({
        id: 'outer.lightning.web',
        emitters: [
          segment({ links: 3 }),
          segment({ links: 0, range: 0 }),
          segment({ links: 1.5, range: -10 }),
          segment({ endpoints: 'drones', links: 3 }),
          segment({ endpoints: 'summons', range: 0 }),
          segment({ endpoints: 'enemies' }),
        ],
      }).filter((issue) => !issue.startsWith('talents: emitter segment')),
    ).toEqual([
      "talent 'outer.lightning.web': emitters[0] links must be 1 or 2 (got 3)",
      "talent 'outer.lightning.web': emitters[1] links must be 1 or 2 (got 0)",
      "talent 'outer.lightning.web': emitters[1] range must be > 0 (got 0)",
      "talent 'outer.lightning.web': emitters[2] links must be 1 or 2 (got 1.5)",
      "talent 'outer.lightning.web': emitters[2] range must be > 0 (got -10)",
      "talent 'outer.lightning.web': emitters[3] links must be 1 or 2 (got 3)",
      "talent 'outer.lightning.web': emitters[4] range must be > 0 (got 0)",
      "talent 'outer.lightning.web': emitters[5] endpoints must be 'shocked', 'drones' or 'summons' (got enemies)",
    ]);
  });

  it('keeps one segment emitter per source and endpoints, and rejects two that differ', () => {
    const web = (range: number): Leaf => ({
      id: `outer.lightning.web${range}`,
      emitters: [{ kind: 'segment', endpoints: 'shocked', range }],
    });
    expect(grantIssues(web(150), web(250))).toEqual([
      "talents: emitter segment 'shocked' is granted twice by source 'outer.lightning' with " +
        'different fields; keep it on one node',
    ]);
    expect(grantIssues(web(150), { ...web(250), id: 'hub.web' })).toEqual([]);
  });

  it('accepts segment grants between drones or summons, with a pairing period of 0 or more (C5.8)', () => {
    const grants: EmitterGrant[] = [
      { kind: 'segment', endpoints: 'drones' },
      { kind: 'segment', endpoints: 'summons', links: 1, range: 150, pairPeriodSec: 0 },
      { kind: 'segment', endpoints: 'drones', links: 1, pairPeriodSec: 0.5 },
      { kind: 'segment', endpoints: 'summons', pairPeriodSec: 1e6 },
      { kind: 'segment', endpoints: 'shocked', pairPeriodSec: 0 },
    ];
    for (const grant of grants) {
      expect(grantIssues({ id: 'outer.summon.fence', emitters: [grant] }), grant.kind).toEqual([]);
    }
  });

  it('rejects a pairing period below 0 or not finite, and one above 0 between shocked enemies (C5.8)', () => {
    const segment = (endpoints: string, pairPeriodSec: number): EmitterGrant =>
      ({ kind: 'segment', endpoints, pairPeriodSec }) as EmitterGrant;
    expect(
      grantIssues({
        id: 'outer.lightning.web',
        emitters: [
          segment('drones', -1),
          segment('summons', NaN),
          segment('shocked', Infinity),
          segment('shocked', 0.5),
          segment('shocked', 1e-9),
          segment('drones', -Infinity),
        ],
      }).filter((issue) => !issue.startsWith('talents: emitter segment')),
    ).toEqual([
      "talent 'outer.lightning.web': emitters[0] pairPeriodSec must be finite and >= 0 (got -1)",
      "talent 'outer.lightning.web': emitters[1] pairPeriodSec must be finite and >= 0 (got NaN)",
      "talent 'outer.lightning.web': emitters[2] pairPeriodSec must be finite and >= 0 (got Infinity)",
      "talent 'outer.lightning.web': emitters[3] pairPeriodSec needs drone or summon endpoints (got shocked)",
      "talent 'outer.lightning.web': emitters[4] pairPeriodSec needs drone or summon endpoints (got shocked)",
      "talent 'outer.lightning.web': emitters[5] pairPeriodSec must be finite and >= 0 (got -Infinity)",
    ]);
  });

  it('keeps one segment emitter per source and kind of endpoints, so a source can have all three (C5.8)', () => {
    const node = (id: string, ...emitters: EmitterGrant[]): Leaf => ({ id, emitters });
    // A shocked, a drones and a summons segment of one source are three emitters.
    expect(
      grantIssues(
        node('outer.summon.web', { kind: 'segment', endpoints: 'shocked' }),
        node(
          'outer.summon.fence',
          { kind: 'segment', endpoints: 'drones', pairPeriodSec: 0.5 },
          { kind: 'segment', endpoints: 'summons' },
        ),
      ),
    ).toEqual([]);
    // Two summons segments of one source that differ, even in their pairing period alone.
    const conflict =
      "talents: emitter segment 'summons' is granted twice by source 'outer.summon' with " +
      'different fields; keep it on one node';
    expect(
      grantIssues(
        node('outer.summon.web', { kind: 'segment', endpoints: 'summons' }),
        node('outer.summon.fence', { kind: 'segment', endpoints: 'summons', pairPeriodSec: 0.5 }),
      ),
    ).toEqual([conflict]);
    expect(
      grantIssues(
        node('outer.summon.web', { kind: 'segment', endpoints: 'summons', pairPeriodSec: 0.5 }),
        node('hub.fence', { kind: 'segment', endpoints: 'summons', pairPeriodSec: 1 }),
      ),
    ).toEqual([]);
  });

  const strike = (fields: object): EmitterGrant =>
    ({
      kind: 'strike',
      name: 'bolt',
      periodSec: 1,
      target: { pick: 'nearest' },
      damagePct: 2,
      ...fields,
    }) as EmitterGrant;

  it('accepts strike grants, with or without their optional fields', () => {
    const full = strike({
      target: { pick: 'highestHp', range: 400, excludeBoss: true },
      radius: 60,
      element: 'lightning',
      chainJumps: 3,
      shockStacks: 2,
    });
    for (const grant of [strike({}), full]) {
      expect(grantIssues({ id: 'outer.lightning.bolt', emitters: [grant] })).toEqual([]);
    }
    // The bounds: one tick, no jump, eight jumps.
    for (const fields of [{ periodSec: 1 / 60 }, { chainJumps: 0 }, { chainJumps: 8 }]) {
      expect(grantIssues({ id: 'outer.lightning.bolt', emitters: [strike(fields)] })).toEqual([]);
    }
  });

  it("rejects a strike period under a tick, jumps outside 0..8 and the 'player' pick", () => {
    expect(
      grantIssues({
        id: 'outer.lightning.bolt',
        emitters: [
          strike({ name: 'a', periodSec: 0.01 }),
          strike({ name: 'b', periodSec: 0 }),
          strike({ name: 'c', chainJumps: 9 }),
          strike({ name: 'd', chainJumps: -1 }),
          strike({ name: 'e', chainJumps: 1.5 }),
          strike({ name: 'f', target: { pick: 'player' } }),
          strike({ name: 'g', periodSec: NaN, chainJumps: 12, target: { pick: 'player' } }),
        ],
      }),
    ).toEqual([
      "talent 'outer.lightning.bolt': emitters[0] periodSec must be >= 1/60 (got 0.01)",
      "talent 'outer.lightning.bolt': emitters[1] periodSec must be >= 1/60 (got 0)",
      "talent 'outer.lightning.bolt': emitters[2] chainJumps must be an integer in [0, 8] (got 9)",
      "talent 'outer.lightning.bolt': emitters[3] chainJumps must be an integer in [0, 8] (got -1)",
      "talent 'outer.lightning.bolt': emitters[4] chainJumps must be an integer in [0, 8] (got 1.5)",
      "talent 'outer.lightning.bolt': emitters[5] target.pick 'player' has no enemy to strike; " +
        'pick an enemy',
      "talent 'outer.lightning.bolt': emitters[6] periodSec must be >= 1/60 (got NaN)",
      "talent 'outer.lightning.bolt': emitters[6] chainJumps must be an integer in [0, 8] (got 12)",
      "talent 'outer.lightning.bolt': emitters[6] target.pick 'player' has no enemy to strike; " +
        'pick an enemy',
    ]);
  });

  it("holds a strike's target to a periodic trigger's selector rules", () => {
    expect(
      grantIssues({
        id: 'outer.lightning.bolt',
        emitters: [
          strike({ name: 'a', target: { pick: 'mostStacks' } }),
          strike({ name: 'b', target: { pick: 'nearest', ailment: 'shock' } }),
          strike({ name: 'c', target: { pick: 'nearest', range: 0 } }),
          strike({ name: 'd', target: { pick: 'nearest', excludeEventTarget: true } }),
          // A scanning pick is fine: a periodic event is not frequent.
          strike({ name: 'e', target: { pick: 'farthest' } }),
          strike({ name: 'f', target: { pick: 'mostStacks', ailment: 'shock' } }),
          // E3: a marked range, and a mark without a range or not true.
          strike({ name: 'g', target: { pick: 'farthest', range: 300, spread: true } }),
          strike({ name: 'h', target: { pick: 'farthest', spread: true } }),
          strike({ name: 'i', target: { pick: 'farthest', range: 300, spread: false } }),
        ],
      }),
    ).toEqual([
      "talent 'outer.lightning.bolt': emitters[0] target.pick 'mostStacks' needs target.ailment " +
        '(burn, poison or shock)',
      "talent 'outer.lightning.bolt': emitters[1] target.ailment only applies to pick 'mostStacks'",
      "talent 'outer.lightning.bolt': emitters[2] target.range must be > 0 (got 0)",
      "talent 'outer.lightning.bolt': emitters[3] target.excludeEventTarget needs the event's " +
        "enemy, which 'periodic' events have not",
      "talent 'outer.lightning.bolt': emitters[7] target.spread needs target.range: it marks the " +
        'range as a spread distance (spreadRadius)',
      "talent 'outer.lightning.bolt': emitters[8] target.spread must be true or left out (got false)",
    ]);
  });

  it('keeps one strike per source and name, and rejects two of one name that differ', () => {
    const bolt = (id: string, name: string, damagePct: number): Leaf => ({
      id,
      emitters: [strike({ name, damagePct })],
    });
    expect(
      grantIssues(bolt('outer.lightning.bolt', 'bolt', 2), bolt('outer.lightning.clap', 'bolt', 3)),
    ).toEqual([
      "talents: emitter strike 'bolt' is granted twice by source 'outer.lightning' with " +
        'different fields; keep it on one node',
    ]);
    expect(
      grantIssues(bolt('outer.lightning.bolt', 'bolt', 2), bolt('outer.lightning.clap', 'clap', 3)),
    ).toEqual([]);
    expect(
      grantIssues(bolt('outer.lightning.bolt', 'bolt', 2), bolt('outer.lightning.clap', 'bolt', 2)),
    ).toEqual([]);
  });

  it("accepts a strike's targets 1 to 8 and its delivery tags, owner or geometry (E16)", () => {
    for (const fields of [
      { targets: 1 },
      { targets: 6, tags: ['thorns'] },
      { targets: 8 },
      { tags: ['thorns', 'projectile'] },
      { tags: ['area', 'orbit', 'minion', 'chain'] },
    ]) {
      expect(grantIssues({ id: 'outer.thorns.hedgehog', emitters: [strike(fields)] })).toEqual([]);
    }
  });

  it("rejects a strike's targets 0, 9, 1.5 and NaN, and tags outside the delivery tags, repeated or empty (E16)", () => {
    expect(
      grantIssues({
        id: 'outer.thorns.hedgehog',
        emitters: [
          strike({ name: 'a', targets: 0 }),
          strike({ name: 'b', targets: 9 }),
          strike({ name: 'c', targets: 1.5 }),
          strike({ name: 'd', targets: NaN }),
          strike({ name: 'e', targets: -1 }),
          strike({ name: 'f', tags: ['hit'] }),
          strike({ name: 'g', tags: ['thorns', 'burn'] }),
          strike({ name: 'h', tags: ['cold'] }),
          strike({ name: 'i', tags: ['thorns', 'thorns'] }),
          strike({ name: 'j', tags: [] }),
          strike({ name: 'k', tags: ['crit', 'lightning'], targets: 12 }),
        ],
      }),
    ).toEqual([
      "talent 'outer.thorns.hedgehog': emitters[0] targets must be an integer in [1, 8] (got 0)",
      "talent 'outer.thorns.hedgehog': emitters[1] targets must be an integer in [1, 8] (got 9)",
      "talent 'outer.thorns.hedgehog': emitters[2] targets must be an integer in [1, 8] (got 1.5)",
      "talent 'outer.thorns.hedgehog': emitters[3] targets must be an integer in [1, 8] (got NaN)",
      "talent 'outer.thorns.hedgehog': emitters[4] targets must be an integer in [1, 8] (got -1)",
      "talent 'outer.thorns.hedgehog': emitters[5] tag 'hit' is not an owner or geometry tag",
      "talent 'outer.thorns.hedgehog': emitters[6] tag 'burn' is not an owner or geometry tag",
      "talent 'outer.thorns.hedgehog': emitters[7] tag 'cold' is not an owner or geometry tag",
      "talent 'outer.thorns.hedgehog': emitters[8] tags must be unique and not empty; omit the " +
        'field instead',
      "talent 'outer.thorns.hedgehog': emitters[9] tags must be unique and not empty; omit the " +
        'field instead',
      "talent 'outer.thorns.hedgehog': emitters[10] targets must be an integer in [1, 8] (got 12)",
      "talent 'outer.thorns.hedgehog': emitters[10] tag 'crit' is not an owner or geometry tag",
      "talent 'outer.thorns.hedgehog': emitters[10] tag 'lightning' is not an owner or geometry " +
        'tag',
    ]);
  });

  it("reports a strike's repeated tag that is no delivery tag as an effect's are: the list first, then each tag (E16)", () => {
    const at = "talent 'outer.thorns.hedgehog': emitters[0]";
    expect(
      grantIssues({ id: 'outer.thorns.hedgehog', emitters: [strike({ tags: ['hit', 'hit'] })] }),
    ).toEqual([
      `${at} tags must be unique and not empty; omit the field instead`,
      `${at} tag 'hit' is not an owner or geometry tag`,
      `${at} tag 'hit' is not an owner or geometry tag`,
    ]);
  });

  it("keeps a strike's targets and tags among its fields: two of one name that differ in either are refused (E16)", () => {
    const spikes = (id: string, fields: object): Leaf => ({
      id,
      emitters: [strike({ name: 'hedgehog', ...fields })],
    });
    const twice =
      "talents: emitter strike 'hedgehog' is granted twice by source 'outer.thorns' with " +
      'different fields; keep it on one node';
    const a = 'outer.thorns.hedgehog';
    const b = 'outer.thorns.spikes';
    expect(grantIssues(spikes(a, { tags: ['thorns'] }), spikes(b, {}))).toEqual([twice]);
    expect(grantIssues(spikes(a, { tags: ['thorns'] }), spikes(b, { tags: ['area'] }))).toEqual([
      twice,
    ]);
    expect(grantIssues(spikes(a, { targets: 6 }), spikes(b, { targets: 5 }))).toEqual([twice]);
    expect(
      grantIssues(
        spikes(a, { targets: 6, tags: ['thorns'] }),
        spikes(b, { targets: 6, tags: ['thorns'] }),
      ),
    ).toEqual([]);
  });

  it('accepts drone grants of 1 to 24 summons, drones, turrets or both, with or without their shares and a name', () => {
    for (const grant of [
      { kind: 'drone', drones: 1 },
      { kind: 'drone', drones: 3, damagePct: 0.8 },
      { kind: 'drone', drones: 24, damagePct: 2, name: 'b' },
      // A turret-only grant (D16's D = 0), and both kinds with their shares.
      { kind: 'drone', turrets: 2 },
      { kind: 'drone', drones: 0, turrets: 1 },
      { kind: 'drone', drones: 3, turrets: 1, turretDamagePct: 0.4 },
      { kind: 'drone', drones: 20, turrets: 4, damagePct: 1, turretDamagePct: 2, name: 'c' },
    ] as const) {
      expect(grantIssues({ id: 'outer.summon.drones', emitters: [grant] })).toEqual([]);
    }
    // The schema takes the turret fields, so the content loads a turret grant.
    const turrets = withGrants({
      id: 'outer.summon.drones',
      emitters: [{ kind: 'drone', turrets: 2, turretDamagePct: 0.5 }],
    });
    expect(() => parseGameData(turrets)).not.toThrow();
  });

  it('rejects counts that are not whole numbers, drones + turrets outside 1..24, and a share not above 0', () => {
    const drone = (name: string, fields: object): EmitterGrant =>
      ({ kind: 'drone', name, ...fields }) as EmitterGrant;
    expect(
      grantIssues({
        id: 'outer.summon.drones',
        emitters: [
          drone('a', {}),
          drone('b', { drones: 0 }),
          drone('c', { drones: -1 }),
          drone('d', { drones: 1.5 }),
          drone('e', { drones: 25 }),
          drone('f', { drones: NaN }),
          drone('g', { drones: 3, damagePct: 0 }),
          drone('h', { drones: 3, damagePct: -1 }),
          drone('i', { drones: 20, turrets: 5 }),
          drone('j', { drones: 0, turrets: 0 }),
          drone('k', { drones: 3, turrets: -1 }),
          drone('l', { turrets: 2.5 }),
          drone('m', { turrets: 1, turretDamagePct: 0 }),
          drone('n', { turrets: 1, turretDamagePct: -0.4 }),
          drone('o', { drones: -1, turrets: 0.5 }),
        ],
      }),
    ).toEqual([
      "talent 'outer.summon.drones': emitters[0] drones + turrets must be in [1, 24] (got 0)",
      "talent 'outer.summon.drones': emitters[1] drones + turrets must be in [1, 24] (got 0)",
      "talent 'outer.summon.drones': emitters[2] drones must be an integer >= 0 (got -1)",
      "talent 'outer.summon.drones': emitters[3] drones must be an integer >= 0 (got 1.5)",
      "talent 'outer.summon.drones': emitters[4] drones + turrets must be in [1, 24] (got 25)",
      "talent 'outer.summon.drones': emitters[5] drones must be an integer >= 0 (got NaN)",
      "talent 'outer.summon.drones': emitters[6] damagePct must be > 0 (got 0)",
      "talent 'outer.summon.drones': emitters[7] damagePct must be > 0 (got -1)",
      "talent 'outer.summon.drones': emitters[8] drones + turrets must be in [1, 24] (got 25)",
      "talent 'outer.summon.drones': emitters[9] drones + turrets must be in [1, 24] (got 0)",
      "talent 'outer.summon.drones': emitters[10] turrets must be an integer >= 0 (got -1)",
      "talent 'outer.summon.drones': emitters[11] turrets must be an integer >= 0 (got 2.5)",
      "talent 'outer.summon.drones': emitters[12] turretDamagePct must be > 0 (got 0)",
      "talent 'outer.summon.drones': emitters[13] turretDamagePct must be > 0 (got -0.4)",
      "talent 'outer.summon.drones': emitters[14] drones must be an integer >= 0 (got -1)",
      "talent 'outer.summon.drones': emitters[14] turrets must be an integer >= 0 (got 0.5)",
    ]);
  });

  it('keeps one drone emitter per source and name, and rejects two of one name that differ', () => {
    const drones = (id: string, fields: object): Leaf => ({
      id,
      emitters: [{ kind: 'drone', ...fields } as EmitterGrant],
    });
    // No name is the name ''.
    expect(
      grantIssues(
        drones('outer.summon.drones', { drones: 3 }),
        drones('outer.summon.swarm', { drones: 4 }),
      ),
    ).toEqual([
      "talents: emitter drone '' is granted twice by source 'outer.summon' with different " +
        'fields; keep it on one node',
    ]);
    expect(
      grantIssues(
        drones('outer.summon.drones', { drones: 3, name: 'a' }),
        drones('outer.summon.swarm', { drones: 3, name: 'a', damagePct: 1 }),
      ),
    ).toEqual([
      "talents: emitter drone 'a' is granted twice by source 'outer.summon' with different " +
        'fields; keep it on one node',
    ]);
    // Two names are two emitters; equal grants are one; another source has its own.
    expect(
      grantIssues(
        drones('outer.summon.drones', { drones: 3 }),
        drones('outer.summon.swarm', { drones: 4, name: 'b' }),
      ),
    ).toEqual([]);
    expect(
      grantIssues(
        drones('outer.summon.drones', { drones: 3 }),
        drones('outer.summon.swarm', { drones: 3 }),
      ),
    ).toEqual([]);
    expect(
      grantIssues(
        drones('outer.summon.drones', { drones: 3 }),
        drones('hub.drones', { drones: 4 }),
      ),
    ).toEqual([]);
  });

  it('accepts aura and orbit grants, with or without their fields', () => {
    for (const grant of [
      { kind: 'aura' },
      { kind: 'aura', damagePct: 0.5 },
      { kind: 'aura', everyNth: { n: 2, mult: 2 } },
      { kind: 'aura', everyNth: { n: 4, mult: 4 }, corona: { periodSec: 8, damagePct: 1 } },
      { kind: 'aura', corona: { periodSec: 0.25, damagePct: 0.1 } },
      { kind: 'orbit' },
      { kind: 'orbit', ring: 0, count: 2 },
      { kind: 'orbit', ring: 1, count: 0, damagePct: 0.6, cooldownSec: 1 / 60, orbRadius: 12 },
    ] as EmitterGrant[]) {
      expect(
        grantIssues({ id: 'outer.aura.pulse', emitters: [grant] }),
        JSON.stringify(grant),
      ).toEqual([]);
    }
    // Each ring of a source is an emitter of its own.
    expect(
      grantIssues({
        id: 'outer.aura.orbs',
        emitters: [
          { kind: 'orbit', count: 2 },
          { kind: 'orbit', ring: 1, count: 4, cooldownSec: 1 },
        ],
      }),
    ).toEqual([]);
  });

  it('rejects an everyNth.n below 2 or not whole, a corona under 0.25 s, and aura shares not above 0', () => {
    expect(
      grantIssues({
        id: 'outer.aura.pulse',
        emitters: [
          { kind: 'aura', damagePct: 0 },
          { kind: 'aura', everyNth: { n: 1, mult: 1 } },
          { kind: 'aura', everyNth: { n: 2.5, mult: 2.5 } },
          { kind: 'aura', everyNth: { n: 4, mult: 0 } },
          { kind: 'aura', everyNth: { n: NaN, mult: -1 } },
          { kind: 'aura', corona: { periodSec: 0.2, damagePct: 1 } },
          { kind: 'aura', corona: { periodSec: 8, damagePct: -1 } },
        ],
      }),
    ).toEqual([
      "talent 'outer.aura.pulse': emitters[0] damagePct must be > 0 (got 0)",
      "talent 'outer.aura.pulse': emitters[1] everyNth.n must be an integer >= 2 (got 1)",
      "talent 'outer.aura.pulse': emitters[2] everyNth.n must be an integer >= 2 (got 2.5)",
      "talent 'outer.aura.pulse': emitters[3] everyNth.mult must be > 0 (got 0)",
      "talent 'outer.aura.pulse': emitters[4] everyNth.n must be an integer >= 2 (got NaN)",
      "talent 'outer.aura.pulse': emitters[4] everyNth.mult must be > 0 (got -1)",
      "talent 'outer.aura.pulse': emitters[5] corona.periodSec must be >= 0.25 (got 0.2)",
      "talent 'outer.aura.pulse': emitters[6] corona.damagePct must be > 0 (got -1)",
      // A source has one aura (grantKey ''), whose grants combine field by field (lead ruling
      // W1, E15): these set everyNth four times and corona twice, each to different values.
      "talents: emitter aura '' of source 'outer.aura' sets everyNth twice with different " +
        'values; keep it on one node',
      "talents: emitter aura '' of source 'outer.aura' sets corona twice with different " +
        'values; keep it on one node',
    ]);
  });

  it('rejects an orbit ring other than 0 or 1, a count that is not whole, a cooldown under a tick, and shares or radii not above 0', () => {
    expect(
      grantIssues({
        id: 'outer.aura.orbs',
        emitters: [
          { kind: 'orbit', ring: 2 },
          { kind: 'orbit', ring: 0.5 },
          { kind: 'orbit', count: -1 },
          { kind: 'orbit', count: 1.5 },
          { kind: 'orbit', damagePct: 0 },
          { kind: 'orbit', cooldownSec: 0.01 },
          { kind: 'orbit', orbRadius: 0 },
        ],
      }),
    ).toEqual([
      "talent 'outer.aura.orbs': emitters[0] ring must be 0 or 1 (got 2)",
      "talent 'outer.aura.orbs': emitters[1] ring must be 0 or 1 (got 0.5)",
      "talent 'outer.aura.orbs': emitters[2] count must be an integer >= 0 (got -1)",
      "talent 'outer.aura.orbs': emitters[3] count must be an integer >= 0 (got 1.5)",
      "talent 'outer.aura.orbs': emitters[4] damagePct must be > 0 (got 0)",
      "talent 'outer.aura.orbs': emitters[5] cooldownSec must be >= 1/60 (got 0.01)",
      "talent 'outer.aura.orbs': emitters[6] orbRadius must be > 0 (got 0)",
      // Without a ring each is ring 0's (grantKey '0'), so these also conflict.
      "talents: emitter orbit '0' is granted twice by source 'outer.aura' with different " +
        'fields; keep it on one node',
    ]);
  });

  it('keeps one orbit emitter per source and ring, ring 0 when it names none', () => {
    const orbit = (id: string, fields: object): Leaf => ({
      id,
      emitters: [{ kind: 'orbit', ...fields } as EmitterGrant],
    });
    expect(
      grantIssues(orbit('outer.aura.orbs', { count: 2 }), orbit('outer.aura.more', { ring: 0 })),
    ).toEqual([
      "talents: emitter orbit '0' is granted twice by source 'outer.aura' with different " +
        'fields; keep it on one node',
    ]);
    expect(
      grantIssues(orbit('outer.aura.orbs', { count: 2 }), orbit('outer.aura.more', { ring: 1 })),
    ).toEqual([]);
    expect(
      grantIssues(orbit('outer.aura.orbs', { count: 2 }), orbit('hub.orbs', { count: 3 })),
    ).toEqual([]);
    // An aura of one source is one emitter, whose nodes' grants combine (lead ruling W1, E15):
    // the entry's and 日冕's corona set different fields.
    expect(
      grantIssues(
        { id: 'outer.aura.pulse', emitters: [{ kind: 'aura' }] },
        {
          id: 'outer.aura.corona',
          emitters: [{ kind: 'aura', corona: { periodSec: 8, damagePct: 1 } }],
        },
      ),
    ).toEqual([]);
  });

  describe('aura grants of one source (E15, lead ruling W1)', () => {
    const node = (id: string, ...emitters: EmitterGrant[]): GrantingNode => ({ id, emitters });
    /** 微光 (entry), 聚能脈衝 and 日冕 as B4's three nodes of outer.aura grant them. */
    const ENTRY = node('outer.aura.main.entry', { kind: 'aura' });
    const FOCUS = node('outer.aura.main.focus', { kind: 'aura', everyNth: { n: 4, mult: 4 } });
    const CORONA = node('outer.aura.main.threshold', {
      kind: 'aura',
      corona: { periodSec: 8, damagePct: 1 },
    });
    const twice = (field: string, source = 'outer.aura', subject = 'talents'): string =>
      `${subject}: emitter aura '' of source '${source}' sets ${field} twice with different ` +
      'values; keep it on one node';

    it('accepts grants that set different fields, or one field to one value, on one node or on several', () => {
      // Plants a refusal of disjoint fields (today's field-for-field rule).
      expect(grantConflicts([ENTRY, FOCUS, CORONA])).toEqual([]);
      expect(grantConflicts([CORONA, FOCUS, ENTRY])).toEqual([]);
      // One field to one value: everyNth on two nodes, damagePct written and left to its default.
      expect(
        grantConflicts([
          ENTRY,
          FOCUS,
          node('outer.aura.pulse.again', { kind: 'aura', everyNth: { mult: 4, n: 4 } }),
          node('outer.aura.pulse.share', { kind: 'aura', damagePct: 0.25 }),
          node('outer.aura.pulse.same', { kind: 'aura', damagePct: 0.25 }, ...CORONA.emitters),
        ]),
      ).toEqual([]);
      // Equal by value: everyNth's and corona's numbers, whatever their objects and key order.
      expect(
        grantConflicts([
          CORONA,
          node('outer.aura.pulse.corona', { kind: 'aura', corona: { damagePct: 1, periodSec: 8 } }),
        ]),
      ).toEqual([]);
      // On one node.
      expect(
        grantConflicts([node('outer.aura.main.entry', { kind: 'aura' }, ...FOCUS.emitters)]),
      ).toEqual([]);
      // And through the whole data validation, with their descKeys.
      expect(
        grantIssues(
          { id: ENTRY.id, emitters: [...ENTRY.emitters] },
          {
            id: FOCUS.id,
            emitters: [...FOCUS.emitters, ...CORONA.emitters],
          },
        ),
      ).toEqual([]);
    });

    it('refuses a field set twice to different values, naming the field, once a field', () => {
      // Plants a field set twice to different values accepted, and one message for the aura.
      expect(
        grantConflicts([
          FOCUS,
          node('outer.aura.pulse.two', { kind: 'aura', everyNth: { n: 2, mult: 2 } }),
          node('outer.aura.pulse.three', { kind: 'aura', everyNth: { n: 3, mult: 3 } }),
        ]),
      ).toEqual([twice('everyNth')]);
      expect(
        grantConflicts([
          node('outer.aura.pulse.a', { kind: 'aura', damagePct: 0.25 }),
          ENTRY,
          node('outer.aura.pulse.b', { kind: 'aura', damagePct: 0.5 }),
        ]),
      ).toEqual([twice('damagePct')]);
      // Every number counts: one alike and one not is a second value.
      expect(
        grantConflicts([
          CORONA,
          node('outer.aura.pulse.d', { kind: 'aura', corona: { periodSec: 8, damagePct: 0.5 } }),
          FOCUS,
          node('outer.aura.pulse.e', { kind: 'aura', everyNth: { n: 2, mult: 4 } }),
        ]),
      ).toEqual([twice('corona'), twice('everyNth')]);
      // Two fields, in the order their second values come.
      expect(
        grantConflicts([
          ENTRY,
          CORONA,
          FOCUS,
          node('outer.aura.pulse.c', {
            kind: 'aura',
            corona: { periodSec: 4, damagePct: 1 },
            everyNth: { n: 4, mult: 2 },
          }),
        ]),
      ).toEqual([twice('everyNth'), twice('corona')]);
      // The v3 web's subject, and a fusion's source.
      expect(
        grantConflicts(
          [
            node('fusion.fire.aura.core', { kind: 'aura', damagePct: 0.3 }),
            node('fusion.fire.aura.r1', { kind: 'aura', damagePct: 0.4 }),
          ],
          "outer 'aura' (src/data/outer/aura.ts)",
        ),
      ).toEqual([twice('damagePct', 'fusion.fire.aura', "outer 'aura' (src/data/outer/aura.ts)")]);
    });

    it('lets two sources set one field to different values: each has an aura of its own', () => {
      expect(
        grantConflicts([
          FOCUS,
          node('hub.aura.pulse', { kind: 'aura', everyNth: { n: 2, mult: 2 } }),
          node('fusion.lightning.aura.core', { kind: 'aura', everyNth: { n: 3, mult: 3 } }),
        ]),
      ).toEqual([]);
    });

    it('still refuses a conflicting orbit grant of one ring and thorns of one source, as before', () => {
      // Plants every grant kind combined as an aura's is.
      expect(
        grantConflicts([
          node('outer.aura.orbs', { kind: 'orbit', count: 2 }),
          node('outer.aura.more', { kind: 'orbit', damagePct: 1 }),
          node('outer.thorns.a', { kind: 'thorns' }),
          node('outer.thorns.b', { kind: 'thorns', damagePct: 2 }),
        ]),
      ).toEqual([
        "talents: emitter orbit '0' is granted twice by source 'outer.aura' with different " +
          'fields; keep it on one node',
        "talents: emitter thorns '' is granted twice by source 'outer.thorns' with different " +
          'fields; keep it on one node',
      ]);
    });
  });

  it('accepts a keystone whose behaviour is a grant, and needs a descKey for one', () => {
    expect(
      issuesAfter((d) => {
        const node = talent(d, 'glassCannon');
        node.rules = [];
        node.emitters = [{ kind: 'thorns' }];
      }),
    ).toEqual([]);
    expect(issuesAfter((d) => talent(d, 'vitality').emitters.push({ kind: 'thorns' }))).toEqual([
      "talent 'vitality': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
    ]);
  });
});

describe('starArchetypeIssues (outer board ★, on fixtures)', () => {
  const star = (
    id: string,
    modifiers: Modifier[],
    rules: TalentNode['rules'] = [],
  ): TalentNode => ({
    ...smallNode(id, []),
    kind: 'keystone',
    modifiers,
    rules,
    descKey: `talent.${id}.desc`,
  });

  it('accepts a bonus carrying the board tag with an untagged cost (致死毒素)', () => {
    const node = star('outer.poison.lethalToxin', [
      { stat: 'damage', kind: 'more', value: 1, tags: ['poison'] },
      { stat: 'damage', kind: 'more', value: -0.5, tags: ['hit'] },
    ]);
    expect(starArchetypeIssues(node)).toEqual([]);
  });

  it('accepts a center-scoped cost (聖域) and a bonus scoped to the board', () => {
    const node = star('outer.aura.sanctuary', [
      { stat: 'damage', kind: 'more', value: 0.8, tags: ['aura'] },
      { stat: 'damage', kind: 'more', value: -0.5, scope: 'center' },
    ]);
    expect(starArchetypeIssues(node)).toEqual([]);
    const barrage = star('outer.barrage.storm', [
      { stat: 'damage', kind: 'more', value: 0.5, scope: 'outer.barrage' },
    ]);
    expect(starArchetypeIssues(barrage)).toEqual([]);
  });

  it('rejects an untagged more on an outer ★, its rules included', () => {
    const untagged = { stat: 'damage', kind: 'more', value: 1 } as const;
    expect(starArchetypeIssues(star('outer.fire.inferno', [untagged]))).toEqual([
      `talent 'outer.fire.inferno': ★ damage modifier ${JSON.stringify(untagged)} needs a tag ` +
        "of outer.fire (burn) or scope 'outer.fire'",
    ]);
    expect(
      starArchetypeIssues(star('outer.crit.glass', [], [{ id: 'glassCannon', damageMore: 1 }])),
    ).toHaveLength(1);
    // A center keystone (every M1 node) and a board's notable are exempt.
    expect(starArchetypeIssues(star('glassCannon', [untagged]))).toEqual([]);
    expect(
      starArchetypeIssues({ ...star('outer.fire.notable', [untagged]), kind: 'notable' }),
    ).toEqual([]);
  });
});

describe('parseGameData', () => {
  it('throws one error listing every issue', () => {
    const data = content();
    talent(data, 'vitality').links.push('keenEye');
    data.waves.eliteEvery = 0;
    expect(() => parseGameData(data)).toThrow(
      [
        'Invalid game data (2 issues):',
        '- waves: eliteEvery must be a positive integer (got 0)',
        "- talent 'vitality': links to 'keenEye' but 'keenEye' does not link back",
      ].join('\n'),
    );
  });

  it('returns typed data for valid input', () => {
    expect(parseGameData(content())).toEqual(content());
  });
});

describe('validateTalents, whole output (docs/v3 C6 design D2: the extraction moves no message)', () => {
  it('words a planted fault set as before nodeEffectIssues was extracted', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'vitality').links.push('keenEye', 'vitality', 'nowhere', 'start');
      delete talent(d, 'might').repeat;
      talent(d, 'keenEye').repeat = { baseShards: 0, growth: 0.5 };
      const glass = talent(d, 'glassCannon');
      glass.rules.push({ id: 'glassCannon', damageMore: -2 });
      glass.modifiers.push({
        stat: 'damage',
        kind: 'increased',
        value: 0.5,
        scaling: { per: 'lifeLostPct', every: 0 },
      });
      talent(d, 'sharpen').rules.push({
        id: 'overload',
        chainCountMultiplier: 2,
        retentionPenalty: 0.2,
      });
      const aim = talent(d, 'steadyAim');
      aim.rules = [{ id: 'steadyAim', everyNth: 0, critMultiplierMore: -2, counts: 'shot' }];
      aim.triggers.push(
        { on: 'kill', do: [] },
        { on: 'hit', when: [{ killedBy: 'burn' }], do: [{ kind: 'heal', lifePct: 0.05 }] },
      );
      aim.conversions.push(
        { to: 'poison', fraction: 0.6 },
        { to: 'bleed', fraction: 0.5 },
        { to: 'cold', fraction: 0 },
      );
      aim.emitters.push({ kind: 'thorns', damagePct: 0 }, { kind: 'thorns', damagePct: 2 });
      talent(d, 'swiftness').emitters.push({ kind: 'thorns', damagePct: 1 });
      talent(d, 'inferno').shardCostFactor = -1;
      talent(d, 'precision').coreCost = 1.5;
      talent(d, 'stoke').nameKey = '';
      talent(d, 'scorch').descKey = '';
      d.talents.push(smallNode('island', []));
    });
    expect(issues).toEqual([
      "talent 'might': repeatable node needs 'repeat'",
      "talent 'glassCannon': duplicate rule 'glassCannon'",
      "talent 'glassCannon': rule 'glassCannon' damageMore must be > -1 (got -2)",
      "talent 'glassCannon': modifiers[0] scaling.every must be > 0 (got 0)",
      "talent 'swiftness': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
      "talent 'vitality': links to 'keenEye' but 'keenEye' does not link back",
      "talent 'vitality': links to itself",
      "talent 'vitality': links to unknown node 'nowhere'",
      "talent 'vitality': duplicate link to 'start'",
      "talent 'keenEye': only repeatable nodes may have 'repeat'",
      "talent 'keenEye': repeat.baseShards must be > 0 (got 0)",
      "talent 'keenEye': repeat.growth must be >= 1 (got 0.5)",
      "talent 'sharpen': only keystones and notables may have rules",
      "talent 'sharpen': a node with rules, triggers, conversions, emitters or behaviour modifiers needs a descKey",
      "talent 'precision': coreCost must be a non-negative integer (got 1.5)",
      "talent 'steadyAim': rule 'steadyAim' everyNth must be a positive integer (got 0)",
      "talent 'steadyAim': rule 'steadyAim' critMultiplierMore must be > -1 (got -2)",
      "talent 'steadyAim': triggers[0] needs at least one effect",
      "talent 'steadyAim': triggers[1] when[0] killedBy does not apply to 'hit' events",
      "talent 'steadyAim': conversions[2] fraction must be > 0 (got 0)",
      "talent 'steadyAim': conversions add up to 1.1, more than 1",
      "talent 'steadyAim': emitters[0] damagePct must be > 0 (got 0)",
      "talent 'inferno': shardCostFactor must be >= 0 (got -1)",
      "talent 'stoke': empty nameKey",
      "talent 'scorch': empty descKey",
      "talent 'scorch': descKey describes rules, triggers, conversions, emitters and behaviour modifiers; this node has none",
      "talents: emitter thorns '' is granted twice by source 'center' with different fields; keep it on one node",
      "talent 'island': not reachable from the start node",
    ]);
  });
});

describe('the per-tick variables (C6b.3)', () => {
  /** A powFactor damage more of value 1 on shardsHeld at 錢包's exponent, `mod` and `scaling` over it. */
  const held = (
    mod: Partial<Mutable<Modifier>> = {},
    scaling: Partial<ScalingSpec> = {},
  ): Mutable<Modifier> => ({
    stat: 'damage',
    kind: 'more',
    value: 1,
    ...mod,
    scaling: { per: 'shardsHeld', curve: 'powFactor', exponent: 0.06, ...scaling },
  });

  it('accepts shardsHeld and enemiesInAura on any scoped stat, without a target', () => {
    expect(
      issuesAfter((d) => {
        talent(d, 'staticFocus').modifiers.push(
          held(),
          held({ scope: 'center' }, { cap: 5 }),
          {
            stat: 'damage',
            kind: 'increased',
            value: 0.02,
            scaling: { per: 'enemiesInAura', cap: 0.2 },
          },
          {
            stat: 'critChance',
            kind: 'flat',
            value: 0.01,
            scaling: { per: 'shardsHeld', curve: 'log10' },
          },
          {
            stat: 'igniteChance',
            kind: 'flat',
            value: 0.01,
            scaling: { per: 'enemiesInAura', every: 2 },
          },
        );
      }),
    ).toEqual([]);
  });

  it('accepts a powFactor on shardsHeld only as D30 allows', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'staticFocus').modifiers.push(
        held({ kind: 'increased' }),
        held({ value: 0.5 }),
        held({}, { exponent: 0 }),
        held({}, { cap: 0.99 }),
      );
    });
    expect(issues).toEqual([
      "talent 'staticFocus': modifiers[3] kind must be 'more' with scaling.curve 'powFactor' (got 'increased')",
      "talent 'staticFocus': modifiers[4] value must be 1 with scaling.curve 'powFactor' (got 0.5)",
      "talent 'staticFocus': modifiers[5] scaling.exponent must be > 0 (got 0)",
      "talent 'staticFocus': modifiers[6] scaling.cap must be >= 1 with curve 'powFactor' (got 0.99)",
    ]);
  });

  it('keeps attackSpeed scaled on comboStacks alone', () => {
    const issues = issuesAfter((d) => {
      talent(d, 'staticFocus').modifiers.push({
        stat: 'attackSpeed',
        kind: 'more',
        value: 0.01,
        scaling: { per: 'enemiesInAura' },
      });
    });
    expect(issues).toEqual([
      "talent 'staticFocus': modifiers[3] attackSpeed scales only on 'comboStacks' (got 'enemiesInAura'): its emitters' cadence is recomputed only when the stacks change",
    ]);
  });
});
