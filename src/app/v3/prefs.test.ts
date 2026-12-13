import { describe, expect, it } from 'vitest';
import {
  readReducedMotion,
  REDUCED_MOTION_KEY,
  systemReducedMotion,
  writeReducedMotion,
} from './prefs';

function memory(): { getItem(key: string): string | null; setItem(key: string, v: string): void } {
  const map = new Map<string, string>();
  return { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) };
}

const BROKEN = {
  getItem: (): string | null => {
    throw new Error('blocked');
  },
  setItem: (): void => {
    throw new Error('quota');
  },
};

describe('the reduced-motion choice', () => {
  it("follows the system's setting until this device chooses", () => {
    const store = memory();
    expect(readReducedMotion(store, false)).toBe(false);
    expect(readReducedMotion(store, true)).toBe(true);
    writeReducedMotion(store, false);
    expect(store.getItem(REDUCED_MOTION_KEY)).toBe('0');
    expect(readReducedMotion(store, true)).toBe(false);
    writeReducedMotion(store, true);
    expect(store.getItem(REDUCED_MOTION_KEY)).toBe('1');
    expect(readReducedMotion(store, false)).toBe(true);
  });

  it("falls back to the system's setting with a store that throws", () => {
    expect(readReducedMotion(BROKEN, true)).toBe(true);
    expect(readReducedMotion(BROKEN, false)).toBe(false);
    expect(() => writeReducedMotion(BROKEN, true)).not.toThrow();
  });
});

describe('systemReducedMotion', () => {
  const view = (matches: boolean, queries: string[] = []) => ({
    matchMedia: (query: string) => {
      queries.push(query);
      return { matches };
    },
  });

  it("asks for prefers-reduced-motion and answers the system's setting", () => {
    const queries: string[] = [];
    expect(systemReducedMotion(view(true, queries))).toBe(true);
    expect(queries).toEqual(['(prefers-reduced-motion: reduce)']);
    expect(systemReducedMotion(view(false))).toBe(false);
  });

  it('is false where the page cannot tell', () => {
    expect(systemReducedMotion(undefined)).toBe(false);
    const failing = {
      matchMedia: (): { matches: boolean } => {
        throw new Error('no matchMedia');
      },
    };
    expect(systemReducedMotion(failing)).toBe(false);
  });
});
