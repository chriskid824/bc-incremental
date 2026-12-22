import { describe, expect, it } from 'vitest';
import type { CharacterId } from '../../data/sources';
import { assembleWeb, FULL_SCOPE, loadContent } from '../../data/web';
import { LOCALES, MESSAGES } from '../../i18n';
import { nodeName } from '../web/names';
import { messageLookup } from '../web/text';
import { LABEL_WIDTH, nodeLabel, textEm } from './label';

describe("a node's name under its badge (gd §3)", () => {
  it('keeps a short name on one line, at the largest size that fits', () => {
    expect(nodeLabel('傷害')).toEqual({ lines: ['傷害'], px: 12 });
    expect(nodeLabel('Attack speed')).toEqual({ lines: ['Attack speed'], px: 12 });
    expect(nodeLabel('連鎖每跳保留傷害')).toEqual({ lines: ['連鎖每跳保留傷害'], px: 11 });
  });

  it('drops the bracketed note, which the tooltip keeps', () => {
    expect(nodeLabel('每秒燃燒傷害（佔擊中）').lines).toEqual(['每秒燃燒傷害']);
    expect(nodeLabel('Burn damage per second (of hit)').lines).toEqual([
      'Burn damage',
      'per second',
    ]);
    // A name that is all bracket stays.
    expect(nodeLabel('(x)').lines).toEqual(['(x)']);
  });

  it('breaks a long name where its two lines balance, at a space, a hyphen or a mark', () => {
    expect(nodeLabel('Lightning Barrage "Scatter Bolt"').lines).toEqual([
      'Lightning Barrage',
      '"Scatter Bolt"',
    ]);
    expect(nodeLabel('Feuer-Sperrfeuer-Meisterschaft').lines).toEqual([
      'Feuer-Sperrfeuer-',
      'Meisterschaft',
    ]);
    expect(nodeLabel('弾幕スウォーム「機関砲」').lines).toEqual(['弾幕スウォーム', '「機関砲」']);
    expect(nodeLabel('エリートとボスのドロップ').lines).toEqual(['エリートと', 'ボスのドロップ']);
    expect(nodeLabel('Esprit Foudre « Abeilles voltaïques »').lines).toEqual([
      'Esprit Foudre',
      '« Abeilles voltaïques »',
    ]);
    // Korean breaks at its spaces only.
    expect(nodeLabel('도약당 유지되는 연쇄 피해').lines).toEqual(['도약당 유지되는', '연쇄 피해']);
    // One word has nowhere to break.
    expect(nodeLabel('Donaudampfschifffahrt').lines).toEqual(['Donaudampfschifffahrt']);
  });

  it('parts no mark from its word in any shipped name', () => {
    for (const locale of LOCALES) {
      for (const name of names(locale)) {
        for (const line of nodeLabel(name).lines) {
          expect(line, name).not.toMatch(/^[」』）》”»、。，！？：:;!?・ーっゃゅょッャュョ]/u);
          expect(line, name).not.toMatch(/[「『（《„«]$/u);
        }
      }
    }
  });

  it('keeps every shipped name near the width the nodes leave, unless it is one long word', () => {
    for (const locale of LOCALES) {
      for (const name of names(locale)) {
        const { lines, px } = nodeLabel(name);
        const widest = Math.max(...lines.map((line) => textEm(line) * px));
        if (lines.length > 1) {
          expect(widest, `${locale} ${name}`).toBeLessThanOrEqual(LABEL_WIDTH * 1.5);
        } else if (widest > LABEL_WIDTH) {
          expect(lines[0], `${locale} ${name}`).not.toMatch(/\s/u);
        }
      }
    }
  });
});

/** Every node's name on the four webs in `locale`. */
function names(locale: (typeof LOCALES)[number]): readonly string[] {
  const lookup = messageLookup(MESSAGES[locale]);
  const content = loadContent();
  const characters: readonly CharacterId[] = ['fire', 'ice', 'lightning', 'summon'];
  return [
    ...new Set(
      characters.flatMap((c) => {
        const web = assembleWeb(content, c, FULL_SCOPE);
        return web.nodes.map((node) => nodeName(web, node.id, lookup));
      }),
    ),
  ];
}
