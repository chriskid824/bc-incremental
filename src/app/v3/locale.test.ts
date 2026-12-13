import { describe, expect, it } from 'vitest';
import { NATIVE_BRIDGE_KEY } from '../../platform/steam/bridge';
import {
  bridgeSteamLanguage,
  chooseLocale,
  LOCALE_KEY,
  readPickedLocale,
  storePickedLocale,
} from './locale';

const NONE = { url: null, picked: null, steam: null, browser: [] } as const;

describe('chooseLocale', () => {
  it('takes ?lang=, then the pick, then Steam, then the browser, then English', () => {
    const all = { url: 'ja', picked: 'de', steam: 'french', browser: ['ko-KR'] };
    expect(chooseLocale(all)).toBe('ja');
    expect(chooseLocale({ ...all, url: null })).toBe('de');
    expect(chooseLocale({ ...all, url: null, picked: null })).toBe('fr');
    expect(chooseLocale({ ...all, url: null, picked: null, steam: null })).toBe('ko');
    expect(chooseLocale(NONE)).toBe('en');
  });

  it('skips an unknown ?lang=, pick or Steam language', () => {
    expect(chooseLocale({ url: 'xx', picked: 'it', steam: 'italian', browser: ['zh-TW'] })).toBe(
      'zh-TW',
    );
  });

  it("follows Steam's language over the OS language (the demo showed only the OS's)", () => {
    expect(chooseLocale({ ...NONE, steam: 'english', browser: ['zh-TW'] })).toBe('en');
    expect(chooseLocale({ ...NONE, steam: 'schinese', browser: ['zh-TW'] })).toBe('zh-CN');
  });
});

describe('bridgeSteamLanguage', () => {
  const withInfo = (info: unknown): object => ({
    [NATIVE_BRIDGE_KEY]: { steamInfo: () => info },
  });

  it("reads a started Steam's language", () => {
    expect(bridgeSteamLanguage(withInfo({ steam: { ok: true, language: 'russian' } }))).toBe(
      'russian',
    );
  });

  it('is null on the web, without Steam, or when the bridge throws', () => {
    expect(bridgeSteamLanguage({})).toBeNull();
    expect(bridgeSteamLanguage(withInfo({ steam: { ok: false, stage: 'init' } }))).toBeNull();
    expect(bridgeSteamLanguage(withInfo(null))).toBeNull();
    expect(
      bridgeSteamLanguage({
        [NATIVE_BRIDGE_KEY]: {
          steamInfo: () => {
            throw new Error('ipc');
          },
        },
      }),
    ).toBeNull();
  });
});

describe('the stored pick', () => {
  it('round-trips, and is null when storage throws', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (key: string) => map.get(key) ?? null,
      setItem: (key: string, value: string) => void map.set(key, value),
    } as unknown as Storage;
    expect(readPickedLocale(() => storage)).toBeNull();
    expect(storePickedLocale(() => storage, 'pl')).toBe(true);
    expect(map.get(LOCALE_KEY)).toBe('pl');
    expect(readPickedLocale(() => storage)).toBe('pl');
    const broken = (): Storage => {
      throw new Error('denied');
    };
    expect(readPickedLocale(broken)).toBeNull();
    expect(storePickedLocale(broken, 'pl')).toBe(false);
  });
});
