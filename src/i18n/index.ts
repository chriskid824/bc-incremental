/**
 * Player-visible text (docs/ARCHITECTURE.md §13). en.json and web.en.json, the v3 web's text
 * (docs/v3 C6 design D22, F22), are the source of keys and of the MessageKey type; no key is in
 * both. Every other locale must define every key, which the compiler checks below and
 * i18n.test.ts checks for extra keys and placeholders. Templates use `{name}` placeholders;
 * format numbers (src/core/format.ts) before passing them in.
 */

import de from './de.json';
import en from './en.json';
import es from './es.json';
import fr from './fr.json';
import ja from './ja.json';
import ko from './ko.json';
import pl from './pl.json';
import ptBR from './pt-BR.json';
import ru from './ru.json';
import webDe from './web.de.json';
import webEn from './web.en.json';
import webEs from './web.es.json';
import webFr from './web.fr.json';
import webJa from './web.ja.json';
import webKo from './web.ko.json';
import webPl from './web.pl.json';
import webPtBR from './web.pt-BR.json';
import webRu from './web.ru.json';
import webZhCN from './web.zh-CN.json';
import webZhTW from './web.zh-TW.json';
import zhCN from './zh-CN.json';
import zhTW from './zh-TW.json';

const EN = { ...en, ...webEn };

export type MessageKey = keyof typeof EN;
export type Messages = Readonly<Record<MessageKey, string>>;
export type MessageValues = Readonly<Record<string, string | number>>;

/**
 * The shipped locales, in the order the language picker lists them: Steam's ten most used
 * languages (Steam Hardware & Software Survey, November 2026) plus Traditional Chinese.
 */
export const LOCALES = [
  'en',
  'zh-TW',
  'zh-CN',
  'ja',
  'ko',
  'ru',
  'de',
  'fr',
  'es',
  'pt-BR',
  'pl',
] as const;
export type Locale = (typeof LOCALES)[number];

/**
 * The locales the text is written in; the others are translated from en. The content rules
 * that read a language's own conventions (V20's zh-TW fusion names) and the text tests read these.
 */
export const SOURCE_LOCALES = ['en', 'zh-TW'] as const satisfies readonly Locale[];
export type SourceLocale = (typeof SOURCE_LOCALES)[number];

/**
 * Each locale's own name for itself, as the language picker shows it. An autonym reads the same
 * in every locale, so it is not a message key.
 */
export const LOCALE_NAMES: Readonly<Record<Locale, string>> = {
  en: 'English',
  'zh-TW': '繁體中文',
  'zh-CN': '简体中文',
  ja: '日本語',
  ko: '한국어',
  ru: 'Русский',
  de: 'Deutsch',
  fr: 'Français',
  es: 'Español',
  'pt-BR': 'Português (Brasil)',
  pl: 'Polski',
};

export const MESSAGES: Readonly<Record<Locale, Messages>> = {
  en: EN,
  'zh-TW': { ...zhTW, ...webZhTW },
  'zh-CN': { ...zhCN, ...webZhCN },
  ja: { ...ja, ...webJa },
  ko: { ...ko, ...webKo },
  ru: { ...ru, ...webRu },
  de: { ...de, ...webDe },
  fr: { ...fr, ...webFr },
  es: { ...es, ...webEs },
  'pt-BR': { ...ptBR, ...webPtBR },
  pl: { ...pl, ...webPl },
};

export function isLocale(tag: string): tag is Locale {
  return (LOCALES as readonly string[]).includes(tag);
}

let current: Locale = 'en';

export function setLocale(locale: Locale): void {
  current = locale;
}

export function getLocale(): Locale {
  return current;
}

/** Whether `key` is a known message key, e.g. a nameKey from game data. */
export function isMessageKey(key: string): key is MessageKey {
  return Object.hasOwn(EN, key);
}

/** The message in the current locale, with its placeholders filled. */
export function t(key: MessageKey, values?: MessageValues): string {
  const template = MESSAGES[current][key];
  return values === undefined ? template : fill(template, values);
}

/** Replaces each `{name}` in the template with the matching value; unknown ones stay. */
export function fill(template: string, values: MessageValues): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key];
    return value === undefined ? match : String(value);
  });
}

/**
 * The first supported locale among language tags in preference order (navigator.languages):
 * Traditional Chinese tags map to zh-TW, other Chinese to zh-CN, any Spanish to es and any
 * Portuguese to pt-BR; null when none is supported.
 */
export function matchLocale(tags: readonly string[]): Locale | null {
  for (const tag of tags) {
    const lower = tag.toLowerCase();
    const primary = lower.split('-')[0];
    if (primary === 'zh') {
      return /^zh-(tw|hk|mo|hant)(-|$)/.test(lower) ? 'zh-TW' : 'zh-CN';
    }
    if (primary === 'pt') return 'pt-BR';
    if (primary !== undefined && isLocale(primary)) return primary;
  }
  return null;
}

/** matchLocale, falling back to English. */
export function pickLocale(tags: readonly string[]): Locale {
  return matchLocale(tags) ?? 'en';
}

/**
 * Steam's API language names (ISteamApps::GetCurrentGameLanguage, the language the player set
 * for the game in Steam) that a shipped locale covers.
 */
const STEAM_LANGUAGES: Readonly<Record<string, Locale>> = {
  english: 'en',
  tchinese: 'zh-TW',
  schinese: 'zh-CN',
  japanese: 'ja',
  koreana: 'ko',
  russian: 'ru',
  german: 'de',
  french: 'fr',
  spanish: 'es',
  latam: 'es',
  brazilian: 'pt-BR',
  portuguese: 'pt-BR',
  polish: 'pl',
};

/** The locale for Steam's game language, or null when no shipped locale covers it. */
export function steamLocale(language: string): Locale | null {
  return Object.hasOwn(STEAM_LANGUAGES, language) ? (STEAM_LANGUAGES[language] ?? null) : null;
}
