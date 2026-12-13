/**
 * The game page's locale: `?lang=` in the page URL, else the language the player picked on the
 * select screen, else Steam's language for the game (the Steam build), else the browser's (the
 * OS language in the Steam build's Electron shell), else English.
 */

import { isLocale, pickLocale, steamLocale } from '../../i18n';
import type { Locale } from '../../i18n';
import { NATIVE_BRIDGE_KEY } from '../../platform/steam/bridge';

/** The localStorage key of the picked language (per profile folder in the Steam build). */
export const LOCALE_KEY = 'bc-incremental.locale';

export interface LocaleSources {
  /** `?lang=`, if any. */
  readonly url: string | null;
  /** The stored pick, if any. */
  readonly picked: string | null;
  /** Steam's API language name (e.g. `schinese`), if Steam runs. */
  readonly steam: string | null;
  /** navigator.languages, in preference order. */
  readonly browser: readonly string[];
}

export function chooseLocale(sources: LocaleSources): Locale {
  if (sources.url !== null && isLocale(sources.url)) return sources.url;
  if (sources.picked !== null && isLocale(sources.picked)) return sources.picked;
  const steam = sources.steam === null ? null : steamLocale(sources.steam);
  return steam ?? pickLocale(sources.browser);
}

/** Steam's language for the game from the Steam build's bridge; null on the web or without Steam. */
export function bridgeSteamLanguage(global: object): string | null {
  try {
    const bridge: unknown = Reflect.get(global, NATIVE_BRIDGE_KEY);
    if (typeof bridge !== 'object' || bridge === null) return null;
    const steamInfo: unknown = Reflect.get(bridge, 'steamInfo');
    if (typeof steamInfo !== 'function') return null;
    const info: unknown = steamInfo.call(bridge);
    if (typeof info !== 'object' || info === null) return null;
    const steam: unknown = Reflect.get(info, 'steam');
    if (typeof steam !== 'object' || steam === null || Reflect.get(steam, 'ok') !== true) {
      return null;
    }
    const language: unknown = Reflect.get(steam, 'language');
    return typeof language === 'string' && language !== '' ? language : null;
  } catch {
    return null;
  }
}

/** The stored pick; null when storage is unavailable. */
export function readPickedLocale(storage: () => Storage): string | null {
  try {
    return storage().getItem(LOCALE_KEY);
  } catch {
    return null;
  }
}

/** Stores the pick; false when storage is unavailable. */
export function storePickedLocale(storage: () => Storage, locale: Locale): boolean {
  try {
    storage().setItem(LOCALE_KEY, locale);
    return true;
  } catch {
    return false;
  }
}
