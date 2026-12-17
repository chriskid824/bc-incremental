/**
 * The talent web's zoom level (遠景, 中景, 近景), kept per device in the page's key-value store
 * like the sound settings (src/audio/prefs.ts), not in the save: it is a view choice, not
 * progress. Near until the player picks another.
 */

import type { KeyValueStore } from '../../platform/analytics';
import { parseZoomLevel } from '../../ui/v3/zoom';
import type { ZoomLevel } from '../../ui/v3/zoom';

export const WEB_ZOOM_KEY = 'bc-incremental.web.zoom';

export function readWebZoom(store: KeyValueStore): ZoomLevel {
  try {
    return parseZoomLevel(store.getItem(WEB_ZOOM_KEY), 2);
  } catch {
    return 2;
  }
}

export function writeWebZoom(store: KeyValueStore, level: ZoomLevel): void {
  try {
    store.setItem(WEB_ZOOM_KEY, String(level));
  } catch {
    // Private mode or a full quota: the level lasts for the session.
  }
}
