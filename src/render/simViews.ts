/**
 * Pure reads of the sim's views for the renderer (V1, V2): a zone's terms by its slot, and a
 * shot's flight progress, payload tags and source. They read SimState and never write it.
 *
 * V1 (for content batch B1's zone and lob drawing): a zone's slow, a lobbed shot's progress. V2
 * (the zone and shot looks, src/render/zones.ts and src/render/straightShots.ts): what each zone
 * does (its source, frost, ailment and hits) and what each shot carries (its tags and source).
 */

import type { ShotPoolState, ZonePoolState } from '../sim';

/**
 * The slow the zone in slot `s` (s < SimState.zoneCount) holds on the enemies in it, 0 for none:
 * the pool keeps it by the zone's record, so slot s reads slow[record[s]] (ZonePoolState).
 */
export function zoneSlowAt(zones: Readonly<ZonePoolState>, s: number): number {
  return zones.slow[zones.record[s] as number] as number;
}

/** The source index (SimState.sources) the zone in slot `s` is credited to. */
export function zoneSourceAt(zones: Readonly<ZonePoolState>, s: number): number {
  return zones.source[zones.record[s] as number] as number;
}

/** The frost the zone in slot `s` adds each pulse; 0 for none. */
export function zoneFrostAt(zones: Readonly<ZonePoolState>, s: number): number {
  return zones.frost[zones.record[s] as number] as number;
}

/** The ailment the zone in slot `s` applies (APPLIED_AILMENTS ordinal); −1 for none. */
export function zoneAilmentAt(zones: Readonly<ZonePoolState>, s: number): number {
  return zones.ailment[zones.record[s] as number] as number;
}

/** The multiplier of the hits of the zone in slot `s`; 0 when it hits nothing. */
export function zoneScaleAt(zones: Readonly<ZonePoolState>, s: number): number {
  return zones.scale[zones.record[s] as number] as number;
}

/** The damage tags of the hits of the zone in slot `s` (src/data/tags.ts). */
export function zoneTagsAt(zones: Readonly<ZonePoolState>, s: number): number {
  return zones.payload[zones.record[s] as number]?.tags ?? 0;
}

/**
 * How far the lobbed shot in slot `s` (s < SimState.shotCount) has flown at tick `now`, from 0 on
 * its launch tick to 1 on its landing tick: (now − launched) / (until − launched), clamped to
 * [0, 1]. `now` may fall between ticks: a frame drawn at `alpha` between the last two ticks reads
 * SimState.tick − 1 + alpha, as positions interpolate. A shot that lands on its launch tick reads 1.
 */
export function lobProgress(shots: Readonly<ShotPoolState>, s: number, now: number): number {
  const launched = shots.launched[s] as number;
  const span = (shots.until[s] as number) - launched;
  if (!(span > 0)) return 1;
  const t = (now - launched) / span;
  return t <= 0 ? 0 : t >= 1 ? 1 : t;
}

/** The damage tags of the shot in slot `s`'s hits; 0 for a shot that has ended. */
export function shotTagsAt(shots: Readonly<ShotPoolState>, s: number): number {
  return shots.payload[s]?.tags ?? 0;
}

/** The source index (SimState.sources) of the shot in slot `s`'s hits; −1 once it has ended. */
export function shotSourceAt(shots: Readonly<ShotPoolState>, s: number): number {
  return shots.payload[s]?.source ?? -1;
}
