import { afterEach, describe, expect, it } from 'vitest';
import { LOCALES, setLocale } from '../../i18n';
import { fullGameLine, wishlistLabel } from './wishlist';

const FACTS = { characters: ['A', 'B'], fusions: 44, finalWave: 100 };

describe('the Demo’s wishlist words', () => {
  afterEach(() => setLocale('en'));

  it('puts the heart before the label, short on a bar and long where there is room', () => {
    expect(wishlistLabel('demo.wishlistShort')).toBe('♥ Wishlist');
    expect(wishlistLabel('demo.wishlist')).toBe('♥ Add to wishlist');
    setLocale('zh-TW');
    // Steam's own Traditional Chinese name for it.
    expect(wishlistLabel('demo.wishlist')).toBe('♥ 加入願望清單');
  });

  it('says what the full game adds, the names joined as the language lists them', () => {
    expect(fullGameLine(FACTS)).toBe(
      'In the full game: A, B, all 44 fusions and the final boss on wave 100.',
    );
    setLocale('zh-TW');
    expect(fullGameLine(FACTS)).toBe('完整版還有A、B、全部 44 種融合，以及第 100 波的最終 Boss。');
  });

  it.each(LOCALES)('fills every value in %s', (locale) => {
    setLocale(locale);
    const line = fullGameLine(FACTS);
    for (const value of ['A', 'B', '44', '100']) expect(line).toContain(value);
    expect(line).not.toMatch(/[{}]/);
  });
});
