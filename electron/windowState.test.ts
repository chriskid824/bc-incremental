import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  defaultWindowState,
  isFullScreenKey,
  parseWindowState,
  readWindowState,
  WINDOW_STATE_FILE,
  windowStateFile,
  writeWindowState,
} from './windowState';
import type { KeyInput } from './windowState';

describe('the window state', () => {
  it('opens a release fullscreen and the dev build in its window', () => {
    expect(defaultWindowState('full')).toEqual({ fullScreen: true });
    expect(defaultWindowState('demo')).toEqual({ fullScreen: true });
    expect(defaultWindowState('dev')).toEqual({ fullScreen: false });
  });

  it("lives in userData's window.json, beside saves/ and out of Auto-Cloud's reach", () => {
    expect(WINDOW_STATE_FILE).toBe('window.json');
    expect(windowStateFile(join('/home', 'hoshi', 'archefuse'))).toBe(
      join('/home', 'hoshi', 'archefuse', 'window.json'),
    );
  });

  it('parses only an object with a boolean fullScreen', () => {
    expect(parseWindowState('{"fullScreen":true}\n')).toEqual({ fullScreen: true });
    expect(parseWindowState('{"fullScreen":false,"extra":1}')).toEqual({ fullScreen: false });
    for (const text of [
      '',
      '{',
      'null',
      'true',
      '[]',
      '{}',
      '{"fullScreen":"true"}',
      '{"fullScreen":1}',
    ]) {
      expect(parseWindowState(text), text).toBeNull();
    }
  });

  it('reads the file, or the fallback without a file or with a broken one', () => {
    const fallback = { fullScreen: true };
    const files = new Map([
      ['/a/window.json', '{"fullScreen":false}'],
      ['/b/window.json', '{"fullScreen":'],
    ]);
    const read = (path: string): string => {
      const text = files.get(path);
      if (text === undefined) throw new Error(`ENOENT: no such file, open '${path}'`);
      return text;
    };
    expect(readWindowState('/a/window.json', fallback, read)).toEqual({ fullScreen: false });
    expect(readWindowState('/b/window.json', fallback, read)).toBe(fallback);
    expect(readWindowState('/c/window.json', fallback, read)).toBe(fallback);
  });

  it('writes what it reads back, and logs a failed write without throwing', () => {
    const written: [string, string][] = [];
    const log: string[] = [];
    writeWindowState('/a/window.json', { fullScreen: false }, (path, text) => {
      written.push([path, text]);
    });
    expect(written).toEqual([['/a/window.json', '{"fullScreen":false}\n']]);
    expect(parseWindowState(written[0]?.[1] ?? '')).toEqual({ fullScreen: false });
    writeWindowState(
      '/a/window.json',
      { fullScreen: true },
      () => {
        throw new Error('EPERM: operation not permitted');
      },
      (line) => log.push(line),
    );
    expect(log).toEqual(['Could not save the window state: EPERM: operation not permitted']);
  });
});

describe('isFullScreenKey', () => {
  const key = (input: Partial<KeyInput>): KeyInput => ({
    type: 'keyDown',
    key: 'F11',
    isAutoRepeat: false,
    alt: false,
    control: false,
    meta: false,
    shift: false,
    ...input,
  });

  it('switches on a press of F11 or Alt+Enter', () => {
    expect(isFullScreenKey(key({}))).toBe(true);
    expect(isFullScreenKey(key({ shift: true }))).toBe(true);
    expect(isFullScreenKey(key({ key: 'Enter', alt: true }))).toBe(true);
  });

  it('ignores the release, a held key and the other combinations', () => {
    expect(isFullScreenKey(key({ type: 'keyUp' }))).toBe(false);
    expect(isFullScreenKey(key({ isAutoRepeat: true }))).toBe(false);
    expect(isFullScreenKey(key({ control: true }))).toBe(false);
    expect(isFullScreenKey(key({ alt: true }))).toBe(false);
    expect(isFullScreenKey(key({ meta: true }))).toBe(false);
    // Enter alone starts the next run (src/app/input.ts); only Alt+Enter is fullscreen.
    expect(isFullScreenKey(key({ key: 'Enter' }))).toBe(false);
    expect(isFullScreenKey(key({ key: 'Enter', alt: true, shift: true }))).toBe(false);
    expect(isFullScreenKey(key({ key: 'Enter', alt: true, control: true }))).toBe(false);
    expect(isFullScreenKey(key({ key: 'Enter', alt: true, isAutoRepeat: true }))).toBe(false);
    expect(isFullScreenKey(key({ key: 'F12' }))).toBe(false);
  });
});
