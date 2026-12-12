import { describe, expect, it } from 'vitest';
import { num } from '../../core/num';
import { assembleWeb, FULL_SCOPE, loadContent } from '../../data/web';
import { applyLoadout, loadoutOf, loadoutSummary } from './loadout';
import { buy, canBuy, emptyProgress } from './rules';
import type { AccountProgress, CharacterProgress } from './types';

const web = assembleWeb(loadContent(), 'fire', FULL_SCOPE);
const account: AccountProgress = { singularityBeaten: false };

/** `progress` with `count` buyable purchases made, in web order. */
function bought(progress: CharacterProgress, count: number): CharacterProgress {
  let current = progress;
  for (let i = 0; i < count; i++) {
    const next = web.nodes.find((node) => canBuy(web, current, account, node.id).ok);
    if (next === undefined) break;
    current = buy(web, current, account, next.id);
  }
  return current;
}

const rich = (): CharacterProgress => ({
  ...emptyProgress('fire'),
  wallet: { shards: num(1e12), cores: 100, resonance: 0 },
});

describe('配置 (applyLoadout)', () => {
  it('saves the owned ranks and loads them back after a respec, for free', () => {
    const a = bought(rich(), 12);
    const loadout = loadoutOf(a);
    expect(loadoutSummary(loadout).nodes).toBeGreaterThan(0);
    const other = bought(rich(), 3);
    const loaded = applyLoadout(web, other, account, loadout);
    expect(loaded.missing).toEqual({});
    expect(loaded.progress.ranks).toEqual(a.ranks);
  });

  it('leaves out what the wallet cannot buy back, and says so', () => {
    const a = bought(rich(), 12);
    const poor = { ...emptyProgress('fire') };
    const loaded = applyLoadout(web, poor, account, loadoutOf(a));
    expect(Object.keys(loaded.missing).length).toBeGreaterThan(0);
    expect(Object.keys(loaded.progress.ranks).length).toBeLessThan(Object.keys(a.ranks).length);
  });

  it('drops ids the web no longer has', () => {
    const loaded = applyLoadout(web, rich(), account, { 'fire.gone.node': 2 });
    expect(loaded.missing).toEqual({ 'fire.gone.node': 2 });
  });
});
