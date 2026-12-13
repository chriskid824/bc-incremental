/**
 * The achievements (src/save/achievements.ts): each one earned from the save alone, valid Steam
 * API names, the Demo's subset, and none on a fresh profile.
 */

import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS } from '../data/sources';
import { isAchievementId } from '../platform/achievements';
import { ACHIEVEMENTS, earnedAchievements } from './achievements';
import { CODEX_KEYS, freshProfile } from './profile';
import type { SaveProfile } from './profile';

type Mutable<T> = { -readonly [K in keyof T]: Mutable<T[K]> };
const edit = (f: (p: Mutable<SaveProfile>) => void): SaveProfile => {
  const p = structuredClone(freshProfile()) as unknown as Mutable<SaveProfile>;
  f(p);
  return p as unknown as SaveProfile;
};

describe('ACHIEVEMENTS', () => {
  it('has distinct Steam API names', () => {
    const ids = ACHIEVEMENTS.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every(isAchievementId)).toBe(true);
  });

  it('earns none on a fresh profile', () => {
    expect(earnedAchievements(freshProfile())).toEqual([]);
  });

  it('reads waves, runs, prestige and ascendancy from any character', () => {
    const p = edit((q) => {
      q.account.stats.runs = 3;
      q.characters.summon.progress.bestWave = 41;
      q.characters.fire.progress.prestiges = 1;
    });
    expect(earnedAchievements(p)).toEqual([
      'FIRST_RUN',
      'WAVE_10',
      'WAVE_25',
      'WAVE_40',
      'FIRST_PRESTIGE',
    ]);
    const asc = edit((q) => {
      q.characters.ice.progress.ascendancy = 'frost-queen';
    });
    expect(earnedAchievements(asc)).toEqual(['ASCENDED']);
  });

  it('counts the codex: the first fusion, the 12 hand fusions, all 44', () => {
    const one = edit((q) => {
      q.account.codex['fire.poison'] = { bestWave: 0 };
    });
    expect(earnedAchievements(one)).toEqual(['FIRST_FUSION']);
    const hand = edit((q) => {
      for (const key of CODEX_KEYS) {
        if ((CHARACTER_IDS as readonly string[]).includes(key.split('.')[1] as string)) {
          q.account.codex[key] = { bestWave: 0 };
        }
      }
    });
    expect(earnedAchievements(hand)).toEqual(['FIRST_FUSION', 'HAND_FUSIONS']);
    const all = edit((q) => {
      for (const key of CODEX_KEYS) q.account.codex[key] = { bestWave: 0 };
    });
    expect(earnedAchievements(all)).toEqual(['FIRST_FUSION', 'HAND_FUSIONS', 'CODEX_COMPLETE']);
  });

  it('clears per character, and the game once any character has', () => {
    const p = edit((q) => {
      q.account.singularity.lightning = true;
    });
    expect(earnedAchievements(p)).toEqual(['GAME_CLEAR', 'CLEAR_LIGHTNING']);
  });

  it('keeps the Demo app to what the Demo can earn', () => {
    const p = edit((q) => {
      q.account.stats.runs = 1;
      q.characters.fire.progress.bestWave = 160;
      q.account.singularity.fire = true;
    });
    expect(earnedAchievements(p, true)).toEqual(['FIRST_RUN', 'WAVE_10', 'WAVE_25', 'WAVE_40']);
    expect(ACHIEVEMENTS.filter((a) => a.demo).map((a) => a.id)).toEqual([
      'FIRST_RUN',
      'WAVE_10',
      'WAVE_25',
      'WAVE_40',
      'FIRST_FUSION',
      'FIRST_PRESTIGE',
      'ASCENDED',
    ]);
  });
});
