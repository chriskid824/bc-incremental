/**
 * 斬擊線 (docs/v3/game-design-v3.md §4.6, §11.6): the 'slash' event's cut from (x1, y1) to
 * (x2, y2), `width` wide, as a white-hot line of 暴擊's low-chroma light (#FFF4D6) that snaps out
 * from its start in SLASH_GROW_MS, then thins and fades. 火暴「爆斬」 draws one from each
 * explosion, the crit outer's 斬首線 one from each crit. Each is a blade of light, wide in its
 * middle and drawn out to a point at both ends, in a soft haze (src/render/lightLines.ts, the
 * renderer's trails). At most SLASH_CAP show: a new slash past the cap takes the oldest one's
 * place, so the newest cut always shows.
 */

import type { LightLines } from './lightLines';
import { MAGMA_COLORS } from './palette';
import { ageStep } from './timing';

export const SLASH_CAP = 12;
export const SLASH_MS = 300;
const SLASH_GROW_MS = 60;
/** How far along a blade its points lie, and its width at each, as a share of its widest. */
const BLADE_AT = [0, 0.08, 0.25, 0.55, 0.82, 0.95, 1] as const;
const BLADE_WIDTH = [0.12, 0.42, 0.85, 1, 0.7, 0.35, 0.1] as const;
/** The blade's light and its haze: how many times the slash's width they are across, dark to dark. */
const BLADE = 1.9;
const HAZE = 5;
const HAZE_HEAT = 0.6;

/** How far along its line a slash `ageMs` old reaches, 0 to 1: out in SLASH_GROW_MS. */
export function slashReach(ageMs: number): number {
  if (ageMs <= 0) return 0;
  if (ageMs >= SLASH_GROW_MS) return 1;
  const k = 1 - ageMs / SLASH_GROW_MS;
  return 1 - k * k;
}

/** How bright a slash `ageMs` old is: full while it grows, then fading to 0 at SLASH_MS. */
export function slashAlpha(ageMs: number): number {
  if (ageMs <= SLASH_GROW_MS) return 1;
  if (ageMs >= SLASH_MS) return 0;
  const t = 1 - (ageMs - SLASH_GROW_MS) / (SLASH_MS - SLASH_GROW_MS);
  return t * t;
}

interface Slash {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  ageMs: number;
  fresh: boolean;
}

export class SlashLayer {
  private readonly slashes: Slash[] = [];
  /** The oldest live slash: the next to be replaced once the layer is full. */
  private oldest = 0;

  constructor(
    /** Takes the blades, in the frame it has open at update. */
    private readonly trails: LightLines,
    private readonly color: number = MAGMA_COLORS.slash,
  ) {}

  /** Live slashes. */
  get size(): number {
    return this.slashes.length;
  }

  add(x1: number, y1: number, x2: number, y2: number, width: number): void {
    let slash: Slash;
    if (this.slashes.length < SLASH_CAP) {
      slash = { x1, y1, x2, y2, width, ageMs: 0, fresh: true };
      this.slashes.push(slash);
    } else {
      slash = this.slashes[this.oldest] as Slash;
      this.oldest = (this.oldest + 1) % SLASH_CAP;
    }
    slash.x1 = x1;
    slash.y1 = y1;
    slash.x2 = x2;
    slash.y2 = y2;
    slash.width = width;
    slash.ageMs = 0;
    slash.fresh = true;
  }

  clear(): void {
    this.slashes.length = 0;
    this.oldest = 0;
  }

  update(dtMs: number): void {
    for (const slash of this.slashes) {
      slash.ageMs += ageStep(dtMs, slash.fresh);
      slash.fresh = false;
      const heat = slashAlpha(slash.ageMs);
      const thin = 0.4 + 0.6 * heat;
      this.blade(slash, slash.width * HAZE * thin, HAZE_HEAT * heat, true);
      this.blade(slash, slash.width * BLADE * thin, heat, false);
    }
    // Expired slashes leave the list; the ring of the oldest restarts at the front.
    let kept = 0;
    for (const slash of this.slashes) {
      if (slash.ageMs < SLASH_MS) this.slashes[kept++] = slash;
    }
    if (kept !== this.slashes.length) {
      this.slashes.length = kept;
      this.oldest = 0;
    }
  }

  /** The part of a slash's line it has reached, `width` across at its widest. */
  private blade(slash: Slash, width: number, heat: number, haze: boolean): void {
    if (heat <= 0) return;
    const { trails } = this;
    const reach = slashReach(slash.ageMs);
    trails.start(this.color, haze);
    for (let i = 0; i < BLADE_AT.length; i++) {
      const u = reach * (BLADE_AT[i] as number);
      trails.to(
        slash.x1 + (slash.x2 - slash.x1) * u,
        slash.y1 + (slash.y2 - slash.y1) * u,
        width * (BLADE_WIDTH[i] as number),
        heat,
      );
    }
    trails.stop();
  }
}
