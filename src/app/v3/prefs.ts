/**
 * The settings panel's 減少動態效果 (no screen shake, no hit-stop; docs/ARCHITECTURE.md §10.3),
 * kept per device beside the sound choices (src/audio/prefs.ts), not in the save. Until this
 * device chooses, it follows the system's own reduce-motion setting.
 */

import type { KeyValueStore } from '../../platform/analytics';

export const REDUCED_MOTION_KEY = 'bc-incremental.motion.reduced';

/** This device's choice, else `system` (the OS asks apps for less motion). */
export function readReducedMotion(store: KeyValueStore, system: boolean): boolean {
  try {
    const stored = store.getItem(REDUCED_MOTION_KEY);
    return stored === null ? system : stored === '1';
  } catch {
    return system;
  }
}

export function writeReducedMotion(store: KeyValueStore, on: boolean): void {
  try {
    store.setItem(REDUCED_MOTION_KEY, on ? '1' : '0');
  } catch {
    // Private mode or a full quota: the choice lasts for the session.
  }
}

/** The part of a page's window that systemReducedMotion reads (no DOM types: tests run in Node). */
export interface MediaView {
  matchMedia(query: string): { readonly matches: boolean };
}

/** Whether the system asks for reduced motion; false where the page cannot tell. */
export function systemReducedMotion(view: MediaView | undefined): boolean {
  try {
    return view?.matchMedia('(prefers-reduced-motion: reduce)').matches === true;
  } catch {
    return false;
  }
}
