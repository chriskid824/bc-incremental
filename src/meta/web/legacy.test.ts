import { describe, expect, it } from 'vitest';
import { assembleWeb, FULL_SCOPE, loadContent } from '../../data/web';
import { webBuild, webStartWave } from './build';
import { emptyProgress } from './rules';
import { legacyBonus, legacyWaveMark, NO_LEGACY } from './legacy';

describe('傳承 (legacyBonus)', () => {
  it('is nothing on a new account', () => {
    expect(legacyBonus({ firstPrestige: false, waves: [0, 0, 0, 0] })).toEqual(NO_LEGACY);
  });

  it('gives the first prestige its shards and floor, and multiplies the wave milestones', () => {
    const bonus = legacyBonus({ firstPrestige: true, waves: [100, 60, 30, 0] });
    expect(bonus.shardMore).toBe(0.1);
    expect(bonus.startWaveFloor).toBe(10);
    expect(bonus.damageMore).toBeCloseTo(1.15 * 1.1 * 1.05 - 1, 12);
  });

  it('marks the highest milestone wave reached', () => {
    expect([0, 29, 30, 59, 60, 99, 100, 140].map(legacyWaveMark)).toEqual([
      0, 0, 30, 30, 60, 60, 100, 100,
    ]);
  });
});

describe('a run with 傳承', () => {
  const web = assembleWeb(loadContent(), 'ice', FULL_SCOPE);
  const progress = emptyProgress('ice');
  const bonus = legacyBonus({ firstPrestige: true, waves: [60] });

  it('adds its damage and shard mores to the build', () => {
    const plain = webBuild(web, progress).stats.values;
    const legacy = webBuild(web, progress, bonus).stats.values;
    expect(legacy.shardGain / plain.shardGain).toBeCloseTo(1.1, 12);
    expect(webBuild(web, progress, NO_LEGACY).stats).toEqual(webBuild(web, progress).stats);
  });

  it('raises the start wave allowed to its floor', () => {
    expect(webStartWave(progress)).toBe(1);
    expect(webStartWave(progress, undefined, bonus)).toBe(10);
  });
});
