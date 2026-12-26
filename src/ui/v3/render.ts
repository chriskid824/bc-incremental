/**
 * The web panel's drawing (docs/v3/game-design-v3.md §2.4, §3, §8 items 1, 2, 9, 11, 12): the
 * view model as SVG markup at a zoom level. Each node is a hexagon badge sized by its tier with an
 * icon of what it does (src/ui/v3/badge.ts), framed by its state; text is sized in screen pixels, so it reads the
 * same at every level, and each level draws what LEVEL_SHOWS lists. Pure: a string the panel puts
 * inside its <svg>.
 */

import type { OuterId } from '../../data/sources';
import type { AssembledWeb, FusionKey, Point, WebBoard } from '../../data/web/types';
import { contentText, fusionName, nodeName, say } from '../web/names';
import type { TextLookup } from '../web/text';
import {
  availableColor,
  badgeSvg,
  hexPoints,
  iconSvg,
  nodeIcon,
  pipsSvg,
  TIER_OF,
  TIER_RADIUS,
} from './badge';
import { nodeLabel } from './label';
import type { NodeView, OuterBoardView, WebModel } from './model';
import { spokeText } from './model';
import { LEVEL_SHOWS } from './zoom';
import type { ZoomLevel } from './zoom';

export const PALETTE = {
  edge: '#2c3448',
  edgeOpen: '#56627f',
  stroke: '#3a4358',
  strokeFar: '#4a536b',
  fillDark: '#161b27',
  fillFar: '#131823',
  text: '#e8ecf6',
  textDim: '#8e98b3',
  hub: '#c7cfe6',
  fusion: '#f2c46b',
  path: '#9fe8ff',
  ready: '#7ee08a',
  /** 建議節點 (gd §8 item 8): the death review's marks. */
  suggested: '#ffd166',
  found: '#7fe7ff',
} as const;

export interface RenderOptions {
  readonly level: ZoomLevel;
  /** Screen pixels per layout unit. */
  readonly scale: number;
  readonly lookup: TextLookup;
  /** The planned path's nodes, outlined. */
  readonly path?: ReadonlySet<string>;
  /** The death review's suggested nodes (gd §8 item 8), ringed. */
  readonly suggested?: ReadonlySet<string>;
  /**
   * 搜尋 and 外盤篩選 (gd §8 items 3, 4): the nodes they find, ringed, every other node and edge
   * faded; null or absent for none.
   */
  readonly highlight?: ReadonlySet<string> | null;
}

const esc = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

const n = (value: number): string => String(Math.round(value * 10) / 10 || 0);

export { iconSvg };

const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`;

/** How far under a badge's lower tip its rank pips sit, in layout units: on its edge. */
const PIP_Y = 1;

/** The colour a board's owned nodes take: the character's on its own boards, gold on a fusion's, the outer's accent on an outer's. */
export function boardColor(web: AssembledWeb, board: string): string {
  const own = hex(web.def.color);
  if (board === 'hub') return PALETTE.hub;
  if (board.startsWith('fusion.')) return PALETTE.fusion;
  if (board.startsWith('outer.')) {
    const def = web.outers.get(board.slice('outer.'.length) as OuterId);
    return def === undefined ? PALETTE.hub : hex(def.skin.accent);
  }
  return own;
}

/** A node's fill and outline by its state (owned: the board's colour; buyable: the available colour). */
export function nodeColors(
  web: AssembledWeb,
  node: NodeView,
): { readonly fill: string; readonly stroke: string } {
  const color = boardColor(web, node.board);
  switch (node.state) {
    case 'owned':
    case 'maxed':
      return { fill: color, stroke: '#ffffff' };
    case 'buyable':
      return { fill: PALETTE.fillDark, stroke: availableColor(hex(web.def.color)) };
    case 'blocked':
      return { fill: PALETTE.fillDark, stroke: PALETTE.stroke };
    case 'far':
      return { fill: PALETTE.fillFar, stroke: PALETTE.strokeFar };
  }
}

/** The distance between a text's lines, in its size. */
const LINE_HEIGHT = 1.1;

/** A text element at `at`, `px` screen pixels high at `scale`; several lines run down from it. */
function text(
  at: Point,
  content: string | readonly string[],
  px: number,
  scale: number,
  attrs: {
    readonly cls?: string;
    readonly fill?: string;
    readonly dy?: number;
    /** Screen px right of `at`. */
    readonly dx?: number;
    readonly weight?: number;
    readonly anchor?: 'start' | 'middle' | 'end';
  } = {},
): string {
  const size = px / scale;
  const x = at.x + (attrs.dx ?? 0) / scale;
  const y = at.y + (attrs.dy ?? 0) / scale + size * 0.35;
  const weight = attrs.weight === undefined ? '' : ` font-weight="${attrs.weight}"`;
  const body =
    typeof content === 'string'
      ? esc(content)
      : content.length === 1
        ? esc(content[0] as string)
        : content
            .map(
              (line, i) =>
                `<tspan x="${n(x)}"${i === 0 ? '' : ` dy="${n(size * LINE_HEIGHT)}"`}>${esc(line)}</tspan>`,
            )
            .join('');
  return (
    `<text class="${attrs.cls ?? 'v3p-text'}" x="${n(x)}" y="${n(y)}" font-size="${n(size)}" stroke-width="${n(3 / scale)}"` +
    ` fill="${attrs.fill ?? PALETTE.text}" text-anchor="${attrs.anchor ?? 'middle'}"${weight}>${body}</text>`
  );
}

/** A board's name: the hub's, a fusion's or an ascendancy's. */
function boardName(web: AssembledWeb, board: WebBoard, lookup: TextLookup): string {
  switch (board.kind) {
    case 'hub': {
      const hub = say(lookup, 'web.scope.hub');
      return hub.charAt(0).toUpperCase() + hub.slice(1);
    }
    case 'fusion':
      return fusionName(board.id.slice('fusion.'.length) as FusionKey, lookup);
    case 'asc':
      return contentText(lookup, `web.asc.${board.id.replace('.asc.', '.')}.name`);
    case 'center':
      return say(lookup, web.def.nameKey);
    case 'outer':
      return say(lookup, `web.outer.${board.id.slice('outer.'.length) as OuterId}.name`);
  }
}

/**
 * Where an open outer's name goes: beyond its board, on the line from the web's centre through the
 * board's middle, clear of its nodes.
 */
export function outerLabelAt(outer: OuterBoardView, scale: number): Point {
  const { x, y, r } = outer.circle;
  const length = Math.hypot(x, y);
  if (length === 0) return { x, y };
  const out = r * 2.5 + 14 / scale;
  return { x: x + (x / length) * out, y: y + (y / length) * out };
}

function outerSvg(
  outer: OuterBoardView,
  options: RenderOptions,
): { readonly back: string; readonly front: string } {
  const { scale, lookup, level } = options;
  const shows = LEVEL_SHOWS[level];
  const name = say(lookup, `web.outer.${outer.outer}.name`);
  const { circle } = outer;
  const at = { x: circle.x, y: circle.y };
  const data = `data-outer="${outer.outer}" data-state="${outer.state}"`;
  if (outer.state === 'open') {
    // Its nodes are drawn; a far view keeps its name over them.
    const front = shows.boardNames
      ? `<g class="v3p-outer-label" ${data}>${text(level === 0 ? outer.label : outerLabelAt(outer, scale), name, level === 0 ? 20 : 17, scale, { weight: 800 })}</g>`
      : '';
    return { back: '', front };
  }
  const dashed = outer.state === 'absent' || outer.state === 'locked';
  const stroke = outer.state === 'collapsed' ? (outer.accent ?? PALETTE.stroke) : PALETTE.stroke;
  const ring =
    `<circle class="v3p-outer-circle" cx="${n(at.x)}" cy="${n(at.y)}" r="${n(circle.r)}" fill="${PALETTE.fillDark}"` +
    ` stroke="${stroke}" stroke-width="${n(2 / scale)}"${dashed ? ` stroke-dasharray="${n(8 / scale)} ${n(6 / scale)}"` : ''}/>`;
  const parts = [ring];
  if (outer.state === 'hidden') {
    parts.push(
      text(at, say(lookup, 'panel.outer.unknown'), 30, scale, {
        fill: PALETTE.textDim,
        weight: 700,
      }),
    );
  } else {
    const dim = outer.state === 'collapsed' ? PALETTE.text : PALETTE.textDim;
    const iconR = Math.min(circle.r * 0.28, 12 / scale);
    if (outer.icon !== null && outer.accent !== null) {
      parts.push(
        `<g transform="translate(${n(at.x)} ${n(at.y - iconR * 1.6)})">${iconSvg(outer.icon, iconR, outer.accent)}</g>`,
      );
    }
    parts.push(text(at, name, level === 0 ? 18 : 15, scale, { fill: dim, weight: 700, dy: 6 }));
    if (outer.state !== 'collapsed') {
      const note = say(lookup, outer.state === 'locked' ? 'web.buy.locked' : 'panel.outer.absent');
      parts.push(text(at, note, 11, scale, { fill: PALETTE.textDim, dy: 26 }));
    } else if (shows.covers) {
      const join = say(lookup, 'web.join.list');
      const names = outer.answers.map((e) => say(lookup, `web.enemy.${e}`));
      if (names.length > 0) {
        parts.push(text(at, names.join(join), 11, scale, { fill: PALETTE.textDim, dy: 26 }));
      }
    }
  }
  return { back: `<g class="v3p-outer" ${data}>${parts.join('')}</g>`, front: '' };
}

/** The web's markup at `options.level`: edges, collapsed outers, nodes, then the labels on top. */
export function renderWeb(web: AssembledWeb, model: WebModel, options: RenderOptions): string {
  const { scale, lookup, level } = options;
  const shows = LEVEL_SHOWS[level];
  const path = options.path ?? new Set<string>();
  const suggested = options.suggested ?? new Set<string>();
  const highlight = options.highlight ?? null;
  /** An element's opacity attribute: `own`, a faded one's 0.16 of it while a filter is on. */
  const fade = (lit: boolean, own = 1): string => {
    const opacity = highlight === null || lit ? own : own * 0.16;
    return opacity === 1 ? '' : ` opacity="${Math.round(opacity * 1000) / 1000}"`;
  };
  const parts: string[] = [];
  const front: string[] = [];
  const owned = new Set(model.nodes.filter((v) => v.rank > 0).map((v) => v.id));
  /** On the planned path: both ends planned, or one planned and the other owned. */
  const reached = (id: string): boolean => path.has(id) || owned.has(id);

  const states = new Map(model.nodes.map((v) => [v.id, v.state]));
  const lit = (id: string): boolean => {
    const state = states.get(id);
    return state === 'owned' || state === 'maxed';
  };
  const available = availableColor(hex(web.def.color));
  const root = model.nodes.find((v) => v.id === web.root);
  if (root !== undefined) {
    // A soft light of the character's colour behind its center board.
    const own = hex(web.def.color);
    parts.push(
      `<defs><radialGradient id="v3p-floor"><stop offset="0" stop-color="${own}" stop-opacity="0.3"/>` +
        `<stop offset="0.45" stop-color="${own}" stop-opacity="0.1"/><stop offset="1" stop-color="${own}" stop-opacity="0"/></radialGradient></defs>` +
        `<circle class="v3p-floor" cx="${n(root.at.x)}" cy="${n(root.at.y)}" r="760" fill="url(#v3p-floor)"/>`,
    );
  }

  for (const edge of model.edges) {
    const onPath = (path.has(edge.a) || path.has(edge.b)) && reached(edge.a) && reached(edge.b);
    /** One end owned, the other buyable: the way on, in the buyable end's colour. */
    const next =
      !edge.lit &&
      ((lit(edge.a) && states.get(edge.b) === 'buyable') ||
        (lit(edge.b) && states.get(edge.a) === 'buyable'));
    const color = onPath
      ? PALETTE.path
      : edge.lit
        ? boardColor(web, web.byId.get(edge.b)?.board ?? 'hub')
        : next
          ? available
          : edge.open
            ? PALETTE.edgeOpen
            : PALETTE.edge;
    const width = edge.lit || onPath ? 11 : next ? 7 : 4;
    const found = highlight !== null && highlight.has(edge.a) && highlight.has(edge.b);
    const xy = `x1="${n(edge.from.x)}" y1="${n(edge.from.y)}" x2="${n(edge.to.x)}" y2="${n(edge.to.y)}"`;
    // The panel's light (flowCanvas.ts) draws the lit links in the place of these.
    const cls = onPath || !(edge.lit || next) ? '' : edge.lit ? ' v3p-edge-lit' : ' v3p-edge-next';
    if (edge.lit && !onPath) {
      parts.push(
        `<line class="v3p-edge-glow" ${xy} stroke="${color}" stroke-width="30" stroke-linecap="round"${fade(found, 0.16)}/>`,
      );
    }
    parts.push(
      `<line class="v3p-edge${cls}" ${xy} stroke="${color}" stroke-width="${width}"${fade(found, next ? 0.75 : 1)}/>`,
    );
  }

  for (const outer of model.outers) {
    const drawn = outerSvg(outer, options);
    parts.push(drawn.back);
    if (drawn.front !== '') front.push(drawn.front);
  }

  for (const node of model.nodes) {
    const def = web.byId.get(node.id);
    const tier = TIER_OF[node.kind];
    const r = TIER_RADIUS[tier];
    const color = boardColor(web, node.board);
    const onPath = path.has(node.id);
    // Whatever the wallet can buy now is haloed alike: a new node, or an owned one's next rank.
    const halo =
      node.check.ok || onPath
        ? `<polygon class="v3p-halo" points="${hexPoints(r + 10)}" fill="none" stroke="${onPath ? PALETTE.path : available}" stroke-width="3" opacity="0.6"/>`
        : '';
    const mark =
      suggested.has(node.id) && node.state !== 'maxed'
        ? `<circle class="v3p-suggested" r="${r + 16}" fill="none" stroke="${PALETTE.suggested}" stroke-width="4" stroke-dasharray="10 7"/>`
        : '';
    const icon = def === undefined ? 'special' : nodeIcon(web, def);
    const shape = badgeSvg(tier, node.state, color, icon, {
      available,
      ...(onPath ? { outline: PALETTE.path } : {}),
    });
    const found = highlight !== null && highlight.has(node.id);
    const ring = found
      ? `<circle class="v3p-found" r="${r + 12}" fill="none" stroke="${PALETTE.found}" stroke-width="6"/>`
      : '';
    const ranked = node.maxRank !== null && node.maxRank > 1 && node.id !== web.root;
    const pips =
      shows.nodeLabels && ranked ? pipsSvg(node.rank, node.maxRank ?? 0, r + PIP_Y, color) : '';
    parts.push(
      `<g class="v3p-node" data-id="${esc(node.id)}" data-state="${node.state}" data-kind="${node.kind}" data-icon="${icon}"${onPath ? ' data-path="true"' : ''}${mark === '' ? '' : ' data-suggested="true"'}${found ? ' data-found="true"' : ''}${fade(found || node.kind === 'signature')} transform="translate(${n(node.at.x)} ${n(node.at.y)})">` +
        `<circle class="v3p-hit" r="${Math.max(40, r + 6)}" fill="transparent"/>${ring}${mark}${halo}${shape}${pips}</g>`,
    );
    // Near, every node's name; mid, the notables', keystones' and fusion cores'.
    const named = shows.nodeLabels || (shows.branchNames && tier !== 'minor');
    if (named && node.id !== web.root) {
      const { lines, px } = nodeLabel(nodeName(web, node.id, lookup));
      const size = shows.nodeLabels ? px : Math.min(px, 10);
      // Clear of the badge's lower tip, or of the pips on it.
      const under = pips === '' ? r + 4 : r + PIP_Y + 6;
      const dy = under * scale + 2 + size / 2;
      const fill = node.rank > 0 ? PALETTE.text : PALETTE.textDim;
      front.push(
        text(node.at, lines, size, scale, {
          cls: 'v3p-text v3p-node-name',
          dy,
          fill,
          weight: tier === 'minor' ? 500 : 700,
        }),
      );
      if (node.maxRank === null && node.rank > 0) {
        const last = dy + (lines.length - 1) * size * LINE_HEIGHT;
        front.push(text(node.at, `×${node.rank}`, 11, scale, { dy: last + 13, fill }));
      }
    }
  }

  if (shows.branchNames) {
    for (const branch of model.branches) {
      front.push(
        text(branch.at, contentText(lookup, branch.key), 13, scale, {
          fill: PALETTE.textDim,
          weight: 600,
        }),
      );
    }
  }
  if (shows.boardNames) {
    for (const { board, at } of model.labels) {
      // A fusion's name is on its spoke.
      if (board.kind === 'fusion') continue;
      // The two ascendancy chains stand 160 apart: each name leans away from the other.
      const side = board.kind === 'asc' && at.x !== 0 ? Math.sign(at.x) : 0;
      // The hub's stands a line higher: a fusion core's name can reach the space under it.
      const up = board.kind === 'hub' ? 26 : 8;
      front.push(
        text(at, boardName(web, board, lookup), 14, scale, {
          weight: 700,
          dy: -54 * scale - up,
          ...(side === 0 ? {} : { anchor: side < 0 ? 'end' : 'start', dx: side * 2 }),
        }),
      );
    }
  }
  if (shows.spokeProgress) {
    for (const spoke of model.spokes) {
      const ready = spoke.gate.unlocked && !spoke.owned;
      const px = level === 0 ? 13 : 12;
      // Beyond the far view an unowned fusion's name stands over its progress.
      const name =
        level > 0 && !spoke.owned
          ? text(
              spoke.at,
              fusionName(`${web.character}.${spoke.outer}` as FusionKey, lookup),
              px,
              scale,
              {
                fill: PALETTE.fusion,
                weight: 700,
                dy: -px - 2,
              },
            )
          : '';
      front.push(
        `<g class="v3p-spoke" data-outer="${spoke.outer}">${name}` +
          text(spoke.at, spokeText(web, spoke, lookup), px, scale, {
            fill: spoke.owned ? PALETTE.fusion : ready ? PALETTE.ready : PALETTE.textDim,
            weight: 700,
          }) +
          '</g>',
      );
    }
  }
  return parts.join('') + front.join('');
}
