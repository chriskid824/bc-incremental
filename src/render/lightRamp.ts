/**
 * The light of an effect's line (2026-12-26, Hoshi's 「技能特效也參考對方的效果怎麼生成」): what a cut
 * across it looks like, from its white-hot core through its colour to its haze, for every heat
 * from dark to white-hot. One texture holds them all: a row a colour, in it the line in the left
 * half and its haze alone in the right, the heat along each half and the cut down the row. So a
 * mesh whose every point names a heat (src/render/lightLines.ts) draws lines of any colour that
 * cool along their way in one draw call.
 *
 * Painted in code into a plain byte buffer, so it needs no canvas.
 */

import { BufferImageSource, Texture } from 'pixi.js';

/** Texels a heat ramp is wide, and a colour's row tall: its outermost two are dark. */
const HEATS = 32;
const ROW = 32;
/** Colours held at once: far above a run's (the enemies', the looks' and the palette's). */
const ROWS = 48;
const WIDTH = HEATS * 2;
const HEIGHT = ROW * ROWS;

/** The line's core and body, as shares of the way from its middle to its edge. */
const CORE = 0.1;
const BODY = 0.27;
/** How strong the soft skirt round a line is, and a haze's middle. */
const SKIRT = 0.2;
const HAZE = 0.5;

const clamp01 = (value: number): number => (value <= 0 ? 0 : value >= 1 ? 1 : value);
const bell = (value: number): number => Math.exp(-value * value);

/** 0 below `from`, 1 above `to`, eased between. */
function smooth(from: number, to: number, value: number): number {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
}

/** A channel of the colour a light cools to: deeper, as its weaker channels go out first. */
const cooled = (channel: number): number => channel ** 1.7;

/**
 * The light at `across` (0 the middle, 1 the edge) of a line at `heat` (0 dark, 1 white-hot) in
 * `color` (0xRRGGBB), or of its haze: red, green and blue, each 0 to 1.
 */
export function lightAt(
  color: number,
  heat: number,
  across: number,
  haze: boolean,
): readonly [number, number, number] {
  const h = clamp01(heat);
  const a = clamp01(across);
  const edge = 1 - a;
  const strength = haze
    ? HAZE * edge * edge * bell(a / 0.75) * h
    : (bell(a / BODY) + SKIRT * edge * edge) * h;
  const white = haze ? 0 : bell(a / CORE) * smooth(0.3, 0.9, h);
  // Cooler light is deeper in colour.
  const warm = smooth(0, 0.75, h);
  const channel = (shift: number): number => {
    const c = ((color >> shift) & 0xff) / 255;
    return clamp01((cooled(c) + (c - cooled(c)) * warm) * strength + white);
  };
  return [channel(16), channel(8), channel(0)];
}

/** The rows of light, painted as colours are asked for. */
export class LightRamps {
  readonly texture: Texture;
  private readonly bytes = new Uint8Array(WIDTH * HEIGHT * 4);
  private readonly source: BufferImageSource;
  /** Each painted colour's row. */
  private readonly rows = new Map<number, number>();

  constructor() {
    // Opaque: light on black, which adding leaves as it was.
    for (let i = 3; i < this.bytes.length; i += 4) this.bytes[i] = 255;
    this.source = new BufferImageSource({
      resource: this.bytes,
      width: WIDTH,
      height: HEIGHT,
      format: 'rgba8unorm',
      label: 'light-ramps',
    });
    this.texture = new Texture({ source: this.source });
  }

  /** Where `color`'s row starts, as the texture's v; a colour past the last row takes the first. */
  row(color: number): number {
    let row = this.rows.get(color);
    if (row === undefined) {
      row = this.rows.size < ROWS ? this.rows.size : 0;
      this.rows.set(color, row);
      if (this.rows.size <= ROWS) this.paint(row, color);
    }
    return row / ROWS;
  }

  private paint(row: number, color: number): void {
    for (let y = 1; y < ROW - 1; y++) {
      const across = Math.abs((y - (ROW - 1) / 2) / ((ROW - 3) / 2));
      for (let x = 0; x < WIDTH; x++) {
        const haze = x >= HEATS;
        const light = lightAt(color, (x % HEATS) / (HEATS - 1), across, haze);
        const at = ((row * ROW + y) * WIDTH + x) * 4;
        for (let i = 0; i < 3; i++) this.bytes[at + i] = Math.round((light[i] as number) * 255);
      }
    }
    this.source.update();
  }
}

/** A row's height, as the texture's v: a line's cut runs down it. */
export const ROW_V = 1 / ROWS;

/** The texture's u of `heat` (0 to 1), in the line's half or the haze's. */
export function heatU(heat: number, haze: boolean): number {
  return (0.5 + clamp01(heat) * (HEATS - 1) + (haze ? HEATS : 0)) / WIDTH;
}
