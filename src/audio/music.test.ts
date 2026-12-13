import { describe, expect, it, vi } from 'vitest';
import { MUSIC_FADE_SECONDS, MusicPlayer, TURN_FADE_SECONDS } from './music';
import type { MusicLoop, MusicPiece, MusicPieceId, MusicPieces } from './music';
import { FakeAudioContext } from './testing';
import type { FakeBufferSource, FakeGain } from './testing';

const GAIN = 0.8;
const loop = (name: string, seconds: number, bars?: number): MusicLoop =>
  bars === undefined
    ? { url: `${name}.ogg`, seconds, gain: GAIN }
    : { url: `${name}.ogg`, seconds, gain: GAIN, bars };

const A1 = loop('a1', 4);
const A2 = loop('a2', 6);
const B1 = loop('b1', 8);
const S1 = loop('s1', 8, 8);
const T2 = loop('t2', 3);
const S2 = loop('s2', 8, 8);
const single = (l: MusicLoop): MusicPiece => ({ turnSeconds: 0, loops: [l] });

const PIECES: MusicPieces = {
  menu: { turnSeconds: 10, loops: [A1, A2] },
  fire: single(B1),
  ice: single(B1),
  lightning: single(B1),
  summon: single(B1),
  boss: single(loop('boss', 5)),
  final1: single(S1),
  final2: { turnSeconds: 0, onBar: true, intro: T2, loops: [S2] },
  final3: { turnSeconds: 0, onBar: true, intro: T2, loops: [S2] },
};

const LENGTHS = new Map<string, number>();
for (const piece of Object.values(PIECES)) {
  for (const l of [...piece.loops, ...(piece.intro === undefined ? [] : [piece.intro])]) {
    LENGTHS.set(l.url, l.seconds);
  }
}

/** A decoder pads each file by this much past its loop. */
const PADDING = 0.25;
const LEAD = 0.05;

interface Rig {
  readonly ctx: FakeAudioContext;
  readonly player: MusicPlayer;
  readonly fetched: string[];
  readonly warn: ReturnType<typeof vi.fn>;
}

function rig(
  options: { fetchFile?: (url: string) => Promise<ArrayBuffer>; enabled?: boolean } = {},
): Rig {
  const ctx = new FakeAudioContext();
  ctx.state = 'running';
  ctx.decodedSeconds = (bytes) => bytes / 100;
  const fetched: string[] = [];
  const warn = vi.fn();
  const fetchFile =
    options.fetchFile ??
    ((url: string) => {
      const seconds = LENGTHS.get(url) ?? 1;
      return Promise.resolve(new ArrayBuffer(Math.round((seconds + PADDING) * 100)));
    });
  const player = new MusicPlayer({
    pieces: PIECES,
    fetchFile: (url) => {
      fetched.push(url);
      return fetchFile(url);
    },
    warn,
    ...(options.enabled === undefined ? {} : { enabled: options.enabled }),
  });
  return { ctx, player, fetched, warn };
}

/** Lets the fetch and decode promises settle. */
async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) await Promise.resolve();
}

async function attachedPlaying(
  piece: MusicPieceId,
  options: Parameters<typeof rig>[0] = {},
): Promise<Rig> {
  const r = rig(options);
  r.player.attach(r.ctx, r.ctx.destination);
  r.player.play(piece);
  await settle();
  r.player.update();
  return r;
}

const sources = (ctx: FakeAudioContext): FakeBufferSource[] => ctx.started as FakeBufferSource[];
/** The voices' gain nodes: every gain but the bus, the first one made. */
const voiceGains = (ctx: FakeAudioContext): FakeGain[] => ctx.gains.slice(1);

describe('MusicPlayer', () => {
  it('loads and plays nothing before it is attached, then starts the wanted piece', async () => {
    const { ctx, player, fetched } = rig();
    player.play('menu');
    player.update();
    expect(fetched).toEqual([]);
    player.attach(ctx, ctx.destination);
    expect(fetched).toEqual(['a1.ogg']);
    player.update();
    expect(sources(ctx)).toHaveLength(0);
    await settle();
    player.update();
    const [first] = sources(ctx);
    expect(first?.startedAt).toBeCloseTo(LEAD);
    expect(first?.loop).toBe(true);
    // The decoder's padding is never played.
    expect(first?.loopEnd).toBe(4);
    expect(first?.buffer?.duration).toBeCloseTo(4 + PADDING);
    expect(voiceGains(ctx)[0]?.gain.calls).toEqual([
      `set 0 @${LEAD}`,
      `lin ${GAIN} @${LEAD + MUSIC_FADE_SECONDS}`,
    ]);
    expect(player.playing).toBe('menu');
    // The next loop of the piece is fetched as soon as the first plays.
    expect(fetched).toEqual(['a1.ogg', 'a2.ogg']);
  });

  it('hands each loop to the next on the line after its turn, fading the old one out', async () => {
    const { ctx, player } = await attachedPlaying('menu');
    await settle();
    // a1 is 4 s and the turn 10 s: three repeats, so the line is at 12 s past its start.
    const line = LEAD + 12;
    ctx.currentTime = line - TURN_FADE_SECONDS - 0.6;
    player.update();
    expect(sources(ctx)).toHaveLength(1);
    ctx.currentTime = line - TURN_FADE_SECONDS - 0.4;
    player.update();
    const [first, second] = sources(ctx);
    expect(second?.startedAt).toBeCloseTo(line);
    expect(second?.loopEnd).toBe(6);
    expect(first?.stoppedAt).toBeCloseTo(line + 0.05);
    expect(voiceGains(ctx)[0]?.gain.calls.slice(-3)).toEqual([
      `cancel @${line - TURN_FADE_SECONDS}`,
      `set ${GAIN} @${line - TURN_FADE_SECONDS}`,
      `lin 0 @${line}`,
    ]);
    // a2 is 6 s: two repeats, then a1 again.
    await settle();
    ctx.currentTime = line + 12 - TURN_FADE_SECONDS - 0.4;
    player.update();
    expect(sources(ctx)).toHaveLength(3);
    expect(sources(ctx)[2]?.startedAt).toBeCloseTo(line + 12);
    expect(sources(ctx)[2]?.loopEnd).toBe(4);
  });

  it('crossfades a change of piece at once', async () => {
    const { ctx, player } = await attachedPlaying('menu');
    ctx.currentTime = 3;
    player.play('fire');
    await settle();
    player.update();
    const [old, next] = sources(ctx);
    expect(next?.startedAt).toBeCloseTo(3 + LEAD);
    expect(next?.loopEnd).toBe(8);
    expect(old?.stoppedAt).toBeCloseTo(3 + MUSIC_FADE_SECONDS + 0.05);
    expect(voiceGains(ctx)[0]?.gain.calls.slice(-1)).toEqual([`lin 0 @${3 + MUSIC_FADE_SECONDS}`]);
    expect(voiceGains(ctx)[1]?.gain.calls).toEqual([
      `set 0 @${3 + LEAD}`,
      `lin ${GAIN} @${3 + LEAD + MUSIC_FADE_SECONDS}`,
    ]);
    expect(player.playing).toBe('fire');
  });

  it("enters an onBar piece on the playing loop's next bar line, through its intro", async () => {
    const { ctx, player } = await attachedPlaying('final1');
    ctx.currentTime = 2.3;
    player.play('final2');
    await settle();
    player.update();
    const [stage1, intro, stage2] = sources(ctx);
    // s1's bars are 1 s long from its start at LEAD: the first line after 2.35 is 3.05.
    expect(intro?.startedAt).toBeCloseTo(3.05);
    expect(intro?.stoppedAt).toBeCloseTo(3.05 + 3);
    expect(intro?.loop).toBe(false);
    expect(stage2?.startedAt).toBeCloseTo(3.05 + 3);
    expect(stage2?.loop).toBe(true);
    expect(stage1?.stoppedAt).toBeCloseTo(3.05 + 0.02 + 0.05);
    // From stage 2's intro, stage 3's bar grid runs back through the intro.
    ctx.currentTime = 4.6;
    player.play('final3');
    await settle();
    player.update();
    expect(sources(ctx)[3]?.startedAt).toBeCloseTo(5.05);
  });

  it('crossfades into an onBar piece when the playing loop has no bars', async () => {
    const { ctx, player } = await attachedPlaying('fire');
    ctx.currentTime = 2.3;
    player.play('final2');
    await settle();
    player.update();
    expect(sources(ctx)[1]?.startedAt).toBeCloseTo(2.3 + LEAD);
  });

  it("waits for a late file's next line it can still make", async () => {
    let release: () => void = () => undefined;
    const late = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { ctx, player } = await attachedPlaying('menu', {
      fetchFile: async (u: string) => {
        if (u === 'a2.ogg') await late;
        return new ArrayBuffer(Math.round(((LENGTHS.get(u) ?? 1) + PADDING) * 100));
      },
    });
    ctx.currentTime = 12.2;
    player.update();
    expect(sources(ctx)).toHaveLength(1);
    release();
    await settle();
    ctx.currentTime = 12.3;
    player.update();
    expect(sources(ctx)).toHaveLength(1);
    ctx.currentTime = 16.05 - TURN_FADE_SECONDS - 0.4;
    player.update();
    expect(sources(ctx)[1]?.startedAt).toBeCloseTo(16.05);
  });

  it('lets go of the files that no playing, wanted or preloaded piece can reach', async () => {
    const { ctx, player } = await attachedPlaying('menu');
    await settle();
    // a1 plays and a2 waits for its turn.
    expect(player.decodedFiles).toBe(2);
    ctx.currentTime = 3;
    player.play('fire');
    await settle();
    player.update();
    // a1 fades out and b1 plays; a2 is let go.
    expect(player.decodedFiles).toBe(2);
    player.preload(['boss']);
    await settle();
    expect(player.decodedFiles).toBe(3);
    ctx.currentTime = 10;
    player.update();
    // a1 has fallen silent: b1 and the boss's loop are kept.
    expect(player.decodedFiles).toBe(2);
  });

  it('keeps a preloaded piece ready, so a change to it starts on the next update', async () => {
    const { ctx, player } = await attachedPlaying('fire');
    player.preload(['boss']);
    await settle();
    ctx.currentTime = 5;
    player.play('boss');
    expect(sources(ctx)).toHaveLength(2);
    expect(sources(ctx)[1]?.startedAt).toBeCloseTo(5 + LEAD);
  });

  it('fades the piece out on play(null)', async () => {
    const { ctx, player } = await attachedPlaying('menu');
    ctx.currentTime = 2;
    player.play(null);
    expect(sources(ctx)[0]?.stoppedAt).toBeCloseTo(2 + MUSIC_FADE_SECONDS + 0.05);
    expect(player.playing).toBeNull();
  });

  it('turned off, fades out and keeps nothing; turned on, starts the wanted piece again', async () => {
    const { ctx, player, fetched } = await attachedPlaying('menu');
    ctx.currentTime = 2;
    player.enabled = false;
    expect(sources(ctx)[0]?.stoppedAt).toBeCloseTo(2 + 0.05 + 0.05);
    expect(player.decodedFiles).toBe(0);
    player.play('fire');
    await settle();
    player.update();
    expect(sources(ctx)).toHaveLength(1);
    expect(fetched).not.toContain('b1.ogg');
    player.enabled = true;
    await settle();
    player.update();
    expect(sources(ctx)).toHaveLength(2);
    expect(player.playing).toBe('fire');
  });

  it('starts off when told to, and loads nothing until turned on', async () => {
    const { ctx, player, fetched } = rig({ enabled: false });
    player.attach(ctx, ctx.destination);
    player.play('menu');
    await settle();
    player.update();
    expect(fetched).toEqual([]);
    expect(sources(ctx)).toHaveLength(0);
  });

  it('mutes and sets the volume on its bus, the music playing on', async () => {
    const { ctx, player } = await attachedPlaying('menu');
    const bus = ctx.gains[0];
    expect(bus?.gain.calls[0]).toBe('set 0.5 @0');
    ctx.currentTime = 1;
    player.muted = true;
    expect(bus?.gain.calls.slice(-1)).toEqual(['lin 0 @1.05']);
    player.muted = false;
    player.volume = 2;
    expect(player.volume).toBe(1);
    expect(bus?.gain.calls.slice(-1)).toEqual(['lin 1 @1.05']);
    expect(sources(ctx)[0]?.stoppedAt).toBeNull();
  });

  it('reports a file that does not load once, and stays silent', async () => {
    const { ctx, player, warn, fetched } = await attachedPlaying('menu', {
      fetchFile: () => Promise.reject(new Error('404')),
    });
    await settle();
    player.update();
    player.play('fire');
    player.play('menu');
    await settle();
    player.update();
    expect(sources(ctx)).toHaveLength(0);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(fetched.filter((u) => u === 'a1.ogg')).toHaveLength(1);
  });

  it('plays nothing while the context is suspended', async () => {
    const r = rig();
    r.ctx.state = 'suspended';
    r.player.attach(r.ctx, r.ctx.destination);
    r.player.play('menu');
    await settle();
    r.player.update();
    expect(sources(r.ctx)).toHaveLength(0);
    r.ctx.state = 'running';
    r.player.update();
    expect(sources(r.ctx)).toHaveLength(1);
  });
});
