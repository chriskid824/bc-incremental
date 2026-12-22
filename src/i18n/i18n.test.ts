import { afterEach, describe, expect, it } from 'vitest';
import { characterGameData, loadGameData, reachableEnemies } from '../data';
import { AFFIX_IDS } from '../data/affixes';
import { STAT_IDS } from '../data/stats';
import { TALENTS } from '../data/talents';
import { BANNER_KEYS } from '../ui/banner';
import {
  LOCALE_NAMES,
  LOCALES,
  MESSAGES,
  fill,
  getLocale,
  isMessageKey,
  matchLocale,
  pickLocale,
  setLocale,
  steamLocale,
  t,
} from '.';
import type { MessageKey } from '.';
import en from './en.json';
import webEn from './web.en.json';
import webZhTW from './web.zh-TW.json';
import zhTW from './zh-TW.json';

const placeholders = (template: string): string[] =>
  [...template.matchAll(/\{(\w+)\}/g)].map((match) => match[1] as string).sort();

const keys = Object.keys(MESSAGES.en) as MessageKey[];

describe('messages', () => {
  it.each(LOCALES)('%s has exactly the en keys, non-empty, with the same placeholders', (id) => {
    const messages = MESSAGES[id];
    expect(Object.keys(messages).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect(messages[key].trim(), `${id} ${key}`).not.toBe('');
      expect(placeholders(messages[key]), `${id} ${key}`).toEqual(placeholders(MESSAGES.en[key]));
    }
  });

  it('names every talent', () => {
    for (const node of TALENTS) {
      expect(isMessageKey(node.nameKey), node.nameKey).toBe(true);
      if (node.descKey !== undefined) expect(isMessageKey(node.descKey), node.descKey).toBe(true);
    }
    expect(isMessageKey('talent.missing.name')).toBe(false);
    expect(isMessageKey('toString')).toBe(false);
  });

  it('defines each key in one file: no web key shadows an M1 key (docs/v3 C6 design D22)', () => {
    for (const [m1, web] of [
      [en, webEn],
      [zhTW, webZhTW],
    ] as const) {
      expect(Object.keys(web).filter((key) => Object.hasOwn(m1, key))).toEqual([]);
      expect(Object.keys(web).filter((key) => !key.startsWith('web.'))).toEqual([]);
    }
  });

  it.each(LOCALES)('%s keeps the spaces around what joins a list', (id) => {
    // Planted bug: the joiners trimmed, as ko, de, fr, es and ru had them ("Feuer undEis").
    // A full-width mark carries its own space.
    for (const key of [
      'web.join.list',
      'web.join.and',
      'web.join.clause',
      'web.join.effects',
    ] as const) {
      expect(MESSAGES[id][key], `${id} ${key}`).toMatch(/^( \S+ |\S+ |[、，；・])$/);
    }
  });

  it('labels the ?hive prototype in both locales', () => {
    expect(MESSAGES.en['app.prototype.hive']).toBe('Hive prototype');
    expect(MESSAGES['zh-TW']['app.prototype.hive']).toBe('蜂巢原型');
  });

  it('asks for a restart when a save could not be read, in both locales (the lead’s ruling SR7)', () => {
    expect(MESSAGES.en['save.notice.readFailed']).toBe(
      'Your save could not be read just now. Progress is not saved until you restart the game.',
    );
    expect(MESSAGES['zh-TW']['save.notice.readFailed']).toBe(
      '存檔暫時讀不到。重新啟動遊戲之前，進度不會存下來。',
    );
  });

  it.each(LOCALES)('%s names every stat', (id) => {
    for (const stat of STAT_IDS) {
      const key = `stat.${stat}`;
      expect(isMessageKey(key), key).toBe(true);
      expect(MESSAGES[id][key as MessageKey]?.trim(), `${id} ${key}`).toBeTruthy();
    }
  });

  it.each(LOCALES)('%s names every affix (C7.6)', (id) => {
    for (const affix of AFFIX_IDS) {
      const key = `affix.${affix}.name`;
      expect(isMessageKey(key), key).toBe(true);
      expect(MESSAGES[id][key as MessageKey]?.trim(), `${id} ${key}`).toBeTruthy();
    }
  });

  it.each(LOCALES)(
    '%s has the first-appearance line of every v3 type the waves bring (C7.8)',
    (id) => {
      // The types a v3 run can spawn and an M1 run cannot (docs/v3 C7 design §2.9, ruling P9).
      const m1 = new Set(reachableEnemies(loadGameData()));
      const fresh = reachableEnemies(characterGameData()).filter((enemy) => !m1.has(enemy));
      expect(fresh).toEqual([
        'shielder',
        'regenerator',
        'dasher',
        'shooter',
        'summoner',
        'treasure',
        'onion',
        'brood',
        'prism',
        'singularity',
      ]);
      expect(BANNER_KEYS).toEqual(
        Object.fromEntries(fresh.map((enemy) => [enemy, `banner.enemy.${enemy}`])),
      );
      for (const enemy of fresh) {
        const key = `banner.enemy.${enemy}`;
        expect(isMessageKey(key), key).toBe(true);
        expect(MESSAGES[id][key as MessageKey]?.trim(), `${id} ${key}`).toBeTruthy();
      }
      // Exactly those: no line for a type only M1 brings, or one the waves never bring.
      expect(keys.filter((key) => key.startsWith('banner.enemy.')).sort()).toEqual(
        fresh.map((enemy) => `banner.enemy.${enemy}`).sort(),
      );
    },
  );
});

describe('t', () => {
  afterEach(() => setLocale('en'));

  it('uses the current locale and fills placeholders', () => {
    expect(getLocale()).toBe('en');
    expect(t('hud.run', { run: 3, startWave: 12 })).toBe('Run 3 · from wave 12');
    setLocale('zh-TW');
    expect(getLocale()).toBe('zh-TW');
    expect(t('hud.run', { run: 3, startWave: 12 })).toBe('第 3 局 · 從第 12 波開始');
    expect(t('hud.shards')).toBe('碎片');
  });
});

describe('fill', () => {
  it('replaces placeholders and leaves unknown ones', () => {
    expect(fill('Run {run} · from wave {startWave}', { run: 3, startWave: 12 })).toBe(
      'Run 3 · from wave 12',
    );
    expect(fill('{a} {b}', { a: 'x' })).toBe('x {b}');
  });
});

describe('pickLocale', () => {
  it('maps Traditional Chinese tags to zh-TW', () => {
    for (const tag of ['zh-TW', 'zh-tw', 'zh-Hant', 'zh-Hant-TW', 'zh-HK', 'zh-MO']) {
      expect(pickLocale([tag]), tag).toBe('zh-TW');
    }
  });

  it('maps other Chinese tags to zh-CN, any Portuguese to pt-BR and any Spanish to es', () => {
    for (const tag of ['zh', 'zh-CN', 'zh-Hans', 'zh-Hans-TW', 'zh-SG']) {
      expect(pickLocale([tag]), tag).toBe('zh-CN');
    }
    expect(pickLocale(['pt-PT'])).toBe('pt-BR');
    expect(pickLocale(['pt'])).toBe('pt-BR');
    expect(pickLocale(['es-MX'])).toBe('es');
    expect(pickLocale(['de-AT'])).toBe('de');
    expect(pickLocale(['ja-JP'])).toBe('ja');
    expect(pickLocale(['ko-KR'])).toBe('ko');
  });

  it('takes the first supported tag and falls back to English', () => {
    expect(pickLocale(['it-IT', 'fr-FR', 'en-US'])).toBe('fr');
    expect(pickLocale(['en-GB', 'zh-TW'])).toBe('en');
    expect(pickLocale(['it', 'nl'])).toBe('en');
    expect(pickLocale([])).toBe('en');
    expect(matchLocale(['it', 'nl'])).toBeNull();
  });
});

describe('steamLocale', () => {
  it("maps Steam's API language names to the shipped locales", () => {
    expect(steamLocale('english')).toBe('en');
    expect(steamLocale('tchinese')).toBe('zh-TW');
    expect(steamLocale('schinese')).toBe('zh-CN');
    expect(steamLocale('koreana')).toBe('ko');
    expect(steamLocale('latam')).toBe('es');
    expect(steamLocale('brazilian')).toBe('pt-BR');
    expect(steamLocale('italian')).toBeNull();
    expect(steamLocale('toString')).toBeNull();
  });
});

describe('LOCALE_NAMES', () => {
  it('names every locale', () => {
    for (const locale of LOCALES) expect(LOCALE_NAMES[locale].trim(), locale).not.toBe('');
  });
});

describe('translations', () => {
  // A locale left as a copy of English would pass every key check, so make
  // sure each one is really translated (names like "Combo" may stay as is).
  it.each(LOCALES.filter((locale) => locale !== 'en'))('%s differs from English', (locale) => {
    const keys = Object.keys(MESSAGES.en) as MessageKey[];
    const same = keys.filter((key) => MESSAGES[locale][key] === MESSAGES.en[key]).length;
    expect(same / keys.length).toBeLessThan(0.1);
  });
});
