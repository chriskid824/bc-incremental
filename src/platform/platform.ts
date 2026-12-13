/**
 * The platform aggregate (docs/ARCHITECTURE.md §7, without `ads` until a portal needs it: docs/v3
 * C9 design §1.1, C9/F8). A page gets one Platform from createPlatform (./index.ts), chosen when
 * the build is made: the web build's (./web.ts) or the Steam build's renderer half
 * (./steam/index.ts).
 */

import type { Achievements } from './achievements';
import type { Analytics, KeyValueStore } from './analytics';
import type { SaveStorage } from './storage';

export type PlatformId = 'web' | 'steam';

/**
 * The game's window, for the settings panel: the Steam shell's (electron/main.ts), or the
 * browser's Fullscreen API on the web.
 */
export interface GameWindow {
  /** Whether the game fills the screen now; false when the platform cannot tell. */
  isFullScreen(): boolean;
  /**
   * Asks for fullscreen on or off. The shell remembers the choice for the next start; a browser
   * honours it only during a click, and may refuse.
   */
  setFullScreen(on: boolean): void;
  /** Closes the game; null where the page cannot (a browser tab). */
  readonly quit: (() => void) | null;
}

export interface Platform {
  readonly id: PlatformId;
  readonly storage: SaveStorage;
  readonly achievements: Achievements;
  readonly analytics: Analytics;
  readonly window: GameWindow;
}

/**
 * ARCH §9's per-build rule: whether this build may send playtest events to the cloud at all, and
 * whether it sends before the player chooses.
 */
export interface AnalyticsPolicy {
  readonly cloud: boolean;
  readonly sendByDefault: boolean;
}

export interface PlatformSetup {
  /**
   * The web build's localStorage prefix for the save slots (`?hive`'s, src/app/devFlags.ts, and
   * C8.3's v2 page), or the player's own when omitted. The Steam build's file storage ignores it.
   */
  readonly savePrefix?: string;
  /** Builds the analytics under the build's policy; the Firestore wiring stays in src/app. */
  readonly analytics: (policy: AnalyticsPolicy) => Analytics;
}

/**
 * The page's localStorage. Reading it throws where the page may not use storage (blocked site
 * data, a sandboxed frame); outside a browser, where there is none, it throws too.
 */
export function pageLocalStorage(): Storage {
  const storage: Storage | undefined = globalThis.localStorage;
  if (storage === undefined) throw new Error('This page has no localStorage');
  return storage;
}

/** `localStorage` as a KeyValueStore, or an in-memory map when reading it throws. */
export function openKeyValueStore(localStorage: () => Storage = pageLocalStorage): KeyValueStore {
  try {
    return localStorage();
  } catch {
    const map = new Map<string, string>();
    return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
  }
}

/** The part of a page's document that browserGameWindow uses (its Fullscreen API). */
export interface FullscreenDocument {
  readonly fullscreenElement: unknown;
  readonly documentElement: { requestFullscreen?(): Promise<void> };
  exitFullscreen?(): Promise<void>;
}

/**
 * The browser's GameWindow over `doc`'s Fullscreen API (the page's document when omitted): no
 * quit, since a tab cannot close itself. A browser without the API, or one that refuses, leaves
 * the page as it was.
 */
export function browserGameWindow(
  doc: () => FullscreenDocument | undefined = pageDocument,
): GameWindow {
  return {
    isFullScreen: () => {
      const page = doc();
      return page !== undefined && (page.fullscreenElement ?? null) !== null;
    },
    setFullScreen: (on) => {
      const page = doc();
      if (page === undefined) return;
      try {
        let asked: Promise<void> | undefined;
        if (on) asked = page.documentElement.requestFullscreen?.();
        else if ((page.fullscreenElement ?? null) !== null) asked = page.exitFullscreen?.();
        void asked?.catch(() => undefined);
      } catch {
        // A refusal thrown at once: the page stays as it was.
      }
    },
    quit: null,
  };
}

/** The page's document; undefined outside a browser (the tests in Node). */
function pageDocument(): FullscreenDocument | undefined {
  const doc: unknown = Reflect.get(globalThis, 'document');
  return typeof doc === 'object' && doc !== null ? (doc as FullscreenDocument) : undefined;
}
