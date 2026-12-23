import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { carryOverDemoSaves, carryOverLine } from './carryOver';
import type { CarryOverOps } from './carryOver';

function folders(): { demo: string; full: string } {
  const root = mkdtempSync(join(tmpdir(), 'bc-carry-'));
  const demo = join(root, 'archefuse-demo', 'saves');
  mkdirSync(demo, { recursive: true });
  return { demo, full: join(root, 'archefuse', 'saves') };
}

describe('carryOverDemoSaves', () => {
  it("copies the demo's slots into a full game that has none", () => {
    const { demo, full } = folders();
    writeFileSync(join(demo, 'main.json'), '{"m":1}');
    writeFileSync(join(demo, 'backup.json'), '{"b":1}');
    const result = carryOverDemoSaves(demo, full);
    expect(result).toEqual({ kind: 'copied', slots: ['main', 'backup'] });
    expect(readFileSync(join(full, 'main.json'), 'utf8')).toBe('{"m":1}');
    expect(readFileSync(join(full, 'backup.json'), 'utf8')).toBe('{"b":1}');
    expect(readdirSync(full).sort()).toEqual(['backup.json', 'main.json']);
    // The demo's files stay.
    expect(readdirSync(demo).sort()).toEqual(['backup.json', 'main.json']);
    expect(carryOverLine(result)).toContain('main and backup');
  });

  it('never writes over a full-game save', () => {
    const { demo, full } = folders();
    writeFileSync(join(demo, 'main.json'), '{"demo":1}');
    mkdirSync(full, { recursive: true });
    writeFileSync(join(full, 'backup.json'), '{"full":1}');
    expect(carryOverDemoSaves(demo, full)).toEqual({ kind: 'has-saves' });
    expect(readdirSync(full)).toEqual(['backup.json']);
  });

  it('copies nothing without a demo main slot', () => {
    const { demo, full } = folders();
    expect(carryOverDemoSaves(demo, full)).toEqual({ kind: 'no-demo-saves' });
    writeFileSync(join(demo, 'backup.json'), '{}');
    expect(carryOverDemoSaves(demo, full)).toEqual({ kind: 'no-demo-saves' });
    expect(carryOverDemoSaves(join(demo, 'missing'), full)).toEqual({ kind: 'no-demo-saves' });
  });

  it('copies main alone when the demo has no backup', () => {
    const { demo, full } = folders();
    writeFileSync(join(demo, 'main.json'), '{}');
    expect(carryOverDemoSaves(demo, full)).toEqual({ kind: 'copied', slots: ['main'] });
    expect(readdirSync(full)).toEqual(['main.json']);
  });

  it('answers a failed copy without throwing or leaving a temp file', () => {
    const { demo, full } = folders();
    writeFileSync(join(demo, 'main.json'), '{}');
    const ops: CarryOverOps = {
      ...fs,
      renameSync: () => {
        throw new Error('EBUSY');
      },
    };
    const result = carryOverDemoSaves(demo, full, ops);
    expect(result).toEqual({ kind: 'failed', reason: 'EBUSY' });
    expect(readdirSync(full)).toEqual([]);
    expect(carryOverLine(result)).toContain('EBUSY');
  });
});
