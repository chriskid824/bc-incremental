import { describe, expect, it } from 'vitest';
import { heatU, lightAt, LightRamps, ROW_V } from './lightRamp';

const VIOLET = 0xb48cff;
const sum = (light: readonly [number, number, number]): number => light[0] + light[1] + light[2];

describe('lightAt: a cut across a line of light', () => {
  it('is white in the middle of a hot line and its colour beside it, dark at its edge', () => {
    expect(lightAt(VIOLET, 1, 0, false)).toEqual([1, 1, 1]);
    const [r, g, b] = lightAt(VIOLET, 1, 0.3, false);
    expect(b).toBeGreaterThan(r);
    expect(r).toBeGreaterThan(g);
    expect(sum(lightAt(VIOLET, 1, 1, false))).toBeLessThan(0.01);
  });

  it('cools: dimmer with less heat, no white left in it, deeper in colour, and dark at none', () => {
    const middle = [1, 0.6, 0.4, 0.2, 0].map((heat) => sum(lightAt(VIOLET, heat, 0, false)));
    for (let i = 1; i < middle.length; i++) {
      expect(middle[i]).toBeLessThan(middle[i - 1] as number);
    }
    expect(middle[4]).toBe(0);
    const cool = lightAt(VIOLET, 0.25, 0, false);
    // Its weakest channel is farther below its strongest than the colour's own is.
    expect(cool[1] / cool[2]).toBeLessThan(0x8c / 0xff);
  });

  it('has a haze with no white core, softer than the line at the same heat', () => {
    const haze = lightAt(VIOLET, 1, 0, true);
    expect(Math.max(...haze)).toBeLessThan(0.6);
    expect(sum(haze)).toBeLessThan(sum(lightAt(VIOLET, 1, 0, false)));
    expect(sum(lightAt(VIOLET, 1, 1, true))).toBe(0);
  });
});

describe('LightRamps', () => {
  it('gives each colour a row of its own and keeps it, painting it on first use', () => {
    const ramps = new LightRamps();
    const pixels = ramps.texture.source.resource as Uint8Array;
    expect(pixels.some((byte, i) => i % 4 !== 3 && byte > 0)).toBe(false);
    const violet = ramps.row(VIOLET);
    const orange = ramps.row(0xff7a2f);
    expect(orange - violet).toBeCloseTo(ROW_V, 9);
    expect(ramps.row(VIOLET)).toBe(violet);
    expect(pixels.some((byte, i) => i % 4 !== 3 && byte > 0)).toBe(true);
  });

  it('hands the first row to the colours past its last, painting nothing over it', () => {
    const ramps = new LightRamps();
    const first = ramps.row(0xffffff);
    for (let i = 1; i < 1 / ROW_V; i++) ramps.row(i);
    const pixels = Uint8Array.from(ramps.texture.source.resource as Uint8Array);
    expect(ramps.row(0x123456)).toBe(first);
    expect(ramps.texture.source.resource).toEqual(pixels);
  });

  it('keeps a line’s heats apart from its haze’s', () => {
    expect(heatU(0, false)).toBeGreaterThan(0);
    expect(heatU(1, false)).toBeLessThan(0.5);
    expect(heatU(0, true)).toBeGreaterThan(0.5);
    expect(heatU(1, true)).toBeLessThan(1);
    // Past its ends the ramp stays on its own half.
    expect(heatU(7, false)).toBe(heatU(1, false));
    expect(heatU(-7, true)).toBe(heatU(0, true));
  });
});
