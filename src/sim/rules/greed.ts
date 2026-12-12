/**
 * The greed outer's rule (docs/v3/game-design-v3.md §4.12):
 * - compoundInterest (◆複利 「利息也算進持有碎片加成」): the interest pool counts in the shards held
 *   and in the interest's own base (BuildFlags.interestHeld, E17b).
 */

import type { RuleSpec } from '../../data/rules';
import type { RuleModule } from './module';

export const compoundInterest: RuleModule<Extract<RuleSpec, { id: 'compoundInterest' }>> = {
  id: 'compoundInterest',
  compile(b, specs) {
    if (specs.length > 0) b.flags.interestHeld = true;
  },
};
