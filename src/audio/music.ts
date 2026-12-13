/**
 * Background music: seamless loops from the Abstraction Music Loop Bundle (CC0, Hoshi's choice
 * of 2026-12-13; the files and their credits are in assets/music/), played through a bus of their
 * own beside the cues' master, so music has its own switch.
 * - A piece is a playlist of loops. Each loop repeats until the piece's turn has passed, fades out
 *   over the end of its last repeat, and the next loop starts on that line.
 * - A change of piece crossfades at once; into a piece marked onBar (奇點's stages, one song) it
 *   cuts on the playing loop's next bar line instead, through the piece's intro.
 * - Files load when a piece is first wanted or preloaded; only the loops that a playing, wanted or
 *   preloaded piece can reach next stay decoded. Turned off, the player plays and keeps nothing.
 * The page calls update() every frame; nothing sounds before attach() (the engine's unlock).
 */

import type {
  AudioBufferLike,
  AudioContextLike,
  AudioNodeLike,
  AudioParamLike,
  BufferSourceLike,
  GainNodeLike,
} from './context';

/** The menu's piece, one per character (its id), the bosses' and 奇點's three stages. */
export const MUSIC_PIECE_IDS = [
  'menu',
  'fire',
  'ice',
  'lightning',
  'summon',
  'boss',
  'final1',
  'final2',
  'final3',
] as const;
export type MusicPieceId = (typeof MUSIC_PIECE_IDS)[number];

export interface MusicLoop {
  readonly url: string;
  /** The loop's exact length: a decoder's padding past it is never played. */
  readonly seconds: number;
  /** Linear gain that brings the file to the pieces' common loudness. */
  readonly gain: number;
  /** Bars in the loop, so an onBar piece can enter on one of its bar lines. */
  readonly bars?: number;
}

export interface MusicPiece {
  readonly loops: readonly MusicLoop[];
  /** Seconds a loop plays, in whole repeats and at least one, before the next takes its turn. */
  readonly turnSeconds: number;
  /** Played once, straight into the first loop (a stage's transition). */
  readonly intro?: MusicLoop;
  /** Enters on the playing loop's next bar line with a cut, instead of crossfading at once. */
  readonly onBar?: boolean;
}

export type MusicPieces = Readonly<Record<MusicPieceId, MusicPiece>>;

/** The default music volume on its bus; the files are evened out to one loudness first. */
export const DEFAULT_MUSIC_VOLUME = 0.5;
/** A change of piece crossfades over this long. */
export const MUSIC_FADE_SECONDS = 1.5;
/** A loop whose turn ends fades out over its last this-many seconds. */
export const TURN_FADE_SECONDS = 2;
/** The fade of an on-bar cut, and of a turn's next loop: just enough not to click. */
const CUT_SECONDS = 0.02;
/** Sources start at least this far ahead of the context's clock. */
const START_LEAD_SECONDS = 0.05;
/** A turn is scheduled this long before its fade-out begins; update() runs every frame. */
const LOOKAHEAD_SECONDS = 0.5;
/** Volume, mute and switch changes ramp over this long. */
const LEVEL_RAMP_SECONDS = 0.05;
/** Sources stop this long after their fade ends. */
const STOP_PAD_SECONDS = 0.05;
const EPSILON = 1e-6;

interface Voice {
  readonly piece: MusicPieceId;
  /** The loop's place in its piece's list. */
  readonly index: number;
  readonly loop: MusicLoop;
  readonly gain: GainNodeLike;
  readonly sources: readonly BufferSourceLike[];
  /** Context time the loop's first repeat begins, after the intro if any. */
  readonly start: number;
  /** Context time the voice falls silent: Infinity until it fades out. */
  end: number;
}

export interface MusicPlayerOptions {
  readonly pieces: MusicPieces;
  /** The music volume, 0 to 1; DEFAULT_MUSIC_VOLUME when omitted. */
  readonly volume?: number;
  /** Whether music plays at all; the player's own switch, beside the engine's mute. */
  readonly enabled?: boolean;
  /** Fetches a file; the page's fetch by default. */
  readonly fetchFile?: (url: string) => Promise<ArrayBuffer>;
  /** Where a file that did not load is reported; console.warn by default. */
  readonly warn?: (message: string, error: unknown) => void;
}

const clamp = (value: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, value));

async function defaultFetch(url: string): Promise<ArrayBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  return response.arrayBuffer();
}

/** Moves `param` from its value at `from` to `to`, linearly, ending at `until`. */
function rampFrom(
  param: AudioParamLike,
  held: number,
  from: number,
  to: number,
  until: number,
): void {
  param.cancelScheduledValues(from);
  param.setValueAtTime(held, from);
  param.linearRampToValueAtTime(to, until);
}

export class MusicPlayer {
  private readonly pieces: MusicPieces;
  private readonly fetchFile: (url: string) => Promise<ArrayBuffer>;
  private readonly warn: (message: string, error: unknown) => void;
  private ctx: AudioContextLike | null = null;
  private bus: GainNodeLike | null = null;
  private readonly buffers = new Map<string, AudioBufferLike>();
  private readonly loading = new Set<string>();
  private readonly failed = new Set<string>();
  private wanted: MusicPieceId | null = null;
  private preloads: readonly MusicPieceId[] = [];
  /** Every voice not yet silent, oldest first. */
  private voices: Voice[] = [];
  /** The voice of the piece now playing, its latest loop: the last one scheduled. */
  private current: Voice | null = null;
  private volumeValue: number;
  private enabledValue: boolean;
  private mutedValue = false;

  constructor(options: MusicPlayerOptions) {
    this.pieces = options.pieces;
    this.volumeValue = clamp(options.volume ?? DEFAULT_MUSIC_VOLUME, 0, 1);
    this.enabledValue = options.enabled ?? true;
    this.fetchFile = options.fetchFile ?? defaultFetch;
    this.warn = options.warn ?? ((message, error) => console.warn(message, error));
  }

  get volume(): number {
    return this.volumeValue;
  }

  set volume(value: number) {
    this.volumeValue = clamp(value, 0, 1);
    this.applyLevel();
  }

  /** The engine's mute: the bus goes silent, the music plays on. */
  get muted(): boolean {
    return this.mutedValue;
  }

  set muted(on: boolean) {
    this.mutedValue = on;
    this.applyLevel();
  }

  /** The music switch: off, the playing piece fades out and every file is let go. */
  get enabled(): boolean {
    return this.enabledValue;
  }

  set enabled(on: boolean) {
    if (on === this.enabledValue) return;
    this.enabledValue = on;
    if (on) {
      this.loadWanted();
      this.update();
    } else {
      const now = this.ctx?.currentTime ?? 0;
      this.fadeAll(now, LEVEL_RAMP_SECONDS);
      this.current = null;
      this.buffers.clear();
    }
  }

  /** The piece now playing (or scheduled to), or null. */
  get playing(): MusicPieceId | null {
    return this.current?.piece ?? null;
  }

  /** How many files are decoded and kept: what a piece change lets go is gone. */
  get decodedFiles(): number {
    return this.buffers.size;
  }

  /** Connects the player to the engine's context; the engine calls it on unlock. */
  attach(ctx: AudioContextLike, destination: AudioNodeLike): void {
    if (this.ctx !== null) return;
    this.ctx = ctx;
    const bus = ctx.createGain();
    bus.gain.setValueAtTime(this.level, ctx.currentTime);
    bus.connect(destination);
    this.bus = bus;
    this.loadWanted();
  }

  /** Wants `piece` (null: silence); update() starts it once its files have loaded. */
  play(piece: MusicPieceId | null): void {
    if (piece === this.wanted) return;
    this.wanted = piece;
    this.loadWanted();
    this.update();
  }

  /** Keeps these pieces' first files loaded, so a change to them starts at once. */
  preload(pieces: readonly MusicPieceId[]): void {
    this.preloads = pieces;
    this.loadWanted();
    this.evict();
  }

  /** Starts the wanted piece once it can, and hands each loop over to the next on its line. */
  update(): void {
    const ctx = this.ctx;
    if (ctx === null || this.bus === null || ctx.state !== 'running' || !this.enabledValue) return;
    const now = ctx.currentTime;
    const sounding = this.voices.length;
    this.voices = this.voices.filter((voice) => voice.end > now);
    if (this.voices.length < sounding) this.evict();
    const current = this.current;
    if (this.wanted !== (current?.piece ?? null)) {
      this.change(ctx, now);
    } else if (current !== null) {
      this.turn(ctx, now, current);
    }
  }

  /** The bus's gain; the switch works on the voices instead, so turning it on needs no ramp. */
  private get level(): number {
    return this.mutedValue ? 0 : this.volumeValue;
  }

  private applyLevel(): void {
    const ctx = this.ctx;
    const bus = this.bus;
    if (ctx === null || bus === null) return;
    const now = ctx.currentTime;
    rampFrom(bus.gain, bus.gain.value, now, this.level, now + LEVEL_RAMP_SECONDS);
  }

  private change(ctx: AudioContextLike, now: number): void {
    const wanted = this.wanted;
    if (wanted === null) {
      this.fadeAll(now, MUSIC_FADE_SECONDS);
      this.current = null;
      this.evict();
      return;
    }
    const piece = this.pieces[wanted];
    const first = piece.loops[0];
    if (first === undefined) return;
    const buffer = this.buffers.get(first.url);
    const intro = piece.intro;
    const introBuffer = intro === undefined ? null : this.buffers.get(intro.url);
    if (buffer === undefined || introBuffer === undefined) return;
    const playing = this.current;
    let at = now + START_LEAD_SECONDS;
    let fade = MUSIC_FADE_SECONDS;
    if (piece.onBar === true && playing !== null && playing.loop.bars !== undefined) {
      at = nextBarLine(playing, now + START_LEAD_SECONDS);
      fade = CUT_SECONDS;
      this.fadeAll(at, CUT_SECONDS, playing.loop.gain);
    } else {
      this.fadeAll(now, MUSIC_FADE_SECONDS);
    }
    const voice = this.startVoice(ctx, wanted, 0, at, fade, buffer, intro, introBuffer);
    this.current = voice;
    this.voices.push(voice);
    this.evict();
    this.loadNext(voice);
  }

  /** Schedules the piece's next loop on the line after this loop's last repeat of its turn. */
  private turn(ctx: AudioContextLike, now: number, voice: Voice): void {
    const piece = this.pieces[voice.piece];
    if (piece.loops.length < 2) return;
    const length = voice.loop.seconds;
    const repeats = Math.max(1, Math.ceil(piece.turnSeconds / length - EPSILON));
    let line = voice.start + repeats * length;
    // A turn that came too late (its file was slow) waits for a line it can still make.
    while (line < now + START_LEAD_SECONDS) line += length;
    const index = (voice.index + 1) % piece.loops.length;
    const next = piece.loops[index];
    if (next === undefined) return;
    const buffer = this.buffers.get(next.url);
    if (buffer === undefined) {
      this.load(next.url);
      return;
    }
    if (now < line - TURN_FADE_SECONDS - LOOKAHEAD_SECONDS) return;
    this.fadeVoice(voice, Math.max(now, line - TURN_FADE_SECONDS), line, voice.loop.gain);
    const nextVoice = this.startVoice(
      ctx,
      voice.piece,
      index,
      line,
      CUT_SECONDS,
      buffer,
      undefined,
      null,
    );
    this.current = nextVoice;
    this.voices.push(nextVoice);
    this.evict();
    this.loadNext(nextVoice);
  }

  private startVoice(
    ctx: AudioContextLike,
    piece: MusicPieceId,
    index: number,
    at: number,
    fadeIn: number,
    buffer: AudioBufferLike,
    intro: MusicLoop | undefined,
    introBuffer: AudioBufferLike | null,
  ): Voice {
    const loop = this.pieces[piece].loops[index] as MusicLoop;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(loop.gain, at + fadeIn);
    gain.connect(this.bus as GainNodeLike);
    const sources: BufferSourceLike[] = [];
    let start = at;
    if (intro !== undefined && introBuffer !== null) {
      const source = ctx.createBufferSource();
      source.buffer = introBuffer;
      source.connect(gain);
      source.start(at);
      source.stop(at + intro.seconds);
      sources.push(source);
      start = at + intro.seconds;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = 0;
    source.loopEnd = Math.min(loop.seconds, buffer.duration);
    source.connect(gain);
    source.start(start);
    sources.push(source);
    let ended = 0;
    for (const node of sources) {
      node.onended = () => {
        node.disconnect();
        if (++ended === sources.length) gain.disconnect();
      };
    }
    return { piece, index, loop, gain, sources, start, end: Infinity };
  }

  /** Fades every voice out from `from` over `seconds`. */
  private fadeAll(from: number, seconds: number, held?: number): void {
    for (const voice of this.voices) {
      if (voice.end > from)
        this.fadeVoice(voice, from, from + seconds, held ?? voice.gain.gain.value);
    }
  }

  private fadeVoice(voice: Voice, from: number, until: number, held: number): void {
    rampFrom(voice.gain.gain, held, from, 0, until);
    voice.end = Math.min(voice.end, until);
    for (const source of voice.sources) source.stop(voice.end + STOP_PAD_SECONDS);
  }

  private loadWanted(): void {
    if (this.wanted !== null) this.loadFirst(this.wanted);
    for (const piece of this.preloads) this.loadFirst(piece);
  }

  private loadFirst(id: MusicPieceId): void {
    const piece = this.pieces[id];
    if (piece.intro !== undefined) this.load(piece.intro.url);
    const first = piece.loops[0];
    if (first !== undefined) this.load(first.url);
  }

  private loadNext(voice: Voice): void {
    const loops = this.pieces[voice.piece].loops;
    if (loops.length < 2) return;
    const next = loops[(voice.index + 1) % loops.length];
    if (next !== undefined) this.load(next.url);
  }

  private load(url: string): void {
    const ctx = this.ctx;
    if (ctx === null || !this.enabledValue) return;
    if (this.buffers.has(url) || this.loading.has(url) || this.failed.has(url)) return;
    this.loading.add(url);
    this.fetchFile(url)
      .then((data) => ctx.decodeAudioData(data))
      .then((buffer) => {
        if (this.enabledValue) this.buffers.set(url, buffer);
      })
      .catch((error: unknown) => {
        this.failed.add(url);
        this.warn(`Music ${url} did not load`, error);
      })
      .finally(() => this.loading.delete(url));
  }

  /** Lets go of every decoded file that no playing, wanted or preloaded piece can reach next. */
  private evict(): void {
    const keep = new Set<string>();
    const keepFirst = (id: MusicPieceId): void => {
      const piece = this.pieces[id];
      if (piece.intro !== undefined) keep.add(piece.intro.url);
      const first = piece.loops[0];
      if (first !== undefined) keep.add(first.url);
    };
    for (const voice of this.voices) {
      keep.add(voice.loop.url);
      const intro = voice.index === 0 ? this.pieces[voice.piece].intro : undefined;
      if (intro !== undefined) keep.add(intro.url);
    }
    const current = this.current;
    if (current !== null) {
      const loops = this.pieces[current.piece].loops;
      const next = loops[(current.index + 1) % loops.length];
      if (next !== undefined) keep.add(next.url);
    }
    if (this.wanted !== null) keepFirst(this.wanted);
    for (const id of this.preloads) keepFirst(id);
    for (const url of [...this.buffers.keys()]) if (!keep.has(url)) this.buffers.delete(url);
  }
}

/** The first bar line of `voice`'s loop at or after `earliest` (the grid runs back through its intro). */
function nextBarLine(voice: Voice, earliest: number): number {
  const bar = voice.loop.seconds / (voice.loop.bars ?? 1);
  const k = Math.ceil((earliest - voice.start) / bar - EPSILON);
  return voice.start + k * bar;
}
