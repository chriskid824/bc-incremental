/**
 * The game window's fullscreen choice, kept in userData's window.json so that the shell opens the
 * window in it, before the page loads (main.ts). F11, Alt+Enter and the settings panel's switch
 * (bridge version 3) all end in the window's enter-full-screen or leave-full-screen, which write
 * it. It is this PC's choice, not progress: it sits beside saves/, so Steam Cloud's Auto-Cloud
 * rows (saves/*.json, ./paths.ts) never carry it to another PC.
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Release } from './release';

/** The file under userData. */
export const WINDOW_STATE_FILE = 'window.json';

export interface WindowState {
  readonly fullScreen: boolean;
}

/** A release opens fullscreen, as games do; the dev build opens in its window, as before. */
export function defaultWindowState(release: Release): WindowState {
  return { fullScreen: release !== 'dev' };
}

/** The state `text` holds, or null when it holds none (a torn write, a hand edit). */
export function parseWindowState(text: string): WindowState | null {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const fullScreen: unknown = Reflect.get(value, 'fullScreen');
  return typeof fullScreen === 'boolean' ? { fullScreen } : null;
}

export function windowStateFile(userData: string): string {
  return join(userData, WINDOW_STATE_FILE);
}

/** The state in `file`, or `fallback` when there is no file or it holds no state. */
export function readWindowState(
  file: string,
  fallback: WindowState,
  read: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): WindowState {
  try {
    return parseWindowState(read(file)) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Writes `state` to `file`; a failure is logged, and the next change writes again. */
export function writeWindowState(
  file: string,
  state: WindowState,
  write: (path: string, text: string) => void = (path, text) => writeFileSync(path, text),
  log: (line: string) => void = (line) => console.warn(line),
): void {
  try {
    write(file, `${JSON.stringify({ fullScreen: state.fullScreen })}\n`);
  } catch (error) {
    log(`Could not save the window state: ${error instanceof Error ? error.message : error}`);
  }
}

/** The part of Electron's Input that the fullscreen keys are read from. */
export interface KeyInput {
  readonly type: string;
  readonly key: string;
  readonly isAutoRepeat: boolean;
  readonly alt: boolean;
  readonly control: boolean;
  readonly meta: boolean;
  readonly shift: boolean;
}

/** Whether `input` is a press of F11 or Alt+Enter, the keys that switch fullscreen. */
export function isFullScreenKey(input: KeyInput): boolean {
  if (input.type !== 'keyDown' || input.isAutoRepeat) return false;
  if (input.key === 'F11') return !input.alt && !input.control && !input.meta;
  return input.key === 'Enter' && input.alt && !input.control && !input.meta && !input.shift;
}
