/**
 * The game's achievements (implementation-plan-v3 §8, 12/15–01/20 「成就」; gd:727, gd:789,
 * gd:818): each one a test on the save profile alone, so the page can unlock every achievement a
 * save implies at startup and after each save (src/platform/achievements.ts: "re-assert the
 * unlocks a save implies"), and a lost Steam call is made good on the next one. The ids are
 * Steam's API names: Steamworks must list the same ones (docs/v3/achievements.md has the table
 * for it). Pure: no platform call here.
 */

import type { CharacterId } from '../data/sources';
import { CHARACTER_IDS } from '../data/sources';
import { CODEX_KEYS } from './profile';
import type { SaveProfile } from './profile';

export interface AchievementDef {
  /** Steam's API name: ACHIEVEMENT_ID's form. */
  readonly id: string;
  /** The Demo can earn it (fire and summon, waves up to 40, 8 fusions): the Demo app lists it. */
  readonly demo: boolean;
  earned(profile: SaveProfile): boolean;
}

const bestWave = (p: SaveProfile): number =>
  Math.max(...CHARACTER_IDS.map((c) => p.characters[c].progress.bestWave));
const anyCharacter = (test: (c: CharacterId) => boolean): boolean => CHARACTER_IDS.some(test);
const codexCount = (p: SaveProfile): number =>
  CODEX_KEYS.filter((key) => p.account.codex[key] !== undefined).length;
/** The 12 hand fusions: a character with another character's archetype. */
const HAND_KEYS = CODEX_KEYS.filter((key) =>
  (CHARACTER_IDS as readonly string[]).includes(key.split('.')[1] as string),
);

const wave = (n: number, demo: boolean): AchievementDef => ({
  id: `WAVE_${n}`,
  demo,
  earned: (p) => bestWave(p) >= n,
});

const clear = (c: CharacterId): AchievementDef => ({
  id: `CLEAR_${c.toUpperCase()}`,
  demo: false,
  earned: (p) => p.account.singularity[c],
});

export const ACHIEVEMENTS: readonly AchievementDef[] = [
  { id: 'FIRST_RUN', demo: true, earned: (p) => p.account.stats.runs >= 1 },
  wave(10, true),
  wave(25, true),
  wave(40, true),
  wave(60, false),
  wave(80, false),
  { id: 'FIRST_FUSION', demo: true, earned: (p) => codexCount(p) >= 1 },
  {
    id: 'HAND_FUSIONS',
    demo: false,
    earned: (p) => HAND_KEYS.every((key) => p.account.codex[key] !== undefined),
  },
  { id: 'CODEX_COMPLETE', demo: false, earned: (p) => codexCount(p) === CODEX_KEYS.length },
  {
    id: 'FIRST_PRESTIGE',
    demo: true,
    earned: (p) => anyCharacter((c) => p.characters[c].progress.prestiges >= 1),
  },
  {
    id: 'ASCENDED',
    demo: true,
    earned: (p) => anyCharacter((c) => p.characters[c].progress.ascendancy !== null),
  },
  {
    id: 'ALL_CHARACTERS',
    demo: false,
    earned: (p) => CHARACTER_IDS.every((c) => p.characters[c].progress.runs >= 1),
  },
  {
    id: 'GAME_CLEAR',
    demo: false,
    earned: (p) => anyCharacter((c) => p.account.singularity[c]),
  },
  clear('fire'),
  clear('ice'),
  clear('lightning'),
  clear('summon'),
  wave(150, false),
  { id: 'PLAY_HOURS_5', demo: false, earned: (p) => p.account.stats.playSeconds >= 5 * 3600 },
];

/** The ids `profile` has earned, in ACHIEVEMENTS order; `demo` keeps the Demo app's only. */
export function earnedAchievements(profile: SaveProfile, demo = false): string[] {
  return ACHIEVEMENTS.filter((a) => (!demo || a.demo) && a.earned(profile)).map((a) => a.id);
}
