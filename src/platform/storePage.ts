/**
 * The full game's page on the Steam store, for the Demo's wishlist buttons (docs/GDD.md §8,
 * docs/MILESTONES.md M3). The place a button sits is the address's utm_content, so Steamworks' UTM
 * report counts the visits and wishlists of each place apart; the Demo itself sends nothing. The
 * Steam shell opens the page in the Steam client (electron/links.ts), a browser in a new tab.
 */

/** Archefuse's App ID on Steam. */
export const ARCHEFUSE_APP_ID = 5554510;

export const STEAM_STORE_ORIGIN = 'https://store.steampowered.com';

/** Where a wishlist button sits: the select screen's corner, a locked card, the web, the ending. */
export type WishlistPlace = 'select' | 'locked' | 'web' | 'ending';

export function wishlistUrl(place: WishlistPlace): string {
  const url = new URL(`/app/${ARCHEFUSE_APP_ID}/`, STEAM_STORE_ORIGIN);
  url.searchParams.set('utm_source', 'demo');
  url.searchParams.set('utm_campaign', 'wishlist');
  url.searchParams.set('utm_content', place);
  return url.href;
}
