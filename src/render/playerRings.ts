/**
 * The rings round the player that no event carries (SimState.rings, E19), redrawn into two
 * Graphics each frame on a character run:
 *
 * - 光環's aura (gd §4.12, 粉白 #FFD6EC 「光圈與旋轉球」): a faint disc out to its reach and a
 *   rim at its edge, which flashes outward as a pulse of kind 'aura' hits (pulse()).
 * - 金山's gold ring (gd §4.14, 金 #FFD23F): a dashed ring at its radius, turning slowly.
 * - The orbits' orbs (環繞球): each orb a glowing dot with a short tail on its ring, at the angle
 *   the sim gives it (src/sim/emitters/orbit.ts), a tick's fraction ahead by `alpha`.
 * - The combo (gd §4.6, 洋紅 #FF4FB8 「殘影與節拍環」): an arc round the construct that fills with
 *   the stacks toward full (SimState.rings.comboFull) and beats while full.
 *
 * - 避雷塔's rods (SimState.rings.rods): a base plate on the floor at each corner and, over the
 *   crowd, a post with three coil rings and a tip that hums in the chain's purple.
 *
 * The floor view holds the aura, the gold ring and the rods' plates, under the crowd; the air view
 * the orbs, the rods' posts and the combo arc, over it. A run with none of them draws nothing.
 */

import { Graphics } from 'pixi.js';
import type { SimState } from '../sim';
import { TICK_RATE } from '../sim';
import { COLORS } from './palette';
import { LOOK_AURA, LOOK_COLORS, LOOK_COMBO, LOOK_GREED } from './effectLooks';

const AURA = (LOOK_COLORS[LOOK_AURA] as { main: number }).main;
const COMBO = (LOOK_COLORS[LOOK_COMBO] as { main: number }).main;
const GREED = (LOOK_COLORS[LOOK_GREED] as { main: number }).main;

const TWO_PI = Math.PI * 2;
/** An aura pulse's flash: this long, the rim swelling this much past the reach. */
const AURA_FLASH_MS = 220;
const AURA_FLASH_GROW = 0.12;
/** The gold ring's dashes: this many, a quarter-turn every this many seconds. */
const GOLD_DASHES = 36;
const GOLD_TURN_SEC = 24;
/** An orb's tail, as a fraction of a turn behind it, in this many pieces. */
const ORB_TAIL = 0.06;
const ORB_TAIL_PIECES = 5;
/** The combo arc's radius round the player, its width, and a full combo's beat period. */
const COMBO_RADIUS = 58;
const COMBO_WIDTH = 4;
const COMBO_BEAT_MS = 500;
/** A rod: its plate's radius, its post's height, and its tip's hum period. */
const ROD_PLATE = 22;
const ROD_HEIGHT = 46;
const ROD_HUM_SEC = 1.3;

export class PlayerRingsLayer {
  readonly floorView = new Graphics({ label: 'player-rings-floor' });
  readonly airView = new Graphics({ label: 'player-rings-air' });
  private flashMs = 0;
  private beatMs = 0;

  constructor() {
    this.airView.blendMode = 'add';
  }

  /** An aura pulse hit something: its rim flashes. */
  pulse(): void {
    this.flashMs = AURA_FLASH_MS;
  }

  clear(): void {
    this.flashMs = 0;
    this.beatMs = 0;
    this.floorView.clear();
    this.airView.clear();
  }

  update(state: Readonly<SimState>, alpha: number, dt: number): void {
    const floor = this.floorView;
    const air = this.airView;
    floor.clear();
    air.clear();
    const rings = state.rings;
    const { x, y } = state.player;
    const t = (state.tick - 1 + alpha) / TICK_RATE;
    this.flashMs = Math.max(0, this.flashMs - dt);

    if (rings.auraRadius > 0) {
      const r = rings.auraRadius;
      const color = AURA;
      floor.circle(x, y, r).fill({ color, alpha: 0.05 });
      floor.circle(x, y, r).stroke({ width: 2, color, alpha: 0.35 });
      if (this.flashMs > 0) {
        const u = 1 - this.flashMs / AURA_FLASH_MS;
        floor
          .circle(x, y, r * (1 + AURA_FLASH_GROW * u))
          .stroke({ width: 3 * (1 - u) + 1, color, alpha: 0.55 * (1 - u) });
      }
    }

    if (rings.goldRingRadius > 0) {
      const r = rings.goldRingRadius;
      const turn = ((t / GOLD_TURN_SEC) * TWO_PI) / 4;
      const step = TWO_PI / GOLD_DASHES;
      for (let k = 0; k < GOLD_DASHES; k++) {
        const a = turn + k * step;
        floor.moveTo(x + r * Math.cos(a), y + r * Math.sin(a));
        floor.arc(x, y, r, a, a + step * 0.55);
      }
      floor.stroke({ width: 2, color: GREED, alpha: 0.5 });
    }

    for (let i = 0; i < rings.rods.length; i++) {
      const rod = rings.rods[i] as { readonly x: number; readonly y: number };
      const color = COLORS.chain;
      floor.circle(rod.x, rod.y, ROD_PLATE * 1.8).fill({ color, alpha: 0.06 });
      floor.regularPoly(rod.x, rod.y, ROD_PLATE, 6).fill({ color: 0x140c24, alpha: 0.9 });
      floor.regularPoly(rod.x, rod.y, ROD_PLATE, 6).stroke({ width: 2, color, alpha: 0.6 });
      const top = rod.y - ROD_HEIGHT;
      air.moveTo(rod.x, rod.y).lineTo(rod.x, top);
      air.stroke({ width: 3, color, alpha: 0.7 });
      for (let k = 1; k <= 3; k++) {
        const cy = rod.y - (ROD_HEIGHT * k) / 4;
        air.ellipse(rod.x, cy, 9 - k * 1.5, 3).stroke({ width: 1.5, color, alpha: 0.55 });
      }
      // Each rod hums a little out of step with the others.
      const hum = 0.5 + 0.5 * Math.sin(TWO_PI * (t / ROD_HUM_SEC + i * 0.27));
      air.circle(rod.x, top, 9 + 4 * hum).fill({ color, alpha: 0.12 + 0.12 * hum });
      air.circle(rod.x, top, 4).fill({ color: COLORS.shock, alpha: 0.9 });
      air.circle(rod.x, top, 1.8).fill({ color: 0xffffff, alpha: 1 });
    }

    for (const orbit of rings.orbits) {
      const color = AURA;
      const base = orbit.revPerSec * t;
      for (let o = 0; o < orbit.count; o++) {
        const turn = base + o / orbit.count;
        const a = TWO_PI * turn;
        const ox = x + orbit.radius * Math.cos(a);
        const oy = y + orbit.radius * Math.sin(a);
        // The tail trails the way it turns (revPerSec's sign).
        const back = Math.sign(orbit.revPerSec) * ORB_TAIL * TWO_PI;
        for (let k = ORB_TAIL_PIECES; k >= 1; k--) {
          const b = a - (back * k) / ORB_TAIL_PIECES;
          const s = 1 - k / (ORB_TAIL_PIECES + 1);
          air
            .circle(
              x + orbit.radius * Math.cos(b),
              y + orbit.radius * Math.sin(b),
              orbit.orbRadius * s,
            )
            .fill({ color, alpha: 0.18 * s });
        }
        air.circle(ox, oy, orbit.orbRadius * 1.8).fill({ color, alpha: 0.18 });
        air.circle(ox, oy, orbit.orbRadius).fill({ color, alpha: 0.85 });
        air.circle(ox, oy, orbit.orbRadius * 0.45).fill({ color: 0xffffff, alpha: 1 });
      }
    }

    const full = rings.comboFull;
    if (full > 0 && state.comboStacks > 0) {
      const color = COMBO;
      const share = Number.isFinite(full) ? Math.min(1, state.comboStacks / full) : 1;
      const start = -Math.PI / 2;
      air.arc(x, y, COMBO_RADIUS, start, start + TWO_PI * share);
      air.stroke({ width: COMBO_WIDTH, color, alpha: 0.75 });
      if (share >= 1) {
        this.beatMs = (this.beatMs + dt) % COMBO_BEAT_MS;
        const u = this.beatMs / COMBO_BEAT_MS;
        air.circle(x, y, COMBO_RADIUS + 18 * u).stroke({ width: 2, color, alpha: 0.6 * (1 - u) });
      } else {
        this.beatMs = 0;
      }
    }
  }
}
