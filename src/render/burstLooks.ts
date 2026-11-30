/**
 * The bursts of a tick off 熔核's run (V2: a 'burst' event of kind 'nova' or 'explode', 冰霜新星,
 * 新星, 擊殺爆炸, 碎裂暴擊, 爆靈's blast), held until the tick's events are in: a burst names no
 * element, so its look is its first hit's (src/render/effectLooks.ts hitLook), the area hit whose
 * point lies within it, as its hits follow its event; one no hit named (a nova that reached no
 * one) takes a fallback, the character's own. No Pixi, so the tests reach it.
 */

import { hitLook } from './effectLooks';

/** Bursts a tick holds at most; more are dropped. */
export const MAX_PENDING_BURSTS = 16;
/** A burst's first hit lies within its radius and this much more (the enemy's own). */
export const BURST_HIT_SLACK = 60;
/** Floats a burst keeps: x, y, radius, nova (1) or explode (0), its look (−1 until named). */
const STRIDE = 5;

/** Draws a burst: a nova or a blast at (x, y) of `radius` in look `look`. */
export type DrawBurst = (nova: boolean, x: number, y: number, radius: number, look: number) => void;

export class PendingBursts {
  private readonly data = new Float64Array(MAX_PENDING_BURSTS * STRIDE);
  private count = 0;

  /** Bursts held. */
  get size(): number {
    return this.count;
  }

  /** A burst: a nova (`nova`) or a blast at (x, y) of `radius`, its look still to name. */
  queue(nova: boolean, x: number, y: number, radius: number): void {
    if (this.count >= MAX_PENDING_BURSTS) return;
    const at = this.count++ * STRIDE;
    const data = this.data;
    data[at] = x;
    data[at + 1] = y;
    data[at + 2] = radius;
    data[at + 3] = nova ? 1 : 0;
    data[at + 4] = -1;
  }

  /**
   * An area hit at (x, y) with damage tags `tags`, of a source whose look is `own`: it names the
   * look of the newest burst still without one that it lies within.
   */
  name(x: number, y: number, tags: number, own: number): void {
    const data = this.data;
    for (let b = this.count - 1; b >= 0; b--) {
      const at = b * STRIDE;
      if ((data[at + 4] as number) >= 0) continue;
      const dx = x - (data[at] as number);
      const dy = y - (data[at + 1] as number);
      const reach = (data[at + 2] as number) + BURST_HIT_SLACK;
      if (dx * dx + dy * dy > reach * reach) continue;
      data[at + 4] = hitLook(tags, own);
      return;
    }
  }

  /** Draws every held burst in its look, `fallback` for one no hit named, and forgets them. */
  flush(draw: DrawBurst, fallback: number): void {
    const data = this.data;
    for (let b = 0; b < this.count; b++) {
      const at = b * STRIDE;
      const look = data[at + 4] as number;
      draw(
        data[at + 3] === 1,
        data[at] as number,
        data[at + 1] as number,
        data[at + 2] as number,
        look >= 0 ? look : fallback,
      );
    }
    this.count = 0;
  }

  /** Forgets every held burst, as at the start of a run. */
  clear(): void {
    this.count = 0;
  }
}
