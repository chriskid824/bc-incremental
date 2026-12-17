/**
 * The run's drones and turrets (docs/v3 C5 design D25, §13.2): kite sprites from one texture
 * baked from the hive's kite (src/render/constructs/hive.ts), drawn between the last two ticks'
 * positions, nose along the move and outward while docked; a short trail behind each, from the
 * positions of its last TRAIL_TICKS sim ticks, as streak particles tapering, cooling from near
 * white to the skin's trail colour and fading (2026-12-17) in one
 * ParticleContainer; a small hive-green corner bracket on every enemy a drone dashes at; and each
 * turret as a square base in its seat with a barrel that turns toward the enemy its last firing
 * aimed at (the turretFire event, through EnemyLayer.positionOf) and recoils when it fires. Its
 * shots are drawn by the shot pool's layer (src/render/poolShots.ts). A spirit, a timed row of a
 * spawnDrone effect (C5.7), is a drone's kite and trail at SPIRIT_SCALE of their size, in its own
 * layer above the turrets, its track dropped once it has left the pool; it brackets nothing, and
 * its leaving (the droneExpire event) draws nothing yet. A drone's kite is drawn at its row's size
 * (DroneViewState.size, E4: the swarm's sizeMult × its role's) about its centre; its trail keeps
 * its width. A guard (攔截守衛, E5) on its orbit (DRONE_GUARD) is a drone's kite and trail at its
 * position on the guards' ring, nose along its orbit, and is out of the comb (dockedFraction);
 * 蜂潮's droneSurge draws nothing yet. A sentry (E8: a seated row, 冰晶哨 or 電蜂) is drawn as
 * a turret where it stands, its barrel facing out from the player and never recoiling (it has
 * no turret track), until it has its own sprite: the one branch of DroneLayer.update that reads
 * its kind is where that goes; its fires are drawn by the layers of the effects they run.
 * Reads the simulation state and never writes it.
 */

import { Container, Graphics, Particle, ParticleContainer } from 'pixi.js';
import type { Renderer, Texture } from 'pixi.js';
import {
  DRONE_DASH,
  DRONE_DOCKED,
  DRONE_KIND_DRONE,
  DRONE_KIND_SENTRY,
  DRONE_KIND_SPIRIT,
  DRONE_KIND_TURRET,
} from '../sim';
import type { DroneViewState, SimState } from '../sim';
import { KITE } from './constructs/hive';
import { packColor } from './fx';
import { CONSTRUCT_COLORS, mixColor } from './palette';

const C = CONSTRUCT_COLORS.hive;

/** Sim ticks of positions each drone's trail keeps (§13.2: K = 5). */
export const TRAIL_TICKS = 5;
/** A move shorter than this a tick keeps the last heading, so a drone that sits still keeps it. */
export const HEADING_HOLD_PX = 0.01;

/** Streak texture size in pixels (src/render/fxTextures.ts). */
const STREAK_LENGTH = 64;
const STREAK_HEIGHT = 16;
const TRAIL_WIDTH = 9;
/** Each streak reaches a little past the older point, so the trail reads as one stroke. */
const TRAIL_OVERLAP = 1.3;
const TRAIL_ALPHA = 0.7;
/**
 * The trail tapers and cools (2026-12-17, 熔核's bomb tail carried over): its oldest piece this
 * share narrower than its newest, and its newest this share of the way to white.
 */
const TRAIL_TAPER = 0.6;
const TRAIL_HEAT = 0.5;
/**
 * 冰晶哨 (E8's seated sentry, gd:528 「地上長出小冰柱，頂端一點黃綠光」): a small ice pillar seen from
 * above, a long hexagonal crystal standing still, with a yellow-green spark at its tip. Every
 * sentry wears it: 霜晶's is the only one before B4's 電蜂, which will need its own look (the view
 * state carries only the kind).
 */
const SENTRY_COLORS = { body: 0xbfeaff, edge: 0x5fb4e6, core: 0xe8f8ff, spark: 0xc8ff5a } as const;
const SENTRY_LENGTH = 22;
const SENTRY_WIDTH = 9;
/** A spirit's kite and trail width, as a share of a drone's. */
export const SPIRIT_SCALE = 0.6;
/** Shorter trail pieces (a drone at rest) are not drawn. */
const MIN_STREAK_PX = 0.5;
/** The kite texture's pixels per arena unit, enough for a crisp kite on a large screen. */
const KITE_RESOLUTION = 4;
/** The chase bracket's corners sit this far outside the enemy's radius. */
const BRACKET_GAP = 5;
const BRACKET_WIDTH = 2;
/** Arm length of a bracket corner, as a share of its half size, never under BRACKET_MIN_ARM. */
const BRACKET_ARM = 0.4;
const BRACKET_MIN_ARM = 4;
/** The bracket's four corners, as (x, y) signs. */
const CORNERS = [-1, -1, 1, -1, 1, 1, -1, 1];
/** A turret's base: a square of this side, in arena units, with a hollow of HOLLOW_SIDE. */
const TURRET_SIDE = 18;
const HOLLOW_SIDE = 8;
/** Its barrel, from the pivot at the base's center out: length and width; the pivot's hub. */
const BARREL_LENGTH = 18;
const BARREL_WIDTH = 6;
const HUB_RADIUS = 4;
/** A barrel slides back this far when its turret fires, and is home again RECOIL_MS later. */
export const RECOIL_PX = 5;
export const RECOIL_MS = 140;
/** A barrel turns toward its target at most this fast, in radians a second. */
export const BARREL_TURN = 16;

/** An enemy as drawn this frame (EnemyLayer.positionOf). */
export interface EnemySpot {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
}

export interface EnemyLocator {
  positionOf(id: number): EnemySpot | null;
}

/**
 * Heading of a drone at (x, y) that was at (prevX, prevY) a tick before: along that move, which
 * is also the direction its drawn position moves between the two ticks, or `held` when the move
 * is under HEADING_HOLD_PX (a drone held in place, at m ≤ 0, has prev equal to its position).
 */
export function moveHeading(
  prevX: number,
  prevY: number,
  x: number,
  y: number,
  held: number,
): number {
  const dx = x - prevX;
  const dy = y - prevY;
  return dx * dx + dy * dy < HEADING_HOLD_PX * HEADING_HOLD_PX ? held : Math.atan2(dy, dx);
}

/** A docked drone at (x, y) points its nose away from the core at (cx, cy) (F20). */
export function dockedHeading(x: number, y: number, cx: number, cy: number): number {
  return Math.atan2(y - cy, x - cx);
}

/**
 * How far a barrel sits back `sinceFireMs` after its turret fired: RECOIL_PX at the shot,
 * easing out to 0 at RECOIL_MS; 0 for a turret that has not fired.
 */
export function recoilOffset(sinceFireMs: number): number {
  if (!(sinceFireMs >= 0 && sinceFireMs < RECOIL_MS)) return 0;
  const left = 1 - sinceFireMs / RECOIL_MS;
  return RECOIL_PX * left * left;
}

/** `angle` turned toward `goal` by at most `maxStep` radians, the short way round. */
export function turnToward(angle: number, goal: number, maxStep: number): number {
  const delta = Math.atan2(Math.sin(goal - angle), Math.cos(goal - angle));
  if (Math.abs(delta) <= maxStep) return goal;
  return angle + (delta > 0 ? maxStep : -maxStep);
}

/**
 * Share of the drones (kind DRONE) of the first `count` slots docked in the comb (DRONE_DOCKED: a
 * guard on its orbit, DRONE_GUARD, is out of it, its cell empty); 1 when there are none.
 */
export function dockedFraction(drones: DroneViewState, count: number): number {
  let total = 0;
  let docked = 0;
  for (let s = 0; s < count; s++) {
    if (drones.kind[s] !== DRONE_KIND_DRONE) continue;
    total++;
    if (drones.mode[s] === DRONE_DOCKED) docked++;
  }
  return total === 0 ? 1 : docked / total;
}

/**
 * Writes the ids of the enemies the drones of the first `count` slots dash at into `out`, each
 * once, and returns how many. The mode decides, not the target id: a drone flying home keeps its
 * target id until it docks (DroneViewState.targetId).
 */
export function chasedTargets(drones: DroneViewState, count: number, out: Int32Array): number {
  let n = 0;
  for (let s = 0; s < count && n < out.length; s++) {
    if (drones.kind[s] !== DRONE_KIND_DRONE || drones.mode[s] !== DRONE_DASH) continue;
    const id = drones.targetId[s] as number;
    let seen = id < 0;
    for (let k = 0; k < n && !seen; k++) seen = out[k] === id;
    if (!seen) out[n++] = id;
  }
  return n;
}

/**
 * The positions of one drone at its last TRAIL_TICKS sim ticks, newest first. It fills when the
 * sim tick advances, not per frame: a frame that shows the same tick again adds nothing, and the
 * ticks a frame skipped (2× and 4× run several a frame) are filled in along the line from the
 * last position, so a trail spans the same sim time at every speed.
 */
export class TrailRing {
  private readonly xs = new Float64Array(TRAIL_TICKS);
  private readonly ys = new Float64Array(TRAIL_TICKS);
  /** Index of the newest position. */
  private head = TRAIL_TICKS - 1;
  private held = 0;
  /** Sim tick of the newest position; −1 while empty. */
  private tick = -1;

  /** Positions held, up to TRAIL_TICKS. */
  get size(): number {
    return this.held;
  }

  /** The position `age` ticks back from the newest (0), for age < size. */
  x(age: number): number {
    return this.xs[(this.head - age + TRAIL_TICKS) % TRAIL_TICKS] as number;
  }

  y(age: number): number {
    return this.ys[(this.head - age + TRAIL_TICKS) % TRAIL_TICKS] as number;
  }

  /** Records the drone at (x, y) as of sim tick `tick`; a tick back in time starts over. */
  sample(tick: number, x: number, y: number): void {
    if (tick === this.tick) return;
    if (this.held === 0 || tick < this.tick) {
      this.clear();
      this.push(x, y);
    } else {
      const steps = tick - this.tick;
      const fromX = this.x(0);
      const fromY = this.y(0);
      // Of the ticks skipped, only the newest TRAIL_TICKS can stay.
      for (let j = Math.max(1, steps - TRAIL_TICKS + 1); j <= steps; j++) {
        const k = j / steps;
        this.push(fromX + (x - fromX) * k, fromY + (y - fromY) * k);
      }
    }
    this.tick = tick;
  }

  clear(): void {
    this.head = TRAIL_TICKS - 1;
    this.held = 0;
    this.tick = -1;
  }

  private push(x: number, y: number): void {
    this.head = (this.head + 1) % TRAIL_TICKS;
    this.xs[this.head] = x;
    this.ys[this.head] = y;
    if (this.held < TRAIL_TICKS) this.held++;
  }
}

/** What the drone tracks read from the simulation state. */
export type DroneFrame = Pick<SimState, 'tick' | 'player' | 'drones' | 'droneCount'>;

/** One drone's render state, kept across frames. */
export interface DroneTrack {
  readonly trail: TrailRing;
  /** The kite's rotation: along its last move, outward while docked. */
  heading: number;
  /** The follow() call that last saw it; a track left behind is dropped. */
  seen: number;
}

/**
 * The drones' and spirits' render state by id: each one's heading and trail. No Pixi, so the
 * tests reach it.
 */
export class DroneTracks {
  private readonly byId = new Map<number, DroneTrack>();
  private calls = 0;
  /** Map visitor for follow(): drops the tracks of drones gone from the state. */
  private readonly dropUnseen = (track: DroneTrack, id: number): void => {
    if (track.seen !== this.calls) this.byId.delete(id);
  };

  /** Tracks held, one per drone the last follow() saw. */
  get size(): number {
    return this.byId.size;
  }

  /** The track of drone `id` (DroneViewState.id), if the last follow() saw it. */
  get(id: number): DroneTrack | undefined {
    return this.byId.get(id);
  }

  /**
   * Brings the track of every drone and spirit (kind DRONE, SPIRIT) in `state` up to date: its
   * heading from its last tick's move, held below HEADING_HOLD_PX, or outward while docked (a new
   * spirit's starts outward too); its trail sampled at the sim tick, so a frame that shows the
   * same tick again adds nothing. The track of one no longer in the state is dropped.
   */
  follow(state: Readonly<DroneFrame>): void {
    const calls = ++this.calls;
    const ds = state.drones;
    const cx = state.player.x;
    const cy = state.player.y;
    let seen = 0;
    for (let s = 0; s < state.droneCount; s++) {
      const kind = ds.kind[s];
      if (kind !== DRONE_KIND_DRONE && kind !== DRONE_KIND_SPIRIT) continue;
      const id = ds.id[s] as number;
      const x = ds.x[s] as number;
      const y = ds.y[s] as number;
      const px = ds.prevX[s] as number;
      const py = ds.prevY[s] as number;
      let track = this.byId.get(id);
      if (track === undefined) {
        track = { trail: new TrailRing(), heading: dockedHeading(x, y, cx, cy), seen: calls };
        this.byId.set(id, track);
      }
      track.seen = calls;
      seen++;
      track.heading =
        ds.mode[s] === DRONE_DOCKED
          ? dockedHeading(x, y, cx, cy)
          : moveHeading(px, py, x, y, track.heading);
      // The newest trail point is the last tick's position: the drawn one is past it.
      track.trail.sample(state.tick, px, py);
    }
    if (this.byId.size > seen) this.byId.forEach(this.dropUnseen);
  }

  /** Forgets every drone, as at the start of a run. */
  clear(): void {
    this.byId.clear();
  }
}

/** One turret's render state, kept across frames. */
export interface TurretTrack {
  /** The barrel's rotation; NaN until follow() has seen the turret. */
  angle: number;
  /** The enemy its last firing aimed at (turretFire.targetId); −1 before its first. */
  targetId: number;
  /** Ms since its last firing; Infinity before its first. */
  sinceFireMs: number;
  /** It fired since the last follow(): the barrel snaps to its target instead of turning. */
  snap: boolean;
  /** The follow() call that last saw it; a track left behind is dropped. */
  seen: number;
}

/**
 * The turrets' render state by id: each barrel's rotation and recoil. A barrel points away from
 * the core until its turret first fires; from then on it follows the enemy that firing aimed at,
 * where the enemy layer drew it, snapping to it on each firing and turning toward it at
 * BARREL_TURN as it moves; while that enemy is not drawn it holds still. No Pixi, so the tests
 * reach it.
 */
export class TurretTracks {
  private readonly byId = new Map<number, TurretTrack>();
  private calls = 0;
  /** Map visitor for follow(): drops the tracks of turrets gone from the state. */
  private readonly dropUnseen = (track: TurretTrack, id: number): void => {
    if (track.seen !== this.calls) this.byId.delete(id);
  };

  /** Tracks held, one per turret the last follow() saw (or that fired since). */
  get size(): number {
    return this.byId.size;
  }

  /** The track of turret `id` (DroneViewState.id). */
  get(id: number): TurretTrack | undefined {
    return this.byId.get(id);
  }

  /** Turret `id` fired at enemy `targetId` (the turretFire event). */
  fired(id: number, targetId: number): void {
    let track = this.byId.get(id);
    if (track === undefined) {
      track = { angle: Number.NaN, targetId, sinceFireMs: 0, snap: true, seen: this.calls };
      this.byId.set(id, track);
    }
    track.targetId = targetId;
    track.sinceFireMs = 0;
    track.snap = true;
  }

  /**
   * Brings the track of every turret (kind TURRET) in `state` up to date, `dtMs` on: its recoil
   * clock, and its barrel toward where `enemies` drew its target this frame.
   */
  follow(state: Readonly<DroneFrame>, dtMs: number, enemies: EnemyLocator): void {
    const calls = ++this.calls;
    const ds = state.drones;
    const cx = state.player.x;
    const cy = state.player.y;
    const maxTurn = (BARREL_TURN * dtMs) / 1000;
    let seen = 0;
    for (let s = 0; s < state.droneCount; s++) {
      if (ds.kind[s] !== DRONE_KIND_TURRET) continue;
      const id = ds.id[s] as number;
      const x = ds.x[s] as number;
      const y = ds.y[s] as number;
      let track = this.byId.get(id);
      if (track === undefined) {
        track = { angle: Number.NaN, targetId: -1, sinceFireMs: Infinity, snap: false, seen: 0 };
        this.byId.set(id, track);
      }
      track.seen = calls;
      seen++;
      if (Number.isNaN(track.angle)) track.angle = dockedHeading(x, y, cx, cy);
      track.sinceFireMs += dtMs;
      const spot = track.targetId >= 0 ? enemies.positionOf(track.targetId) : null;
      if (spot !== null) {
        const goal = Math.atan2(spot.y - y, spot.x - x);
        track.angle = track.snap ? goal : turnToward(track.angle, goal, maxTurn);
      }
      track.snap = false;
    }
    if (this.byId.size > seen) this.byId.forEach(this.dropUnseen);
  }

  /** Forgets every turret, as at the start of a run. */
  clear(): void {
    this.byId.clear();
  }
}

/**
 * A drone's colours (gd §11.7: a solid fill with a glowing edge): its fill and glow, edge, nose
 * mark, trail and the chase bracket's. Fusion skins are parameters, not code (gd §5.3).
 */
export interface DroneSkin {
  readonly fill: number;
  readonly edge: number;
  readonly mark: number;
  readonly trail: number;
  /** The glow around the kite; `fill` when left out. */
  readonly halo?: number;
  /** The fill's opacity; 0.95 when left out (a bubble's is see-through). */
  readonly fillAlpha?: number;
  /** What is drawn inside the kite in `mark`: the nose line when left out. */
  readonly motif?: KiteMotif;
  /** The trail's width in arena units; TRAIL_WIDTH when left out. */
  readonly trailWidth?: number;
}

/**
 * The shape drawn inside a kite (gd §5.3, §11.7: a fusion skin's shape on 蜂巢's drones): the
 * nose line, a flame tongue, ice facets, bubbles or a blade's edge.
 */
export type KiteMotif = 'line' | 'flame' | 'crystal' | 'bubble' | 'blade';

/**
 * A per-row size multiplier the drone view may come to hold (蜂后 ×1.5, 巨像, gd §1.5); the
 * layer reads it when it is there and draws every row at 1 until then.
 */
export interface SizedDroneView {
  readonly size?: ArrayLike<number>;
}

/** The size multiplier of drone slot `s`: DroneViewState's `size` when it has one, else 1. */
export function droneSize(ds: DroneViewState, s: number): number {
  const size = (ds as DroneViewState & SizedDroneView).size?.[s];
  return size !== undefined && size > 0 ? size : 1;
}

/** Draws `skin`'s kite, pointing +x around its center, on `g` (the layer bakes it once). */
export function drawKite(g: Graphics, skin: DroneSkin): Graphics {
  g.poly(KITE)
    .stroke({ width: 3.6, color: skin.halo ?? skin.fill, alpha: 0.35, join: 'round' })
    .poly(KITE)
    .fill({ color: skin.fill, alpha: skin.fillAlpha ?? 0.95 });
  const mark = skin.mark;
  switch (skin.motif ?? 'line') {
    case 'flame':
      g.poly([-8.5, 0, -4.5, -3.2, 0.5, -2.4, 6.5, 0, 0.5, 2.4, -4.5, 3.2])
        .fill({ color: mark, alpha: 0.95 })
        .poly([-5.5, 0, -1.5, -1.3, 3.5, 0, -1.5, 1.3])
        .fill({ color: 0xffffff, alpha: 0.85 });
      break;
    case 'crystal':
      g.poly([7, 0, -2.6, -3.6, -7, 0, -2.6, 3.6])
        .fill({ color: mark, alpha: 0.6 })
        .moveTo(-10, 0)
        .lineTo(10, 0)
        .moveTo(-2.6, -5.8)
        .lineTo(-2.6, 5.8)
        .stroke({ width: 0.8, color: mark, alpha: 0.9 });
      break;
    case 'bubble':
      g.circle(2.2, 0, 2.6)
        .circle(-4, -1.7, 1.6)
        .circle(-4.6, 2, 1.2)
        .stroke({ width: 0.8, color: mark, alpha: 0.95 })
        .circle(1.3, -0.9, 0.7)
        .fill({ color: mark, alpha: 0.95 });
      break;
    case 'blade':
      g.poly([10, 0, -2.6, 5.8, -10, 0])
        .fill({ color: 0xaab4c4, alpha: 0.75 })
        .moveTo(-9, 0)
        .lineTo(10, 0)
        .stroke({ width: 1.4, color: mark, alpha: 1, cap: 'round' });
      break;
    default:
      g.moveTo(-10, 0).lineTo(6, 0).stroke({ width: 1.5, color: mark, alpha: 1, cap: 'round' });
      break;
  }
  return g.poly(KITE).stroke({ width: 1.3, color: skin.edge, alpha: 1, join: 'round' });
}

/** 蜂巢's drones: hive green throughout. */
export const HIVE_DRONE_SKIN: DroneSkin = {
  fill: C.main,
  edge: C.droneEdge,
  mark: C.droneMark,
  trail: C.main,
};

/**
 * 熔核's 爆靈 (火靈, gd §5.2): small orange kites with a yellow-green tail, the summon colour that
 * marks them as the player's.
 */
export const BLAST_SPIRIT_SKIN: DroneSkin = {
  fill: CONSTRUCT_COLORS.magmaCore.main,
  edge: CONSTRUCT_COLORS.magmaCore.coreEdge,
  mark: CONSTRUCT_COLORS.magmaCore.plate,
  trail: C.main,
};

export class DroneLayer {
  readonly view = new Container({ label: 'drones' });
  /** Share of the run's drones docked at the last update (HiveCoreView's setDocked). */
  dockedShare = 1;
  private readonly trails: ParticleContainer;
  private readonly brackets = new Graphics({ label: 'drone-brackets' });
  private readonly kites: ParticleContainer;
  private readonly kiteTexture: Texture;
  private readonly kiteAnchorX: number;
  private readonly kiteAnchorY: number;
  private readonly streakSprites: Particle[] = [];
  private readonly kiteSprites: Particle[] = [];
  private readonly spirits: ParticleContainer;
  private readonly spiritSprites: Particle[] = [];
  private readonly sentries: ParticleContainer;
  private readonly sentrySprites: Particle[] = [];
  private readonly sentryTexture: Texture;
  private readonly tracks = new DroneTracks();
  private chased = new Int32Array(8);
  private readonly bases: ParticleContainer;
  private readonly barrels: ParticleContainer;
  private readonly baseTexture: Texture;
  private readonly barrelTexture: Texture;
  private readonly barrelAnchorX: number;
  private readonly barrelAnchorY: number;
  private readonly baseSprites: Particle[] = [];
  private readonly barrelSprites: Particle[] = [];
  private readonly turrets = new TurretTracks();
  private readonly trailWidth: number;

  /**
   * `streak` is the effect sheet's spark streak (src/render/fxTextures.ts); `skin` the drones'
   * colours (the turrets keep the hive's).
   */
  constructor(
    renderer: Renderer,
    private readonly streak: Texture,
    private readonly skin: DroneSkin = HIVE_DRONE_SKIN,
  ) {
    this.trailWidth = skin.trailWidth ?? TRAIL_WIDTH;
    this.trails = new ParticleContainer({
      label: 'drone-trails',
      texture: streak,
      dynamicProperties: { position: true, rotation: true, color: true, vertex: true },
    });
    this.trails.blendMode = 'add';
    const kite = drawKite(new Graphics(), skin);
    const bounds = kite.getLocalBounds();
    this.kiteAnchorX = -bounds.minX / bounds.width;
    this.kiteAnchorY = -bounds.minY / bounds.height;
    this.kiteTexture = renderer.generateTexture({
      target: kite,
      resolution: KITE_RESOLUTION,
      antialias: true,
    });
    kite.destroy();
    // Vertices are dynamic: a row's size (droneSize) can change from frame to frame.
    this.kites = new ParticleContainer({
      label: 'drone-kites',
      texture: this.kiteTexture,
      dynamicProperties: { position: true, rotation: true, color: false, vertex: true },
    });
    const half = TURRET_SIDE / 2;
    const hollow = HOLLOW_SIDE / 2;
    const base = new Graphics()
      .roundRect(-half, -half, TURRET_SIDE, TURRET_SIDE, 3)
      .stroke({ width: 3.6, color: C.main, alpha: 0.35, join: 'round' })
      .roundRect(-half, -half, TURRET_SIDE, TURRET_SIDE, 3)
      .fill({ color: C.cell, alpha: 0.95 })
      .stroke({ width: 1.3, color: C.cellEdge, alpha: 1, join: 'round' })
      .roundRect(-hollow, -hollow, HOLLOW_SIDE, HOLLOW_SIDE, 1.5)
      .fill({ color: C.cellHollow, alpha: 1 });
    this.baseTexture = renderer.generateTexture({
      target: base,
      resolution: KITE_RESOLUTION,
      antialias: true,
    });
    base.destroy();
    const barrel = new Graphics()
      .roundRect(0, -BARREL_WIDTH / 2, BARREL_LENGTH, BARREL_WIDTH, 2)
      .fill({ color: C.main, alpha: 1 })
      .stroke({ width: 1.2, color: C.droneEdge, alpha: 1, join: 'round' })
      .circle(0, 0, HUB_RADIUS)
      .fill({ color: C.cellCenter, alpha: 1 })
      .stroke({ width: 1.2, color: C.droneMark, alpha: 1 });
    const barrelBounds = barrel.getLocalBounds();
    this.barrelAnchorX = -barrelBounds.minX / barrelBounds.width;
    this.barrelAnchorY = -barrelBounds.minY / barrelBounds.height;
    this.barrelTexture = renderer.generateTexture({
      target: barrel,
      resolution: KITE_RESOLUTION,
      antialias: true,
    });
    barrel.destroy();
    this.bases = new ParticleContainer({
      label: 'turret-bases',
      texture: this.baseTexture,
      dynamicProperties: { position: true, rotation: true, color: false, vertex: false },
    });
    this.barrels = new ParticleContainer({
      label: 'turret-barrels',
      texture: this.barrelTexture,
      dynamicProperties: { position: true, rotation: true, color: false, vertex: false },
    });
    this.spirits = new ParticleContainer({
      label: 'spirit-kites',
      texture: this.kiteTexture,
      dynamicProperties: { position: true, rotation: true, color: false, vertex: true },
    });
    const l = SENTRY_LENGTH / 2;
    const w = SENTRY_WIDTH / 2;
    const pillar = [0, -l, w, -l * 0.55, w, l * 0.7, 0, l, -w, l * 0.7, -w, -l * 0.55];
    const icicle = new Graphics()
      .poly(pillar)
      .stroke({ width: 3.2, color: SENTRY_COLORS.edge, alpha: 0.35, join: 'round' })
      .poly(pillar)
      .fill({ color: SENTRY_COLORS.body, alpha: 0.9 })
      .stroke({ width: 1.2, color: SENTRY_COLORS.edge, alpha: 1, join: 'round' })
      .moveTo(0, -l * 0.8)
      .lineTo(0, l * 0.8)
      .stroke({ width: 1, color: SENTRY_COLORS.core, alpha: 0.9 })
      .circle(0, -l, 4)
      .fill({ color: SENTRY_COLORS.spark, alpha: 0.35 })
      .circle(0, -l, 2)
      .fill({ color: SENTRY_COLORS.spark, alpha: 1 });
    this.sentryTexture = renderer.generateTexture({
      target: icicle,
      resolution: KITE_RESOLUTION,
      antialias: true,
    });
    icicle.destroy();
    this.sentries = new ParticleContainer({
      label: 'sentry-icicles',
      texture: this.sentryTexture,
      dynamicProperties: { position: true, rotation: false, color: false, vertex: false },
    });
    this.view.addChild(
      this.trails,
      this.brackets,
      this.kites,
      this.bases,
      this.barrels,
      this.spirits,
      this.sentries,
    );
  }

  /** Forgets every drone and turret, as at the start of a run. */
  reset(): void {
    this.tracks.clear();
    this.turrets.clear();
    this.dockedShare = 1;
    this.trails.particleChildren.length = 0;
    this.trails.update();
    this.kites.particleChildren.length = 0;
    this.kites.update();
    this.bases.particleChildren.length = 0;
    this.bases.update();
    this.barrels.particleChildren.length = 0;
    this.barrels.update();
    this.spirits.particleChildren.length = 0;
    this.spirits.update();
    this.sentries.particleChildren.length = 0;
    this.sentries.update();
    this.brackets.clear();
  }

  /** Turret `droneId` fired at enemy `targetId` (the turretFire event): aim and recoil. */
  turretFired(droneId: number, targetId: number): void {
    this.turrets.fired(droneId, targetId);
  }

  /**
   * Draws the drones and turrets of `state`, interpolated by `alpha` between the last two ticks,
   * `dtMs` after the last frame (0: a redraw, which moves no recoil or barrel clock). Call after
   * EnemyLayer.update: the brackets and the barrels go by where `enemies` drew their targets this
   * frame.
   */
  update(state: Readonly<SimState>, alpha: number, enemies: EnemyLocator, dtMs = 0): void {
    const ds = state.drones;
    const count = state.droneCount;
    this.tracks.follow(state);
    this.turrets.follow(state, dtMs, enemies);
    this.dockedShare = dockedFraction(ds, count);
    const streaks = this.trails.particleChildren;
    const kites = this.kites.particleChildren;
    const spirits = this.spirits.particleChildren;
    const previousStreaks = streaks.length;
    const previousKites = kites.length;
    const previousSpirits = spirits.length;
    const previousTurrets = this.bases.particleChildren.length;
    const previousSentries = this.sentries.particleChildren.length;
    let sentryCount = 0;
    let streakCount = 0;
    let kiteCount = 0;
    let spiritCount = 0;
    let turretCount = 0;
    // A kite's scale is a static property of its container: a change of it uploads it again.
    let resized = false;
    for (let s = 0; s < count; s++) {
      const kind = ds.kind[s];
      if (kind === DRONE_KIND_TURRET) {
        this.drawTurret(state, s, turretCount++);
        continue;
      }
      // A sentry (E8) stands still: ds.x and ds.y never change.
      if (kind === DRONE_KIND_SENTRY) {
        const icicle = this.sentry(sentryCount++);
        icicle.x = ds.x[s] as number;
        icicle.y = ds.y[s] as number;
        continue;
      }
      const spirit = kind === DRONE_KIND_SPIRIT;
      if (kind !== DRONE_KIND_DRONE && !spirit) continue;
      const track = this.tracks.get(ds.id[s] as number) as DroneTrack;
      const px = ds.prevX[s] as number;
      const py = ds.prevY[s] as number;
      const hx = px + ((ds.x[s] as number) - px) * alpha;
      const hy = py + ((ds.y[s] as number) - py) * alpha;
      const base = spirit ? SPIRIT_SCALE : 1;
      const size = droneSize(ds, s) * base;
      // The kite grows with its row's size; its trail keeps its width (E4).
      streakCount = this.drawTrail(track.trail, hx, hy, streakCount, this.trailWidth * base);
      const kite = spirit ? this.spirit(spiritCount++) : this.kite(kiteCount++);
      kite.x = hx;
      kite.y = hy;
      kite.rotation = track.heading;
      if (kite.scaleX !== size) {
        kite.scaleX = kite.scaleY = size;
        resized = true;
      }
    }
    streaks.length = streakCount;
    if (streakCount !== previousStreaks) this.trails.update();
    kites.length = kiteCount;
    if (kiteCount !== previousKites || resized) this.kites.update();
    spirits.length = spiritCount;
    if (spiritCount !== previousSpirits) this.spirits.update();
    this.sentries.particleChildren.length = sentryCount;
    if (sentryCount !== previousSentries) this.sentries.update();
    this.bases.particleChildren.length = turretCount;
    this.barrels.particleChildren.length = turretCount;
    if (turretCount !== previousTurrets) {
      this.bases.update();
      this.barrels.update();
    }
    this.drawBrackets(ds, count, enemies);
  }

  /**
   * Turret slot s as the nth turret drawn: its base in its seat, facing out, and its barrel; one
   * with no turret track faces out too and never recoils.
   */
  private drawTurret(state: Readonly<SimState>, s: number, n: number): void {
    const ds = state.drones;
    const track = this.turrets.get(ds.id[s] as number);
    const x = ds.x[s] as number;
    const y = ds.y[s] as number;
    const base = this.turretSprite(this.bases, this.baseSprites, this.baseTexture, n, 0.5, 0.5);
    base.x = x;
    base.y = y;
    const out = dockedHeading(x, y, state.player.x, state.player.y);
    base.rotation = out;
    const angle = track === undefined ? out : track.angle;
    const back = track === undefined ? 0 : recoilOffset(track.sinceFireMs);
    const barrel = this.turretSprite(
      this.barrels,
      this.barrelSprites,
      this.barrelTexture,
      n,
      this.barrelAnchorX,
      this.barrelAnchorY,
    );
    barrel.x = x - back * Math.cos(angle);
    barrel.y = y - back * Math.sin(angle);
    barrel.rotation = angle;
  }

  /** Streaks `width` wide from the drawn position back through the trail, fading with age. */
  private drawTrail(trail: TrailRing, hx: number, hy: number, n: number, width: number): number {
    let fromX = hx;
    let fromY = hy;
    for (let age = 0; age < trail.size; age++) {
      const toX = trail.x(age);
      const toY = trail.y(age);
      const dx = fromX - toX;
      const dy = fromY - toY;
      const length = Math.sqrt(dx * dx + dy * dy);
      if (length >= MIN_STREAK_PX) {
        const streak = this.streakSprite(n++);
        streak.x = fromX;
        streak.y = fromY;
        streak.rotation = Math.atan2(dy, dx);
        const old = age / TRAIL_TICKS;
        streak.scaleX = (length * TRAIL_OVERLAP) / STREAK_LENGTH;
        streak.scaleY = (width * (1 - TRAIL_TAPER * old)) / STREAK_HEIGHT;
        streak.color = packColor(
          mixColor(this.skin.trail, 0xffffff, TRAIL_HEAT * (1 - old)),
          TRAIL_ALPHA * (1 - old),
        );
      }
      fromX = toX;
      fromY = toY;
    }
    return n;
  }

  /** A corner bracket around every enemy a drone dashes at, where the enemy is drawn. */
  private drawBrackets(ds: DroneViewState, count: number, enemies: EnemyLocator): void {
    const g = this.brackets;
    g.clear();
    if (this.chased.length < count) this.chased = new Int32Array(count);
    const n = chasedTargets(ds, count, this.chased);
    let drawn = 0;
    for (let k = 0; k < n; k++) {
      const spot = enemies.positionOf(this.chased[k] as number);
      if (spot === null) continue;
      const half = spot.radius + BRACKET_GAP;
      const arm = Math.max(BRACKET_MIN_ARM, half * BRACKET_ARM);
      for (let c = 0; c < CORNERS.length; c += 2) {
        const sx = CORNERS[c] as number;
        const sy = CORNERS[c + 1] as number;
        const x = spot.x + sx * half;
        const y = spot.y + sy * half;
        g.moveTo(x - sx * arm, y)
          .lineTo(x, y)
          .lineTo(x, y - sy * arm);
      }
      drawn++;
    }
    if (drawn > 0) {
      g.stroke({
        width: BRACKET_WIDTH,
        color: this.skin.trail,
        alpha: 0.9,
        cap: 'round',
        join: 'round',
      });
    }
  }

  private streakSprite(n: number): Particle {
    let sprite = this.streakSprites[n];
    if (sprite === undefined) {
      sprite = new Particle({ texture: this.streak, anchorX: 1, anchorY: 0.5 });
      this.streakSprites.push(sprite);
    }
    this.trails.particleChildren[n] = sprite;
    return sprite;
  }

  /** The nth sprite of a turret layer, its `sprites` pool, made from `texture` when new. */
  private turretSprite(
    layer: ParticleContainer,
    sprites: Particle[],
    texture: Texture,
    n: number,
    anchorX: number,
    anchorY: number,
  ): Particle {
    let sprite = sprites[n];
    if (sprite === undefined) {
      sprite = new Particle({ texture, anchorX, anchorY });
      sprites.push(sprite);
    }
    layer.particleChildren[n] = sprite;
    return sprite;
  }

  private kite(n: number): Particle {
    let sprite = this.kiteSprites[n];
    if (sprite === undefined) {
      sprite = new Particle({
        texture: this.kiteTexture,
        anchorX: this.kiteAnchorX,
        anchorY: this.kiteAnchorY,
      });
      this.kiteSprites.push(sprite);
    }
    this.kites.particleChildren[n] = sprite;
    return sprite;
  }

  /** The nth sentry's icicle (E8). */
  private sentry(n: number): Particle {
    let sprite = this.sentrySprites[n];
    if (sprite === undefined) {
      sprite = new Particle({ texture: this.sentryTexture, anchorX: 0.5, anchorY: 0.5 });
      this.sentrySprites.push(sprite);
    }
    this.sentries.particleChildren[n] = sprite;
    return sprite;
  }

  /** The nth spirit kite: the drone's kite at SPIRIT_SCALE. */
  private spirit(n: number): Particle {
    let sprite = this.spiritSprites[n];
    if (sprite === undefined) {
      sprite = new Particle({
        texture: this.kiteTexture,
        anchorX: this.kiteAnchorX,
        anchorY: this.kiteAnchorY,
        scaleX: SPIRIT_SCALE,
        scaleY: SPIRIT_SCALE,
      });
      this.spiritSprites.push(sprite);
    }
    this.spirits.particleChildren[n] = sprite;
    return sprite;
  }
}
