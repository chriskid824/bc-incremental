/**
 * The shot pool's homing shots (docs/v3 C5 design D25, §13.2): the turrets' shots, and an
 * effect's, as small hive-green bolts, a glowing head on a ribbon of light bent the way it has
 * flown, drawn between their last two ticks' positions, rebuilt each frame: the heads as additive
 * particles on the effect sprite sheet, two a shot, the ribbons in the renderer's trails
 * (src/render/lightLines.ts; none for a shot new since the last tick). The pool keeps no previous
 * position, so the layer keeps its own by shot id (ShotTrails), in arrays allocated once for
 * PROJECTILE_CAP shots. Reads the simulation state and never writes it (IS22).
 *
 * A layer made with source looks (V2: a character run with neither the hive nor the summon
 * outer's turrets, whose homing shots are an effect's, such as 熔核's 餘燼彈) draws each shot in
 * its look (src/render/effectLooks.ts: its element's, else its source's) instead of hive green.
 */

import { Particle, ParticleContainer } from 'pixi.js';
import type { Texture } from 'pixi.js';
import type { ShotPoolState } from '../sim';
import { LOOK_COLORS, shotLook } from './effectLooks';
import type { LookColors, SourceLooks } from './effectLooks';
import { packColor } from './fx';
import type { LightLines } from './lightLines';
import { CONSTRUCT_COLORS } from './palette';
import { shotSourceAt, shotTagsAt } from './simViews';

const C = CONSTRUCT_COLORS.hive;

/** ShotPoolState.motion of a homing shot (MOTION_HOMING, src/sim/systems/shots.ts). */
export const HOMING = 1;
/** Shots the pool holds at most (PROJECTILE_CAP, src/sim/caps.ts). */
export const SHOT_SLOTS = 512;

/** Positions each shot's ribbon keeps, a tick apart. */
export const SHOT_TRAIL_TICKS = 5;
/** The ribbon's width at the head, dark to dark, and how much thinner it is at its end. */
const TRAIL_WIDTH = 16;
const TRAIL_TAPER = 0.6;
const HEAD_RADIUS = 3.5;
/** Texture size in pixels (src/render/fxTextures.ts). */
const GLOW_SIZE = 64;

/** The effect sheet's glow (FxTextures, src/render/fxTextures.ts). */
export interface ShotTextures {
  readonly glow: Texture;
}

/**
 * The homing shots of the last sim tick seen, by slot of that tick (in id order, as the pool
 * holds them), with each one's positions at the ticks before, up to SHOT_TRAIL_TICKS of them: the
 * ones the samples before held for it, or for a frame that skipped ticks (2× and 4× run several a
 * frame), points along the line from the last position seen, a tick apart; a shot new since then
 * has none and is drawn where it is. It samples when the sim tick advances, not per frame, and
 * allocates nothing after construction. No Pixi, so the tests reach it.
 */
export class ShotTrails {
  private ids = new Int32Array(SHOT_SLOTS);
  private xs = new Float64Array(SHOT_SLOTS);
  private ys = new Float64Array(SHOT_SLOTS);
  /** The other buffers: the sample before, swapped in at each new tick. */
  private lastIds = new Int32Array(SHOT_SLOTS);
  private lastXs = new Float64Array(SHOT_SLOTS);
  private lastYs = new Float64Array(SHOT_SLOTS);
  /** Each shot's positions at the ticks before, newest first, and how many it has. */
  private backXs = new Float64Array(SHOT_SLOTS * SHOT_TRAIL_TICKS);
  private backYs = new Float64Array(SHOT_SLOTS * SHOT_TRAIL_TICKS);
  private held = new Uint8Array(SHOT_SLOTS);
  private lastBackXs = new Float64Array(SHOT_SLOTS * SHOT_TRAIL_TICKS);
  private lastBackYs = new Float64Array(SHOT_SLOTS * SHOT_TRAIL_TICKS);
  private lastHeld = new Uint8Array(SHOT_SLOTS);
  /** Each sampled shot's slot in the pool as of the sampled tick. */
  private readonly slots = new Int32Array(SHOT_SLOTS);
  private n = 0;
  /** Sim tick of the sample; −1 while empty. */
  private tick = -1;

  /** Homing shots in the sample. */
  get size(): number {
    return this.n;
  }

  /** The id of the kth homing shot of the sample, for k < size. */
  id(k: number): number {
    return this.ids[k] as number;
  }

  /** Its position at the sampled tick. */
  x(k: number): number {
    return this.xs[k] as number;
  }

  y(k: number): number {
    return this.ys[k] as number;
  }

  /** Its slot in the pool at the sampled tick. */
  slot(k: number): number {
    return this.slots[k] as number;
  }

  /** Its position a tick before; where it is, if it is new. */
  prevX(k: number): number {
    return this.trailLength(k) > 0 ? this.backX(k, 0) : this.x(k);
  }

  prevY(k: number): number {
    return this.trailLength(k) > 0 ? this.backY(k, 0) : this.y(k);
  }

  /** How many ticks back its positions are known. */
  trailLength(k: number): number {
    return this.held[k] as number;
  }

  /** Its position `age` + 1 ticks before, for age < trailLength(k). */
  backX(k: number, age: number): number {
    return this.backXs[k * SHOT_TRAIL_TICKS + age] as number;
  }

  backY(k: number, age: number): number {
    return this.backYs[k * SHOT_TRAIL_TICKS + age] as number;
  }

  /**
   * Records the homing shots of the first `count` slots of `shots` as of sim tick `tick`; a tick
   * already recorded adds nothing, and a tick back in time starts over.
   */
  sample(shots: Readonly<ShotPoolState>, count: number, tick: number): void {
    if (tick === this.tick) return;
    const steps = this.tick >= 0 && tick > this.tick ? tick - this.tick : 0;
    // The current sample becomes the last; both stay allocated.
    const lastIds = this.ids;
    const lastXs = this.xs;
    const lastYs = this.ys;
    const lastN = this.n;
    this.ids = this.lastIds;
    this.xs = this.lastXs;
    this.ys = this.lastYs;
    this.lastIds = lastIds;
    this.lastXs = lastXs;
    this.lastYs = lastYs;
    [this.backXs, this.lastBackXs] = [this.lastBackXs, this.backXs];
    [this.backYs, this.lastBackYs] = [this.lastBackYs, this.backYs];
    [this.held, this.lastHeld] = [this.lastHeld, this.held];
    let j = 0;
    let n = 0;
    for (let s = 0; s < count && n < SHOT_SLOTS; s++) {
      if (shots.motion[s] !== HOMING) continue;
      const id = shots.id[s] as number;
      const x = shots.x[s] as number;
      const y = shots.y[s] as number;
      // Both samples are in id order: one walk finds each shot's last position.
      while (j < lastN && (lastIds[j] as number) < id) j++;
      const seen = steps > 0 && j < lastN && lastIds[j] === id;
      this.held[n] = seen ? this.follow(n, j, x, y, steps) : 0;
      this.ids[n] = id;
      this.xs[n] = x;
      this.ys[n] = y;
      this.slots[n] = s;
      n++;
    }
    this.n = n;
    this.tick = tick;
  }

  /** Forgets every shot, as at the start of a run. */
  clear(): void {
    this.n = 0;
    this.tick = -1;
  }

  /**
   * Shot `n`'s positions at the ticks before: the `steps` since its last sample `j` along the line
   * from there to (x, y), then the ones that sample held; returns how many there are.
   */
  private follow(n: number, j: number, x: number, y: number, steps: number): number {
    const lastX = this.lastXs[j] as number;
    const lastY = this.lastYs[j] as number;
    const held = Math.min(SHOT_TRAIL_TICKS, steps + (this.lastHeld[j] as number));
    const to = n * SHOT_TRAIL_TICKS;
    const from = j * SHOT_TRAIL_TICKS - steps;
    for (let age = 0; age < held; age++) {
      if (age < steps) {
        this.backXs[to + age] = x + ((lastX - x) * (age + 1)) / steps;
        this.backYs[to + age] = y + ((lastY - y) * (age + 1)) / steps;
      } else {
        this.backXs[to + age] = this.lastBackXs[from + age] as number;
        this.backYs[to + age] = this.lastBackYs[from + age] as number;
      }
    }
    return held;
  }
}

export class PoolShotLayer {
  readonly view: ParticleContainer;
  private readonly sprites: Particle[] = [];
  private readonly trails = new ShotTrails();

  constructor(
    private readonly textures: ShotTextures,
    /** Takes the ribbons, in the frame it has open at update. */
    private readonly ribbons: LightLines,
    /** Source looks (V2): each shot in its look; null for the hive's green. */
    private readonly looks: SourceLooks | null = null,
  ) {
    this.view = new ParticleContainer({
      label: 'pool-shots',
      texture: textures.glow,
      dynamicProperties: { position: true, rotation: false, color: true, vertex: true },
    });
    this.view.blendMode = 'add';
  }

  /** Forgets every shot, as at the start of a run. */
  reset(): void {
    this.trails.clear();
    this.view.particleChildren.length = 0;
    this.view.update();
  }

  /**
   * Draws the homing shots of the first `count` slots of `shots` at sim tick `tick`, each
   * interpolated by `alpha` between its last two ticks' positions; `sources` names their sources
   * (SimState.sources) for a layer with source looks.
   */
  update(
    shots: Readonly<ShotPoolState>,
    count: number,
    tick: number,
    alpha: number,
    sources: readonly string[] = [],
  ): void {
    const trails = this.trails;
    trails.sample(shots, count, tick);
    const children = this.view.particleChildren;
    const previous = children.length;
    let n = 0;
    const looks = this.looks;
    for (let k = 0; k < trails.size; k++) {
      let main: number = C.main;
      let head: number = C.cellCenter;
      if (looks !== null) {
        const s = trails.slot(k);
        const own = looks.of(sources, shotSourceAt(shots, s));
        const c = LOOK_COLORS[shotLook(shotTagsAt(shots, s), own)] as LookColors;
        main = c.main;
        head = c.light;
      }
      const px = trails.prevX(k);
      const py = trails.prevY(k);
      const dx = trails.x(k) - px;
      const dy = trails.y(k) - py;
      const x = px + dx * alpha;
      const y = py + dy * alpha;
      this.ribbon(k, x, y, main);
      const halo = this.sprite(n++);
      halo.x = x;
      halo.y = y;
      halo.scaleX = halo.scaleY = (HEAD_RADIUS * 5) / GLOW_SIZE;
      halo.color = packColor(main, 0.55);
      const core = this.sprite(n++);
      core.x = x;
      core.y = y;
      core.scaleX = core.scaleY = (HEAD_RADIUS * 2.4) / GLOW_SIZE;
      core.color = packColor(head, 1);
    }
    children.length = n;
    if (n !== previous) this.view.update();
  }

  /** Shot `k`'s ribbon, from where it is drawn back the way it has flown. */
  private ribbon(k: number, x: number, y: number, color: number): void {
    const { ribbons, trails } = this;
    const held = trails.trailLength(k);
    if (held === 0) return;
    ribbons.start(color);
    ribbons.to(x, y, TRAIL_WIDTH, 1);
    for (let age = 0; age < held; age++) {
      const old = (age + 1) / SHOT_TRAIL_TICKS;
      ribbons.to(
        trails.backX(k, age),
        trails.backY(k, age),
        TRAIL_WIDTH * (1 - TRAIL_TAPER * old),
        (1 - old) ** 1.3,
      );
    }
    ribbons.stop();
  }

  /** The nth particle this frame. */
  private sprite(n: number): Particle {
    let sprite = this.sprites[n];
    if (sprite === undefined) {
      sprite = new Particle({ texture: this.textures.glow, anchorX: 0.5, anchorY: 0.5 });
      this.sprites.push(sprite);
    }
    this.view.particleChildren[n] = sprite;
    return sprite;
  }
}
