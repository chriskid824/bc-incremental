/**
 * Entry point of the v3 game page (game.html): the locale (./locale.ts), the
 * PixiJS application, the registered v3 content and the save v2 store, then the page itself
 * (game.ts). The M1 page (index.html, src/app/main.ts) is a separate entry and unchanged.
 */

import { Application } from 'pixi.js';
import { loadContent } from '../../data/web';
import { setLocale, t } from '../../i18n';
import type { Locale } from '../../i18n';
import { pageLocalStorage } from '../../platform/platform';
import { COLORS } from '../../render/palette';
import { injectStyle } from '../../ui/style';
import { injectGameStyle } from '../../ui/v3/gameStyle';
import { GamePage } from './game';
import { bridgeSteamLanguage, chooseLocale, readPickedLocale, storePickedLocale } from './locale';
import { openGameServices } from './store';

/**
 * Stores the player's pick and reloads the page in it. `?lang=` would win, so it is dropped first
 * with replaceState: the Steam shell blocks every navigation (electron/main.ts, will-navigate),
 * and a reload is the one way to restart the page there.
 */
function switchLocale(locale: Locale): void {
  storePickedLocale(pageLocalStorage, locale);
  const url = new URL(window.location.href);
  if (url.searchParams.has('lang')) {
    url.searchParams.delete('lang');
    window.history.replaceState(window.history.state, '', url.href);
  }
  window.location.reload();
}

function showFatal(root: HTMLElement, error: unknown): void {
  console.error(error);
  const message = error instanceof Error ? error.message : String(error);
  const box = document.createElement('div');
  box.className = 'bc-error';
  box.textContent = t('error.init', { message });
  root.replaceChildren(box);
}

async function main(root: HTMLElement, locale: Locale): Promise<void> {
  injectStyle(document);
  injectGameStyle(document);
  const app = new Application();
  await app.init({
    resizeTo: window,
    background: COLORS.background,
    antialias: true,
    autoDensity: true,
    resolution: window.devicePixelRatio,
  });
  root.appendChild(app.canvas);
  const content = loadContent();
  const services = openGameServices(content);
  const page = new GamePage({
    root,
    app,
    locale,
    content,
    store: services.store,
    achievements: services.achievements,
    window: services.window,
    onLocale: switchLocale,
  });
  page.start();
}

const locale = chooseLocale({
  url: new URLSearchParams(window.location.search).get('lang'),
  picked: readPickedLocale(pageLocalStorage),
  steam: bridgeSteamLanguage(window),
  browser: navigator.languages.length > 0 ? navigator.languages : [navigator.language],
});
setLocale(locale);
document.documentElement.lang = locale;

const root = document.getElementById('app');
if (root === null) throw new Error('Missing #app element');
main(root, locale).catch((error: unknown) => showFatal(root, error));
