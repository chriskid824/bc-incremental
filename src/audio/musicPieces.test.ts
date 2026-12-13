import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MUSIC_PIECE_IDS } from './music';
import type { MusicLoop } from './music';
import { MUSIC_PIECES } from './musicPieces';

const MUSIC_DIR = join(__dirname, '../../assets/music');

function loopsOf(id: (typeof MUSIC_PIECE_IDS)[number]): MusicLoop[] {
  const piece = MUSIC_PIECES[id];
  return piece.intro === undefined ? [...piece.loops] : [piece.intro, ...piece.loops];
}

describe('MUSIC_PIECES', () => {
  it('gives every piece loops of a real length at an even loudness', () => {
    for (const id of MUSIC_PIECE_IDS) {
      expect(MUSIC_PIECES[id].loops.length, id).toBeGreaterThan(0);
      for (const loop of loopsOf(id)) {
        expect(loop.seconds, loop.url).toBeGreaterThan(4);
        expect(loop.gain, loop.url).toBeGreaterThan(0.4);
        expect(loop.gain, loop.url).toBeLessThan(1.5);
      }
    }
  });

  it("enters 奇點's later stages on a bar line, each intro a whole number of bars", () => {
    expect(MUSIC_PIECES.final1.onBar).toBeUndefined();
    for (const id of ['final2', 'final3'] as const) {
      const piece = MUSIC_PIECES[id];
      expect(piece.onBar).toBe(true);
      const stage = piece.loops[0];
      const bar = (stage?.seconds ?? 0) / (stage?.bars ?? 1);
      const introBars = (piece.intro?.seconds ?? 0) / bar;
      expect(Math.abs(introBars - Math.round(introBars))).toBeLessThan(1e-4);
    }
    for (const id of ['final1', 'final2', 'final3'] as const) {
      expect(MUSIC_PIECES[id].loops[0]?.bars).toBe(8);
    }
  });

  it('uses every file in assets/music once, each one credited', () => {
    const files = readdirSync(MUSIC_DIR).filter((f) => f.endsWith('.ogg'));
    const used = MUSIC_PIECE_IDS.flatMap((id) => loopsOf(id).map((loop) => basename(loop.url)));
    // 奇點's stage 2 and 3 pieces each name their own intro and loop: no file is shared.
    expect(new Set(used).size).toBe(used.length);
    expect([...used].sort()).toEqual([...files].sort());
    const credits = readFileSync(join(MUSIC_DIR, 'CREDITS.md'), 'utf8');
    for (const file of files) expect(credits, file).toContain(`\`${file}\``);
  });
});
