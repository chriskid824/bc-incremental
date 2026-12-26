/**
 * Chain lightning: a bolt between chain hits (src/render/bolt.ts), drawn as lines of light
 * (src/render/lightLines.ts): a white-hot beam in COLORS.chain in a wide haze, with violet
 * branches that thin and cool to their tips, and short ones splashing off the enemy it strikes. It
 * re-rolls its shape every few frames while it lives, so it flickers like an electric arc; later
 * jumps are thinner and have fewer branches, and so has every bolt of a crowded volley. Pooled and
 * capped; when full, the oldest bolt is replaced. Once it has struck, its last shape lingers as an
 * afterglow for AFTERGLOW_MS (2026-12-17, 熔核's bomb tail carried over to 雷塔's attack): held
 * still, cooling through its violet and going out from its branches' tips.
 */

import type { Mesh } from 'pixi.js';
import { growBolt, newBolt } from './bolt';
import type { BoltShape, Limb } from './bolt';
import { LightLines } from './lightLines';
import type { LightRamps } from './lightRamp';
import { COLORS, CONSTRUCT_COLORS } from './palette';
import { defaultRandom } from './random';
import type { RenderRandom } from './random';
import { ageStep } from './timing';

export const ARC_MS = 180;
export const AFTERGLOW_MS = 260;
/** The shape is re-rolled this often. */
const REJITTER_MS = 42;
export const MAX_ARCS = 120;
/** A first jump's beam and its haze, a deeper violet, from dark to dark, in arena units. */
const BEAM_WIDTH = 58;
const HAZE_WIDTH = 180;
const HAZE_HEAT = 0.8;
const HAZE_COLOR = CONSTRUCT_COLORS.teslaTower.deep;
/** The strike itself: this much wider at first, for about STRIKE_MS. */
const STRIKE = 0.7;
const STRIKE_MS = 34;
/** Width factor lost per jump after the first, down to MIN_WIDTH. */
const WIDTH_PER_JUMP = 0.16;
const MIN_WIDTH = 0.36;
/** A volley of up to CALM bolts has all its branches; one of CROWDED has none. */
const CALM = 6;
const CROWDED = 36;
/** The haze follows every HAZE_STEP-th point: it is too wide for the kinks. */
const HAZE_STEP = 4;

interface Arc {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  width: number;
  /** The share of its branches it grows. */
  detail: number;
  ageMs: number;
  /** Time until the next re-roll. */
  rejitterMs: number;
  /** Per-roll brightness, for flicker. */
  flicker: number;
  /** Added since the last update (see src/render/timing.ts). */
  fresh: boolean;
  readonly shape: BoltShape;
}

export class ArcLayer {
  private readonly lines: LightLines;
  private readonly arcs: Arc[] = [];
  private readonly pool: Arc[] = [];

  constructor(
    ramps: LightRamps,
    private readonly random: RenderRandom = defaultRandom,
  ) {
    this.lines = new LightLines(ramps, 'chain-arcs', 9000);
  }

  get view(): Mesh {
    return this.lines.view;
  }

  /** Bolts on screen, their afterglows too. */
  get size(): number {
    return this.arcs.length;
  }

  /** A bolt for the `chainIndex`-th jump (1 = first jump). */
  add(fromX: number, fromY: number, toX: number, toY: number, chainIndex: number): void {
    let arc: Arc;
    if (this.arcs.length >= MAX_ARCS) arc = this.arcs.shift() as Arc;
    else arc = this.pool.pop() ?? createArc();
    arc.fromX = fromX;
    arc.fromY = fromY;
    arc.toX = toX;
    arc.toY = toY;
    arc.width = Math.max(MIN_WIDTH, 1 - WIDTH_PER_JUMP * (chainIndex - 1));
    const room = 1 - (this.arcs.length - CALM) / (CROWDED - CALM);
    arc.detail = Math.min(1, Math.max(0, room)) * (chainIndex <= 1 ? 1 : 0.55);
    arc.ageMs = 0;
    arc.fresh = true;
    reroll(arc, this.random);
    this.arcs.push(arc);
  }

  clear(): void {
    for (const arc of this.arcs) this.pool.push(arc);
    this.arcs.length = 0;
    this.lines.clear();
  }

  update(dtMs: number): void {
    this.lines.begin();
    let kept = 0;
    for (let i = 0; i < this.arcs.length; i++) {
      const arc = this.arcs[i] as Arc;
      const stepMs = ageStep(dtMs, arc.fresh);
      arc.fresh = false;
      arc.ageMs += stepMs;
      if (arc.ageMs >= ARC_MS + AFTERGLOW_MS) {
        this.pool.push(arc);
        continue;
      }
      this.arcs[kept++] = arc;
      if (arc.ageMs < ARC_MS) {
        arc.rejitterMs -= stepMs;
        if (arc.rejitterMs <= 0) reroll(arc, this.random);
        this.drawLive(arc);
      } else this.drawAfterglow(arc);
    }
    this.arcs.length = kept;
    this.lines.end();
  }

  private drawLive(arc: Arc): void {
    const t = arc.ageMs / ARC_MS;
    // Full strength for the first half, then a quick fade into the afterglow's.
    const heat = (t < 0.5 ? 1 : 1 - (t - 0.5) * 0.7) * arc.flicker;
    const strike = 1 + STRIKE * Math.exp(-arc.ageMs / STRIKE_MS);
    const width = BEAM_WIDTH * arc.width * strike;
    const { limbs, count } = arc.shape;
    this.haze((limbs[0] as Limb).points, HAZE_WIDTH * arc.width, HAZE_HEAT * heat);
    for (let i = 0; i < count; i++) this.limb(limbs[i] as Limb, width, heat, 0);
  }

  private drawAfterglow(arc: Arc): void {
    // The bolt's last shape, still, cooling: its branches go out from their tips back.
    const left = 1 - (arc.ageMs - ARC_MS) / AFTERGLOW_MS;
    const { limbs, count } = arc.shape;
    const width = BEAM_WIDTH * arc.width * (0.35 + 0.35 * left);
    const heat = 0.55 * left * arc.flicker;
    this.haze((limbs[0] as Limb).points, HAZE_WIDTH * arc.width * 0.7, 0.3 * left * left);
    for (let i = 0; i < count; i++) this.limb(limbs[i] as Limb, width, heat, 1 - left);
  }

  /** One line of the bolt; a loose one thins and cools to its tip, the more the more is `gone`. */
  private limb(limb: Limb, width: number, heat: number, gone: number): void {
    const { lines } = this;
    const { points } = limb;
    const last = points.length / 2 - 1;
    const wide = width * limb.width;
    const hot = heat * limb.heat;
    lines.start(COLORS.chain);
    for (let i = 0; i <= last; i++) {
      const u = limb.loose ? i / last : 0;
      const cool = 1 - u * (0.6 + 0.8 * gone);
      lines.to(
        points[i * 2] as number,
        points[i * 2 + 1] as number,
        wide * (1 - 0.6 * u),
        hot * Math.max(0, cool),
      );
    }
    lines.stop();
  }

  private haze(points: readonly number[], width: number, heat: number): void {
    const { lines } = this;
    const last = points.length / 2 - 1;
    lines.start(HAZE_COLOR, true);
    for (let i = 0; i <= last; i += HAZE_STEP) {
      lines.to(points[i * 2] as number, points[i * 2 + 1] as number, width, heat);
    }
    lines.stop();
  }
}

function createArc(): Arc {
  return {
    fromX: 0,
    fromY: 0,
    toX: 0,
    toY: 0,
    width: 1,
    detail: 1,
    ageMs: 0,
    rejitterMs: 0,
    flicker: 1,
    fresh: true,
    shape: newBolt(),
  };
}

/** A fresh shape and brightness; the ends stay pinned. */
function reroll(arc: Arc, random: RenderRandom): void {
  arc.rejitterMs = REJITTER_MS;
  arc.flicker = 0.8 + 0.2 * random();
  growBolt(arc.shape, arc.fromX, arc.fromY, arc.toX, arc.toY, arc.detail, random);
}
