/**
 * Enemy views: one pooled view per live enemy id, built once per enemy type (src/render/enemyView.ts,
 * its shapes in enemyShapes.ts). Geometry is drawn in white and colored by tint, so hit flashes and
 * burn flicker only change the tint; a dark backing under the fill keeps each shape a readable
 * silhouette over bright effects. Every enemy also lays a soft glow in its colour on a shared
 * particle layer under the crowd (2026-12-12, the slice image's 「同色微光」), blended normally so a
 * dense crowd tints the floor in its colours instead of adding up to white.
 * Burning enemies (docs/GDD.md §3.3) also get a flickering fire glow on a shared additive
 * particle layer under the crowd, and shed flames that rise and cool, also drawn under the
 * crowd so the enemy's own outline and color stay on top; both grow with the stack count up to
 * a low cap. Flame emission shares one budget per second across all burning enemies.
 * The stack count is the burn's live stacks at the tick the frame shows (liveBurnStacks,
 * src/sim/ailments/records.ts): the records that have not ended, or the burn rings' stacks while
 * one of them has not. Not Enemy.burnStacks, which a damage-over-time step's ring recount sets to
 * 0 while a burn record still burns on an enemy that also holds a ring (burn plus poison).
 */

import { Container, Particle, ParticleContainer } from 'pixi.js';
import type { Texture } from 'pixi.js';
import { div, toNumber } from '../core/num';
import type { EnemyId, GameData } from '../data/types';
import type { EnemyState } from '../sim';
import { frostMeter, holdsFrozen } from '../sim/ailments/frost';
import { liveBurnStacks } from '../sim/ailments/records';
import { livePoisonStacks } from '../sim/ailments/rings';
import { activeShockStacks } from '../sim/ailments/shock';
import type { Enemy } from '../sim/systems/context';
import type { Bursts } from './bursts';
import type { EnemySpot } from './drones';
import { EnemyView, HIT_PUNCH } from './enemyView';
import { packColor } from './fx';
import { COLORS, mixColor } from './palette';
import { defaultRandom } from './random';
import type { RenderRandom } from './random';

export { HIT_PUNCH };

const FLASH_MS = 100;
/** Burn visuals stop growing at this many stacks (eternalFlame has no stack cap). */
const BURN_VISUAL_STACKS = 4;
/** Flames per second from one burning enemy, at 1 stack and per extra stack. */
const FLAME_RATE = 11;
const FLAME_RATE_PER_STACK = 3;
/** Flames per second across all burning enemies; above it each enemy emits proportionally less. */
const FLAME_BUDGET = 650;
/** How far a burning enemy's tint leans toward the fire color: base, at full heat, flicker. */
const BURN_TINT = 0.06;
const BURN_TINT_HEAT = 0.08;
const BURN_TINT_FLICKER = 0.06;
/** Poison visuals stop growing at this many stacks. */
const POISON_VISUAL_STACKS = 6;
/** How far a poisoned enemy's tint leans toward the poison green: base, at full stacks, pulse. */
/**
 * How far a shocked enemy's tint leans toward the shock purple: base, more with its stacks up to
 * SHOCK_VISUAL_STACKS, and a crackle that flickers on for a few frames at a time.
 */
const SHOCK_TINT = 0.22;
const SHOCK_TINT_STACKS = 0.18;
const SHOCK_TINT_CRACKLE = 0.3;
const SHOCK_VISUAL_STACKS = 10;
const POISON_TINT = 0.2;
const POISON_TINT_STACKS = 0.14;
const POISON_TINT_PULSE = 0.08;
/**
 * How far a chilled enemy's tint leans toward the chill blue: any chill, and more up to a full
 * meter, so a light chill still shows.
 */
const CHILL_TINT = 0.15;
const CHILL_TINT_METER = 0.4;
/** How far a frozen enemy's tint leans toward the frozen ice-blue: most of the way. */
const FROZEN_TINT = 0.8;
/** Glow texture diameter in pixels (src/render/fxTextures.ts). */
const GLOW_SIZE = 64;
/**
 * The body glow under every enemy: its diameter as a multiple of the enemy's radius and its
 * alpha. The glow texture peaks at its middle, which the body's dark backing covers, so what
 * shows is a faint rim in the body's colour fading out about a radius beyond the outline.
 */
export const BODY_GLOW_SPREAD = 3.6;
export const BODY_GLOW_ALPHA = 0.55;

export class EnemyLayer {
  readonly view = new Container({ label: 'enemies' });
  /** Every enemy's soft glow in its own colour; add it under `burnGlow`. */
  readonly bodyGlow: ParticleContainer;
  private readonly bodyGlows: Particle[] = [];
  /** Fire glows of burning enemies; add it under `view`. */
  readonly burnGlow: ParticleContainer;
  private readonly glows: Particle[] = [];
  private readonly active = new Map<number, EnemyView>();
  private readonly pools = new Map<EnemyId, EnemyView[]>();
  private frame = 0;
  private timeMs = 0;
  /** Flames per second all burning enemies asked for last frame. */
  private flameDemand = 0;
  /** Map visitor for update(): frees views of enemies gone this frame, without allocating. */
  private readonly releaseUnseen = (view: EnemyView, id: number): void => {
    if (view.seenFrame === this.frame) return;
    this.release(view);
    this.active.delete(id);
  };

  constructor(
    private readonly data: GameData,
    private readonly glowTexture: Texture,
    private readonly random: RenderRandom = defaultRandom,
  ) {
    this.bodyGlow = new ParticleContainer({
      label: 'body-glow',
      texture: glowTexture,
      dynamicProperties: { position: true, color: true, vertex: true },
    });
    this.burnGlow = new ParticleContainer({
      label: 'burn-glow',
      texture: glowTexture,
      dynamicProperties: { position: true, color: true, vertex: true },
    });
    this.burnGlow.blendMode = 'add';
  }

  /** Starts a white flash on the enemy, if it has a view; `punch` is the scale bump. */
  flash(enemyId: number, punch = HIT_PUNCH): void {
    const view = this.active.get(enemyId);
    if (view === undefined) return;
    // Overlapping flashes keep the bigger punch.
    view.punch = view.flashMs > 0 ? Math.max(punch, view.punch) : punch;
    view.flashMs = FLASH_MS;
  }

  /**
   * Where enemy `id` was drawn by the last update and its radius, or null when it has no view
   * (gone, or not drawn yet). Read-only: the drone layer places its chase brackets with it.
   */
  positionOf(id: number): EnemySpot | null {
    const view = this.active.get(id);
    if (view === undefined) return null;
    return { x: view.root.position.x, y: view.root.position.y, radius: view.radius };
  }

  /** Releases every view; enemy ids restart with each run. */
  clear(): void {
    for (const view of this.active.values()) this.release(view);
    this.active.clear();
    this.bodyGlow.particleChildren.length = 0;
    this.bodyGlow.update();
    this.burnGlow.particleChildren.length = 0;
    this.burnGlow.update();
    this.flameDemand = 0;
  }

  /** The spin and flicker clock and the frame count back at zero, as a new layer has them. */
  rewind(): void {
    this.frame = 0;
    this.timeMs = 0;
  }

  /**
   * Positions and tints every live enemy; burning ones glow and shed flames via `bursts`. `tick`
   * is the tick the frame shows (SimState.tick): the burns are read at it, never at the clock.
   */
  update(
    enemies: readonly EnemyState[],
    tick: number,
    alpha: number,
    dtMs: number,
    bursts: Bursts,
  ): void {
    this.frame++;
    this.timeMs += dtMs;
    const seconds = this.timeMs / 1000;
    const dt = dtMs / 1000;
    const flameShare = this.flameDemand > FLAME_BUDGET ? FLAME_BUDGET / this.flameDemand : 1;
    let demand = 0;
    let glowCount = 0;
    const glowChildren = this.burnGlow.particleChildren;
    const previousGlows = glowChildren.length;
    let bodyCount = 0;
    const bodyChildren = this.bodyGlow.particleChildren;
    const previousBodies = bodyChildren.length;
    for (let i = 0; i < enemies.length; i++) {
      const enemy = enemies[i] as EnemyState;
      if (!enemy.alive) continue;
      let view = this.active.get(enemy.id);
      if (view === undefined) {
        view = this.acquire(enemy);
        this.active.set(enemy.id, view);
      }
      view.seenFrame = this.frame;
      view.flashMs = Math.max(0, view.flashMs - dtMs);
      const x = enemy.prevX + (enemy.x - enemy.prevX) * alpha;
      const y = enemy.prevY + (enemy.y - enemy.prevY) * alpha;
      view.root.position.set(x, y);
      view.body.rotation = view.turn(enemy, seconds);
      if (view.inner) view.inner.rotation = -2 * view.body.rotation;
      view.draw(enemy, seconds);

      let tint = view.tintOf(enemy);
      const record = enemy as Enemy;
      const poison = livePoisonStacks(record, tick);
      if (poison > 0) {
        const pulse = 0.5 + 0.5 * Math.sin(seconds * 5 + enemy.id * 1.3);
        const k = Math.min(poison, POISON_VISUAL_STACKS) / POISON_VISUAL_STACKS;
        tint = mixColor(
          tint,
          COLORS.poison,
          POISON_TINT + POISON_TINT_STACKS * k + POISON_TINT_PULSE * pulse,
        );
      }
      const shock = activeShockStacks(record, tick);
      if (shock > 0) {
        // On for about a third of the time, in short bursts, like an arc catching.
        const crackle = Math.sin(seconds * 41 + enemy.id * 2.3) > 0.45 ? 1 : 0;
        const k = Math.min(shock, SHOCK_VISUAL_STACKS) / SHOCK_VISUAL_STACKS;
        tint = mixColor(
          tint,
          COLORS.shock,
          SHOCK_TINT + SHOCK_TINT_STACKS * k + SHOCK_TINT_CRACKLE * crackle,
        );
      }
      // SimState.enemies are the run's Enemy records (src/sim/systems/context.ts). One scan of its
      // burn records, at most RunContext.burnCap of them; none under eternalFlame, whose burns are
      // rings.
      const stacks = liveBurnStacks(record, tick);
      if (stacks > 0) {
        const heat = Math.min(stacks, BURN_VISUAL_STACKS) / BURN_VISUAL_STACKS;
        const flicker = 0.5 + 0.5 * Math.sin(seconds * 23 + enemy.id * 1.7);
        const flutter = 0.5 + 0.5 * Math.sin(seconds * 37 + enemy.id * 0.9);
        // A warm cast only: the enemy keeps its own color and outline over its fire.
        tint = mixColor(
          tint,
          COLORS.burn,
          BURN_TINT + BURN_TINT_HEAT * heat + BURN_TINT_FLICKER * flicker,
        );

        let glow = this.glows[glowCount];
        if (glow === undefined) {
          glow = new Particle({ texture: this.glowTexture, anchorX: 0.5, anchorY: 0.5 });
          this.glows.push(glow);
        }
        const size = (view.radius * (3.4 + 1.6 * heat) * (0.9 + 0.15 * flutter)) / GLOW_SIZE;
        glow.x = x;
        glow.y = y - view.radius * 0.35;
        glow.scaleX = size;
        glow.scaleY = size * 1.2;
        // Deep orange, never the hot yellow: the glow texture's core already peaks at full.
        glow.color = packColor(
          mixColor(COLORS.burnDeep, COLORS.burn, 0.45 + 0.35 * flicker),
          (0.32 + 0.2 * heat) * (0.8 + 0.2 * flicker),
        );
        glowChildren[glowCount++] = glow;

        const rate = FLAME_RATE + FLAME_RATE_PER_STACK * (Math.min(stacks, BURN_VISUAL_STACKS) - 1);
        demand += rate;
        view.flameDebt += rate * flameShare * dt;
        while (view.flameDebt >= 1) {
          view.flameDebt -= 1;
          bursts.flame(x, y, view.radius, heat);
        }
      } else {
        view.flameDebt = 0;
      }
      // Frost last, over both casts: a frozen enemy reads as ice whatever else it holds.
      if (holdsFrozen(record, tick)) tint = mixColor(tint, COLORS.frozen, FROZEN_TINT);
      else {
        const chill = frostMeter(record, tick);
        if (chill > 0) {
          tint = mixColor(tint, COLORS.chill, CHILL_TINT + CHILL_TINT_METER * Math.min(1, chill));
        }
      }
      // The body glow takes the cast but not the hit flash: a burst of hits stays a crowd of
      // colours on the floor rather than a white blot.
      let body = this.bodyGlows[bodyCount];
      if (body === undefined) {
        body = new Particle({ texture: this.glowTexture, anchorX: 0.5, anchorY: 0.5 });
        this.bodyGlows.push(body);
      }
      const spread = (view.radius * BODY_GLOW_SPREAD) / GLOW_SIZE;
      body.x = x;
      body.y = y;
      body.scaleX = spread;
      body.scaleY = spread;
      body.color = packColor(tint, BODY_GLOW_ALPHA);
      bodyChildren[bodyCount++] = body;
      const flash = view.flashMs / FLASH_MS;
      if (flash > 0) tint = mixColor(tint, COLORS.hitFlash, flash);
      view.body.tint = tint;
      view.body.scale.set(1 + view.punch * flash);
      if (view.hpFill) view.setHp(toNumber(div(enemy.hp, enemy.maxHp)));
    }
    this.flameDemand = demand;
    bodyChildren.length = bodyCount;
    if (bodyCount !== previousBodies) this.bodyGlow.update();
    glowChildren.length = glowCount;
    if (glowCount !== previousGlows) this.burnGlow.update();
    this.active.forEach(this.releaseUnseen);
  }

  private acquire(enemy: EnemyState): EnemyView {
    const view = this.pools.get(enemy.type)?.pop() ?? new EnemyView(this.data.enemies[enemy.type]);
    view.place(enemy);
    view.flashMs = 0;
    view.punch = HIT_PUNCH;
    view.flameDebt = this.random();
    view.setHp(1);
    // Bosses and elites draw under the crowd so small enemies stay visible.
    if (view.def.radius >= 30) this.view.addChildAt(view.root, 0);
    else this.view.addChild(view.root);
    return view;
  }

  private release(view: EnemyView): void {
    this.view.removeChild(view.root);
    let pool = this.pools.get(view.def.id);
    if (pool === undefined) {
      pool = [];
      this.pools.set(view.def.id, pool);
    }
    pool.push(view);
  }
}
