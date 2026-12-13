import { describe, expect, it } from 'vitest';
import { ZERO } from '../core/num';
import type { CharacterProgress } from '../meta/web/types';
import { progressCue } from './progressCue';

const wallet = { shards: ZERO, cores: 0, resonance: 0 };
const base: CharacterProgress = {
  character: 'ice',
  ranks: {},
  wallet,
  spent: wallet,
  bestWave: 40,
  cycleBest: 40,
  prestiges: 0,
  resonanceEarned: 0,
  ascendancy: null,
  runs: 3,
};

describe('progressCue', () => {
  it('plays the blip for a purchase or a refund', () => {
    expect(progressCue(base, { ...base, ranks: { a: 1 } })).toBe('buy');
    expect(progressCue({ ...base, ranks: { a: 1 } }, base)).toBe('buy');
  });

  it('plays the prestige and the first ascendancy choice', () => {
    expect(progressCue(base, { ...base, prestiges: 1, cycleBest: 0 })).toBe('prestige');
    expect(progressCue(base, { ...base, ascendancy: 'iceQueen' })).toBe('ascend');
    const ascended = { ...base, ascendancy: 'iceQueen' };
    expect(progressCue(ascended, { ...ascended, ranks: { b: 1 } })).toBe('buy');
  });
});
