import { describe, expect, it } from 'vitest';
import { CHARACTER_IDS } from '../../data/sources';
import { assembleWeb, FULL_SCOPE, loadContent } from '../../data/web';
import { WEB_NODE_KINDS } from '../../data/web/types';
import {
  AVAILABLE,
  availableColor,
  badgeSvg,
  glyphSvg,
  nodeIcon,
  pipsSvg,
  TIER_OF,
  TIER_RADIUS,
} from './badge';
import type { BadgeState, IconId } from './badge';

const content = loadContent();
const webs = CHARACTER_IDS.map((character) => assembleWeb(content, character, FULL_SCOPE));

describe('nodeIcon', () => {
  it('gives every node of every character an icon that draws', () => {
    const used = new Set<IconId>();
    for (const web of webs) {
      for (const node of web.nodes) {
        const icon = nodeIcon(web, node);
        used.add(icon);
        expect(glyphSvg(icon, 10, '#ffffff', '#000000'), node.id).toMatch(
          /^<(path|circle|rect|polygon)/,
        );
      }
    }
    // The real content uses a spread of glyphs, not one for everything.
    expect(used.size).toBeGreaterThanOrEqual(16);
  });

  it("draws the signature as a gem and a ranked node by its first modifier's stat family", () => {
    for (const web of webs) {
      expect(nodeIcon(web, web.byId.get(web.root) as never)).toBe('gem');
      const speed = web.nodes.find(
        (node) => node.kind === 'ranked' && node.effects.modifiers[0]?.stat === 'attackSpeed',
      );
      if (speed !== undefined) expect(nodeIcon(web, speed)).toBe('speed');
      const life = web.nodes.find(
        (node) => node.kind === 'ranked' && node.effects.modifiers[0]?.stat === 'maxLife',
      );
      if (life !== undefined) expect(nodeIcon(web, life)).toBe('life');
    }
  });

  it("draws plain damage in its board's school", () => {
    const fire = webs[0];
    if (fire === undefined) throw new Error('no web');
    const plain = fire.nodes.find(
      (node) =>
        node.kind === 'ranked' &&
        node.board === `${fire.character}.center` &&
        node.effects.modifiers[0]?.stat === 'damage' &&
        (node.effects.modifiers[0]?.tags ?? []).length === 0,
    );
    if (plain !== undefined) expect(nodeIcon(fire, plain)).toBe('flame');
  });
});

describe('badgeSvg', () => {
  it('sizes each kind by its tier, the keystone above the notable above the minor', () => {
    for (const kind of WEB_NODE_KINDS) expect(TIER_RADIUS[TIER_OF[kind]]).toBeGreaterThan(0);
    expect(TIER_RADIUS.keystone).toBeGreaterThan(TIER_RADIUS.notable);
    expect(TIER_RADIUS.notable).toBeGreaterThan(TIER_RADIUS.minor);
    expect(TIER_RADIUS.signature).toBeGreaterThan(TIER_RADIUS.keystone);
  });

  it('glows only when owned and frames a buyable node in the available colour', () => {
    const states: BadgeState[] = ['owned', 'maxed', 'buyable', 'blocked', 'far'];
    for (const state of states) {
      const markup = badgeSvg('minor', state, '#ff7a2f', 'flame');
      expect(markup.includes('v3p-glow'), state).toBe(state === 'owned' || state === 'maxed');
    }
    expect(badgeSvg('minor', 'owned', '#ff7a2f', 'flame')).toContain('stroke="#ff7a2f"');
    expect(badgeSvg('minor', 'buyable', '#ff7a2f', 'flame', { available: AVAILABLE })).toContain(
      `stroke="${AVAILABLE}"`,
    );
    expect(badgeSvg('minor', 'far', '#ff7a2f', 'flame')).not.toContain('stroke="#ff7a2f"');
    expect(
      badgeSvg('minor', 'buyable', '#ff7a2f', 'flame', {
        available: AVAILABLE,
        outline: '#9fe8ff',
      }),
    ).toContain('stroke="#9fe8ff"');
  });

  it('frames buyable nodes cyan, or near-white on a web whose own colour is cyan', () => {
    expect(availableColor('#ff7a2f')).toBe(AVAILABLE);
    expect(availableColor('#9bf25c')).toBe(AVAILABLE);
    expect(availableColor('#8fe3ff')).not.toBe(AVAILABLE);
  });

  it('rims a keystone in gold', () => {
    expect(badgeSvg('keystone', 'far', '#ff7a2f', 'special')).toMatch(/stroke="#[0-9a-f]{6}"/);
    expect(badgeSvg('keystone', 'owned', '#ff7a2f', 'special')).toContain('#f0c75e');
  });
});

describe('pipsSvg', () => {
  it('draws one pip per rank, the owned ones filled', () => {
    const markup = pipsSvg(2, 5, 40, '#ff7a2f');
    expect(markup.match(/class="v3p-pip"/g)?.length).toBe(5);
    expect(markup.match(/fill="#ff7a2f"/g)?.length).toBe(2);
  });
});
