/**
 * The fusion codex (docs/v3/implementation-plan-v3.md §8 B5 「融合圖鑑」, gd §4.7): 44 fusions, one
 * row per character and one cell per outer it can fuse with. A fusion bought once (the account's
 * codex, src/save/account.ts) shows its name, title and best wave; one never bought shows 「？」.
 * The 12 hand fusions (a character with another character's archetype) wear a gold frame and come
 * first in each row, so the mirror pairs (火×冰, 冰×火) line up column by column. A scope keeps
 * only its own characters and outers (the Demo's 8 fusions; the Demo and full builds stay apart).
 */

import { CHARACTER_IDS, OUTER_IDS } from '../../data/sources';
import type { CharacterId, OuterId } from '../../data/sources';
import { scopeHolds } from '../../data/web/assemble';
import type { FusionKey, WebScope } from '../../data/web/types';
import type { CodexEntry } from '../../save/profile';
import { APP_LOOKUP, fusionName, fusionTitle, say } from '../web/names';
import type { TextLookup } from '../web/text';

export interface CodexCell {
  readonly key: FusionKey;
  readonly outer: OuterId;
  /** A hand-written fusion between two characters' archetypes. */
  readonly hand: boolean;
  /** Bought at least once on this account. */
  readonly found: boolean;
  /** 「火毒」 and 「瘟爆」 once found; null before. */
  readonly name: string | null;
  readonly title: string | null;
  /** 「火 × 毒」: shown on every cell, found or not, so the grid reads as a map. */
  readonly pair: string;
  readonly bestWave: number;
}

export interface CodexRow {
  readonly character: CharacterId;
  readonly name: string;
  readonly cells: readonly CodexCell[];
  readonly found: number;
}

export interface CodexModel {
  readonly rows: readonly CodexRow[];
  readonly found: number;
  readonly total: number;
}

const isCharacter = (o: OuterId): boolean => (CHARACTER_IDS as readonly OuterId[]).includes(o);

/** A character's 11 outers: the other characters' archetypes first, then the rest in order. */
export function codexOuters(c: CharacterId): readonly OuterId[] {
  const others = OUTER_IDS.filter((o) => o !== c);
  return [...others.filter(isCharacter), ...others.filter((o) => !isCharacter(o))];
}

export function codexModel(
  codex: Readonly<Partial<Record<FusionKey, CodexEntry>>>,
  scope: WebScope | null = null,
  lookup: TextLookup = APP_LOOKUP,
): CodexModel {
  const holds = (c: CharacterId, o: OuterId): boolean =>
    scope === null ||
    (scopeHolds(scope.characters, c) &&
      scopeHolds(scope.outers, o) &&
      !scope.deferredFusions.includes(`${c}.${o}` as FusionKey));
  const characters = CHARACTER_IDS.filter((c) => scope === null || scopeHolds(scope.characters, c));
  const rows = characters.map((c): CodexRow => {
    const outers = codexOuters(c).filter((o) => holds(c, o));
    const cells = outers.map((o): CodexCell => {
      const key = `${c}.${o}` as FusionKey;
      const entry = codex[key];
      const found = entry !== undefined;
      return {
        key,
        outer: o,
        hand: isCharacter(o),
        found,
        name: found ? fusionName(key, lookup) : null,
        title: found ? fusionTitle(key, lookup) : null,
        pair: say(lookup, 'codex.pair', {
          c: say(lookup, `web.outer.${c}.name`),
          o: say(lookup, `web.outer.${o}.name`),
        }),
        bestWave: entry?.bestWave ?? 0,
      };
    });
    return {
      character: c,
      name: say(lookup, `web.char.${c}.name`),
      cells,
      found: cells.filter((cell) => cell.found).length,
    };
  });
  const found = rows.reduce((sum, row) => sum + row.found, 0);
  const total = rows.reduce((sum, row) => sum + row.cells.length, 0);
  return { rows, found, total };
}
