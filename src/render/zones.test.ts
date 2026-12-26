import { Texture } from 'pixi.js';
import type { Graphics, ParticleContainer } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { TAG } from '../data/tags';
import { APPLIED_AILMENTS } from '../data/triggers';
import type { AppliedAilment } from '../data/triggers';
import type { PayloadView, ZonePoolState } from '../sim';
import { PULSE_TICKS, SIGNATURE_ZONE_CAP, ZONE_CAP } from '../sim/caps';
import { LOOK_COLORS, LOOK_FIRE, LOOK_ICE, LOOK_POISON, SourceLooks } from './effectLooks';
import type { LookColors } from './effectLooks';
import { FloorLight, MARK_CRACK, MARK_FROST } from './floorLight';
import { FX_BUBBLE, FX_FLAME, FX_SPARK, FxParticles } from './fx';
import { LightRamps } from './lightRamp';
import {
  BEAT_TICKS,
  BURN_RING_RADIUS,
  fieldFade,
  pulseAge,
  pulseBeat,
  STORM_RADIUS,
  WAVE_TICKS,
  ZoneLayer,
} from './zones';

const tex = Texture.WHITE;
const TEXTURES = { glow: tex, streak: tex, flame: tex, bubble: tex };

interface Zone {
  readonly id?: number;
  readonly radius: number;
  readonly created?: number;
  readonly expiresAt?: number;
  readonly signature?: boolean;
  readonly source?: number;
  readonly frost?: number;
  readonly ailment?: AppliedAilment;
  readonly scale?: number;
  readonly tags?: number;
  readonly slow?: number;
}

/**
 * A zone pool holding `zones` in its first slots, their terms kept by record as the pool keeps
 * them, the records in reverse so a read by slot would be wrong.
 */
function zonePool(zones: readonly Zone[]): ZonePoolState {
  const n = Math.max(1, zones.length);
  const payload: PayloadView[] = [];
  const state: ZonePoolState = {
    id: new Int32Array(n),
    x: new Float64Array(n),
    y: new Float64Array(n),
    radiusSq: new Float64Array(n),
    created: new Int32Array(n),
    expiresAt: new Int32Array(n),
    signature: new Uint8Array(n),
    record: new Uint8Array(n),
    slow: new Float64Array(n),
    source: new Int16Array(n),
    frost: new Float64Array(n),
    ailment: new Int8Array(n).fill(-1),
    scale: new Float64Array(n),
    payload,
  };
  zones.forEach((zone, s) => {
    const r = n - 1 - s;
    state.id[s] = zone.id ?? s + 1;
    state.x[s] = 600;
    state.y[s] = 500;
    state.radiusSq[s] = zone.radius * zone.radius;
    state.created[s] = zone.created ?? 0;
    state.expiresAt[s] = zone.expiresAt ?? 1000;
    state.signature[s] = zone.signature === true ? 1 : 0;
    state.record[s] = r;
    state.slow[r] = zone.slow ?? 0;
    state.source[r] = zone.source ?? 0;
    state.frost[r] = zone.frost ?? 0;
    state.ailment[r] = zone.ailment === undefined ? -1 : APPLIED_AILMENTS.indexOf(zone.ailment);
    state.scale[r] = zone.scale ?? 0;
    payload[r] = { tags: zone.tags ?? 0, source: zone.source ?? 0 };
  });
  return state;
}

/** Sources of a test run: the center and two outers. */
const SOURCES = ['center', 'outer.fire', 'outer.poison'];

function setup(
  options: { skipSignature?: boolean; construct?: 'frostCrystal' | 'magmaCore' } = {},
) {
  const fx = new FxParticles({ glow: tex });
  const flames = new FxParticles({ glow: tex });
  const floor = new FloorLight(new LightRamps());
  let n = 0;
  // A fixed stream: the layer's draws are the test's to know.
  const random = (): number => (((n++ * 0.37) % 1) + 1) % 1;
  const layer = new ZoneLayer(
    TEXTURES,
    fx,
    flames,
    new SourceLooks(options.construct ?? 'frostCrystal'),
    { skipSignature: options.skipSignature ?? false },
    floor,
    random,
  );
  const [patches, lines] = layer.groundViews as [ParticleContainer, Graphics];
  /** Draws `zones` after tick `tick` at alpha 1, `dtMs` after the last frame. */
  const draw = (zones: readonly Zone[], tick = 500, dtMs = 16): void => {
    floor.begin();
    layer.update(zonePool(zones), zones.length, tick, 1, dtMs, SOURCES);
  };
  return { fx, flames, floor, layer, patches, lines, draw };
}

const sprites = (view: ParticleContainer): number => view.particleChildren.length;
/** The colour (0xRRGGBB) of a sprite's packColor tint (BGR, alpha on top). */
const rgbOf = (packed: number): number =>
  ((packed & 0xff) << 16) | (packed & 0xff00) | ((packed >> 16) & 0xff);
/** The colours a batch's sprites are tinted, alpha left out. */
const colors = (view: ParticleContainer): Set<number> =>
  new Set(view.particleChildren.map((p) => rgbOf(p.color)));

interface Circle {
  readonly radius: number;
  readonly color: number;
  readonly alpha: number;
  readonly width: number;
}

/** The radii, colours, alphas and widths of the circles the lines draw, in order. */
function circles(g: Graphics): Circle[] {
  const out: Circle[] = [];
  for (const instruction of g.context.instructions) {
    const { path, style } = instruction.data as unknown as {
      path?: { shapePath: { shapePrimitives: { shape: { type?: string; radius?: number } }[] } };
      style?: { color: number; alpha: number; width: number };
    };
    for (const primitive of path?.shapePath.shapePrimitives ?? []) {
      const shape = primitive.shape;
      if (shape.type === 'circle' && shape.radius !== undefined) {
        out.push({
          radius: shape.radius,
          color: style?.color ?? -1,
          alpha: style?.alpha ?? -1,
          width: style?.width ?? -1,
        });
      }
    }
  }
  return out;
}

describe('pulseAge (the sim’s pulse ticks, src/sim/systems/zones.ts)', () => {
  it('counts from the last tick t ≡ id (mod PULSE_TICKS) after the zone’s creation', () => {
    expect(PULSE_TICKS).toBe(15);
    // Zone 7 made on tick 100 pulses on ticks 112, 127, 142 …; tick 97 was before it.
    expect(pulseAge(7, 100, 111.5)).toBe(-1);
    expect(pulseAge(7, 100, 112)).toBe(0);
    expect(pulseAge(7, 100, 112.25)).toBe(0.25);
    expect(pulseAge(7, 100, 126.75)).toBe(14.75);
    expect(pulseAge(7, 100, 127)).toBe(0);
    // An id past PULSE_TICKS, or a tick before it, wraps the same way.
    expect(pulseAge(37, 0, 52)).toBe(0);
    expect(pulseAge(37, 0, 53.5)).toBe(1.5);
  });
});

describe('pulseBeat (a term-only zone’s pulse)', () => {
  it('is 1 on a pulse, settling to 0 over BEAT_TICKS, and 0 before the first', () => {
    expect([-1, 0, BEAT_TICKS / 2, BEAT_TICKS, 14].map(pulseBeat)).toEqual([0, 1, 0.5, 0, 0]);
  });
});

describe('fieldFade (灼熱地帶, laid again every second)', () => {
  it('holds a slow field whole from a tick before its creation to its expiry, so no frame blinks', () => {
    expect([98.9, 99, 100, 160, 160.5].map((t) => fieldFade(100, 160, t))).toEqual([0, 1, 1, 1, 0]);
  });
});

describe('ZoneLayer (V2: the effect zones on every character run)', () => {
  it('draws each look its patch sprites: frost, blizzard, burning, cloud, any other', () => {
    const { patches, layer, draw } = setup();
    const count = (zone: Zone): [number, number] => {
      draw([zone]);
      return [sprites(patches), sprites(layer.airView)];
    };
    // 凍土: two glows; its four glints over the crowd. However wide area bonuses make it, it
    // hits nothing, so it is no blizzard.
    expect(count({ radius: 60, frost: 0.1 })).toEqual([2, 4]);
    expect(count({ radius: 160, frost: 0.1 })).toEqual([2, 4]);
    // 暴風雪: a deep glow, six fog glows and a pale one; 44 flakes, a streak and a dot each.
    expect(count({ radius: STORM_RADIUS, scale: 0.5, tags: TAG.hit | TAG.cold })).toEqual([8, 88]);
    // 焦痕: three glows.
    expect(count({ radius: 50, scale: 0.2, ailment: 'burn' })).toEqual([3, 0]);
    // 毒雲: a deep glow and four puffs.
    expect(count({ radius: 60, ailment: 'poison' })).toEqual([5, 0]);
    // A bleed patch: two glows.
    expect(count({ radius: 60, ailment: 'bleed' })).toEqual([2, 0]);
    // 灼熱地帶, a zone that only slows: on fire, a warm wash under its burning ring.
    expect(count({ radius: 120, slow: 0.3, source: 1 })).toEqual([1, 0]);
  });

  it('tints each zone in its look, read by record: its ailment, frost, element, else its source', () => {
    const { patches, draw } = setup({ construct: 'magmaCore' });
    const looks = (zone: Zone): Set<number> => {
      draw([zone]);
      return colors(patches);
    };
    const tints = (look: number): Set<number> => {
      const c = LOOK_COLORS[look] as LookColors;
      return new Set([c.main, c.light, c.deep]);
    };
    const within = (got: Set<number>, look: number): boolean =>
      [...got].every((color) => tints(look).has(color));
    // Its ailment first, whatever its source: 毒雲 of the fire outer is green.
    expect(within(looks({ radius: 60, ailment: 'poison', source: 1 }), LOOK_POISON)).toBe(true);
    // Then its frost, or its hits' cold: the ice look on the fire outer's source.
    expect(within(looks({ radius: 60, frost: 0.1, source: 1 }), LOOK_ICE)).toBe(true);
    expect(
      within(looks({ radius: 60, scale: 0.2, tags: TAG.hit | TAG.cold, source: 1 }), LOOK_ICE),
    ).toBe(true);
    // Else its source's: the poison outer's, and on 熔核's run the center's own fire.
    expect(within(looks({ radius: 60, scale: 0.2, tags: TAG.hit, source: 2 }), LOOK_POISON)).toBe(
      true,
    );
    expect(within(looks({ radius: 50, scale: 0.2, tags: TAG.hit, source: 0 }), LOOK_FIRE)).toBe(
      true,
    );
  });

  it('draws nothing for a zone before it is made or after it ends, nor a signature zone it skips', () => {
    const { patches, lines, draw } = setup({ skipSignature: true });
    draw([{ radius: 60, ailment: 'poison', created: 600, expiresAt: 700 }], 500);
    expect([sprites(patches), circles(lines).length]).toEqual([0, 0]);
    draw([{ radius: 60, ailment: 'poison', created: 100, expiresAt: 400 }], 500);
    expect([sprites(patches), circles(lines).length]).toEqual([0, 0]);
    // 熔核's 火地 is MagmaLayer's.
    draw([{ radius: 60, scale: 1, ailment: 'burn', signature: true }], 500);
    expect([sprites(patches), circles(lines).length]).toEqual([0, 0]);
    // On any other run a signature zone is drawn here.
    const other = setup();
    other.draw([{ radius: 60, scale: 1, ailment: 'burn', signature: true }], 500);
    expect(sprites(other.patches)).toBe(3);
  });

  it('sends a wave out from the middle on each pulse of a zone that hits, none from one that does not', () => {
    const { lines, draw } = setup();
    // Zone 5 made on tick 0 pulses on ticks 5, 20, 35 …: tick 500 is one (500 ≡ 5 mod 15).
    const burn: Zone = { id: 5, radius: 90, scale: 0.2, ailment: 'burn' };
    const rims = (zone: Zone, tick: number): number[] => {
      draw([zone], tick);
      return circles(lines).map((c) => c.radius);
    };
    // On the pulse: the rim and a small wave; it grows to the edge and is gone by WAVE_TICKS.
    const onPulse = rims(burn, 500);
    expect(onPulse).toHaveLength(2);
    expect(onPulse[1]).toBeCloseTo(18, 9);
    const later = rims(burn, 500 + WAVE_TICKS - 1)[1] as number;
    expect(later).toBeGreaterThan(80);
    expect(later).toBeLessThan(90);
    expect(rims(burn, 500 + WAVE_TICKS)).toHaveLength(1);
    // 毒雲 hits nothing itself (its poison is its terms): no wave, so a floor of clouds is calm.
    expect(rims({ id: 5, radius: 100, ailment: 'poison' }, 500)).toHaveLength(1);
  });

  it('beats a zone that only applies its terms on each pulse: its rim brightens, then settles', () => {
    const { lines, draw } = setup();
    // Zone 5 made on tick 0 pulses on ticks 500, 515 …
    const rim = (zone: Zone, tick: number): Circle => {
      draw([zone], tick);
      return circles(lines)[0] as Circle;
    };
    for (const zone of [
      { id: 5, radius: 60, frost: 0.05 },
      { id: 5, radius: 60, ailment: 'poison' },
      { id: 5, radius: 60, ailment: 'bleed' },
    ] satisfies Zone[]) {
      const onPulse = rim(zone, 500);
      const settled = rim(zone, 500 + BEAT_TICKS);
      expect(onPulse.alpha).toBeGreaterThan(settled.alpha);
      expect(onPulse.width).toBeGreaterThan(settled.width);
      expect(rim(zone, 500 + 10)).toEqual(settled);
    }
    // A zone that hits sends its wave instead: its rim holds.
    const burn: Zone = { id: 5, radius: 60, scale: 0.2, ailment: 'burn' };
    expect(rim(burn, 500)).toEqual(rim(burn, 500 + BEAT_TICKS));
  });

  it('lets a poison cloud’s bubbles out mostly on its pulses', () => {
    const { fx, draw } = setup();
    const rise = vi.spyOn(fx, 'spawn');
    const bubbles = (from: number, to: number): number => {
      rise.mockClear();
      // Frames of 16 ms through ticks from..to, 4 a tick, several cycles over.
      for (let cycle = 0; cycle < 40; cycle++) {
        for (let tick = from; tick < to; tick++) {
          for (let f = 0; f < 4; f++) draw([{ id: 5, radius: 60, ailment: 'poison' }], tick, 16);
        }
      }
      return rise.mock.calls.length / (to - from);
    };
    // Zone 5 pulses on tick 500: the ticks of its beat against the calm ones after.
    expect(bubbles(500, 500 + BEAT_TICKS)).toBeGreaterThan(4 * bubbles(500 + BEAT_TICKS, 515));
  });

  it('keeps the floor frozen under frost and split under fire, and leaves it alone elsewhere', () => {
    const { floor, draw } = setup();
    const hold = vi.spyOn(floor, 'hold');
    const held = (zone: Zone): unknown[] => {
      hold.mockClear();
      draw([{ id: 4, ...zone }]);
      return hold.mock.calls.map(([kind, id]) => [kind, id]);
    };
    expect(held({ radius: 60, frost: 0.1 })).toEqual([[MARK_FROST, 4]]);
    expect(held({ radius: 150, scale: 0.5, tags: TAG.hit | TAG.cold })).toEqual([[MARK_FROST, 4]]);
    expect(held({ radius: 50, scale: 0.2, ailment: 'burn' })).toEqual([[MARK_CRACK, 4]]);
    expect(held({ radius: 60, ailment: 'poison' })).toEqual([]);
    expect(held({ radius: 120, slow: 0.3, source: 1 })).toEqual([]);
  });

  it('rims a blizzard, a wide fire and a slow field in light on the floor', () => {
    const { floor, draw } = setup();
    const light = (zone: Zone): number => {
      draw([zone]);
      return floor.lines.size;
    };
    expect(light({ radius: STORM_RADIUS, scale: 0.5, tags: TAG.hit | TAG.cold })).toBeGreaterThan(
      200,
    );
    expect(light({ radius: BURN_RING_RADIUS, scale: 0.2, ailment: 'burn' })).toBeGreaterThan(200);
    expect(light({ radius: BURN_RING_RADIUS - 1, scale: 0.2, ailment: 'burn' })).toBe(0);
    // 灼熱地帶, of the fire outer and of the poison outer.
    expect(light({ radius: 120, slow: 0.3, source: 1 })).toBeGreaterThan(200);
    expect(light({ radius: 120, slow: 0.3, source: 2 })).toBeGreaterThan(60);
    expect(light({ radius: 160, ailment: 'poison' })).toBe(0);
  });

  it('blends the floor’s patches normally, so overlapping zones keep their colours', () => {
    const { patches, lines, layer } = setup();
    expect([patches.blendMode, lines.blendMode, layer.airView.blendMode]).toEqual([
      'normal',
      'add',
      'add',
    ]);
  });

  it('flares a zone whose pulse hit something, decaying over a few frames', () => {
    const { patches, layer, draw } = setup();
    const zone: Zone = { id: 9, radius: 60, ailment: 'poison', scale: 0.1 };
    const alpha = (): number => (patches.particleChildren[0]?.color ?? 0) >>> 24;
    draw([zone], 500, 0);
    const calm = alpha();
    layer.zonePulse(9);
    draw([zone], 500, 0);
    expect(alpha()).toBeGreaterThan(calm);
    draw([zone], 500, 1000);
    expect(alpha()).toBe(calm);
    // Another zone's pulse flares nothing here.
    layer.zonePulse(10);
    draw([zone], 500, 0);
    expect(alpha()).toBe(calm);
  });

  it('licks flames up from burning ground, under the crowd, and raises embers and bubbles over it', () => {
    const { fx, flames, draw } = setup();
    const lick = vi.spyOn(flames, 'spawn');
    const rise = vi.spyOn(fx, 'spawn');
    for (let f = 0; f < 120; f++) draw([{ radius: 80, scale: 0.2, ailment: 'burn' }], 500, 16);
    const groups = (spy: typeof lick): Set<number> =>
      new Set(spy.mock.calls.map(([group]) => group));
    expect(lick.mock.calls.length).toBeGreaterThan(20);
    expect(groups(lick)).toEqual(new Set([FX_FLAME]));
    expect(groups(rise)).toEqual(new Set([FX_SPARK]));
    rise.mockClear();
    for (let f = 0; f < 120; f++) draw([{ radius: 80, ailment: 'poison' }], 500, 16);
    expect(rise.mock.calls.length).toBeGreaterThan(5);
    expect(groups(rise)).toEqual(new Set([FX_BUBBLE]));
  });

  it('draws a full pool without running out: every zone a patch, the air sprites within their cap', () => {
    const { patches, layer, draw } = setup();
    const full: Zone[] = Array.from({ length: ZONE_CAP + SIGNATURE_ZONE_CAP }, (_, i) => ({
      id: i + 1,
      radius: STORM_RADIUS + 50,
      scale: 0.5,
      tags: TAG.hit | TAG.cold,
    }));
    draw(full);
    expect(sprites(patches)).toBe(full.length * 8);
    expect(sprites(layer.airView)).toBeLessThanOrEqual(640);
  });

  it('forgets its flares and sprites on reset', () => {
    const { patches, lines, layer, draw } = setup();
    draw([{ id: 3, radius: 60, ailment: 'poison' }]);
    layer.zonePulse(3);
    layer.reset();
    expect([sprites(patches), sprites(layer.airView), circles(lines).length]).toEqual([0, 0, 0]);
  });
});
