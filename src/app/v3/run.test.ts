import { describe, expect, it } from 'vitest';
import { add, toNumber, ZERO } from '../../core/num';
import { characterGameData } from '../../data';
import { stdHp } from '../../data/curve';
import { assembleWeb, DEMO_SCOPE_A, FULL_SCOPE, loadContent } from '../../data/web';
import { defaultProgress, emptyProgress } from '../../meta/web';
import type { CharacterProgress } from '../../meta/web';
import { CharacterRunState, maxStartWave, runSeed, startWaveOf, storedPick } from './run';

const web = assembleWeb(loadContent(), 'fire', FULL_SCOPE);
const fresh = emptyProgress('fire');
const reached = (cycleBest: number): CharacterProgress => ({
  ...fresh,
  cycleBest,
  bestWave: cycleBest,
});

describe('start waves', () => {
  it('starts a fresh character at wave 1', () => {
    expect(maxStartWave(web, fresh)).toBe(1);
    expect(startWaveOf(web, fresh, null)).toBe(1);
    expect(startWaveOf(web, fresh, 7)).toBe(1);
  });

  it('follows the highest allowed wave on null and clamps a pick into range', () => {
    const progress = reached(40);
    const max = maxStartWave(web, progress);
    expect(max).toBeGreaterThan(1);
    expect(startWaveOf(web, progress, null)).toBe(max);
    expect(startWaveOf(web, progress, 3)).toBe(3);
    expect(startWaveOf(web, progress, max + 10)).toBe(max);
    expect(startWaveOf(web, progress, 0)).toBe(1);
    expect(storedPick(web, progress, max)).toBeNull();
    expect(storedPick(web, progress, 2)).toBe(2);
  });
});

describe("the Demo's wave cap (DEMO_SCOPE_A)", () => {
  const demo = assembleWeb(loadContent(), 'fire', DEMO_SCOPE_A);

  it('caps the start-wave picker and the run at wave 40', () => {
    const far = reached(100);
    expect(maxStartWave(web, far)).toBeGreaterThan(40);
    expect(maxStartWave(demo, far)).toBe(40);
    expect(startWaveOf(demo, far, null)).toBe(40);
    expect(startWaveOf(demo, far, 90)).toBe(40);
    const run = new CharacterRunState(demo, far, startWaveOf(demo, far, null), characterGameData());
    expect(run.config.waveCap).toBe(40);
    expect(new CharacterRunState(web, far, 1, characterGameData()).config.waveCap).toBeUndefined();
  });
});

describe('熔核 with its preset build', () => {
  /**
   * What a run from wave 14 (half of wave 28, the start its hour-long session has) deals, over
   * what it killed at the last wave's standard HP.
   */
  const dealtPerHp = (ranks: CharacterProgress['ranks']): number => {
    const progress = { ...reached(28), ranks };
    const run = new CharacterRunState(web, progress, 14, characterGameData());
    while (!run.finished) run.step();
    const { damageBySource, highestWaveReached, kills } = run.sim.result();
    const dealt = Object.values(damageBySource).reduce((sum, damage) => add(sum, damage), ZERO);
    return toNumber(dealt) / (kills * stdHp(highestWaveReached));
  };

  it('deals about what there is to kill, however far 瘟疫 carries uncapped burns', () => {
    const { ranks } = defaultProgress(web, { singularityBeaten: false });
    // 無盡烈焰 lifts the stack cap and 瘟疫 hands 40% of a dead enemy's burn to everyone near it;
    // without its fill, and 火毒's, the total grew × 1.4 a death, to 10^14 and beyond.
    expect(ranks).toHaveProperty(['fire.center.main.eternal-flame'], 1);
    expect(ranks).toHaveProperty(['fire.center.spread.pandemic'], 1);
    expect(dealtPerHp(ranks)).toBeLessThan(5);
  }, 30_000);
});

describe('CharacterRunState', () => {
  it('seeds by character and run count', () => {
    expect(runSeed(fresh)).toBe(runSeed(emptyProgress('fire')));
    expect(runSeed({ ...fresh, runs: 1 })).not.toBe(runSeed(fresh));
  });

  it('plays a fresh run to its end and settles it on the progress it started from', () => {
    const run = new CharacterRunState(web, fresh, 1, characterGameData());
    expect(run.number).toBe(1);
    expect(() => run.finish()).toThrow();
    for (let i = 0; i < 200_000 && !run.finished; i++) run.step();
    const finished = run.finish();
    expect(finished.progress.runs).toBe(1);
    expect(finished.progress.bestWave).toBe(finished.result.highestWaveReached);
    expect(finished.killedByBullet).toBe(
      finished.result.endReason === 'death' && run.fatalBlow === 'bullet',
    );
    expect(finished.killedByReflect).toBe(
      finished.result.endReason === 'death' && run.fatalBlow === 'reflect',
    );
    if (finished.result.endReason === 'death') expect(run.fatalBlow).not.toBeNull();
  }, 30_000);
});
