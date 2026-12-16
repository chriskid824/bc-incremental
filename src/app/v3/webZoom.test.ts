import { describe, expect, it } from 'vitest';
import { readWebZoom, WEB_ZOOM_KEY, writeWebZoom } from './webZoom';

const memory = (): {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
} => {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => void map.set(key, value),
  };
};

describe('web zoom preference', () => {
  it('opens near until the player picks a level, then keeps it', () => {
    const store = memory();
    expect(readWebZoom(store)).toBe(2);
    writeWebZoom(store, 0);
    expect(readWebZoom(store)).toBe(0);
    writeWebZoom(store, 1);
    expect(store.getItem(WEB_ZOOM_KEY)).toBe('1');
    expect(readWebZoom(store)).toBe(1);
  });

  it('falls back to near on a value that is no level, or a store that throws', () => {
    const store = memory();
    store.setItem(WEB_ZOOM_KEY, '7');
    expect(readWebZoom(store)).toBe(2);
    const broken = {
      getItem: (): string | null => {
        throw new Error('denied');
      },
      setItem: (): void => {
        throw new Error('denied');
      },
    };
    expect(readWebZoom(broken)).toBe(2);
    expect(() => writeWebZoom(broken, 1)).not.toThrow();
  });
});
