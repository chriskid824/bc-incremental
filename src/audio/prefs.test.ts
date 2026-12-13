import { describe, expect, it } from 'vitest';
import {
  clampLevel,
  levelVolume,
  MUSIC_KEY,
  MUSIC_VOLUME_KEY,
  MUTED_KEY,
  readLevel,
  readMusicOn,
  readMuted,
  SFX_VOLUME_KEY,
  writeLevel,
  writeMusicOn,
  writeMuted,
} from './prefs';

function memory(): { getItem(key: string): string | null; setItem(key: string, v: string): void } {
  const map = new Map<string, string>();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

describe('the mute choice', () => {
  it('is off until set, and reads back what was written', () => {
    const store = memory();
    expect(readMuted(store)).toBe(false);
    writeMuted(store, true);
    expect(store.getItem(MUTED_KEY)).toBe('1');
    expect(readMuted(store)).toBe(true);
    writeMuted(store, false);
    expect(readMuted(store)).toBe(false);
  });

  it('survives a store that throws', () => {
    const broken = {
      getItem: (): string | null => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('quota');
      },
    };
    expect(readMuted(broken)).toBe(false);
    expect(() => writeMuted(broken, true)).not.toThrow();
  });
});

describe('the music switch', () => {
  it('is on until turned off, and reads back what was written', () => {
    const store = memory();
    expect(readMusicOn(store)).toBe(true);
    writeMusicOn(store, false);
    expect(store.getItem(MUSIC_KEY)).toBe('0');
    expect(readMusicOn(store)).toBe(false);
    writeMusicOn(store, true);
    expect(readMusicOn(store)).toBe(true);
  });

  it('stays on with a store that throws', () => {
    const broken = {
      getItem: (): string | null => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('quota');
      },
    };
    expect(readMusicOn(broken)).toBe(true);
    expect(() => writeMusicOn(broken, false)).not.toThrow();
  });
});

describe('the volume levels', () => {
  it('are full until set, each under its own key, and read back what was written', () => {
    const store = memory();
    expect(readLevel(store, SFX_VOLUME_KEY)).toBe(100);
    expect(readLevel(store, MUSIC_VOLUME_KEY)).toBe(100);
    writeLevel(store, SFX_VOLUME_KEY, 35);
    expect(store.getItem(SFX_VOLUME_KEY)).toBe('35');
    expect(readLevel(store, SFX_VOLUME_KEY)).toBe(35);
    expect(readLevel(store, MUSIC_VOLUME_KEY)).toBe(100);
    writeLevel(store, MUSIC_VOLUME_KEY, 0);
    expect(readLevel(store, MUSIC_VOLUME_KEY)).toBe(0);
  });

  it('keep to whole percents from 0 to 100, whatever was stored', () => {
    const store = memory();
    for (const [stored, level] of [
      ['150', 100],
      ['-20', 0],
      ['42.6', 43],
      ['abc', 100],
      ['', 100],
      [' ', 100],
      ['Infinity', 100],
    ] as const) {
      store.setItem(SFX_VOLUME_KEY, stored);
      expect(readLevel(store, SFX_VOLUME_KEY), stored).toBe(level);
    }
    writeLevel(store, SFX_VOLUME_KEY, 250);
    expect(store.getItem(SFX_VOLUME_KEY)).toBe('100');
    expect(clampLevel(Number.NaN)).toBe(100);
    expect(clampLevel(-0.4)).toBe(0);
    expect(clampLevel(99.5)).toBe(100);
  });

  it("scale the mix's own level", () => {
    expect(levelVolume(100, 0.4)).toBeCloseTo(0.4);
    expect(levelVolume(50, 0.4)).toBeCloseTo(0.2);
    expect(levelVolume(0, 0.5)).toBe(0);
    expect(levelVolume(300, 0.5)).toBeCloseTo(0.5);
  });

  it('stay full with a store that throws', () => {
    const broken = {
      getItem: (): string | null => {
        throw new Error('blocked');
      },
      setItem: (): void => {
        throw new Error('quota');
      },
    };
    expect(readLevel(broken, SFX_VOLUME_KEY)).toBe(100);
    expect(() => writeLevel(broken, MUSIC_VOLUME_KEY, 10)).not.toThrow();
  });
});
