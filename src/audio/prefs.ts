/**
 * The mute choice, the music switch and the two volume levels, kept per device in the page's
 * key-value store (localStorage through src/platform's openKeyValueStore, an in-memory map where
 * the page may not use it), not in the save: save v2's account settings are a strict schema, and
 * a sound setting is no progress.
 */

import type { KeyValueStore } from '../platform/analytics';

export const MUTED_KEY = 'bc-incremental.audio.muted';

export function readMuted(store: KeyValueStore): boolean {
  try {
    return store.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeMuted(store: KeyValueStore, muted: boolean): void {
  try {
    store.setItem(MUTED_KEY, muted ? '1' : '0');
  } catch {
    // Private mode or a full quota: the choice lasts for the session.
  }
}

export const MUSIC_KEY = 'bc-incremental.audio.music';

/** Whether music plays: on unless this device turned it off. */
export function readMusicOn(store: KeyValueStore): boolean {
  try {
    return store.getItem(MUSIC_KEY) !== '0';
  } catch {
    return true;
  }
}

export function writeMusicOn(store: KeyValueStore, on: boolean): void {
  try {
    store.setItem(MUSIC_KEY, on ? '1' : '0');
  } catch {
    // Private mode or a full quota: the choice lasts for the session.
  }
}

export const SFX_VOLUME_KEY = 'bc-incremental.audio.sfxVolume';
export const MUSIC_VOLUME_KEY = 'bc-incremental.audio.musicVolume';

/** A volume slider's level: a whole percent of the mix's own level, 0 to 100. */
export function clampLevel(level: number): number {
  return Number.isFinite(level) ? Math.round(Math.min(100, Math.max(0, level))) : 100;
}

/** The level this device chose under `key`; 100, the mix as made, until it chooses. */
export function readLevel(store: KeyValueStore, key: string): number {
  try {
    const text = store.getItem(key);
    return text === null || text.trim() === '' ? 100 : clampLevel(Number(text));
  } catch {
    return 100;
  }
}

export function writeLevel(store: KeyValueStore, key: string, level: number): void {
  try {
    store.setItem(key, String(clampLevel(level)));
  } catch {
    // Private mode or a full quota: the choice lasts for the session.
  }
}

/** A bus's gain at `level`, `full` being its gain at 100 (DEFAULT_VOLUME, DEFAULT_MUSIC_VOLUME). */
export function levelVolume(level: number, full: number): number {
  return (full * clampLevel(level)) / 100;
}
