/**
 * The v3 result screen (docs/v3/game-design-v3.md §1, §7's 結算, A.4): why the run ended (with
 * B1's bullet lines, Q11), how far it got, the shards and cores it earned and the character's best
 * wave, one tip on a death, and the way back to the talent web or straight into the next run; on
 * the account's first 3 runs, once a second character is playable, 「換一個角色試試」 back to the
 * select screen (gd §1.1); after a death, 建議: the nodes the web rings and one outer (gd §8
 * items 8 and 14); at the Demo's last wave, the ending (docs/GDD.md §8): what the full game adds
 * and the wishlist button. It waits for the player: no countdown, since the web is where the
 * shards go. The card scrolls inside the window with its buttons always in view.
 */

import { formatNum } from '../../core/format';
import type { Num } from '../../core/num';
import { t } from '../../i18n';
import type { MessageKey } from '../../i18n';
import type { EndReason } from '../../sim/types';
import { el } from '../style';
import type { ControlCounts } from '../../app/v3/controlTally';
import type { DamageBreakdownView, DamageShare } from './damageBreakdown';
import { resultRows } from './resultRows';
import { describeV3RunEnd } from './runEnd';
import type { V3Enemies, V3RunEndFacts } from './runEnd';
import { fullGameLine, wishlistLabel } from './wishlist';
import type { FullGameFacts } from './wishlist';

export interface V3ResultInfo extends V3RunEndFacts {
  readonly runNumber: number;
  readonly characterName: string;
  readonly kills: number;
  readonly averageDps: Num;
  readonly shardsFromRun: Num;
  /** 利息 (gd:501): the run's interest pool, credited to the wallet beside its shards (E17). */
  readonly interestFromRun: Num;
  readonly coresFromRun: number;
  readonly skipShards: Num;
  readonly skipCores: number;
  /** The character's all-time best wave, the run settled. */
  readonly bestWave: number;
  /** The wallet's shards after the run, its interest included. */
  readonly walletShards: Num;
  /** Shows 「換一個角色試試」 (src/app/v3/scope.ts' showsSwitchHint). */
  readonly switchHint?: boolean;
  /** 傷害分佈: the run's damage by source and by kind. */
  readonly damage: DamageBreakdownView;
  /** 控場: the run's freezes and shatters. */
  readonly control: ControlCounts;
  /** 建議 (gd §8 items 8 and 14, A.4), after a death: null otherwise. */
  readonly suggestions?: V3Suggestions | null;
  /**
   * 破關 (gd:727): the run killed 奇點; `firstClear` when it is the account's first, which also
   * opens the third fusion slot (gd:788).
   */
  readonly cleared?: { readonly firstClear: boolean } | null;
  /** The Demo's ending, once its last wave is cleared: what the full game adds. */
  readonly demoEnd?: FullGameFacts | null;
}

/** The death review's suggestions, named: the web rings the nodes. */
export interface V3Suggestions {
  readonly nodes: readonly string[];
  readonly outer: {
    readonly outer: string;
    readonly enemy: string;
    readonly cover: 'answer' | 'helps';
  } | null;
}

export interface V3ResultActions {
  toWeb(): void;
  nextRun(): void;
  /** 「換一個角色試試」: back to the select screen. */
  toSelect?(): void;
  /** The Demo's ending: opens the full game's store page. */
  wishlist?(): void;
}

const FORMAT = { format: 'short' } as const;

const TITLES: Readonly<Record<EndReason, MessageKey>> = {
  death: 'result.title.death',
  timeout: 'result.title.timeout',
  waveCap: 'result.title.waveCap',
};

export class V3ResultPanel {
  readonly root: HTMLElement;
  private readonly card: HTMLElement;
  private readonly actions: HTMLElement;
  private readonly switchButton: HTMLButtonElement;

  constructor(
    private readonly doc: Document,
    private readonly enemies: V3Enemies,
    private readonly handlers: V3ResultActions,
  ) {
    this.root = el(doc, 'div', 'bc-ui bc-result');
    this.root.hidden = true;
    this.card = el(doc, 'div', 'bc-result-card bc-game-result');
    this.actions = el(doc, 'div', 'bc-result-actions');
    const web = el(doc, 'button', 'bc-button bc-button-primary', t('v3.result.toWeb'));
    web.type = 'button';
    web.dataset['action'] = 'web';
    web.addEventListener('click', () => handlers.toWeb());
    const again = el(doc, 'button', 'bc-button', t('v3.result.again'));
    again.type = 'button';
    again.dataset['action'] = 'again';
    again.addEventListener('click', () => handlers.nextRun());
    this.switchButton = el(doc, 'button', 'bc-button', t('v3.result.switch'));
    this.switchButton.type = 'button';
    this.switchButton.dataset['action'] = 'switch';
    this.switchButton.addEventListener('click', () => handlers.toSelect?.());
    this.actions.append(web, again, this.switchButton);
    this.root.append(this.card);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(info: V3ResultInfo): void {
    const doc = this.doc;
    const head = el(
      doc,
      'div',
      'bc-label',
      `${info.characterName} · ${t('result.run', { run: info.runNumber })}`,
    );
    const title = el(doc, 'div', 'bc-result-title', t(TITLES[info.endReason]));
    title.dataset['reason'] = info.endReason;
    const text = describeV3RunEnd(info, this.enemies);
    const cause = el(doc, 'div', 'bc-result-cause');
    if (text.cause !== null) cause.append(el(doc, 'div', 'bc-result-cause-main', text.cause));
    cause.append(el(doc, 'div', 'bc-result-cause-leaks', text.leaks));
    if (text.bullets !== null) {
      cause.append(el(doc, 'div', 'bc-result-cause-leaks bc-game-result-bullets', text.bullets));
    }
    if (text.reflected !== null) {
      cause.append(el(doc, 'div', 'bc-result-cause-leaks bc-game-result-bullets', text.reflected));
    }

    const rows = el(doc, 'dl', 'bc-result-rows');
    for (const [label, value] of resultRows(info)) {
      rows.append(el(doc, 'dt', '', label), el(doc, 'dd', '', value));
    }

    const parts: HTMLElement[] = [head];
    if (info.cleared !== undefined && info.cleared !== null) {
      const clear = el(doc, 'div', 'bc-game-clear');
      clear.append(
        el(doc, 'div', 'bc-game-clear-title', t('v3.result.clear.title')),
        el(doc, 'div', 'bc-game-clear-line', t('v3.result.clear.line')),
      );
      if (info.cleared.firstClear) {
        clear.append(el(doc, 'div', 'bc-game-clear-line', t('v3.result.clear.slot')));
      }
      parts.push(clear);
    }
    if (info.demoEnd === undefined || info.demoEnd === null) parts.push(title);
    else parts.push(this.demoEnd(info.demoEnd));
    parts.push(cause, rows);
    if (info.damage.sources.length > 0) parts.push(this.damageSection(info.damage));
    if (info.control.freezes > 0 || info.control.slowedShare > 0) {
      parts.push(this.controlSection(info.control));
    }
    if (info.suggestions !== undefined && info.suggestions !== null) {
      const section = this.suggestSection(info.suggestions);
      if (section !== null) parts.push(section);
    }
    const tips = [text.lowerStart, text.tip].filter((line): line is string => line !== null);
    if (tips.length > 0) {
      const tip = el(doc, 'div', 'bc-result-tip');
      tip.append(...tips.map((line) => el(doc, 'div', 'bc-result-tip-line', line)));
      tip.firstElementChild?.prepend(el(doc, 'span', 'bc-result-tip-label', t('result.tipLabel')));
      parts.push(tip);
    }
    this.switchButton.hidden = info.switchHint !== true;
    parts.push(this.actions);
    this.card.replaceChildren(...parts);
    this.root.hidden = false;
    requestAnimationFrame(() => {
      if (!this.root.hidden) this.root.classList.add('bc-visible');
    });
  }

  /** The Demo's ending, in the title's place: the full game's additions and the wishlist button. */
  private demoEnd(facts: FullGameFacts): HTMLElement {
    const doc = this.doc;
    const section = el(doc, 'div', 'bc-game-clear');
    const wishlist = el(
      doc,
      'button',
      'bc-button bc-game-clear-wishlist',
      wishlistLabel('demo.wishlist'),
    );
    wishlist.type = 'button';
    wishlist.dataset['action'] = 'wishlist';
    wishlist.addEventListener('click', () => this.handlers.wishlist?.());
    section.append(
      el(doc, 'div', 'bc-game-clear-title', t('demo.end.title')),
      el(doc, 'div', 'bc-game-clear-line', fullGameLine(facts)),
      wishlist,
    );
    return section;
  }

  /** 傷害分佈: one bar per source, then one per kind, with the amount and the share. */
  private damageSection(view: DamageBreakdownView): HTMLElement {
    const doc = this.doc;
    const section = el(doc, 'div', 'bc-game-damage');
    section.append(el(doc, 'div', 'bc-game-damage-title', t('v3.result.damage')));
    const list = (heading: string, rows: readonly DamageShare[]): void => {
      if (rows.length === 0) return;
      section.append(el(doc, 'div', 'bc-label bc-game-damage-heading', heading));
      for (const row of rows) {
        const line = el(doc, 'div', 'bc-game-damage-row');
        line.dataset['id'] = row.id;
        const bar = el(doc, 'div', 'bc-game-damage-bar');
        bar.style.width = `${(row.share * 100).toFixed(1)}%`;
        line.append(
          bar,
          el(doc, 'span', 'bc-game-damage-name', row.label),
          el(doc, 'span', 'bc-game-damage-amount', formatNum(row.amount, FORMAT)),
          el(doc, 'span', 'bc-game-damage-share', `${(row.share * 100).toFixed(1)}%`),
        );
        section.append(line);
      }
    };
    list(t('v3.result.damageSources'), view.sources);
    list(t('v3.result.damageKinds'), view.kinds);
    return section;
  }

  /** 建議: the nodes the web rings, and one outer that covers the main threat. */
  private suggestSection(suggestions: V3Suggestions): HTMLElement | null {
    const doc = this.doc;
    const lines: string[] = [];
    if (suggestions.nodes.length > 0) {
      lines.push(
        t('v3.result.suggestNodes', { nodes: suggestions.nodes.join(t('web.join.list')) }),
      );
    }
    const outer = suggestions.outer;
    if (outer !== null) {
      const key =
        outer.cover === 'answer' ? 'v3.result.suggestOuter' : 'v3.result.suggestOuterHelps';
      lines.push(t(key, { outer: outer.outer, enemy: outer.enemy }));
    }
    if (lines.length === 0) return null;
    const section = el(doc, 'div', 'bc-result-tip bc-result-suggest');
    section.append(...lines.map((line) => el(doc, 'div', 'bc-result-tip-line', line)));
    section.firstElementChild?.prepend(
      el(doc, 'span', 'bc-result-tip-label', t('v3.result.suggestLabel')),
    );
    return section;
  }

  /** 控場: what freezing did, which the damage rows credit to the attack that hit. */
  private controlSection(control: ControlCounts): HTMLElement {
    const doc = this.doc;
    const section = el(doc, 'div', 'bc-game-damage');
    section.append(el(doc, 'div', 'bc-label bc-game-damage-heading', t('v3.result.control')));
    const rows = el(doc, 'dl', 'bc-result-rows');
    rows.append(
      el(doc, 'dt', '', t('v3.result.freezes')),
      el(doc, 'dd', '', String(control.freezes)),
      el(doc, 'dt', '', t('v3.result.shatters')),
      el(doc, 'dd', '', String(control.shatters)),
      el(doc, 'dt', '', t('v3.result.slowedShare')),
      el(doc, 'dd', '', `${(control.slowedShare * 100).toFixed(0)}%`),
    );
    section.append(rows, el(doc, 'div', 'bc-game-damage-note', t('v3.result.controlNote')));
    return section;
  }

  hide(): void {
    this.root.classList.remove('bc-visible');
    this.root.hidden = true;
  }
}
