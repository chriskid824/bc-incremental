import { describe, expect, it } from 'vitest';
import { OUTERS } from '../data/outer';
import { TAG } from '../data/tags';
import { APPLIED_AILMENTS } from '../data/triggers';
import {
  hitLook,
  LOOK_BARRAGE,
  LOOK_BLEED,
  LOOK_COLORS,
  LOOK_COUNT,
  LOOK_CRIT,
  LOOK_COMBO,
  LOOK_AURA,
  LOOK_THORNS,
  LOOK_GREED,
  LOOK_FIRE,
  LOOK_ICE,
  LOOK_LIGHTNING,
  LOOK_PLAIN,
  LOOK_POISON,
  LOOK_SUMMON,
  shotLook,
  sourceLook,
  SourceLooks,
  zoneLook,
} from './effectLooks';

describe('the effect looks (V2)', () => {
  it('colours each outer’s look in its skin’s accent (gd §11)', () => {
    expect(LOOK_COLORS).toHaveLength(LOOK_COUNT);
    const byOuter: Record<string, number> = {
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
    // Every registered outer has its look, in its accent.
    for (const [id, outer] of Object.entries(OUTERS)) {
      const look = byOuter[id];
      expect(look, id).toBeDefined();
      expect(LOOK_COLORS[look as number]?.main, id).toBe(outer.skin.accent);
      expect(sourceLook(`outer.${id}`, null), id).toBe(look);
    }
  });

  it('reads a source’s look from its id: an outer’s, a fusion’s outer’s, else the character’s', () => {
    expect(sourceLook('outer.poison', 'magmaCore')).toBe(LOOK_POISON);
    expect(sourceLook('fusion.frostCrystal.barrage', 'frostCrystal')).toBe(LOOK_BARRAGE);
    expect(sourceLook('fusion.magmaCore.ice', 'magmaCore')).toBe(LOOK_ICE);
    for (const own of ['center', 'hub', 'asc', undefined]) {
      expect(sourceLook(own, 'frostCrystal')).toBe(LOOK_ICE);
      expect(sourceLook(own, 'magmaCore')).toBe(LOOK_FIRE);
      expect(sourceLook(own, 'hive')).toBe(LOOK_SUMMON);
      expect(sourceLook(own, 'teslaTower')).toBe(LOOK_LIGHTNING);
      expect(sourceLook(own, null)).toBe(LOOK_PLAIN);
    }
    // Every outer has its look from B4 on; an unknown one draws plain.
    expect(sourceLook('outer.greed', 'magmaCore')).toBe(LOOK_GREED);
    expect(sourceLook('outer.nowhere', 'magmaCore')).toBe(LOOK_PLAIN);
  });

  it('draws a zone in its ailment’s look, else frost’s, else its hits’ element’s, else its own', () => {
    const ailment = (name: (typeof APPLIED_AILMENTS)[number]): number =>
      APPLIED_AILMENTS.indexOf(name);
    expect(zoneLook(ailment('burn'), 0, 0, LOOK_PLAIN)).toBe(LOOK_FIRE);
    expect(zoneLook(ailment('poison'), 0, TAG.cold, LOOK_ICE)).toBe(LOOK_POISON);
    expect(zoneLook(ailment('bleed'), 0, 0, LOOK_PLAIN)).toBe(LOOK_BLEED);
    expect(zoneLook(ailment('shock'), 0, 0, LOOK_PLAIN)).toBe(LOOK_LIGHTNING);
    // 凍土 and 暴風雪: frost, or cold hits.
    expect(zoneLook(-1, 0.2, 0, LOOK_FIRE)).toBe(LOOK_ICE);
    expect(zoneLook(-1, 0, TAG.hit | TAG.cold, LOOK_FIRE)).toBe(LOOK_ICE);
    expect(zoneLook(-1, 0, TAG.hit | TAG.lightning, LOOK_FIRE)).toBe(LOOK_LIGHTNING);
    // 灼熱地帶: only a slow, in its source's look.
    expect(zoneLook(-1, 0, 0, LOOK_FIRE)).toBe(LOOK_FIRE);
  });

  it('draws a burst in its first hit’s element, else its source’s look', () => {
    expect(hitLook(TAG.hit | TAG.area | TAG.cold, LOOK_SUMMON)).toBe(LOOK_ICE);
    expect(hitLook(TAG.hit | TAG.area | TAG.lightning, LOOK_FIRE)).toBe(LOOK_LIGHTNING);
    expect(hitLook(TAG.hit | TAG.area, LOOK_SUMMON)).toBe(LOOK_SUMMON);
  });

  it('draws a barrage shot in the barrage’s amber whatever it carries; any other in its element', () => {
    expect(shotLook(TAG.hit | TAG.projectile | TAG.cold, LOOK_BARRAGE)).toBe(LOOK_BARRAGE);
    expect(shotLook(TAG.hit | TAG.projectile | TAG.cold, LOOK_FIRE)).toBe(LOOK_ICE);
    expect(shotLook(TAG.hit | TAG.projectile, LOOK_FIRE)).toBe(LOOK_FIRE);
  });
});

describe('SourceLooks', () => {
  it('reads each source index’s look once, plain for −1, again for a new sources array', () => {
    const looks = new SourceLooks('frostCrystal');
    const sources = ['center', 'outer.barrage', 'fusion.frostCrystal.poison'];
    expect([0, 1, 2, -1].map((i) => looks.of(sources, i))).toEqual([
      LOOK_ICE,
      LOOK_BARRAGE,
      LOOK_POISON,
      LOOK_PLAIN,
    ]);
    // A run numbers more sources as it goes: the same array, one more name.
    sources.push('outer.fire');
    expect(looks.of(sources, 3)).toBe(LOOK_FIRE);
    // A new run's array: read afresh.
    expect(looks.of(['center', 'outer.bleed'], 1)).toBe(LOOK_BLEED);
    // Past the names (a frame before the sources are known): the character's own.
    expect(looks.of([], 4)).toBe(LOOK_ICE);
    expect(new SourceLooks(null).of(['center'], 0)).toBe(LOOK_PLAIN);
  });
});
