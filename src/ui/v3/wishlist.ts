/**
 * The Demo's wishlist buttons' words (docs/GDD.md §8): a heart, then the short label for a bar or
 * the long one where there is room. DOM-free, so the tests reach it.
 */

import { t } from '../../i18n';

export function wishlistLabel(key: 'demo.wishlist' | 'demo.wishlistShort'): string {
  return `♥ ${t(key)}`;
}

/** What the full game adds, for the Demo's ending. */
export interface FullGameFacts {
  /** The names of the characters the Demo locks. */
  readonly characters: readonly string[];
  /** Every fusion of the full game. */
  readonly fusions: number;
  /** The final boss's wave. */
  readonly finalWave: number;
}

/** The ending's line: what the full game adds. */
export function fullGameLine(facts: FullGameFacts): string {
  return t('demo.end.line', {
    characters: facts.characters.join(t('web.join.list')),
    fusions: facts.fusions,
    wave: facts.finalWave,
  });
}
