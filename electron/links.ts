/**
 * Where the shell sends a link the game page opens (./main.ts' window-open handler). A Steam store
 * page goes to the Steam client while Steam runs, where the player is signed in and can wishlist:
 * `steam://openurl/<url>` opens it there. Any other https page, and a store page without Steam or
 * whose steam:// address fails, goes to the player's browser; anything else goes nowhere.
 */

import { STEAM_STORE_ORIGIN } from '../src/platform/storePage';

/** The addresses to try for `url`, in order; empty for a link the shell refuses. */
export function linkTargets(url: string, steamRunning: boolean): readonly string[] {
  let page: URL;
  try {
    page = new URL(url);
  } catch {
    return [];
  }
  if (page.protocol !== 'https:') return [];
  return steamRunning && page.origin === STEAM_STORE_ORIGIN
    ? [`steam://openurl/${page.href}`, page.href]
    : [page.href];
}

/** Opens the first of `targets` that `open` accepts; whether one did. */
export async function openFirst(
  targets: readonly string[],
  open: (target: string) => Promise<void>,
): Promise<boolean> {
  for (const target of targets) {
    try {
      await open(target);
      return true;
    } catch {
      // Nothing on this PC opens it: the next one.
    }
  }
  return false;
}
