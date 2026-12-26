import { describe, expect, it } from 'vitest';
import { num } from '../../core/num';
import { assembleWeb, FULL_SCOPE, layoutWeb, loadContent } from '../../data/web';
import { fixtureContent } from '../../data/web/testing';
import { buy, emptyProgress } from '../../meta/web';
import type { AccountProgress, CharacterProgress } from '../../meta/web';
import { SHAPE_OF } from '../web/svg';
import { MESSAGES } from '../../i18n';
import { fixtureLookups } from '../web/testing';
import { messageLookup } from '../web/text';
import { webModel } from './model';
import { iconSvg, nodeColors, outerLabelAt, renderWeb } from './render';
import { SHAPE_IDS } from '../../data/web/types';

const web = assembleWeb(fixtureContent(), 'fire', FULL_SCOPE);
const layout = layoutWeb(web);
const account: AccountProgress = { singularityBeaten: false };
const zh = fixtureLookups()['zh-TW'];
const start: CharacterProgress = {
  ...emptyProgress('fire'),
  wallet: { shards: num(1e15), cores: 100, resonance: 0 },
};
const first = (web.neighbours.get(web.root) ?? [])[0] as string;
const owning = buy(web, start, account, first);

const count = (markup: string, pattern: RegExp): number => markup.match(pattern)?.length ?? 0;

describe('renderWeb (gd §3, §8 items 2, 9)', () => {
  it('draws each node in its kind’s shape with its state', () => {
    const model = webModel(web, layout, owning, account);
    const markup = renderWeb(web, model, { level: 1, scale: 0.4, lookup: zh });
    expect(count(markup, /class="v3p-node"/g)).toBe(model.nodes.length);
    for (const node of model.nodes.slice(0, 20)) {
      expect(markup).toContain(
        `data-id="${node.id}" data-state="${node.state}" data-kind="${node.kind}"`,
      );
    }
    expect(SHAPE_OF.keystone).toBe('star');
    expect(markup).toContain(`data-id="${first}" data-state=`);
  });

  it("rings the death review's suggested nodes (gd §8 item 8), but not a maxed one", () => {
    const model = webModel(web, layout, start, account);
    const other = (web.neighbours.get(web.root) ?? [])[1] as string;
    const markup = renderWeb(web, model, {
      level: 1,
      scale: 0.4,
      lookup: zh,
      suggested: new Set([first, other]),
    });
    expect(count(markup, /class="v3p-suggested"/g)).toBe(2);
    expect(markup).toContain(`data-id="${first}" data-state="buyable"`);
    expect(renderWeb(web, model, { level: 1, scale: 0.4, lookup: zh })).not.toContain(
      'v3p-suggested',
    );
  });

  it('rings the filters’ finds and fades every other node (gd §8 items 3, 4)', () => {
    const model = webModel(web, layout, start, account);
    const plain = renderWeb(web, model, { level: 1, scale: 0.4, lookup: zh });
    expect(plain).not.toContain('v3p-found');
    expect(plain).not.toContain('opacity="0.16"');
    const markup = renderWeb(web, model, {
      level: 1,
      scale: 0.4,
      lookup: zh,
      highlight: new Set([first]),
    });
    expect(count(markup, /class="v3p-found"/g)).toBe(1);
    expect(markup).toContain(`data-id="${first}" data-state="buyable" data-kind=`);
    // Every node but the find and the signature is faded.
    expect(count(markup, /<g class="v3p-node"[^>]*opacity="0.16"/g)).toBe(model.nodes.length - 2);
  });

  it('fades the links a filter leaves out, the lit ones and the ways on too', () => {
    const model = webModel(web, layout, owning, account);
    const links = (highlight: ReadonlySet<string> | null): string[] =>
      renderWeb(web, model, { level: 1, scale: 0.4, lookup: zh, highlight }).match(
        /<line class="v3p-edge[^>]*>/g,
      ) ?? [];
    const plain = links(null);
    expect(plain.some((link) => link.includes('v3p-edge-next'))).toBe(true);
    expect(plain.some((link) => link.includes('v3p-edge-lit'))).toBe(true);
    for (const link of links(new Set())) {
      // One opacity: a second one on the same element would be ignored.
      const opacities = link.match(/ opacity="[^"]+"/g) ?? [];
      expect(opacities).toHaveLength(1);
      expect(Number(opacities[0]?.slice(10, -1))).toBeLessThanOrEqual(0.16);
    }
  });

  it('draws hidden outers as 「？」 and collapsed ones with their name', () => {
    const model = webModel(web, layout, start, account);
    const markup = renderWeb(web, model, { level: 0, scale: 0.2, lookup: zh });
    expect(count(markup, /data-state="hidden"/g)).toBe(8);
    expect(markup).toContain('>？</text>');
    expect(markup).toContain('>暴擊</text>');
    expect(markup).toContain('data-outer="crit" data-state="collapsed"');
  });

  it('shows the spoke progress at every level, branch names from mid, names and rank pips near', () => {
    const model = webModel(web, layout, owning, account);
    const far = renderWeb(web, model, { level: 0, scale: 0.2, lookup: zh });
    const mid = renderWeb(web, model, { level: 1, scale: 0.4, lookup: zh });
    const near = renderWeb(web, model, { level: 2, scale: 0.8, lookup: zh });
    for (const markup of [far, mid, near]) expect(markup).toContain('中心 1/8・暴擊 0/6');
    expect(far).not.toContain('>甲系</text>');
    expect(mid).toContain('>甲系</text>');
    // Near, each ranked node's rank pips and every node's name; mid only the larger nodes' names.
    expect(far).not.toContain('v3p-node-name');
    expect(mid).not.toContain('v3p-pip');
    const minor = model.nodes.filter((node) => node.kind === 'ranked').length;
    expect(count(mid, /v3p-node-name/g)).toBeLessThanOrEqual(model.nodes.length - 1 - minor);
    expect(near).toContain('class="v3p-pip"');
    expect(count(near, /v3p-node-name/g)).toBe(model.nodes.length - 1);
  });

  it('haloes what the wallet can buy: a new node, and an owned one’s next rank', () => {
    const halos = (progress: CharacterProgress): readonly string[] =>
      [
        ...renderWeb(web, webModel(web, layout, progress, account), {
          level: 2,
          scale: 0.8,
          lookup: zh,
        }).matchAll(/data-id="([^"]+)"(?:(?!<\/g>).)*?v3p-halo/g),
      ].map((match) => match[1] as string);
    const buyable = webModel(web, layout, owning, account).nodes.filter((node) => node.check.ok);
    expect(buyable.some((node) => node.id === first && node.state === 'owned')).toBe(true);
    expect([...halos(owning)].sort()).toEqual(buyable.map((node) => node.id).sort());
    const broke = { ...owning, wallet: { shards: num(0), cores: 0, resonance: 0 } };
    expect(halos(broke)).toEqual([]);
  });

  it('writes a long name on two lines under its badge, clear of the rank pips', () => {
    const real = assembleWeb(loadContent(), 'fire', FULL_SCOPE);
    const model = webModel(real, layoutWeb(real), start, account);
    const near = renderWeb(real, model, {
      level: 2,
      scale: 0.85,
      lookup: messageLookup(MESSAGES.en),
    });
    expect(near).toMatch(
      /<tspan x="[^"]+">Burn damage<\/tspan><tspan x="[^"]+" dy="[^"]+">per second/,
    );
    expect(near).not.toContain('(of hit)');
    // In layout units: a minor badge's pips end above where its name's glyphs start.
    const [, pipY, pipR] = /class="v3p-pip" cx="[^"]+" cy="([\d.]+)" r="([\d.]+)"/.exec(near) ?? [];
    const node = model.nodes.find((n) => n.kind === 'ranked');
    const under = new RegExp(`data-id="${node?.id ?? ''}".*?translate\\([^ ]+ ([-\\d.]+)\\)`);
    const y = Number(under.exec(near)?.[1]);
    const names = [
      ...near.matchAll(/v3p-node-name" x="[^"]+" y="([-\d.]+)" font-size="([\d.]+)"/g),
    ];
    const tops = names
      .map((match) => Number(match[1]) - 0.85 * Number(match[2]))
      .filter((top) => top > y && top < y + 80);
    expect(Math.min(...tops)).toBeGreaterThan(y + Number(pipY) + Number(pipR));
  });

  it('sizes text in screen pixels whatever the level', () => {
    const model = webModel(web, layout, start, account);
    const at = (scale: number): string | undefined =>
      /font-size="([\d.]+)"/.exec(renderWeb(web, model, { level: 0, scale, lookup: zh }))?.[1];
    expect(Number(at(0.2))).toBeCloseTo(Number(at(0.4)) * 2, 0);
  });

  it('outlines a planned path', () => {
    const model = webModel(web, layout, start, account);
    const markup = renderWeb(web, model, {
      level: 1,
      scale: 0.4,
      lookup: zh,
      path: new Set([first]),
    });
    expect(count(markup, /data-path="true"/g)).toBe(1);
  });

  it('fills an owned node with its board’s colour and outlines a buyable one in it', () => {
    const model = webModel(web, layout, owning, account);
    const owned = model.nodes.find((node) => node.id === first);
    const buyable = model.nodes.find((node) => node.state === 'buyable');
    if (owned === undefined || buyable === undefined) throw new Error('no node');
    expect(nodeColors(web, owned).fill).toBe(`#${web.def.color.toString(16).padStart(6, '0')}`);
    expect(nodeColors(web, buyable).fill).not.toBe(nodeColors(web, buyable).stroke);
  });

  it('puts an open outer’s name beyond its board and draws every skin icon', () => {
    const model = webModel(web, layout, start, account, new Set(['crit']));
    const crit = model.outers.find((outer) => outer.outer === 'crit');
    if (crit === undefined) throw new Error('no crit');
    const label = outerLabelAt(crit, 0.4);
    expect(Math.hypot(label.x, label.y)).toBeGreaterThan(Math.hypot(crit.circle.x, crit.circle.y));
    for (const shape of SHAPE_IDS)
      expect(iconSvg(shape, 10, '#fff')).toMatch(/^<(path|circle|rect)/);
  });
});
