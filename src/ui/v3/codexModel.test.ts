/**
 * The fusion codex's model (src/ui/v3/codexModel.ts): 44 cells, hand fusions first and framed, names
 * only once found, and a scope that keeps the Demo's 8.
 */

import { afterEach, describe, expect, it } from 'vitest';
import { DEMO_SCOPE_A } from '../../data/web/scope';
import { setLocale } from '../../i18n';
import { codexModel, codexOuters } from './codexModel';

afterEach(() => setLocale('en'));

describe('codexOuters', () => {
  it('puts the other characters first, then the other archetypes in order', () => {
    expect(codexOuters('ice')).toEqual([
      'fire',
      'lightning',
      'summon',
      'poison',
      'bleed',
      'combo',
      'crit',
      'aura',
      'thorns',
      'barrage',
      'greed',
    ]);
  });
});

describe('codexModel', () => {
  it('lists 44 fusions, 12 of them hand-made, none found on a new account', () => {
    const model = codexModel({});
    expect(model.total).toBe(44);
    expect(model.found).toBe(0);
    const cells = model.rows.flatMap((row) => row.cells);
    expect(cells.filter((cell) => cell.hand)).toHaveLength(12);
    expect(cells.every((cell) => cell.name === null && cell.title === null)).toBe(true);
  });

  it('names a found fusion and keeps its best wave', () => {
    setLocale('zh-TW');
    const model = codexModel({ 'fire.poison': { bestWave: 37 } });
    expect(model.found).toBe(1);
    const fire = model.rows.find((row) => row.character === 'fire');
    const cell = fire?.cells.find((c) => c.key === 'fire.poison');
    expect(cell).toMatchObject({ found: true, title: '瘟爆', bestWave: 37, hand: false });
    expect(cell?.pair).toContain('×');
    expect(fire?.found).toBe(1);
  });

  it("keeps only a scope's characters and outers", () => {
    const model = codexModel({}, DEMO_SCOPE_A);
    expect(model.rows.map((row) => row.character)).toEqual(['fire', 'summon']);
    expect(model.total).toBe(8);
    expect(model.rows[0]?.cells.map((c) => c.outer)).toEqual(['ice', 'summon', 'poison', 'crit']);
  });
});
