/**
 * Which look an effect is drawn in (V2, gd §11: each outer's accent and shape, src/data/outer/*.ts
 * skin): the ground zones (src/render/zones.ts) and the small shots (src/render/straightShots.ts)
 * take their colours from what they do and whose they are. A zone's own terms speak first (its
 * ailment, its frost), then its hits' element tags, then its source (SimState.sources): an outer's
 * accent for 'outer.<o>', the fusion's outer's for 'fusion.<c>.<o>', and the character's own for
 * 'center', 'hub' and 'asc'. A shot's source speaks first when it is the barrage (彈幕's amber
 * bullets, gd §4.11), then its element tags, then its source. Pure: no Pixi, so the tests reach it.
 */

import { TAG } from '../data/tags';
import type { ConstructId } from '../data/web/types';

/** The looks, by index into LOOK_COLORS. */
export const LOOK_PLAIN = 0;
export const LOOK_FIRE = 1;
export const LOOK_ICE = 2;
export const LOOK_POISON = 3;
export const LOOK_LIGHTNING = 4;
export const LOOK_BLEED = 5;
export const LOOK_BARRAGE = 6;
export const LOOK_SUMMON = 7;
export const LOOK_CRIT = 8;
export const LOOK_COMBO = 9;
export const LOOK_AURA = 10;
export const LOOK_THORNS = 11;
export const LOOK_GREED = 12;
export const LOOK_COUNT = 13;

/** A look's colours: its accent, a light tint toward white, and a deep shade under it. */
export interface LookColors {
  readonly main: number;
  readonly light: number;
  readonly deep: number;
}

/**
 * Each look's colours: the outers' skin accents (fire #FF7A2F, ice #8FE3FF, poison #3FD08A,
 * lightning #B48CFF, bleed #D7263D, barrage #FFB627, summon #9BF25C, crit #FFF4D6, combo #FF4FB8,
 * aura #FFD6EC, thorns #8A8F98, greed #FFD23F), and a cool white for an effect with none.
 */
export const LOOK_COLORS: readonly LookColors[] = [
  { main: 0xd8f1ff, light: 0xffffff, deep: 0x6f8aa8 },
  { main: 0xff7a2f, light: 0xffc44a, deep: 0xc2340f },
  { main: 0x8fe3ff, light: 0xe4f7ff, deep: 0x3f8fd8 },
  { main: 0x3fd08a, light: 0xb8ffd8, deep: 0x1d7a4a },
  { main: 0xb48cff, light: 0xf0e6ff, deep: 0x6a4fa8 },
  { main: 0xd7263d, light: 0xff8a96, deep: 0x7a0f1d },
  { main: 0xffb627, light: 0xfff0c0, deep: 0xc46a00 },
  { main: 0x9bf25c, light: 0xe2ffc4, deep: 0x3f8a2a },
  { main: 0xfff4d6, light: 0xffffff, deep: 0xc8b88a },
  { main: 0xff4fb8, light: 0xffc2e6, deep: 0xa0206e },
  { main: 0xffd6ec, light: 0xffffff, deep: 0xc07aa0 },
  { main: 0x8a8f98, light: 0xff3b3b, deep: 0x4a4e56 },
  { main: 0xffd23f, light: 0xfff2b0, deep: 0xb88a00 },
];

/** The look of each outer with one; the others draw plain. */
const OUTER_LOOKS: Readonly<Record<string, number>> = {
  fire: LOOK_FIRE,
  ice: LOOK_ICE,
  poison: LOOK_POISON,
  lightning: LOOK_LIGHTNING,
  bleed: LOOK_BLEED,
  barrage: LOOK_BARRAGE,
  summon: LOOK_SUMMON,
  crit: LOOK_CRIT,
  combo: LOOK_COMBO,
  aura: LOOK_AURA,
  thorns: LOOK_THORNS,
  greed: LOOK_GREED,
};

/** Each character's own look: its center's, hub's and ascendancy's sources. */
const CONSTRUCT_LOOKS: Readonly<Record<ConstructId, number>> = {
  magmaCore: LOOK_FIRE,
  frostCrystal: LOOK_ICE,
  teslaTower: LOOK_LIGHTNING,
  hive: LOOK_SUMMON,
};

/** APPLIED_AILMENTS (src/data/triggers.ts) by ordinal: burn, poison, bleed, shock. */
const AILMENT_LOOKS: readonly number[] = [LOOK_FIRE, LOOK_POISON, LOOK_BLEED, LOOK_LIGHTNING];

/**
 * The look of source id `name` (SimState.sources) on a run of `construct` (null: the M1 page or
 * `?hive`'s, plain): an outer's or a fusion's outer's, else the character's own.
 */
export function sourceLook(name: string | undefined, construct: ConstructId | null): number {
  if (name !== undefined) {
    const parts = name.split('.');
    const outer = parts[0] === 'outer' ? parts[1] : parts[0] === 'fusion' ? parts[2] : undefined;
    if (outer !== undefined) return OUTER_LOOKS[outer] ?? LOOK_PLAIN;
  }
  return construct === null ? LOOK_PLAIN : CONSTRUCT_LOOKS[construct];
}

/** The look of an element's tags (cold, lightning), or −1 for a hit with neither. */
function elementLook(tags: number): number {
  if ((tags & TAG.cold) !== 0) return LOOK_ICE;
  if ((tags & TAG.lightning) !== 0) return LOOK_LIGHTNING;
  return -1;
}

/**
 * A zone's look: its ailment's (burn, poison, bleed, shock), frost's when it adds frost, its hits'
 * element's, else `own`, its source's (sourceLook).
 */
export function zoneLook(ailment: number, frost: number, tags: number, own: number): number {
  if (ailment >= 0) return AILMENT_LOOKS[ailment] ?? LOOK_PLAIN;
  if (frost > 0) return LOOK_ICE;
  const element = elementLook(tags);
  return element >= 0 ? element : own;
}

/** A hit's look (a nova's or a blast's, by its first hit): its element's, else `own`'s. */
export function hitLook(tags: number, own: number): number {
  const element = elementLook(tags);
  return element >= 0 ? element : own;
}

/** A small shot's look: the barrage's amber, else its element's, else `own`, its source's. */
export function shotLook(tags: number, own: number): number {
  if (own === LOOK_BARRAGE) return own;
  const element = elementLook(tags);
  return element >= 0 ? element : own;
}

/**
 * Source looks by source index, cached as SimState.sources numbers them: a run may number more
 * sources as it goes, and a frame reads each zone's and shot's, so each name is parsed once.
 */
export class SourceLooks {
  private readonly looks: number[] = [];
  private names: readonly string[] = [];

  constructor(private readonly construct: ConstructId | null) {}

  /** sourceLook of source `index` in `sources` (SimState.sources); plain for −1. */
  of(sources: readonly string[], index: number): number {
    if (sources !== this.names) {
      this.names = sources;
      this.looks.length = 0;
    }
    if (index < 0) return LOOK_PLAIN;
    let look = this.looks[index];
    if (look === undefined) {
      look = sourceLook(sources[index], this.construct);
      this.looks[index] = look;
    }
    return look;
  }
}
