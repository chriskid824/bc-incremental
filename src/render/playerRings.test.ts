import { describe, expect, it } from 'vitest';
import type { SimState } from '../sim';
import { PlayerRingsLayer } from './playerRings';

const stateWith = (rings: Partial<SimState['rings']>, comboStacks = 0): SimState =>
  ({
    tick: 60,
    player: { x: 500, y: 400 },
    comboStacks,
    rings: { auraRadius: 0, goldRingRadius: 0, comboFull: 0, orbits: [], rods: [], ...rings },
  }) as unknown as SimState;

describe('PlayerRingsLayer', () => {
  it('draws nothing for a run without rings', () => {
    const layer = new PlayerRingsLayer();
    layer.update(stateWith({}), 1, 16);
    expect(layer.floorView.bounds.width).toBe(0);
    expect(layer.airView.bounds.width).toBe(0);
  });

  it('draws the aura and the gold ring on the floor, at their radii', () => {
    // Planted bug: a ring drawn at a fixed radius rather than the view's.
    const layer = new PlayerRingsLayer();
    layer.update(stateWith({ auraRadius: 160 }), 1, 16);
    expect(layer.floorView.bounds.width).toBeCloseTo(322, -1);
    layer.update(stateWith({ goldRingRadius: 200 }), 1, 16);
    expect(layer.floorView.bounds.width).toBeCloseTo(402, -1);
    expect(layer.airView.bounds.width).toBe(0);
  });

  it('draws orbs on their ring and the combo arc in the air', () => {
    const layer = new PlayerRingsLayer();
    layer.update(
      stateWith({ orbits: [{ radius: 90, count: 2, revPerSec: 0.5, orbRadius: 10 }] }),
      1,
      16,
    );
    expect(layer.airView.bounds.width).toBeGreaterThan(150);
    layer.update(stateWith({ comboFull: 20 }, 0), 1, 16);
    expect(layer.airView.bounds.width).toBe(0);
    layer.update(stateWith({ comboFull: 20 }, 20), 1, 16);
    expect(layer.airView.bounds.width).toBeGreaterThan(100);
  });

  it('draws a plate under each rod and a post over it', () => {
    const layer = new PlayerRingsLayer();
    const rods = [
      { x: 70, y: 70 },
      { x: 1210, y: 650 },
    ];
    layer.update(stateWith({ rods }), 1, 16);
    expect(layer.floorView.bounds.width).toBeGreaterThan(1140);
    expect(layer.airView.bounds.minY).toBeLessThan(70 - 40);
  });
});
