import { describe, expect, it, vi } from 'vitest';
import { wishlistUrl } from '../src/platform/storePage';
import { linkTargets, openFirst } from './links';

const STORE = wishlistUrl('ending');

describe('linkTargets', () => {
  it('sends a store page to the Steam client, the browser next, while Steam runs', () => {
    expect(linkTargets(STORE, true)).toEqual([`steam://openurl/${STORE}`, STORE]);
  });

  it('sends a store page to the browser without Steam', () => {
    expect(linkTargets(STORE, false)).toEqual([STORE]);
  });

  it('keeps every other https page in the browser, a lookalike of the store too', () => {
    // Planted bug: a host tested by its start, so that the last one reaches the Steam client.
    for (const url of [
      'https://forms.gle/abc',
      'https://steamcommunity.com/app/5554510',
      'https://store.steampowered.com.example.org/app/5554510/',
    ]) {
      expect(linkTargets(url, true)).toEqual([url]);
    }
  });

  it('refuses anything that is not https', () => {
    for (const url of [
      'http://store.steampowered.com/app/5554510/',
      'steam://run/480',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'not a url',
      '',
    ]) {
      expect(linkTargets(url, true)).toEqual([]);
    }
  });
});

describe('openFirst', () => {
  it('stops at the first address that opens', async () => {
    const open = vi.fn(() => Promise.resolve());
    expect(await openFirst(['steam://a', 'https://a'], open)).toBe(true);
    expect(open.mock.calls).toEqual([['steam://a']]);
  });

  it('goes on to the browser when no program takes the steam:// address', async () => {
    const open = vi.fn((target: string) =>
      target.startsWith('steam:') ? Promise.reject(new Error('no handler')) : Promise.resolve(),
    );
    expect(await openFirst(['steam://a', 'https://a'], open)).toBe(true);
    expect(open.mock.calls).toEqual([['steam://a'], ['https://a']]);
  });

  it('answers false, and throws nothing, when none opens or there is none', async () => {
    const open = vi.fn(() => Promise.reject(new Error('no handler')));
    expect(await openFirst(['https://a'], open)).toBe(false);
    expect(await openFirst([], open)).toBe(false);
  });
});
