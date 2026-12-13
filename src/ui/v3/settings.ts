/**
 * The settings panel (the launch audit of 2026-12-13): fullscreen, 減少動態效果 (no screen shake
 * or hit-stop), the sound and music switches with their volumes, the language, and 離開遊戲 where
 * the game can quit itself (the Steam build). The page (src/app/v3/game.ts) opens it from the ⚙
 * button on the select screen, the talent web and the run's bar, and keeps every choice per
 * device (src/audio/prefs.ts, src/app/v3/prefs.ts; the shell keeps fullscreen). Closed by its
 * button, Escape or a click outside. While it is open no key reaches the game: the page's
 * shortcuts and the screens' own listen on the window and the document, so the panel stops every
 * key inside it, and at the window, before anything else hears it, every key from outside it.
 */

import { t } from '../../i18n';
import type { Locale } from '../../i18n';
import { el } from '../style';
import { languageSelect } from './language';

export interface SettingsValues {
  readonly fullScreen: boolean;
  readonly reducedMotion: boolean;
  readonly sound: boolean;
  /** 0 to 100. */
  readonly soundLevel: number;
  readonly music: boolean;
  /** 0 to 100. */
  readonly musicLevel: number;
}

export interface SettingsOptions {
  readonly values: SettingsValues;
  /** Fullscreen as it is now: F11, Alt+Enter or the browser may change it under the open panel. */
  isFullScreen(): boolean;
  onFullScreen(on: boolean): void;
  onReducedMotion(on: boolean): void;
  onSound(on: boolean): void;
  /** As the slider moves. */
  onSoundLevel(level: number): void;
  /** Once the slider is let go: a cue at the new level. */
  onSoundLevelSet(): void;
  onMusic(on: boolean): void;
  onMusicLevel(level: number): void;
  /** The language row; null hides it (during a run, which a switch's reload would end). */
  readonly language: { readonly locale: Locale; onLocale(locale: Locale): void } | null;
  /** 離開遊戲; null hides it (a browser tab, or during a run). */
  readonly quit: (() => void) | null;
  /** After the panel has closed. */
  onClose(): void;
}

/** A slider's step, in percent. */
const LEVEL_STEP = 5;

export class SettingsPanel {
  readonly root: HTMLElement;
  private readonly fullScreen: HTMLInputElement;
  private closed = false;
  /** Keys inside the panel: its controls take them, nothing past it does. */
  private readonly keepKeys = (event: KeyboardEvent): void => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      this.close();
    }
  };
  /** Keys from outside the panel (the focus left it): heard by no one. */
  private readonly catchKeys = (event: KeyboardEvent): void => {
    if (event.target instanceof Node && this.root.contains(event.target)) return;
    event.stopPropagation();
    event.preventDefault();
    if (event.key === 'Escape') this.close();
    else this.root.focus();
  };
  private readonly onResize = (): void => {
    this.fullScreen.checked = this.options.isFullScreen();
  };

  constructor(
    doc: Document,
    private readonly options: SettingsOptions,
  ) {
    const { values } = options;
    this.root = el(doc, 'div', 'bc-ui bc-settings');
    this.root.tabIndex = -1;
    const panel = el(doc, 'div', 'bc-settings-panel');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', t('settings.title'));

    const head = el(doc, 'div', 'bc-settings-head');
    head.append(el(doc, 'div', 'bc-settings-title', t('settings.title')));
    panel.append(head);

    const display = this.section(doc, panel, t('settings.display'));
    this.fullScreen = this.check(doc, display, t('settings.fullScreen'), values.fullScreen);
    this.fullScreen.addEventListener('change', () => options.onFullScreen(this.fullScreen.checked));
    const motion = this.check(doc, display, t('settings.reducedMotion'), values.reducedMotion);
    motion.addEventListener('change', () => options.onReducedMotion(motion.checked));
    display.append(el(doc, 'div', 'bc-settings-hint', t('settings.reducedMotionHint')));

    // 聲音 is every sound, as the run bar's M; 音樂 the music alone, as its B.
    const audio = this.section(doc, panel, t('settings.audio'));
    const sound = this.check(doc, audio, t('settings.sound'), values.sound);
    const soundLevel = this.slider(doc, audio, t('settings.soundVolume'), values.soundLevel, {
      onLevel: (level) => options.onSoundLevel(level),
      onLevelSet: () => options.onSoundLevelSet(),
    });
    const music = this.check(doc, audio, t('settings.music'), values.music);
    const musicLevel = this.slider(doc, audio, t('settings.musicVolume'), values.musicLevel, {
      onLevel: (level) => options.onMusicLevel(level),
      onLevelSet: () => undefined,
    });
    // A slider rests while what it sets is off.
    const rest = (): void => {
      soundLevel.disabled = !sound.checked;
      musicLevel.disabled = !sound.checked || !music.checked;
    };
    sound.addEventListener('change', () => {
      options.onSound(sound.checked);
      rest();
    });
    music.addEventListener('change', () => {
      options.onMusic(music.checked);
      rest();
    });
    rest();

    const { language } = options;
    if (language !== null) {
      const row = el(doc, 'div', 'bc-settings-row');
      row.append(languageSelect(doc, language.locale, (locale) => language.onLocale(locale)));
      this.section(doc, panel, t('select.language')).append(row);
    }

    const foot = el(doc, 'div', 'bc-settings-foot');
    const { quit } = options;
    if (quit !== null) {
      const button = el(doc, 'button', 'bc-button bc-settings-quit', t('settings.quit'));
      button.type = 'button';
      button.addEventListener('click', () => quit());
      foot.append(button);
    }
    const close = el(doc, 'button', 'bc-button bc-button-primary bc-settings-close');
    close.textContent = t('settings.close');
    close.type = 'button';
    close.addEventListener('click', () => this.close());
    foot.append(close);
    panel.append(foot);

    this.root.append(panel);
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.close();
    });
    this.root.addEventListener('keydown', this.keepKeys);
    const view = doc.defaultView;
    view?.addEventListener('keydown', this.catchKeys, true);
    view?.addEventListener('resize', this.onResize);
  }

  /** Puts the focus in the panel, once the page has shown it. */
  focus(): void {
    this.root.focus();
  }

  /** Closes the panel; the second call does nothing. */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    const view = this.root.ownerDocument.defaultView;
    view?.removeEventListener('keydown', this.catchKeys, true);
    view?.removeEventListener('resize', this.onResize);
    this.root.remove();
    this.options.onClose();
  }

  private section(doc: Document, panel: HTMLElement, title: string): HTMLElement {
    const section = el(doc, 'div', 'bc-settings-section');
    section.append(el(doc, 'div', 'bc-settings-label', title));
    panel.append(section);
    return section;
  }

  /** A switch on its own row, its name beside it; returns its checkbox. */
  private check(doc: Document, parent: HTMLElement, name: string, on: boolean): HTMLInputElement {
    const row = el(doc, 'label', 'bc-settings-row bc-settings-check');
    const box = el(doc, 'input', 'bc-settings-box');
    box.type = 'checkbox';
    box.checked = on;
    row.append(box, el(doc, 'span', 'bc-settings-name', name));
    parent.append(row);
    return box;
  }

  /** A volume row: its name, the slider and its percent; returns the slider. */
  private slider(
    doc: Document,
    parent: HTMLElement,
    name: string,
    level: number,
    on: { onLevel(level: number): void; onLevelSet(): void },
  ): HTMLInputElement {
    const row = el(doc, 'label', 'bc-settings-row bc-settings-level');
    const slider = el(doc, 'input', 'bc-settings-range');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = String(LEVEL_STEP);
    slider.value = String(level);
    const value = el(doc, 'span', 'bc-settings-value', t('settings.percent', { value: level }));
    slider.addEventListener('input', () => {
      const picked = Number(slider.value);
      value.textContent = t('settings.percent', { value: picked });
      on.onLevel(picked);
    });
    slider.addEventListener('change', () => on.onLevelSet());
    row.append(el(doc, 'span', 'bc-settings-name', name), slider, value);
    parent.append(row);
    return slider;
  }
}

/** The ⚙ button that opens the panel: on the select screen, the talent web and the run's bar. */
export function settingsButton(doc: Document, className: string, onOpen: () => void): HTMLElement {
  const button = el(doc, 'button', className, `⚙ ${t('settings.open')}`);
  button.type = 'button';
  button.addEventListener('click', () => onOpen());
  return button;
}
