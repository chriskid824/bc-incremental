/**
 * Draws the talent web's light (src/ui/v3/flow.ts) on two canvases round the web's SVG. Under it:
 * the sky, the lit links' beams and strands, and the pulses that run out along them. Over it: what
 * crosses the badges, that is the sparks a pulse sends round each frame, and a purchase's comet
 * and burst. What does not move is kept on a third canvas, redrawn only when the camera or the web
 * changes, so a frame costs a few dozen sprites. With reduced motion only that one is shown.
 */

import type { Point } from '../../data/web/types';
import { mix } from './badge';
import {
  branchOf,
  firstOf,
  flowChange,
  LIGHT_GOLD,
  onHexagon,
  outline,
  pointOn,
  PULSE_SPEED,
  pulsesOn,
  routeTo,
  sincePulse,
  strandSwell,
} from './flow';
import type {
  Curve,
  FlowChange,
  FlowEdge,
  FlowNode,
  SkyGlow,
  StrandArc,
  Twin,
  WebFlow,
} from './flow';
import {
  FRAME_RADIUS,
  HEAD_AT,
  RING_RADIUS,
  seeded,
  SKY_SIDE,
  skyTile,
  sprite,
} from './flowSprites';
import type { SpriteId } from './flowSprites';
import type { ViewBox } from './zoom';

const WHITE = '#ffffff';
const NIGHT = '#080a13';
/** The far sky's own cloud, behind the schools' glows. */
const FAR_CLOUD = '#4a48b8';
/** Where its two are, as shares of the view, how strong, and how turned. */
const FAR_CLOUDS: readonly (readonly [x: number, y: number, alpha: number, turn: number])[] = [
  [0.24, 0.2, 0.2, 0],
  [0.85, 0.9, 0.16, 2.4],
];
/** How far the sky moves with the web: less, so it lies behind. */
const SKY_DEPTH = 0.22;
/** The clouds and the strands' glow are drawn this small and stretched, which makes them soft. */
const HAZE_SHARE = 0.25;

/** The most device pixels a canvas holds, and the most per CSS pixel. */
const MAX_PIXELS = 4_200_000;
const MAX_RATIO = 2;
/** Frames closer than this are skipped (a 144 Hz screen draws every other one). */
const MIN_FRAME_MS = 12;
/** A frame slower than this counts against the canvases' resolution; see `pace`. */
const SLOW_FRAME_MS = 40;
const MIN_QUALITY = 0.5;

/** Widths and lengths are in layout units (nodes stand about 100 apart), with a least screen size. */
const BEAM_WIDTH = 74;
const BEAM_MIN_PX = 15;
const PULSE_LENGTH = 170;
const PULSE_WIDTH = 46;
const PULSE_MIN_PX = 11;
/** Below this scale (the far view) a pulse only flashes a frame, with no sparks round it. */
const SPARK_SCALE = 0.3;
/** How many stamps a spark's trail is made of. */
const TRAIL = 7;

/** A comet's speed, and the least and most time it takes. */
const COMET_SPEED = 2.6;
const COMET_MIN_MS = 240;
const COMET_MAX_MS = 620;
/** A comet starts at most this far before the first node it lights. */
const COMET_LEAD = 900;
const COMET_EASE = 1.35;
const COMET_TAIL = 330;
/** How long the links a comet passed stay white. */
const COOL_MS = 620;
/** More new nodes than this at once (a loadout) light as a wave from the signature. */
const WAVE_FROM = 14;
const WAVE_MS = 900;
/** The gold's run along a branch just finished. */
const GILD_MS = 520;

const BURST_MS = 640;
const MAX_BURSTS = 48;
const MAX_MOTES = 320;
const MAX_GLINTS = 80;

/** A strand's coloured body and its white-hot core, wide where strandSwell is 1; layout units. */
const STRAND_BODY = 4.6;
const STRAND_CORE = 1.9;
/** A finer thread winds round it, this far out. */
const THREAD_OUT = 5;
const THREAD_WIDTH = 1.3;
const THREAD_ALPHA = 0.7;
/** How far its body's colour is toward white, and how strong that is. */
const STRAND_PALE = 0.5;
const STRAND_BODY_ALPHA = 0.6;
/** The glow round it: strokes in the small canvas, width in layout units and alpha. */
const STRAND_GLOW: readonly (readonly [width: number, alpha: number])[] = [
  [70, 0.025],
  [54, 0.03],
  [40, 0.045],
  [27, 0.08],
  [15, 0.16],
];
/** How many pieces a strand is drawn in, and a whole turn round a badge. */
const STRAND_PIECES = 22;
const TURN_PIECES = 44;
/** Below this scale (the far view) a strand is plain strokes: least width in pixels, alpha. */
const STRAND_SCALE = 0.35;
const FAR_STROKES: readonly (readonly [px: number, alpha: number, core: boolean])[] = [
  [7, 0.03, false],
  [5, 0.04, false],
  [3.6, 0.07, false],
  [2.6, 0.2, false],
  [1.7, 0.7, false],
  [0.8, 1, true],
];

interface Layer {
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;
}

interface SeenEdge {
  readonly edge: FlowEdge;
  readonly alpha: number;
}

interface SeenNode {
  readonly node: FlowNode;
  readonly alpha: number;
  /** Where the light comes from, as an angle at the node; null at the signature. */
  readonly way: number | null;
  /** Two strands pass it, with their own sparks. */
  readonly braided: boolean;
}

/** A strand as the canvas draws it, in layout units: its middle, and its body's and core's outlines. */
interface StrandPath {
  readonly middle: Path2D;
  readonly body: Path2D;
  readonly core: Path2D;
  readonly thread: Path2D;
}

interface LitStrand {
  readonly path: StrandPath;
  readonly color: string;
  readonly alpha: number;
}

interface Comet {
  readonly points: readonly Point[];
  /** How far along each point is. */
  readonly travel: readonly number[];
  readonly color: string;
  readonly start: number;
  readonly end: number;
}

interface Burst {
  readonly at: Point;
  readonly r: number;
  readonly color: string;
  readonly start: number;
  /** 0 a rank, 1 a node, 2 a keystone, a fusion core or a finished branch. */
  readonly size: 0 | 1 | 2;
  sparked: boolean;
}

/** A glint or a spark, in layout units. */
interface Mote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  readonly life: number;
  readonly size: number;
  readonly color: string;
  readonly over: boolean;
}

interface Span {
  readonly start: number;
  readonly end: number;
}

interface Purchase {
  readonly before: WebFlow;
  readonly flow: WebFlow;
  readonly change: FlowChange;
}

/** A branch turning gold, from `near` to `far` units from the signature. */
interface Gild extends Span {
  readonly near: number;
  readonly far: number;
}

/** How far from the signature the gold has come. */
const gildReach = ({ start, end, near, far }: Gild, now: number): number =>
  near + (far - near) * clamp01((now - start) / (end - start));

const clamp01 = (value: number): number => Math.min(1, Math.max(0, value));

/** 0 to 1 in `count` equal steps, both ends included. */
const steps = (count: number): readonly number[] =>
  Array.from({ length: count + 1 }, (_, i) => i / count);

/** The strand along `middle`, which runs through `points`: `swell` times its width at each. */
function strandPath(
  middle: Path2D,
  points: readonly Point[],
  swell: (share: number) => number,
): StrandPath {
  const wide = (width: number): Path2D => {
    const path = new Path2D();
    for (const { x, y } of outline(points, (share) => width * swell(share))) path.lineTo(x, y);
    path.closePath();
    return path;
  };
  // One turn from end to end, so it meets the next strand's.
  const thread = new Path2D();
  const side = outline(points, (share) => 2 * THREAD_OUT * Math.sin(2 * Math.PI * share));
  for (const { x, y } of side.slice(0, points.length)) thread.lineTo(x, y);
  return { middle, body: wide(STRAND_BODY), core: wide(STRAND_CORE), thread };
}

function layer(doc: Document, cls: string, opaque: boolean): Layer | null {
  const canvas = doc.createElement('canvas');
  canvas.className = cls;
  canvas.setAttribute('aria-hidden', 'true');
  const ctx = canvas.getContext('2d', { alpha: !opaque });
  return ctx === null ? null : { canvas, ctx };
}

export class WebLight {
  readonly under: HTMLCanvasElement;
  readonly over: HTMLCanvasElement;
  private readonly random = seeded(0x5eed);

  private flow: WebFlow | null = null;
  private glows: readonly SkyGlow[] = [];
  private highlight: ReadonlySet<string> | null = null;
  private box: ViewBox = { x: 0, y: 0, width: 1, height: 1 };
  private scale = 1;
  private size = { width: 1, height: 1 };
  private pixelRatio = 1;
  /** Lowered while the page cannot keep up (pace). */
  private quality = 1;
  private slow = 0;
  /** Canvas pixels per CSS pixel. */
  private ratio = 1;

  private stale = true;
  private edges: SeenEdge[] = [];
  private nodes: SeenNode[] = [];
  /** Links being lit now, and branches turning gold now: drawn live until their time is up. */
  private readonly lighting = new Map<string, Span>();
  private readonly gilding = new Map<string, Gild>();
  private readonly comets: Comet[] = [];
  private readonly bursts: Burst[] = [];
  private motes: Mote[] = [];
  /** The strands drawn so far of the webs shown. */
  private readonly paths = new WeakMap<Curve | StrandArc, StrandPath>();
  /** Purchases since the last frame: their effects start on the clock of the frame that shows them. */
  private readonly changes: Purchase[] = [];

  private frame: number | null = null;
  private last: number | null = null;
  private motion: boolean;

  /** The light over a panel's stage, or null where the browser gives no 2D canvas. */
  static create(doc: Document, reducedMotion: boolean): WebLight | null {
    const under = layer(doc, 'v3p-light', true);
    const over = layer(doc, 'v3p-light', false);
    const still = layer(doc, '', true);
    const haze = layer(doc, '', true);
    if (under === null || over === null || still === null || haze === null) return null;
    return new WebLight(doc, under, over, still, haze, !reducedMotion);
  }

  private constructor(
    private readonly doc: Document,
    /** The two canvases shown, what stands still of the lower one, and the sky's clouds in small. */
    private readonly low: Layer,
    private readonly high: Layer,
    private readonly still: Layer,
    private readonly haze: Layer,
    motion: boolean,
  ) {
    this.under = low.canvas;
    this.over = high.canvas;
    this.motion = motion;
  }

  /** The web's light now. With a web shown before, what was bought since is celebrated. */
  show(
    flow: WebFlow,
    glows: readonly SkyGlow[],
    highlight: ReadonlySet<string> | null = null,
  ): void {
    const before = this.flow;
    this.flow = flow;
    this.glows = glows;
    this.highlight = highlight;
    this.stale = true;
    if (before !== null && this.motion) {
      const change = flowChange(before, flow);
      if (change.born.length + change.raised.length > 0)
        this.changes.push({ before, flow, change });
    }
    this.request();
  }

  /** The camera: the layout box in view and the CSS pixels per layout unit. */
  look(box: ViewBox, scale: number): void {
    const moved = box.x !== this.box.x || box.y !== this.box.y || scale !== this.scale;
    this.box = box;
    this.scale = scale;
    this.stale = true;
    // At once, for the light to move in the same frame as the SVG.
    if (moved && this.last !== null && this.changes.length === 0) this.paint(this.last, 0);
    this.request();
  }

  resize(width: number, height: number, pixelRatio: number): void {
    this.size = { width, height };
    this.pixelRatio = pixelRatio;
    this.fitCanvases();
  }

  set reducedMotion(on: boolean) {
    if (on !== this.motion) return;
    this.motion = !on;
    this.changes.length = 0;
    this.lighting.clear();
    this.gilding.clear();
    this.comets.length = 0;
    this.bursts.length = 0;
    this.motes = [];
    this.high.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.high.ctx.clearRect(0, 0, this.over.width, this.over.height);
    this.stale = true;
    this.request();
  }

  destroy(): void {
    if (this.frame !== null) this.doc.defaultView?.cancelAnimationFrame(this.frame);
    this.frame = null;
    this.flow = null;
    this.under.remove();
    this.over.remove();
  }

  private fitCanvases(): void {
    const { width, height } = this.size;
    const most = Math.sqrt(MAX_PIXELS / Math.max(1, width * height));
    this.ratio = Math.min(this.pixelRatio, MAX_RATIO, most) * this.quality;
    for (const { canvas } of [this.low, this.high, this.still, this.haze]) {
      const share = canvas === this.haze.canvas ? this.ratio * HAZE_SHARE : this.ratio;
      canvas.width = Math.max(1, Math.round(width * share));
      canvas.height = Math.max(1, Math.round(height * share));
    }
    this.stale = true;
    this.request();
  }

  private request(): void {
    if (this.frame !== null || this.flow === null) return;
    const view = this.doc.defaultView;
    this.frame = view?.requestAnimationFrame((now) => this.step(now)) ?? null;
  }

  private step(now: number): void {
    this.frame = null;
    if (this.flow === null) return;
    const since = this.last === null ? 16 : now - this.last;
    if (this.motion) this.request();
    if (this.motion && since < MIN_FRAME_MS && !this.stale) return;
    this.last = now;
    if (this.motion) this.pace(since);
    for (const purchase of this.changes.splice(0)) this.celebrate(purchase, now);
    this.settle(now);
    this.paint(now, Math.min(100, since) / 1000);
  }

  /** Draws the frame at `now`, `dt` seconds after the last. */
  private paint(now: number, dt: number): void {
    const flow = this.flow;
    if (flow === null) return;
    if (this.stale) this.compose(flow);
    this.drawUnder(flow, now, dt);
    if (this.motion) this.drawOver(now);
  }

  /** Where most frames are slow the canvases drop to fewer pixels: soft light hides it well. */
  private pace(since: number): void {
    this.slow = this.slow * 0.96 + (since > SLOW_FRAME_MS && since < 1000 ? 0.04 : 0);
    if (this.slow < 0.6 || this.quality <= MIN_QUALITY) return;
    this.slow = 0;
    this.quality = Math.max(MIN_QUALITY, this.quality * 0.75);
    this.fitCanvases();
  }

  // Layout units to canvas pixels.

  private px(at: Point): Point {
    const k = this.scale * this.ratio;
    return { x: (at.x - this.box.x) * k, y: (at.y - this.box.y) * k };
  }

  /** `units` of the layout on the canvas, at least `least` CSS pixels. */
  private span(units: number, least = 0): number {
    return Math.max(units * this.scale, least) * this.ratio;
  }

  /** The sprite `id` in `color`, centred on the canvas point `at`, `size` canvas pixels wide. */
  private stamp(
    ctx: CanvasRenderingContext2D,
    id: SpriteId,
    color: string,
    at: Point,
    size: number,
    alpha: number,
    angle = 0,
  ): void {
    if (alpha <= 0.004) return;
    ctx.globalAlpha = Math.min(1, alpha);
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    ctx.setTransform(c, s, -s, c, at.x, at.y);
    ctx.drawImage(sprite(this.doc, id, color), -size / 2, -size / 2, size, size);
  }

  /** The sprite's part from `x0` to `x1` (0 to 1 of its width) along the canvas line a to b. */
  private along(
    ctx: CanvasRenderingContext2D,
    id: SpriteId,
    color: string,
    [x0, x1]: readonly [number, number],
    a: Point,
    b: Point,
    width: number,
    alpha: number,
  ): void {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (length < 0.05 || alpha <= 0.004 || x1 <= x0) return;
    ctx.globalAlpha = Math.min(1, alpha);
    const c = (b.x - a.x) / length;
    const s = (b.y - a.y) / length;
    ctx.setTransform(c, s, -s, c, a.x, a.y);
    const image = sprite(this.doc, id, color);
    const w = image.width;
    ctx.drawImage(image, x0 * w, 0, (x1 - x0) * w, image.height, 0, -width / 2, length, width);
  }

  /** The beam of the first `share` of a link. */
  private beam(ctx: CanvasRenderingContext2D, edge: FlowEdge, share: number, alpha: number): void {
    const a = this.px(edge.from);
    const b = this.px(edge.to);
    const end = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
    // Its middle two columns of four: no smoothing in from the sprite's ends.
    const width = this.span(BEAM_WIDTH, BEAM_MIN_PX);
    this.along(ctx, 'beam', edge.color, [0.25, 0.75], a, end, width, alpha);
  }

  /** A pulse whose head is `head` units along the line from `from` to `to`, `length` long. */
  private pulse(
    ctx: CanvasRenderingContext2D,
    color: string,
    from: Point,
    to: Point,
    length: number,
    head: number,
    long: number,
    width: number,
    alpha: number,
  ): void {
    const first = head - long * HEAD_AT;
    const s0 = Math.max(0, first);
    const s1 = Math.min(length, first + long);
    if (s1 <= s0 || length <= 0) return;
    const a = this.px(from);
    const b = this.px(to);
    const on = (s: number): Point => ({
      x: a.x + ((b.x - a.x) * s) / length,
      y: a.y + ((b.y - a.y) * s) / length,
    });
    const part: readonly [number, number] = [(s0 - first) / long, (s1 - first) / long];
    this.along(ctx, 'pulse', color, part, on(s0), on(s1), width, alpha);
  }

  /** A link's two strands, up to `share` of the way along. */
  private strandsOf({ twin }: FlowEdge, share: number, alpha: number): readonly LitStrand[] {
    if (twin === null || share <= 0) return [];
    return ([0, 1] as const).map((i) => {
      const whole = twin.strands[i];
      const make = (): StrandPath => {
        const curve = share < 1 ? firstOf(whole, share) : whole;
        const points = steps(STRAND_PIECES).map((step) => pointOn(curve, step));
        const middle = new Path2D();
        const [p0, p1, p2, p3] = curve;
        middle.moveTo(p0.x, p0.y);
        middle.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
        return strandPath(middle, points, (step) => strandSwell(step * share, twin.over === i));
      };
      return {
        path: share < 1 ? make() : this.pathOf(whole, make),
        color: twin.colors[i],
        alpha,
      };
    });
  }

  /** A strand's way round a badge. */
  private strandRound(arc: StrandArc, alpha: number): LitStrand {
    const { at, r, start, turn, color } = arc;
    const path = this.pathOf(arc, () => {
      const pieces = Math.ceil((TURN_PIECES * Math.abs(turn)) / (2 * Math.PI));
      const points = steps(pieces).map((step) => {
        const angle = start + turn * step;
        return { x: at.x + Math.cos(angle) * r, y: at.y + Math.sin(angle) * r };
      });
      const middle = new Path2D();
      middle.arc(at.x, at.y, r, start, start + turn, turn < 0);
      return strandPath(middle, points, () => 1);
    });
    return { path, color, alpha };
  }

  /** The path of a strand of the web shown, made when it first comes into view. */
  private pathOf(strand: Curve | StrandArc, make: () => StrandPath): StrandPath {
    let path = this.paths.get(strand);
    if (path === undefined) {
      path = make();
      this.paths.set(strand, path);
    }
    return path;
  }

  /** Draws strands: their glow by way of the small canvas, then their bodies and their cores. */
  private drawStrands(ctx: CanvasRenderingContext2D, strands: readonly LitStrand[]): void {
    if (strands.length === 0) return;
    const { box, haze } = this;
    const k = this.scale * this.ratio;
    const toWeb = (to: CanvasRenderingContext2D, size: number): void =>
      to.setTransform(size, 0, 0, size, -box.x * size, -box.y * size);
    if (this.scale < STRAND_SCALE) {
      toWeb(ctx, k);
      for (const [px, strength, core] of FAR_STROKES) {
        ctx.lineWidth = px / this.scale;
        for (const { path, color, alpha } of strands) {
          ctx.strokeStyle = core ? WHITE : color;
          ctx.globalAlpha = strength * alpha;
          ctx.stroke(path.middle);
        }
      }
      return;
    }

    const small = haze.ctx;
    const { width, height } = haze.canvas;
    small.setTransform(1, 0, 0, 1, 0, 0);
    small.globalCompositeOperation = 'source-over';
    small.globalAlpha = 1;
    small.fillStyle = '#000000';
    small.fillRect(0, 0, width, height);
    small.globalCompositeOperation = 'lighter';
    toWeb(small, k * HAZE_SHARE);
    for (const [wide, strength] of STRAND_GLOW) {
      small.lineWidth = wide;
      for (const { path, color, alpha } of strands) {
        small.strokeStyle = color;
        small.globalAlpha = strength * alpha;
        small.stroke(path.middle);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(haze.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height);

    toWeb(ctx, k);
    ctx.lineWidth = THREAD_WIDTH;
    for (const { path, color, alpha } of strands) {
      const pale = mix(color, WHITE, STRAND_PALE);
      ctx.strokeStyle = pale;
      ctx.globalAlpha = THREAD_ALPHA * alpha;
      ctx.stroke(path.thread);
      ctx.fillStyle = pale;
      ctx.globalAlpha = STRAND_BODY_ALPHA * alpha;
      ctx.fill(path.body);
      ctx.fillStyle = WHITE;
      ctx.globalAlpha = alpha;
      ctx.fill(path.core);
    }
  }

  // What does not move.

  /** Redraws the still canvas, and lists what of the web is in view. */
  private compose(flow: WebFlow): void {
    this.stale = false;
    const { ctx, canvas } = this.still;
    this.drawSky(ctx, canvas);

    const pad = 140;
    const { box } = this;
    const seen = (at: Point): boolean =>
      at.x > box.x - pad &&
      at.x < box.x + box.width + pad &&
      at.y > box.y - pad &&
      at.y < box.y + box.height + pad;
    const crosses = ({ from, to }: FlowEdge): boolean =>
      Math.max(from.x, to.x) > box.x - pad &&
      Math.min(from.x, to.x) < box.x + box.width + pad &&
      Math.max(from.y, to.y) > box.y - pad &&
      Math.min(from.y, to.y) < box.y + box.height + pad;
    const { highlight } = this;
    const found = (id: string): boolean =>
      highlight === null || highlight.has(id) || id === flow.root;

    const braided = new Set(flow.edges.filter((edge) => edge.twin !== null).map((edge) => edge.b));
    this.nodes = [];
    for (const node of flow.nodes.values()) {
      if (!seen(node.at)) continue;
      const source = node.from === null ? undefined : flow.nodes.get(node.from);
      this.nodes.push({
        node,
        alpha: (found(node.id) ? 1 : 0.14) * (0.62 + 0.38 * node.power),
        way:
          source === undefined
            ? null
            : Math.atan2(source.at.y - node.at.y, source.at.x - node.at.x),
        braided: braided.has(node.id),
      });
    }
    this.edges = [];
    for (const edge of flow.edges) {
      if (!crosses(edge)) continue;
      const alpha = found(edge.a) && found(edge.b) ? 1 : 0.14;
      this.edges.push({ edge, alpha: alpha * (0.55 + 0.45 * edge.power) });
    }

    /** The links shown as strands, by how brightly. */
    const wound = new Map<FlowEdge, number>();
    for (const { edge, alpha } of this.edges) {
      if (this.lighting.has(edge.key)) continue;
      const gilding = edge.done !== null && this.gilding.has(edge.done);
      if (edge.twin !== null && !gilding) wound.set(edge, alpha);
      else this.beam(ctx, edge, 1, alpha);
    }
    this.drawStrands(ctx, [
      ...[...wound].flatMap(([edge, alpha]) => this.strandsOf(edge, 1, alpha)),
      ...flow.arcs
        .filter((arc) => wound.has(arc.edge))
        .map((arc) => this.strandRound(arc, wound.get(arc.edge) as number)),
    ]);
    for (const { node, alpha } of this.nodes) this.drawBadgeLight(ctx, node, alpha);
  }

  /** The light round an owned node's badge, which the SVG draws. */
  private drawBadgeLight(ctx: CanvasRenderingContext2D, node: FlowNode, alpha: number): void {
    const at = this.px(node.at);
    const color = node.done ? LIGHT_GOLD : node.color;
    this.stamp(ctx, 'halo', color, at, this.span(node.r * 4.6, 16), 0.42 * alpha);
    this.stamp(ctx, 'frame', color, at, this.span((node.r * 2) / FRAME_RADIUS), 0.8 * alpha);
  }

  /** The night sky: far clouds, each school's glow over its own part of the web, and the stars. */
  private drawSky(ctx: CanvasRenderingContext2D, canvas: HTMLCanvasElement): void {
    const { box, haze } = this;
    const { width, height } = haze.canvas;
    const k = this.scale * this.ratio * HAZE_SHARE;
    // The far sky's own drift, in the small canvas's pixels.
    const drift = {
      x: (box.x + box.width / 2) * k * SKY_DEPTH,
      y: (box.y + box.height / 2) * k * SKY_DEPTH,
    };
    haze.ctx.setTransform(1, 0, 0, 1, 0, 0);
    haze.ctx.globalCompositeOperation = 'source-over';
    haze.ctx.globalAlpha = 1;
    haze.ctx.fillStyle = NIGHT;
    haze.ctx.fillRect(0, 0, width, height);
    haze.ctx.globalCompositeOperation = 'lighter';
    const wide = Math.max(width, height) * 1.7;
    for (const [x, y, alpha, turn] of FAR_CLOUDS) {
      const at = { x: width * x - drift.x, y: height * y - drift.y };
      this.stamp(haze.ctx, 'cloud', FAR_CLOUD, at, wide, alpha, turn);
    }
    // Each glow's cloud turned another way, so no two look alike.
    for (const [i, { at, size, color, alpha }] of this.glows.entries()) {
      const middle = { x: (at.x - box.x) * k, y: (at.y - box.y) * k };
      this.stamp(haze.ctx, 'cloud', color, middle, size * k, alpha, i * 1.9);
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'copy';
    ctx.drawImage(haze.canvas, 0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'lighter';
    const stars = skyTile(this.doc);
    const side = SKY_SIDE * this.ratio;
    const first = (offset: number): number => -(((offset / HAZE_SHARE) % side) + side) % side;
    for (let y = first(drift.y); y < canvas.height; y += side) {
      for (let x = first(drift.x); x < canvas.width; x += side) {
        ctx.drawImage(stars, x, y, side, side);
      }
    }
  }

  // What moves.

  private drawUnder(flow: WebFlow, now: number, dt: number): void {
    const { ctx } = this.low;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'copy';
    ctx.globalAlpha = 1;
    ctx.drawImage(this.still.canvas, 0, 0);
    ctx.globalCompositeOperation = 'lighter';
    if (!this.motion) return;
    const t = now / 1000;

    for (const { node, alpha } of this.nodes) this.drawRays(ctx, node, alpha, t);
    if (this.gilding.size > 0) this.drawStrands(ctx, this.gildedStrands(flow, now));
    for (const comet of this.comets) this.drawTrail(ctx, comet, now);
    for (const { edge, alpha } of this.edges) {
      const span = this.lighting.get(edge.key);
      if (span !== undefined) {
        const share = clamp01((now - span.start) / (span.end - span.start));
        this.beam(ctx, edge, share, alpha);
        continue;
      }
      if (edge.done !== null && this.gilding.has(edge.done)) continue;
      if (edge.twin !== null) this.drawCrossing(ctx, edge, edge.twin, alpha, t);
      this.drawPulses(ctx, edge, alpha, t);
    }
    this.moveMotes(dt, t);
    for (const comet of this.comets) if (now < comet.end) this.shed(comet, now, dt);
    for (const mote of this.motes) if (!mote.over) this.drawMote(ctx, mote);
  }

  /** The strands of the branches turning gold, as far as the gold has come. */
  private gildedStrands(flow: WebFlow, now: number): readonly LitStrand[] {
    const reachOf = ({ done }: FlowEdge): number => {
      const gild = done === null ? undefined : this.gilding.get(done);
      return gild === undefined ? -Infinity : gildReach(gild, now);
    };
    return [
      ...this.edges.flatMap(({ edge, alpha }) =>
        this.strandsOf(edge, clamp01((reachOf(edge) - edge.dist) / edge.length), alpha),
      ),
      ...flow.arcs
        .filter(({ edge }) => reachOf(edge) >= edge.dist + edge.length)
        .map((arc) => this.strandRound(arc, 0.55 + 0.45 * arc.edge.power)),
    ];
  }

  /**
   * The signature's beat, and the slow rays behind keystones, fusion cores, ascendancies and a
   * finished branch's ends.
   */
  private drawRays(ctx: CanvasRenderingContext2D, node: FlowNode, alpha: number, t: number): void {
    const at = this.px(node.at);
    if (node.from === null) {
      const beat = Math.exp(-sincePulse(0, t) / 0.5);
      const { color } = node;
      this.stamp(ctx, 'halo', color, at, this.span(node.r * (6 + beat)), 0.35 + 0.4 * beat);
      this.stamp(ctx, 'rays', color, at, this.span(node.r * 6.4), 0.5 + 0.3 * beat, t / 14);
      return;
    }
    // A finished branch's ends shine once its gold has come.
    const tip = node.tip && !this.gilding.has(branchOf(node.id) as string);
    if (!node.grand && !tip) return;
    const breath = (0.42 + 0.12 * Math.sin(t * 1.7 + node.dist)) * alpha;
    const color = node.done ? LIGHT_GOLD : node.color;
    if (tip) this.stamp(ctx, 'halo', color, at, this.span(node.r * 5), breath);
    const wide = this.span(node.r * (tip ? 6.8 : 5.6));
    this.stamp(ctx, 'rays', color, at, wide, breath * (tip ? 1.5 : 1), t / 9);
  }

  /** A glint where two strands cross, each link's in its own time. */
  private drawCrossing(
    ctx: CanvasRenderingContext2D,
    edge: FlowEdge,
    { strands, colors, over }: Twin,
    alpha: number,
    t: number,
  ): void {
    const beat = Math.max(0, Math.sin(t * 1.3 + edge.dist * 0.61)) ** 12;
    const at = this.px(pointOn(strands[over], 0.5));
    this.stamp(ctx, 'glint', colors[over], at, this.span(66, 14), alpha * beat);
  }

  private drawPulses(
    ctx: CanvasRenderingContext2D,
    edge: FlowEdge,
    alpha: number,
    t: number,
  ): void {
    if (edge.twin === null) {
      const width = this.span(PULSE_WIDTH, PULSE_MIN_PX);
      const { color } = edge;
      for (const head of pulsesOn(edge.dist, edge.length, PULSE_LENGTH * HEAD_AT, t)) {
        this.pulse(ctx, color, edge.from, edge.to, edge.length, head, PULSE_LENGTH, width, alpha);
      }
      return;
    }
    // Two sparks, one on each strand, crossing halfway.
    const { strands, colors } = edge.twin;
    const tail = 84;
    for (const head of pulsesOn(edge.dist, edge.length, tail, t)) {
      for (const i of [0, 1] as const) {
        const curve = strands[i];
        for (let k = 0; k < TRAIL; k++) {
          const u = (head - (k * tail) / TRAIL) / edge.length;
          if (u < 0 || u > 1) continue;
          const left = 1 - k / TRAIL;
          const size = this.span(30 * left, 7 * left);
          this.stamp(ctx, 'flash', colors[i], this.px(pointOn(curve, u)), size, alpha * left);
        }
      }
    }
  }

  private drawOver(now: number): void {
    const { ctx, canvas } = this.high;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.globalCompositeOperation = 'lighter';
    const t = now / 1000;
    for (const seen of this.nodes) this.drawPass(ctx, seen, t);
    for (const comet of this.comets) this.drawComet(ctx, comet, now);
    for (const burst of this.bursts) this.drawBurst(ctx, burst, now);
    for (const mote of this.motes) if (mote.over) this.drawMote(ctx, mote);
  }

  /** A pulse passing a badge: two sparks run round its frame, which glows and cools again. */
  private drawPass(ctx: CanvasRenderingContext2D, seen: SeenNode, t: number): void {
    const { node, alpha, way, braided } = seen;
    const color = node.done ? LIGHT_GOLD : node.color;
    const at = this.px(node.at);
    const frame = this.span((node.r * 2) / FRAME_RADIUS);
    if (way === null) {
      this.stamp(ctx, 'frame', color, at, frame, 0.75 * Math.exp(-sincePulse(0, t) / 0.35));
      return;
    }
    const crossing = (2 * node.r) / PULSE_SPEED;
    const since = sincePulse(node.dist - node.r, t);
    const u = since / crossing;
    const glow = u < 1 ? 0.2 + 0.45 * u : 0.65 * Math.exp(-(since - crossing) / 0.32);
    this.stamp(ctx, 'frame', color, at, frame, glow * alpha);
    if (this.scale < SPARK_SCALE || u > 1.4 || braided) return;
    for (let k = 0; k < TRAIL; k++) {
      const along = u - k * 0.055;
      if (along < 0 || along > 1) continue;
      const left = 1 - k / TRAIL;
      const strength = alpha * left * Math.min(1, 4 * along, 4 * (1 - along));
      for (const side of [1, -1]) {
        const on = onHexagon(node.r, way + side * Math.PI * along);
        const spark = this.px({ x: node.at.x + on.x, y: node.at.y + on.y });
        this.stamp(ctx, 'flash', color, spark, this.span(27 * left), strength);
      }
    }
  }

  /** The links a comet has passed, under the badges: white-hot, then cooling. */
  private drawTrail(ctx: CanvasRenderingContext2D, comet: Comet, now: number): void {
    const { points, travel, color, start, end } = comet;
    const total = travel.at(-1) as number;
    const head = headOf(comet, now);
    const width = this.span(BEAM_WIDTH * 1.3, BEAM_MIN_PX * 1.3);
    for (let i = 1; i < points.length; i++) {
      const s0 = travel[i - 1] as number;
      const length = (travel[i] as number) - s0;
      if (head <= s0 || length <= 0) break;
      const passed = start + (end - start) * ((s0 + length) / total) ** (1 / COMET_EASE);
      const heat = now < passed ? 1 : 1 - (now - passed) / COOL_MS;
      if (heat <= 0) continue;
      const share = clamp01((head - s0) / length);
      const a = this.px(points[i - 1] as Point);
      const b = this.px(points[i] as Point);
      const tip = { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
      this.along(ctx, 'beam', color, [0.25, 0.75], a, tip, width, heat * heat);
      this.along(ctx, 'beam', WHITE, [0.25, 0.75], a, tip, width * 0.7, 0.8 * heat * heat);
    }
  }

  /** A comet's head and its tail, over the badges it passes. */
  private drawComet(ctx: CanvasRenderingContext2D, comet: Comet, now: number): void {
    const { points, travel, color, end } = comet;
    if (now >= end) return;
    const head = headOf(comet, now);
    const width = this.span(PULSE_WIDTH * 1.5, PULSE_MIN_PX * 1.4);
    for (let i = 1; i < points.length; i++) {
      const s0 = travel[i - 1] as number;
      const length = (travel[i] as number) - s0;
      const [from, to] = [points[i - 1] as Point, points[i] as Point];
      this.pulse(ctx, color, from, to, length, head - s0, COMET_TAIL, width, 1);
    }
    const at = this.px(onLine(points, travel, head));
    this.stamp(ctx, 'halo', color, at, this.span(260, 60), 0.7);
    this.stamp(ctx, 'flash', color, at, this.span(92, 26), 1);
    this.stamp(ctx, 'glint', color, at, this.span(210, 50), 0.9);
  }

  private drawBurst(ctx: CanvasRenderingContext2D, burst: Burst, now: number): void {
    const age = now - burst.start;
    if (age < 0) return;
    if (!burst.sparked) {
      burst.sparked = true;
      this.scatter(burst);
    }
    const at = this.px(burst.at);
    const { r, size, color } = burst;
    const p = clamp01(age / BURST_MS);
    const out = 1 - (1 - p) ** 3;
    const frame = this.span((r * 2) / FRAME_RADIUS, 12);
    this.stamp(ctx, 'frame', color, at, frame * (1 + 0.12 * out), (1 - p) ** 1.5);
    if (size === 0) {
      const ring = this.span(((r + 34 * out) * 2) / RING_RADIUS, 16);
      this.stamp(ctx, 'ring', color, at, ring, 0.7 * (1 - p) ** 2);
      return;
    }
    const big = size === 2 ? 1.5 : 1;
    const flash = Math.max(0, 1 - age / (240 * big));
    this.stamp(ctx, 'flash', color, at, this.span(r * (3.4 + 1.8 * out) * big, 34), flash);
    this.stamp(ctx, 'halo', color, at, this.span(r * 7 * big, 50), 0.7 * (1 - p) ** 2);
    const flare = Math.max(0, 1 - age / (430 * big));
    this.stamp(ctx, 'glint', color, at, this.span(r * 9 * big, 90) * (0.6 + 0.4 * flare), flare);
    const ring = this.span(((r + (70 + 60 * (size - 1)) * out) * 2) / RING_RADIUS, 30);
    this.stamp(ctx, 'ring', color, at, ring, 0.9 * (1 - p) ** 1.4);
    if (size === 2) {
      this.stamp(ctx, 'rays', color, at, this.span(r * 10, 120), (1 - p) ** 1.2, now / 2400);
    }
  }

  private drawMote(ctx: CanvasRenderingContext2D, mote: Mote): void {
    const p = mote.age / mote.life;
    const twinkle =
      Math.sin(Math.PI * Math.min(1, p * 1.15)) * (0.75 + 0.25 * Math.sin(mote.age * 23));
    const size = mote.size * Math.min(1.25, Math.max(0.6, this.scale * 1.1)) * this.ratio;
    this.stamp(ctx, 'glint', mote.color, this.px(mote), size, Math.max(0, twinkle));
  }

  // Motes: the glints that drift off the light, and a burst's sparks.

  private moveMotes(dt: number, t: number): void {
    const kept: Mote[] = [];
    let glints = 0;
    for (const mote of this.motes) {
      mote.age += dt;
      if (mote.age >= mote.life) continue;
      mote.x += mote.vx * dt;
      mote.y += mote.vy * dt;
      const drag = Math.exp(-(mote.over ? 3.2 : 0.6) * dt);
      mote.vx *= drag;
      mote.vy *= drag;
      if (!mote.over) glints++;
      kept.push(mote);
    }
    this.motes = kept;
    const lit = this.edges.filter(({ edge, alpha }) => alpha > 0.3 && !this.lighting.has(edge.key));
    if (lit.length === 0) return;
    // A finished branch sheds the most.
    const gold = lit.filter(({ edge }) => edge.done !== null);
    const wanted = Math.min(MAX_GLINTS, 6 + lit.length * 1.6 + gold.length * 3);
    // Each lives about a second, so this many a second keeps `wanted` of them up.
    let births = wanted * dt;
    while (glints < wanted && this.random() < births) {
      births -= 1;
      glints++;
      const from = gold.length > 0 && this.random() < 0.65 ? gold : lit;
      this.motes.push(
        this.glint((from[Math.floor(this.random() * from.length)] as SeenEdge).edge, t),
      );
    }
  }

  /** A glint leaving a link: beside the pulse on it, if there is one; a gold one from all along it. */
  private glint(edge: FlowEdge, t: number): Mote {
    const { random } = this;
    const head = edge.done === null ? pulsesOn(edge.dist, edge.length, 0, t)[0] : undefined;
    const s = head ?? random() * edge.length;
    const share = edge.length === 0 ? 0 : s / edge.length;
    const angle = random() * Math.PI * 2;
    const aside = (random() - 0.5) * (edge.twin === null ? 34 : 80);
    const speed = 14 + 26 * random();
    const nx = edge.length === 0 ? 0 : -(edge.to.y - edge.from.y) / edge.length;
    const ny = edge.length === 0 ? 1 : (edge.to.x - edge.from.x) / edge.length;
    return {
      x: edge.from.x + (edge.to.x - edge.from.x) * share + nx * aside,
      y: edge.from.y + (edge.to.y - edge.from.y) * share + ny * aside,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 10,
      age: 0,
      life: 0.7 + 0.8 * random(),
      size: 12 + 16 * random() ** 2,
      color: edge.twin?.colors[random() < 0.5 ? 0 : 1] ?? edge.color,
      over: false,
    };
  }

  /** The sparks a comet leaves behind it. */
  private shed(comet: Comet, now: number, dt: number): void {
    const { random } = this;
    const head = onLine(comet.points, comet.travel, headOf(comet, now) - 50 * random());
    for (let births = 90 * dt; births > 0 && this.motes.length < MAX_MOTES; births--) {
      if (random() > births) break;
      const angle = random() * Math.PI * 2;
      const speed = 30 + 90 * random();
      this.motes.push({
        x: head.x + (random() - 0.5) * 30,
        y: head.y + (random() - 0.5) * 30,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: 0.4 + 0.7 * random(),
        size: 16 + 24 * random() ** 2,
        color: random() < 0.3 ? WHITE : comet.color,
        over: true,
      });
    }
  }

  private scatter({ at, r, color, size }: Burst): void {
    const { random } = this;
    const count = size === 0 ? 8 : size === 1 ? 26 : 46;
    for (let i = 0; i < count && this.motes.length < MAX_MOTES; i++) {
      const angle = random() * Math.PI * 2;
      const speed = (size === 0 ? 90 : 150 + 90 * size) * (0.35 + 0.9 * random());
      this.motes.push({
        x: at.x + Math.cos(angle) * r * 0.8,
        y: at.y + Math.sin(angle) * r * 0.8,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        age: 0,
        life: 0.4 + 0.7 * random(),
        size: 18 + 28 * random() ** 2,
        color: random() < 0.35 ? WHITE : color,
        over: true,
      });
    }
  }

  // Purchases.

  /** Starts what a purchase shows: the comet out to each new node, its burst, a branch's gold. */
  private celebrate({ before, flow: after, change }: Purchase, now: number): void {
    const { born, raised, finished } = change;
    for (const node of raised) this.burst(node, now, 0);
    if (born.length === 0 && finished.length === 0) return;

    const arrival = new Map<string, number>();
    if (born.length > WAVE_FROM) {
      for (const node of born) {
        const at = now + 80 + (WAVE_MS * node.dist) / Math.max(1, after.reach);
        arrival.set(node.id, at);
        this.burst(node, at, 0);
      }
    } else {
      this.sendComets(after, born, now, arrival);
    }

    const old = new Set(before.edges.map((edge) => edge.key));
    for (const edge of after.edges) {
      const reverse = `${edge.b}|${edge.a}`;
      if (old.has(edge.key) || old.has(reverse)) continue;
      const a = arrival.get(edge.a);
      const b = arrival.get(edge.b);
      const travel = edge.length / COMET_SPEED;
      const end = b ?? (a ?? now) + travel;
      this.lighting.set(edge.key, { start: Math.min(a ?? end - travel, end - 40), end });
    }

    const settled = Math.max(now, ...arrival.values());
    for (const branch of finished) {
      const nodes = [...after.nodes.values()].filter(({ id }) => branchOf(id) === branch);
      const near = Math.min(...after.edges.filter((e) => e.done === branch).map((e) => e.dist));
      const far = Math.max(...nodes.map((node) => node.dist));
      const gild: Gild = { start: settled + 90, end: settled + 90 + GILD_MS, near, far };
      this.gilding.set(branch, gild);
      // The gold ends in a burst at each of the branch's ends.
      for (const node of nodes) {
        if (!node.tip) continue;
        const share = far === near ? 1 : (node.dist - near) / (far - near);
        this.burst(node, gild.start + GILD_MS * share, 2, LIGHT_GOLD);
      }
    }
    this.stale = true;
  }

  /** A comet along the light's way to each new node; the nodes on it light as it passes. */
  private sendComets(
    flow: WebFlow,
    born: readonly FlowNode[],
    now: number,
    arrival: Map<string, number>,
  ): void {
    // The farthest first: its route passes most of the others.
    for (const target of [...born].reverse()) {
      if (arrival.has(target.id)) continue;
      const route = routeTo(flow, target.id);
      const first = route.find((node) => born.includes(node)) ?? target;
      const lead = route.filter((node) => node.dist >= first.dist - COMET_LEAD);
      const from = lead[0] as FlowNode;
      const travel = lead.map((node) => node.dist - from.dist);
      const total = travel.at(-1) as number;
      const meeting = flow.meets.get(target.id);
      const other = meeting === undefined ? null : travelOf(meeting.points);
      const far = Math.max(total, other?.at(-1) ?? 0);
      const time = Math.min(COMET_MAX_MS, Math.max(COMET_MIN_MS, far / COMET_SPEED));
      const [start, end] = [now, now + time];
      const points = lead.map((node) => node.at);
      this.comets.push({ points, travel, color: target.color, start, end });
      if (meeting !== undefined && other !== null) {
        // A fusion's core lights where its two schools' light meets.
        this.comets.push({ ...meeting, travel: other, start, end });
      }
      for (const [i, node] of lead.entries()) {
        if (!born.includes(node) || arrival.has(node.id)) continue;
        const share = total === 0 ? 1 : (travel[i] as number) / total;
        const at = now + time * share ** (1 / COMET_EASE);
        arrival.set(node.id, at);
        this.burst(node, at, node.grand ? 2 : 1);
      }
    }
  }

  private burst(node: FlowNode, start: number, size: 0 | 1 | 2, color = node.color): void {
    if (this.bursts.length >= MAX_BURSTS) this.bursts.shift();
    this.bursts.push({ at: node.at, r: node.r, color, start, size, sparked: false });
  }

  /** Drops what has run its course; a link now lit in full joins the still canvas. */
  private settle(now: number): void {
    for (const [key, { end }] of this.lighting) {
      if (now < end) continue;
      this.lighting.delete(key);
      this.stale = true;
    }
    for (const [branch, { end }] of this.gilding) {
      if (now < end) continue;
      this.gilding.delete(branch);
      this.stale = true;
    }
    const comets = this.comets.filter(({ end }) => now < end + COOL_MS);
    this.comets.splice(0, this.comets.length, ...comets);
    const bursts = this.bursts.filter(({ start }) => now < start + BURST_MS);
    this.bursts.splice(0, this.bursts.length, ...bursts);
  }
}

/** How far along each of `points` is from the first. */
function travelOf(points: readonly Point[]): readonly number[] {
  let sum = 0;
  return points.map((point, i) => {
    const last = points[i - 1] ?? point;
    sum += Math.hypot(point.x - last.x, point.y - last.y);
    return sum;
  });
}

/** How far along its way a comet is. */
function headOf({ travel, start, end }: Comet, now: number): number {
  return clamp01((now - start) / (end - start)) ** COMET_EASE * (travel.at(-1) as number);
}

/** The point `s` along a line of points whose travel is `travel`. */
function onLine(points: readonly Point[], travel: readonly number[], s: number): Point {
  for (let i = 1; i < points.length; i++) {
    const s0 = travel[i - 1] as number;
    const s1 = travel[i] as number;
    if (s > s1 && i < points.length - 1) continue;
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const share = s1 === s0 ? 1 : clamp01((s - s0) / (s1 - s0));
    return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
  }
  return points[0] as Point;
}
