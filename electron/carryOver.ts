/**
 * The demo's save carried over to the full game (promised on the demo's Steam page): at the full
 * game's start, before the save files open, a saves folder that holds neither slot gets a copy of
 * the demo's slots from the demo's own folder (appData/archefuse-demo/saves, ./release.ts). The
 * demo's profile is the full game's format, and the full scope holds all of the demo's content,
 * so the page loads it as it is.
 *
 * It copies only into an empty folder, so it never writes over a full-game save: a second start,
 * or a PC where Steam Cloud has already brought the full game's saves down, finds a slot there and
 * copies nothing. The demo's files are only read. Each slot is copied to `<slot>.json.tmp` and
 * renamed, as ./saveFiles.ts writes, so a failed copy leaves no torn slot behind. Never throws.
 */

import * as fs from 'node:fs';
import { join } from 'node:path';
import { SAVE_SLOTS, TEMP_SUFFIX } from './saveFiles';

export type CarryOverResult =
  | { readonly kind: 'copied'; readonly slots: readonly string[] }
  | { readonly kind: 'has-saves' }
  | { readonly kind: 'no-demo-saves' }
  | { readonly kind: 'failed'; readonly reason: string };

/** The node:fs calls the copy uses; the tests pass failing ones. */
export type CarryOverOps = Pick<
  typeof fs,
  'copyFileSync' | 'existsSync' | 'mkdirSync' | 'renameSync' | 'rmSync'
>;

const fileOf = (dir: string, slot: string): string => join(dir, `${slot}.json`);

/** Copies the demo's slots into `fullDir` if `fullDir` holds neither slot (module comment). */
export function carryOverDemoSaves(
  demoDir: string,
  fullDir: string,
  ops: CarryOverOps = fs,
): CarryOverResult {
  try {
    if (SAVE_SLOTS.some((slot) => ops.existsSync(fileOf(fullDir, slot)))) {
      return { kind: 'has-saves' };
    }
    const slots = SAVE_SLOTS.filter((slot) => ops.existsSync(fileOf(demoDir, slot)));
    // Without the demo's main slot there is no progress to carry (a backup alone is not one).
    if (!slots.includes('main')) return { kind: 'no-demo-saves' };
    ops.mkdirSync(fullDir, { recursive: true });
    // backup first, so main, the slot the page reads, lands last.
    for (const slot of [...slots].reverse()) {
      const target = fileOf(fullDir, slot);
      const temp = target + TEMP_SUFFIX;
      try {
        ops.copyFileSync(fileOf(demoDir, slot), temp);
        ops.renameSync(temp, target);
      } catch (error) {
        ops.rmSync(temp, { force: true });
        throw error;
      }
    }
    return { kind: 'copied', slots };
  } catch (error) {
    return { kind: 'failed', reason: error instanceof Error ? error.message : String(error) };
  }
}

/** One line for the terminal log. */
export function carryOverLine(result: CarryOverResult): string {
  switch (result.kind) {
    case 'copied':
      return `[saves] carried the demo's ${result.slots.join(' and ')} slot(s) over`;
    case 'has-saves':
      return '[saves] full-game saves present; demo carry-over skipped';
    case 'no-demo-saves':
      return '[saves] no demo save to carry over';
    case 'failed':
      return `[saves] demo carry-over failed: ${result.reason}`;
  }
}
