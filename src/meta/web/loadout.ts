/**
 * 配置 (gd §8 item 6 「每個角色 3 組配置，可以存、讀、比較；洗點免費」): a loadout is a saved set of
 * node ranks (the save's LoadoutRanks). Loading one is a free respec: everything owned is refunded
 * (refundAll), then the loadout's nodes are bought again, rank by rank, at today's prices, in
 * passes over the web in order until a pass buys nothing, so a node waits for the nodes that lead
 * to it. What the wallet, the gates or the web no longer allow is left out and reported.
 */

import type { AssembledWeb } from '../../data/web/types';
import { DEFAULT_WEB_ECONOMY } from './price';
import { buy, canBuy, refundAll } from './rules';
import type { AccountProgress, CharacterProgress, WebEconomy } from './types';

/** A loadout's ranks: what the save keeps for each of a character's 3 slots. */
export type Loadout = Readonly<Record<string, number>>;

/** The loadout of `progress`: its owned ranks, as the save keeps them. */
export function loadoutOf(progress: CharacterProgress): Loadout {
  return { ...progress.ranks };
}

/** A loaded loadout: the new progress, and the ranks it could not buy back. */
export interface LoadedLoadout {
  readonly progress: CharacterProgress;
  /** Node id → ranks left out (wallet, gates, a node gone from the web). */
  readonly missing: Readonly<Record<string, number>>;
}

/**
 * `loadout` on `progress` (see the module comment). The nodes are bought in web order, one rank a
 * pass, so ranked nodes and their followers rise together; the signature is never listed.
 */
export function applyLoadout(
  web: AssembledWeb,
  progress: CharacterProgress,
  account: AccountProgress,
  loadout: Loadout,
  economy: WebEconomy = DEFAULT_WEB_ECONOMY,
): LoadedLoadout {
  let current = refundAll(progress);
  const want = new Map<string, number>();
  for (const node of web.nodes) {
    const rank = loadout[node.id] ?? 0;
    if (rank > 0) want.set(node.id, rank);
  }
  for (let changed = true; changed;) {
    changed = false;
    for (const [id, rank] of want) {
      if ((current.ranks[id] ?? 0) >= rank) continue;
      if (!canBuy(web, current, account, id, economy).ok) continue;
      current = buy(web, current, account, id, economy);
      changed = true;
    }
  }
  const missing: Record<string, number> = {};
  for (const [id, rank] of Object.entries(loadout)) {
    const short = rank - (current.ranks[id] ?? 0);
    if (short > 0) missing[id] = short;
  }
  return { progress: current, missing };
}

/** 比較: a loadout's owned node count and rank total, the panel's one-line summary. */
export function loadoutSummary(loadout: Loadout): {
  readonly nodes: number;
  readonly ranks: number;
} {
  let nodes = 0;
  let ranks = 0;
  for (const rank of Object.values(loadout)) {
    if (rank <= 0) continue;
    nodes++;
    ranks += rank;
  }
  return { nodes, ranks };
}
