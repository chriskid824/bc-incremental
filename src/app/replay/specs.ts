/**
 * The replay's specs (docs/v3 C10 design §1.7): the wall's fusion clips, B1's select-card
 * preview, the PR GIF and renderStress, and the `?replay=` grammar: parseReplayParam for the spec,
 * parseReplayRoute for the route's own parameters. Pure, so the tests reach it.
 */

import { CHARACTER_IDS, OUTER_IDS } from '../../data/sources';
import type { CharacterId, OuterId } from '../../data/sources';
import type { FusionKey } from '../../data/web';
import { TICK_RATE } from '../../sim';
import { STRESS_START_WAVE } from '../../sim/testing';
import type { ReplaySpec } from './types';

/**
 * The PR GIF's start wave (初始值): impl:546's 「約第 30 波的 15 秒 GIF」 (F14), two waves under 30.
 * On B1's seed-1 probe 熔核's whole default order holds from wave 28 to 31, while a cold start at
 * 30, the boss wave, dies within 7 s, which left the 15 s clip on a frozen overrun screen.
 */
export const GIF_WAVE = 28;
/** The PR GIF's length in seconds (F14; impl:546) (初始值). */
export const GIF_SECONDS = 15;
/** The PR GIF's frames a second (F14) (初始值). */
export const GIF_FPS = 30;
/** The PR GIF's width in px (F14) (初始值). */
export const GIF_WIDTH = 640;
/** A wall clip's length: impl:571's 「3 秒片段」 (初始值). */
export const CLIP_TICKS = 180;
/** The select card's loop in seconds: impl:530's 「10 秒固定 seed 預覽」 (初始值). */
export const PREVIEW_SECONDS = 10;
/**
 * A wall clip's start wave and warm-up (初始值): the first core comes at about 0:20 (gd:831), near
 * wave 22 (GDD:212); four waves lower, its unlock investment holds the screen.
 */
export const CLIP_WAVE = 18;
export const CLIP_WARMUP_TICKS = 300;
/**
 * The select card's start wave (初始值), the GIF's: impl:546's 「約第 30 波」, two waves under 30.
 * On B1's seed-1 probe 熔核's whole default order holds from wave 28 to 31, while a cold start at
 * 30, the boss wave, dies within 7 s.
 */
export const PREVIEW_WAVE = 28;
/** Every replay's seed unless `&seed=` names one (初始值): impl:530's 「固定 seed」, the stress readings' 1. */
export const REPLAY_SEED = 1;
/**
 * renderStress's warm-up and clip (初始值): the stress scenarios' 30 s run (impl:518) from the
 * tick their alive band starts at (bench.ts' ALIVE_FROM_TICK), so the clip is the ticks the band
 * is read over, 301–1800.
 */
export const RENDER_STRESS_WARMUP_TICKS = 300;
export const RENDER_STRESS_TICKS = 1500;

/** The wall's 3 s clip of fusion `key`: its unlock investment and core, from CLIP_WAVE. */
export function fusionClipSpec(key: FusionKey, o: Partial<ReplaySpec> = {}): ReplaySpec {
  return {
    build: { kind: 'fusion', key },
    content: 'registered',
    seed: REPLAY_SEED,
    startWave: CLIP_WAVE,
    warmupTicks: CLIP_WARMUP_TICKS,
    durationTicks: CLIP_TICKS,
    loop: true,
    ...o,
  };
}

/** B1's select card: c's whole defaultOrder, a 10 s loop from PREVIEW_WAVE. */
export function previewSpec(c: CharacterId, o: Partial<ReplaySpec> = {}): ReplaySpec {
  return {
    build: { kind: 'default', character: c },
    content: 'registered',
    seed: REPLAY_SEED,
    startWave: PREVIEW_WAVE,
    warmupTicks: CLIP_WARMUP_TICKS,
    durationTicks: PREVIEW_SECONDS * TICK_RATE,
    loop: true,
    ...o,
  };
}

/** The PR GIF: the preview's build, c's whole defaultOrder, GIF_SECONDS from GIF_WAVE, once. */
export function gifSpec(c: CharacterId, o: Partial<ReplaySpec> = {}): ReplaySpec {
  return {
    build: { kind: 'default', character: c },
    content: 'registered',
    seed: REPLAY_SEED,
    startWave: GIF_WAVE,
    warmupTicks: CLIP_WARMUP_TICKS,
    durationTicks: GIF_SECONDS * TICK_RATE,
    loop: false,
    ...o,
  };
}

/** The frame-time readout's scene (presets.ts): its seed-1 window of the stress run, looped. */
export function renderStressSpec(o: Partial<ReplaySpec> = {}): ReplaySpec {
  return {
    build: { kind: 'preset', id: 'renderStress' },
    content: 'registered',
    seed: REPLAY_SEED,
    startWave: STRESS_START_WAVE,
    warmupTicks: RENDER_STRESS_WARMUP_TICKS,
    durationTicks: RENDER_STRESS_TICKS,
    loop: true,
    ...o,
  };
}

/** The showcase's start wave (初始值): the select card's, where every whole default order holds. */
export const SHOWCASE_WAVE = 28;
/** The showcase's loop in seconds (初始值): one push-in and back, long enough for a trailer cut. */
export const SHOWCASE_SECONDS = 30;

/**
 * 展示模式 (docs/ARCHITECTURE.md §10, B5): no UI, a fixed seed, c's whole defaultOrder from
 * SHOWCASE_WAVE, and the showcase camera's push-in, looping, for screenshots and trailer footage.
 */
export function showcaseSpec(c: CharacterId, o: Partial<ReplaySpec> = {}): ReplaySpec {
  return {
    build: { kind: 'default', character: c },
    content: 'registered',
    seed: REPLAY_SEED,
    startWave: SHOWCASE_WAVE,
    warmupTicks: CLIP_WARMUP_TICKS,
    durationTicks: SHOWCASE_SECONDS * TICK_RATE,
    loop: true,
    camera: 'showcase',
    ...o,
  };
}

/** A dev start's longest run (初始值): an hour, about where a session's later waves sit. */
export const RUN_MAX_SECONDS = 3600;

/**
 * The dev build's start options (impl:589 B5 「開發版開局選項」): a run of c from wave 1 (or
 * `&wave=`) with c's defaultOrder (or its first `&count=` purchases, or `&buy=` ids in order),
 * played once until it ends.
 */
export function runSpec(c: CharacterId, o: Partial<ReplaySpec> = {}): ReplaySpec {
  return {
    build: { kind: 'default', character: c },
    content: 'registered',
    seed: REPLAY_SEED,
    startWave: 1,
    warmupTicks: 0,
    durationTicks: RUN_MAX_SECONDS * TICK_RATE,
    loop: false,
    ...o,
  };
}

/** A whole number in decimal digits. */
const WHOLE = /^\d+$/;
/** The largest seed: createRng reads a seed as an unsigned 32-bit integer (src/core/rng.ts). */
const SEED_MAX = 0xffffffff;
/** `&seconds=`'s longest clip: a capture of up to a minute (the lead's ruling H8). */
const SECONDS_MAX = 60;
/** `&fps=`'s rates: the divisors of TICK_RATE, so that every frame steps whole ticks. */
const FPS_RATES = Array.from({ length: TICK_RATE }, (_, i) => i + 1).filter(
  (fps) => TICK_RATE % fps === 0,
);

type Parsed<T> = T | { readonly error: string };

/** `name`'s value as a whole number in [min, max]; undefined when absent. */
function wholeParam(
  params: URLSearchParams,
  name: string,
  min: number,
  max: number,
): Parsed<number | undefined> {
  const text = params.get(name);
  if (text === null) return undefined;
  const value = WHOLE.test(text) ? Number(text) : NaN;
  if (!(value >= min && value <= max)) {
    return { error: `&${name}=${text}: a whole number from ${min} to ${max}` };
  }
  return value;
}

const isError = (value: unknown): value is { readonly error: string } =>
  typeof value === 'object' && value !== null && 'error' in value;
const isCharacter = (text: string): text is CharacterId =>
  (CHARACTER_IDS as readonly string[]).includes(text);
const isOuter = (text: string): text is OuterId => (OUTER_IDS as readonly string[]).includes(text);

/** The replay forms, as `?replay=` names them. */
const GRAMMAR = 'renderStress, preview:<c>, gif:<c>, showcase:<c>, run:<c> or clip:<c>.<o>';

/** `&count=` and `&buy=`: a run's build in place of the whole defaultOrder. */
interface BuildParams {
  readonly count?: number;
  readonly buy?: readonly string[];
}

/** The spec form of `value` with these overrides; an error for any other value. */
function specOf(
  value: string,
  o: Partial<ReplaySpec>,
  build: BuildParams = {},
): Parsed<ReplaySpec> {
  if (value === 'renderStress') return renderStressSpec(o);
  const colon = value.indexOf(':');
  const form = colon < 0 ? value : value.slice(0, colon);
  const rest = colon < 0 ? null : value.slice(colon + 1);
  const forms = { preview: previewSpec, gif: gifSpec, showcase: showcaseSpec, run: runSpec };
  if (rest !== null && form in forms) {
    if (!isCharacter(rest)) return { error: `?replay=${value}: no character '${rest}'` };
    const spec = forms[form as keyof typeof forms](rest, o);
    if (build.buy !== undefined) {
      return { ...spec, build: { kind: 'web', character: rest, purchases: build.buy } };
    }
    if (build.count !== undefined) {
      return { ...spec, build: { kind: 'default', character: rest, count: build.count } };
    }
    return spec;
  }
  if (rest !== null && form === 'clip') {
    const dot = rest.indexOf('.');
    const c = dot < 0 ? rest : rest.slice(0, dot);
    const outer = dot < 0 ? null : rest.slice(dot + 1);
    if (outer === null || !isCharacter(c) || !isOuter(outer)) {
      return { error: `?replay=${value}: a fusion is clip:<character>.<outer>` };
    }
    return fusionClipSpec(`${c}.${outer}`, o);
  }
  return { error: `?replay=${value}: unknown; the forms are ${GRAMMAR}` };
}

/**
 * The spec `?replay=` names in `search` (a page's location.search), with `&seed=`, `&wave=`,
 * `&seconds=` (the clip's length: n × TICK_RATE ticks; without it, the form's own; up to
 * RUN_MAX_SECONDS for run:), `&count=` / `&buy=` (a character form's build) and `&fixture`. An error for a missing or empty `?replay=` (the game's page, readDevFlags), an
 * unknown form or a parameter out of range.
 */
export function parseReplayParam(search: string): ReplaySpec | { readonly error: string } {
  const params = new URLSearchParams(search);
  const value = params.get('replay');
  if (value === null || value === '') return { error: `no ?replay=; the forms are ${GRAMMAR}` };
  const seed = wholeParam(params, 'seed', 0, SEED_MAX);
  if (isError(seed)) return seed;
  const wave = wholeParam(params, 'wave', 1, Number.MAX_SAFE_INTEGER);
  if (isError(wave)) return wave;
  const run = value.startsWith('run:');
  const seconds = wholeParam(params, 'seconds', 1, run ? RUN_MAX_SECONDS : SECONDS_MAX);
  if (isError(seconds)) return seconds;
  const count = wholeParam(params, 'count', 0, Number.MAX_SAFE_INTEGER);
  if (isError(count)) return count;
  const buyText = params.get('buy');
  const buy = buyText === null ? undefined : buyText.split(',').filter((id) => id !== '');
  if (buy !== undefined && buy.length === 0) return { error: '&buy=: node ids, comma-separated' };
  return specOf(
    value,
    {
      ...(seed === undefined ? {} : { seed }),
      ...(wave === undefined ? {} : { startWave: wave }),
      ...(seconds === undefined ? {} : { durationTicks: seconds * TICK_RATE }),
      ...(params.has('fixture') ? { content: 'fixture' as const } : {}),
    },
    {
      ...(count === undefined ? {} : { count }),
      ...(buy === undefined ? {} : { buy }),
    },
  );
}

/** The route's page (route.ts): the spec and how to show it. */
export interface ReplayRoute {
  readonly spec: ReplaySpec;
  /** `&width=`: the canvas's CSS width, at 16:9; a GIF's GIF_WIDTH; else null, the window. */
  readonly width: number | null;
  /** `&step=1`: step mode, which exposes `window.__replay`. */
  readonly step: boolean;
  /** `&readout=0|1`: the frame-time readout; 1 for renderStress, else 0, by default. */
  readonly readout: boolean;
  /**
   * Ticks a step-mode frame runs: TICK_RATE ÷ `&fps=`; without it TICK_RATE ÷ GIF_FPS for a GIF
   * (a 30 fps capture), else 1.
   */
  readonly frameTicks: number;
}

/** A 0|1 flag; undefined when absent. */
function flagParam(params: URLSearchParams, name: string): Parsed<boolean | undefined> {
  const text = params.get(name);
  if (text === null) return undefined;
  if (text !== '0' && text !== '1') return { error: `&${name}=${text}: 0 or 1` };
  return text === '1';
}

/** `&fps=`: one of FPS_RATES; undefined when absent. */
function fpsParam(params: URLSearchParams): Parsed<number | undefined> {
  const text = params.get('fps');
  if (text === null) return undefined;
  const value = WHOLE.test(text) ? Number(text) : NaN;
  if (!FPS_RATES.includes(value)) {
    const rates = `${FPS_RATES.slice(0, -1).join(', ')} or ${FPS_RATES.at(-1)}`;
    return { error: `&fps=${text}: a divisor of ${TICK_RATE}: ${rates}` };
  }
  return value;
}

/** parseReplayParam's spec with the route's `&width=`, `&step=`, `&readout=` and `&fps=`. */
export function parseReplayRoute(search: string): ReplayRoute | { readonly error: string } {
  const spec = parseReplayParam(search);
  if (isError(spec)) return spec;
  const params = new URLSearchParams(search);
  const width = wholeParam(params, 'width', 1, Number.MAX_SAFE_INTEGER);
  if (isError(width)) return width;
  const step = flagParam(params, 'step');
  if (isError(step)) return step;
  const readout = flagParam(params, 'readout');
  if (isError(readout)) return readout;
  const fps = fpsParam(params);
  if (isError(fps)) return fps;
  const gif = (params.get('replay') ?? '').startsWith('gif:');
  return {
    spec,
    width: width ?? (gif ? GIF_WIDTH : null),
    step: step ?? false,
    readout: readout ?? spec.build.kind === 'preset',
    frameTicks: fps !== undefined ? TICK_RATE / fps : gif ? TICK_RATE / GIF_FPS : 1,
  };
}
