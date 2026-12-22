/**
 * FAILs accepted on purpose (docs/v3 C10 design §1.4): a check's FAIL whose key is here prints
 * `FAIL (accepted: <reason>)` and does not fail the run. Fusion strength reads
 * content.acceptedFails instead (src/data/fusion/overrides.ts' ACCEPTED_FAILS; C6F F21).
 */

import type { CheckResult } from './types';

/** The key of a check's result: `${id}:${subject}`, e.g. 'pacing:fire @ 10 min'. */
export const acceptedKey = (result: Pick<CheckResult, 'id' | 'subject'>): string =>
  `${result.id}:${result.subject}`;

/** `table` as it is; throws for an entry whose reason is empty or blank. */
export function acceptedFails(
  table: Readonly<Record<string, string>>,
): Readonly<Record<string, string>> {
  for (const [key, reason] of Object.entries(table)) {
    if (reason.trim() === '') {
      throw new Error(`Accepted check FAIL '${key}' has no reason: give one, or drop the entry`);
    }
  }
  return table;
}

/** Accepted FAILs by acceptedKey, each with its reason; checked when this module loads. */
export const ACCEPTED_CHECK_FAILS: Readonly<Record<string, string>> = acceptedFails({
  // B2 (PR #6) lands the real prestige: 熔核 sessions now prestige at about 45 min and climb back
  // from wave 1, so the 60-min front reads the climb. B1 owns the economy and re-tunes it
  // against the hook, then drops this entry (蜂巢 passes at 60 min since E5).
  'pacing:fire @ 60 min':
    'real prestige landed in PR #6; post-prestige climb back to be re-tuned by B1',
  // B3 (PR #8) adds 霜晶. Its late runs never died: they ran out of the 180 s run cap, because
  // every fan round aimed at the nearest enemy even while a cone in flight would kill it, so a
  // faster fan only wasted cones. B5 fixes the aim (fanTarget) and puts +70% more rounds on each
  // chain's first and last ascendancy node: 180 min now passes (60), 300 min reads ~74 of 100.
  // Its first run also lasts to wave 5 on the faster fan.
  'pacing:ice @ 0 min':
    'B3: the faster fan (3.4 rounds/s since B5 aims past doomed enemies) holds the first waves; first run reaches wave 5',
  'pacing:ice @ 60 min': 'B3: post-prestige climb back, as fire @ 60 min',
  'pacing:ice @ 300 min':
    'B5: fan aim fix + ascendancy rate lift 霜晶 from ~48 to ~74 at 300 min; rest pending Hoshi',
  // The median front at 30 min is 24.5 (霜晶 22, 蜂巢 23.5, 雷塔 25.5). 熔核's 27 sat 10 % above it;
  // its 29 since 2026-12-22 (瘟疫's fill, 無盡烈焰 at ×2.5) sits 18 % above, one wave under the
  // pacing curve's 30 at 40 min.
  'newbie:all @ 30 min':
    '熔核 at 29 runs 18 % ahead of the median 24.5 at 30 min, on its way to the curve’s 30 at 40 min; the other three lag there; re-tune with the late game',
  // B4 adds 雷塔. Its signature arc reaches the back rows from the first wave, so its first run,
  // with no node, lasts to wave 5-6 (as 霜晶's faster fan), and its 60-min front reads the
  // post-prestige climb back, as 熔核's and 霜晶's.
  'pacing:lightning @ 0 min':
    'B4: the arc reaches the back rows from wave 1; first run reaches wave 5-6, as ice @ 0 min',
  'pacing:lightning @ 60 min': 'B4: post-prestige climb back, as fire @ 60 min',
  // bfb07af's bot fix: default shares greedy's memory, so once the preset order runs out it keeps
  // buying instead of stalling, and 蜂巢's sessions reach a median of about wave 84-87 at 180 min
  // (66.5-70.5 before). The game did not change. Hoshi's 11-05 answer keeps the numbers until the
  // post-prestige run is redesigned after the Demo (before B5); that work drops this entry.
  'pacing:summon @ 180 min':
    'default bot stopped stalling (bfb07af); post-prestige pacing re-tuned after the Demo',
  // Hoshi 2026-12-13: a stronger early 蜂巢 (its 6 starter nodes could not beat wave 5's elite)
  // and drones at the enemy nearest them (92bd2ac, with 98ceeba's engineer speed ranks). Its
  // first run now lasts to wave 5, as 霜晶's and 雷塔's do. Its 10-min front, 18 after 98ceeba,
  // is back to 17 within its band with the turret at 75%, but it lifts the median front to 15.5,
  // under which 熔核's 13.5 sits 12.9 % (熔核 has the same wave-5 wall; Hoshi has not asked).
  'pacing:summon @ 0 min':
    'Hoshi 2026-12-13: drones at their nearest enemy clear the first waves; first run reaches wave 5, as ice and lightning @ 0 min',
  'newbie:all @ 10 min':
    'Hoshi 2026-12-13: 蜂巢 at 17 lifts the median to 15.5, 12.9 % over 熔核’s 13.5; 熔核’s own early wall is not re-tuned yet',
  // 霜晶's late sessions buy the summon outer, whose granted drones (僚機) pick their nearest enemy
  // too since 92bd2ac: its 180-min median moves a wave either way (60 to 59 here, 63.5 to 64.5
  // over npm run balance's 4 sessions), at the edge of its band (59.5).
  'pacing:ice @ 180 min':
    '92bd2ac: the granted drones’ nearest pick moves 霜晶’s 180-min median 60 to 59, at the band’s edge; granted drones re-tuned with the full game',
});
