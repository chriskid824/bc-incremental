/**
 * The fusion codex overlay (docs/v3/implementation-plan-v3.md §8 B5 「融合圖鑑」): codexModel's
 * grid drawn over the select screen.
 */

import { t } from '../../i18n';
import { el } from '../style';
import type { CodexCell, CodexModel } from './codexModel';

/** The codex overlay: a grid over the select screen, closed by its button, Escape or a click outside. */
export class CodexScreen {
  readonly root: HTMLElement;
  private readonly onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') this.close();
  };

  constructor(
    doc: Document,
    model: CodexModel,
    private readonly onClose: () => void,
  ) {
    this.root = el(doc, 'div', 'bc-ui bc-codex');
    const panel = el(doc, 'div', 'bc-codex-panel');
    const head = el(doc, 'div', 'bc-codex-head');
    const close = el(doc, 'button', 'bc-codex-close', t('codex.close'));
    close.type = 'button';
    close.addEventListener('click', () => this.close());
    head.append(
      el(doc, 'div', 'bc-codex-title', t('codex.title')),
      el(
        doc,
        'div',
        'bc-codex-count',
        t('codex.count', { found: model.found, total: model.total }),
      ),
      close,
    );
    panel.append(head, el(doc, 'div', 'bc-codex-hint', t('codex.hint')));
    for (const row of model.rows) {
      const line = el(doc, 'div', 'bc-codex-row');
      line.dataset['character'] = row.character;
      line.append(el(doc, 'div', 'bc-codex-char', `${row.name}  ${row.found}/${row.cells.length}`));
      const grid = el(doc, 'div', 'bc-codex-cells');
      for (const cell of row.cells) grid.append(this.cellOf(doc, cell));
      line.append(grid);
      panel.append(line);
    }
    this.root.append(panel);
    this.root.addEventListener('click', (event) => {
      if (event.target === this.root) this.close();
    });
    doc.defaultView?.addEventListener('keydown', this.onKey);
  }

  private cellOf(doc: Document, cell: CodexCell): HTMLElement {
    const root = el(doc, 'div', 'bc-codex-cell');
    root.dataset['key'] = cell.key;
    if (cell.hand) root.classList.add('bc-codex-hand');
    if (!cell.found) root.classList.add('bc-codex-unknown');
    root.append(
      el(
        doc,
        'div',
        'bc-codex-name',
        cell.found ? `${cell.name ?? ''}・${cell.title ?? ''}` : '？',
      ),
      el(doc, 'div', 'bc-codex-pair', cell.pair),
    );
    if (cell.found && cell.bestWave > 0) {
      root.append(el(doc, 'div', 'bc-codex-best', t('codex.best', { wave: cell.bestWave })));
    }
    return root;
  }

  close(): void {
    this.root.ownerDocument.defaultView?.removeEventListener('keydown', this.onKey);
    this.root.remove();
    this.onClose();
  }
}
