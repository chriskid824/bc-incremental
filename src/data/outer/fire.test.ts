/**
 * 火's 灼熱地帶 (searing ground) beside 焦痕 (scorch): the field is a groundZone of the same
 * source, outer.fire, whose 16 zones 焦痕 fills when many burning enemies die. Its own cap (E11)
 * keeps the field out of that count, so the newest 焦痕 never evicts it.
 */

import { describe, expect, it } from 'vitest';
import type { GroundZoneSpec } from '../triggers';
import { FIRE, SEARING_GROUND_MAX_LIVE } from './fire';

const node = (id: string) => {
  const found = FIRE.board.nodes.find((n) => n.id === id);
  if (found === undefined) throw new Error(`no node ${id}`);
  return found;
};

const zonesOf = (id: string): GroundZoneSpec[] =>
  node(id).effects.triggers.flatMap((t) =>
    t.do.filter((e): e is GroundZoneSpec => e.kind === 'groundZone'),
  );

describe('火: 灼熱地帶 and 焦痕', () => {
  it("gives 灼熱地帶's field a cap of its own, and 焦痕's zones none", () => {
    expect(SEARING_GROUND_MAX_LIVE).toBe(1);
    expect(zonesOf('outer.fire.main.searing-ground')).toEqual([
      expect.objectContaining({ slow: 0.3, maxLive: SEARING_GROUND_MAX_LIVE }),
    ]);
    // 焦痕 stays in the source's count: it is the one that fills it.
    expect(zonesOf('outer.fire.wildfire.scorch').map((zone) => zone.maxLive)).toEqual([undefined]);
  });
});
