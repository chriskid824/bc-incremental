/**
 * The bursts of a tick off 熔核's run (V2: a 'burst' event of kind 'nova' or 'explode', 冰霜新星,
 * 新星, 擊殺爆炸, 碎裂暴擊, 爆靈's blast), held until the tick's events are in: a burst names no
 * element, so its look is its first hit's (src/render/effectLooks.ts hitLook), the area hit whose
 * point lies within it, as its hits follow its event. One no hit named (a blast or a nova that
 * reached no one) takes the look last named for a burst of its kind and radius, as one source's
 * bursts share a radius (焰蜂's blasts stay fiery on 蜂巢), else a fallback, the character's own.
 * No Pixi, so the tests reach it.
 */

import { hitLook } from './effectLooks';

/** Bursts a tick holds at most; more are dropped. */
export const MAX_PENDING_BURSTS = 16;
/** A burst's first hit lies within its radius and this much more (the enemy's own). */
export const BURST_HIT_SLACK = 60;
/** Floats a burst keeps: x, y, radius, nova (1) or explode (0), its look (−1 until named). */
const STRIDE = 5;
/** Kinds and radii whose last named look is remembered, the oldest forgotten first. */
export const REMEMBERED_LOOKS = 16;

/** Draws a burst: a nova or a blast at (x, y) of `radius` in look `look`. */
export type DrawBurst = (nova: boolean, x: number, y: number, radius: number, look: number) => void;

export class PendingBursts {
  private readonly data = new Float64Array(MAX_PENDING_BURSTS * STRIDE);
  private count = 0;
  /** A remembered burst's key (its radius, negative for a nova; 0 for none) and its look. */
  private readonly memoryKey = new Float64Array(REMEMBERED_LOOKS);
  private readonly memoryLook = new Int8Array(REMEMBERED_LOOKS);
  private memoryNext = 0;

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

  /**
   * Draws every held burst in its look: one no hit named in the look last named for its kind and
   * radius, this tick's included, else `fallback`. Then forgets them.
   */
  flush(draw: DrawBurst, fallback: number): void {
    const data = this.data;
    for (let b = 0; b < this.count; b++) {
      const at = b * STRIDE;
      const look = data[at + 4] as number;
      if (look >= 0) this.remember(this.keyOf(at), look);
    }
    for (let b = 0; b < this.count; b++) {
      const at = b * STRIDE;
      const look = data[at + 4] as number;
      draw(
        data[at + 3] === 1,
        data[at] as number,
        data[at + 1] as number,
        data[at + 2] as number,
        look >= 0 ? look : this.recall(this.keyOf(at), fallback),
      );
    }
    this.count = 0;
  }

  /** Forgets every held burst and every remembered look, as at the start of a run. */
  clear(): void {
    this.count = 0;
    this.memoryKey.fill(0);
    this.memoryLook.fill(0);
    this.memoryNext = 0;
  }

  /** The key a held burst's look is remembered by: its radius, negative for a nova. */
  private keyOf(at: number): number {
    const radius = this.data[at + 2] as number;
    return this.data[at + 3] === 1 ? -radius : radius;
  }

  private remember(key: number, look: number): void {
    if (key === 0) return;
    for (let m = 0; m < REMEMBERED_LOOKS; m++) {
      if (this.memoryKey[m] === key) {
        this.memoryLook[m] = look;
        return;
      }
    }
    this.memoryKey[this.memoryNext] = key;
    this.memoryLook[this.memoryNext] = look;
    this.memoryNext = (this.memoryNext + 1) % REMEMBERED_LOOKS;
  }

  private recall(key: number, fallback: number): number {
    if (key === 0) return fallback;
    for (let m = 0; m < REMEMBERED_LOOKS; m++) {
      if (this.memoryKey[m] === key) return this.memoryLook[m] as number;
    }
    return fallback;
  }
}
