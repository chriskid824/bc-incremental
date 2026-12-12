/**
 * 傳承's effects (gd §7, gd:786-789): the account-wide bonuses the legacy milestones give every
 * character's run. The milestones themselves are derived from the save (legacyMilestones in
 * src/save/account.ts); this module turns them into a run's bonus, which webBuild and the start
 * wave read. The third fusion slot (任一角色擊敗奇點) is the purchase rules' (AccountProgress), and
 * the challenge modes are not built yet.
 */

/** gd:786-789's numbers (初始值, 推論). */
export const LEGACY_RULES = {
  /** 任一角色第一次轉生: every character's shards × 1.1 (a more). */
  shardMore: 0.1,
  /** 任一角色第一次轉生: the start wave picker allows at least this wave. */
  startWaveFloor: 10,
  /** 每個角色到第 30／60／100 波: all damage more, by the highest wave the character reached. */
  waveMore: { 30: 0.05, 60: 0.1, 100: 0.15 },
} as const;

export type LegacyWaveMark = 0 | keyof typeof LEGACY_RULES.waveMore;

/** What the bonus is computed from: the account's milestones. */
export interface LegacyInput {
  /** Some character has prestiged. */
  readonly firstPrestige: boolean;
  /** Each character's highest milestone wave (30, 60, 100), else 0. */
  readonly waves: readonly LegacyWaveMark[];
}

/** A run's legacy bonus: `more` values (0 = none) and the lowest start wave allowed. */
export interface LegacyBonus {
  readonly shardMore: number;
  readonly damageMore: number;
  readonly startWaveFloor: number;
}

/** No legacy: a new account's, and every caller's that passes none. */
export const NO_LEGACY: LegacyBonus = { shardMore: 0, damageMore: 0, startWaveFloor: 1 };

/**
 * The bonus of `input`: each character's wave milestone an independent damage more (they
 * multiply: four characters at wave 100 give 1.15⁴ ≈ ×1.75), and the first prestige's shards and
 * start wave floor.
 */
export function legacyBonus(input: LegacyInput): LegacyBonus {
  let damage = 1;
  for (const wave of input.waves) if (wave !== 0) damage *= 1 + LEGACY_RULES.waveMore[wave];
  return {
    shardMore: input.firstPrestige ? LEGACY_RULES.shardMore : 0,
    damageMore: damage - 1,
    startWaveFloor: input.firstPrestige ? LEGACY_RULES.startWaveFloor : 1,
  };
}

/** The highest milestone wave at or below `bestWave`, else 0. */
export function legacyWaveMark(bestWave: number): LegacyWaveMark {
  return bestWave >= 100 ? 100 : bestWave >= 60 ? 60 : bestWave >= 30 ? 30 : 0;
}
