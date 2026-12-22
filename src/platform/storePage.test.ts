import { describe, expect, it } from 'vitest';
import { wishlistUrl } from './storePage';
import type { WishlistPlace } from './storePage';

const PLACES: readonly WishlistPlace[] = ['select', 'locked', 'web', 'ending'];

describe('wishlistUrl', () => {
  it.each(PLACES)("opens the full game's store page, not the Demo's, from %s", (place) => {
    // Planted bug: the Demo's own App ID (5560180), whose page a player cannot wishlist.
    const url = new URL(wishlistUrl(place));
    expect(url.origin).toBe('https://store.steampowered.com');
    expect(url.pathname).toBe('/app/5554510/');
  });

  it('names each place apart, with the parameters Steam reports by', () => {
    // Steam counts a link only with utm_source or utm_campaign (Steamworks, UTM Analytics).
    for (const place of PLACES) {
      expect([...new URL(wishlistUrl(place)).searchParams]).toEqual([
        ['utm_source', 'demo'],
        ['utm_campaign', 'wishlist'],
        ['utm_content', place],
      ]);
    }
  });
});
