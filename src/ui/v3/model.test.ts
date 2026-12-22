import { describe, expect, it } from 'vitest';
import { num, toNumber } from '../../core/num';
import { assembleWeb, FULL_SCOPE, layoutWeb, loadContent } from '../../data/web';
import { fixtureContent } from '../../data/web/testing';
import {
  buy,
  buyPath,
  canBuy,
  emptyProgress,
  nextPrice,
  planPath,
  refundPreview,
  unlockInvestment,
} from '../../meta/web';
import type { AccountProgress, CharacterProgress } from '../../meta/web';
import type { OuterId } from '../../data/sources';
import type { AssembledWeb, WebNode } from '../../data/web';
import { fixtureLookups } from '../web/testing';
import {
  ascendancyLine,
  buyablePlaces,
  highlightOf,
  legacyLine,
  nodeState,
  outerMatches,
  nodeTip,
  outerStates,
  planClick,
  prestigeLines,
  prestigeOffer,
  priceText,
  refusalText,
  searchMatches,
  slotBar,
  spokeText,
  webModel,
} from './model';

const web = assembleWeb(fixtureContent(), 'fire', FULL_SCOPE);
const layout = layoutWeb(web);
const account: AccountProgress = { singularityBeaten: false };
const lookups = fixtureLookups();
const en = lookups.en;
const zh = lookups['zh-TW'];
const RICH = { shards: num(1e15), cores: 1000, resonance: 0 };

const start = (bestWave = 0): CharacterProgress => ({
  ...emptyProgress('fire'),
  wallet: RICH,
  bestWave,
});
/** The fusion gate of fire.crit met (center 8, crit 6), the core not bought. */
const critGate = (): CharacterProgress => ({
  ...unlockInvestment(web, account, 'crit'),
  wallet: RICH,
});
const CRIT_CORE = 'fusion.fire.crit.core';

describe('nodeState', () => {
  it('reads owned, maxed, buyable, blocked and far off the rank and canBuy', () => {
    const price = { shards: num(1), cores: 0, resonance: 0 };
    expect(nodeState(1, { ok: true, price })).toBe('owned');
    expect(nodeState(3, { ok: false, reason: 'maxRank', gate: null })).toBe('maxed');
    expect(nodeState(1, { ok: false, reason: 'owned', gate: null })).toBe('maxed');
    expect(nodeState(2, { ok: false, reason: 'notEnoughShards', gate: null })).toBe('owned');
    expect(nodeState(0, { ok: true, price })).toBe('buyable');
    expect(nodeState(0, { ok: false, reason: 'fusionGate', gate: null })).toBe('blocked');
    expect(nodeState(0, { ok: false, reason: 'notEnoughShards', gate: null })).toBe('blocked');
    expect(nodeState(0, { ok: false, reason: 'notAdjacent', gate: null })).toBe('far');
  });
});

describe('outerStates (gd §2.4)', () => {
  it('reveals the 3 recommended outers first, collapsed, the rest 「？」', () => {
    const states = outerStates(web, start(0), new Set());
    expect(states.has('fire')).toBe(false);
    expect([...states].filter(([, s]) => s === 'collapsed').map(([o]) => o)).toEqual([
      'crit',
      'ice',
      'summon',
    ]);
    expect([...states.values()].filter((s) => s === 'hidden')).toHaveLength(8);
  });

  it('reveals revealAt15 at wave 15 and all 11 at wave 30', () => {
    const at15 = outerStates(web, start(15), new Set());
    expect(at15.get('poison')).toBe('collapsed');
    expect(at15.get('greed')).toBe('hidden');
    const at30 = outerStates(web, start(30), new Set());
    expect([...at30.values()].every((s) => s === 'collapsed')).toBe(true);
  });

  it('opens an outer that holds a node or that a click expanded', () => {
    expect(outerStates(web, start(0), new Set(['crit'])).get('crit')).toBe('open');
    expect(outerStates(web, critGate(), new Set()).get('crit')).toBe('open');
    // Expanding a hidden outer does not reveal it.
    expect(outerStates(web, start(0), new Set(['greed'])).get('greed')).toBe('hidden');
  });

  it('marks no outer absent once every outer is written (B4)', () => {
    const fire = assembleWeb(loadContent(), 'fire', FULL_SCOPE);
    const states = outerStates(fire, start(15), new Set());
    expect(states.get('crit')).toBe('collapsed');
    expect(states.get('poison')).toBe('collapsed');
    expect(states.get('ice')).toBe('collapsed');
    expect(states.get('summon')).toBe('collapsed');
    expect(states.get('lightning')).toBe('collapsed');
    expect([...states.values()]).not.toContain('absent');
    expect(states.get('greed')).toBe('hidden');
  });
});

describe('webModel', () => {
  it('draws the root owned, its neighbours buyable, the rest far', () => {
    const model = webModel(web, layout, start(0), account);
    const byId = new Map(model.nodes.map((node) => [node.id, node]));
    expect(byId.get(web.root)).toMatchObject({ rank: 1, state: 'maxed' });
    for (const id of web.neighbours.get(web.root) ?? []) {
      expect(byId.get(id)?.state, id).toBe('buyable');
    }
    expect(byId.get('fire.center.alpha.r2')?.state).toBe('far');
  });

  it('hides the nodes of hidden and collapsed outers, keeps a collapsed outer’s fusion', () => {
    const model = webModel(web, layout, start(0), account);
    const ids = new Set(model.nodes.map((node) => node.id));
    expect([...ids].some((id) => id.startsWith('outer.'))).toBe(false);
    expect(ids.has(CRIT_CORE)).toBe(true);
    expect(ids.has('fusion.fire.poison.core')).toBe(false);
    // The hub's edge into crit's entry ends at its collapsed circle.
    const circle = layout.boards['outer.crit']?.collapsed;
    expect(model.edges.some((e) => e.to.x === circle?.x && e.to.y === circle?.y)).toBe(true);
    const crit = model.outers.find((o) => o.outer === 'crit');
    expect(crit).toMatchObject({ state: 'collapsed', invested: 0 });
    expect(model.outers.find((o) => o.outer === 'greed')).toMatchObject({
      state: 'hidden',
      icon: null,
      answers: [],
    });
  });

  it('draws an expanded outer’s nodes, and spokes only for revealed outers', () => {
    const model = webModel(web, layout, start(0), account, new Set(['crit']));
    expect(model.nodes.some((node) => node.board === 'outer.crit')).toBe(true);
    expect(model.spokes.map((spoke) => spoke.outer).sort()).toEqual(['crit', 'ice', 'summon']);
    expect(model.branches.some((b) => b.key === 'web.branch.fire.center.alpha')).toBe(true);
  });

  it('lights the edges between owned nodes', () => {
    const first = (web.neighbours.get(web.root) ?? [])[0] as string;
    const progress = buy(web, start(0), account, first);
    const model = webModel(web, layout, progress, account);
    const edge = model.edges.find(
      (e) => (e.a === web.root && e.b === first) || (e.b === web.root && e.a === first),
    );
    expect(edge?.lit).toBe(true);
    expect(model.edges.some((e) => e.open)).toBe(true);
  });
});

describe('buyablePlaces (跳到可購買)', () => {
  const placesOf = (progress: CharacterProgress, expanded: ReadonlySet<OuterId> = new Set()) =>
    buyablePlaces(webModel(web, layout, progress, account, expanded));

  it('lists the new nodes and the next ranks the wallet can buy, and nothing without shards', () => {
    const fresh = web.neighbours.get(web.root) ?? [];
    expect(
      placesOf(start(0))
        .map(({ id }) => id)
        .sort(),
    ).toEqual([...fresh].sort());
    const ranked = fresh.find((id) => (web.byId.get(id)?.ranks ?? 0) !== 1) as string;
    const owning = buy(web, start(0), account, ranked);
    expect(placesOf(owning)).toContainEqual({ id: ranked, at: layout.nodes[ranked] });
    const broke = { ...owning, wallet: { shards: num(0), cores: 0, resonance: 0 } };
    expect(placesOf(broke)).toEqual([]);
  });

  it('points at a collapsed outer while its entry can be bought, at the entry once it is open', () => {
    const entry = web.nodes.find(
      (node) => node.board === 'outer.crit' && node.kind === 'entry',
    ) as WebNode;
    const plan = planPath(web, start(0), account, entry.id);
    if (!plan.ok) throw new Error('no path to crit');
    const before = buyPath(web, start(0), account, plan.ids.at(-2) as string);
    const circle = layout.boards['outer.crit']?.collapsed;
    expect(placesOf(before)).toContainEqual({
      id: 'outer.crit',
      at: { x: circle?.x, y: circle?.y },
    });
    expect(placesOf(start(0)).map(({ id }) => id)).not.toContain('outer.crit');
    const open = placesOf(before, new Set(['crit'])).map(({ id }) => id);
    expect(open).toContain(entry.id);
    expect(open).not.toContain('outer.crit');
  });
});

describe('planClick and the path preview (gd §8 item 5)', () => {
  it('buys a node next to an owned one at canBuy’s price', () => {
    const id = (web.neighbours.get(web.root) ?? [])[0] as string;
    const plan = planClick(web, start(0), account, id);
    const check = canBuy(web, start(0), account, id);
    expect(plan.kind).toBe('buy');
    if (plan.kind === 'buy' && check.ok) expect(plan.price).toEqual(check.price);
  });

  it('plans the shortest path to a far node with its total price', () => {
    const target = 'fire.center.alpha.alpha-one';
    const plan = planClick(web, start(0), account, target);
    const path = planPath(web, start(0), account, target);
    expect(plan.kind).toBe('path');
    if (plan.kind !== 'path' || !path.ok) return;
    expect(plan.ids).toEqual(path.ids);
    expect(plan.ids[plan.ids.length - 1]).toBe(target);
    expect(plan.price).toEqual(path.price);
    expect(plan.ids.length).toBeGreaterThan(1);
  });

  it('refuses a fusion core below its gate, with the gate’s counts in the text', () => {
    const plan = planClick(web, start(0), account, CRIT_CORE);
    expect(plan.kind).toBe('refused');
    if (plan.kind !== 'refused') return;
    expect(plan.reason).toBe('fusionGate');
    // The counts as the planned path meets the core: the center nodes on the way count.
    expect(refusalText(plan, zh)).toMatch(/^融合解鎖：中心 [1-7]\/8・外盤 0\/6$/);
  });

  it('names the step a path stops at when the wallet runs out on the way', () => {
    const poor = { ...start(0), wallet: { shards: num(3), cores: 0, resonance: 0 } };
    const plan = planClick(web, poor, account, 'fire.center.alpha.alpha-one');
    expect(plan).toMatchObject({ kind: 'refused', reason: 'notEnoughShards' });
    if (plan.kind === 'refused') expect(plan.at).not.toBe(plan.id);
  });
});

describe('priceText', () => {
  it('writes shards and cores, or 免費', () => {
    expect(priceText({ shards: num(1500), cores: 1, resonance: 0 }, en)).toBe(
      '1.50K shards + 1 core',
    );
    expect(priceText({ shards: num(180), cores: 0, resonance: 0 }, zh)).toBe('180 碎片');
    expect(priceText({ shards: num(0), cores: 0, resonance: 0 }, zh)).toBe('免費');
    expect(priceText({ shards: num(0), cores: 0, resonance: 1 }, en)).toBe('1 resonance');
  });
});

describe('nodeTip (gd §8 item 1)', () => {
  it('gives a buyable node’s name, text, price and action', () => {
    const id = (web.neighbours.get(web.root) ?? [])[0] as string;
    const tip = nodeTip(web, start(0), account, id, zh);
    expect(tip.name).not.toBe('');
    expect(tip.lines.length).toBeGreaterThan(0);
    expect(tip.price).toMatch(/^價格：/);
    expect(tip.action).toBe('點一下購買');
    expect(tip.refund).toBeNull();
  });

  it('gives an owned ranked node its rank and a refund line', () => {
    const id = 'fire.center.alpha.r1';
    const progress = buy(web, start(0), account, id);
    const tip = nodeTip(web, progress, account, id, en);
    expect(tip.rank).toMatch(/^Rank 1\/\d$/);
    expect(tip.action).toBe('Click to buy the next rank');
    expect(tip.refund).toMatch(/^Right-click to refund /);
  });

  it('offers the path for a far node', () => {
    const tip = nodeTip(web, start(0), account, 'fire.center.alpha.alpha-one', en);
    expect(tip.price).toBeNull();
    expect(tip.action).toMatch(/^Not connected yet: click to plan the path, \d+ nodes for /);
  });

  it('gives the price beside 「碎片不足」, the node’s own or the whole path’s', () => {
    const poor = { ...start(0), wallet: { shards: num(0), cores: 0, resonance: 0 } };
    const next = (web.neighbours.get(web.root) ?? [])[0] as string;
    const near = nodeTip(web, poor, account, next, zh);
    expect(near.action).toBe('碎片不足');
    expect(near.price).toMatch(/^價格：\d/);
    const far = nodeTip(web, poor, account, 'fire.center.alpha.alpha-one', zh);
    expect(far.action).toMatch(/碎片不足$/);
    expect(far.price).toMatch(/^整條路徑 \d+ 個節點，共需 /);
    // Not for a refusal that money does not fix.
    expect(nodeTip(web, start(0), account, CRIT_CORE, en).price).toBeNull();
  });

  it('says why a gated node cannot be bought', () => {
    const tip = nodeTip(web, start(0), account, CRIT_CORE, en);
    expect(tip.action).toBe(refusalText(planClick(web, start(0), account, CRIT_CORE) as never, en));
  });
});

describe('the node card under a price factor (E17; Hoshi’s 照原價退)', () => {
  const STAR = 'outer.greed.main.star';
  const STEP = 'outer.greed.alpha.r3';
  const nodes = web.nodes.map((node): WebNode =>
    node.id === STAR ? { ...node, priceFactor: 1.5 } : node,
  );
  const priced: AssembledWeb = { ...web, nodes, byId: new Map(nodes.map((n) => [n.id, n])) };
  /** The ★ and its route (12 step purchases) bought from start(30). */
  const owned = buyPath(priced, start(30), account, STAR);

  it('prices the next rank × 1.5 and refunds a rank bought under it at today’s price', () => {
    expect(nodeTip(web, owned, account, STEP, en).price).toBe('Price: 7 shards');
    const before = nodeTip(priced, owned, account, STEP, en);
    expect(before.price).toBe('Price: 10.5 shards');
    expect(before.price).toBe(`Price: ${priceText(nextPrice(priced, owned, STEP), en)}`);
    expect(planClick(priced, owned, account, STEP)).toEqual({
      kind: 'buy',
      id: STEP,
      price: nextPrice(priced, owned, STEP),
    });
    const after = buy(priced, owned, account, STEP);
    const tip = nodeTip(priced, after, account, STEP, en);
    expect(tip.price).toBe('Price: 11.6 shards');
    // The refund is today's price of the rank (7), not the 10.5 it paid.
    expect(tip.refund).toBe('Right-click to refund 7 shards');
    expect(tip.refund).toBe(nodeTip(web, after, account, STEP, en).refund);
    expect(tip.refund).toBe(
      `Right-click to refund ${priceText(refundPreview(priced, after, account, STEP).refund, en)}`,
    );
    const zhTip = nodeTip(priced, after, account, STEP, zh);
    expect([zhTip.price, zhTip.refund]).toEqual(['價格：11.6 碎片', '右鍵退點，返還 7 碎片']);
    // The ★'s own card: its line after its description, and its 3 cores back on a refund.
    const star = nodeTip(priced, after, account, STAR, zh);
    expect(star.lines).toEqual([
      '測試用的關鍵天賦，沒有效果。',
      '擁有時：天賦節點的碎片價格 +50%（退點只退原價，多付的在全部洗點時退回）',
    ]);
    expect(nodeTip(priced, after, account, STAR, en).lines[1]).toBe(
      'While owned: talent shard prices +50% (a refund returns the base price; the rest comes back with Refund all)',
    );
    expect(star.refund).toBe('右鍵退點，返還 3 核心');
  });

  it('gives the factored price beside 「碎片不足」 and on a planned path', () => {
    const poor = { ...owned, wallet: { shards: num(7), cores: 0, resonance: 0 } };
    const near = nodeTip(priced, poor, account, STEP, en);
    expect([near.action, near.price]).toEqual(['Not enough shards', 'Price: 10.5 shards']);
    expect(nodeTip(web, poor, account, STEP, en).action).toBe('Click to buy');
    const far = planClick(priced, owned, account, 'outer.greed.alpha.r4');
    const path = planPath(priced, owned, account, 'outer.greed.alpha.r4');
    expect(far).toMatchObject({ kind: 'path', ids: [STEP, 'outer.greed.alpha.r4'] });
    if (far.kind === 'path' && path.ok) expect(far.price).toEqual(path.price);
    if (far.kind === 'path') expect(priceText(far.price, en)).toBe('22.1 shards');
  });
});

describe('slotBar (gd §2.3, §8 item 11)', () => {
  it('shows 2 empty fusion slots, 3 after 奇點, and 2 keystone slots', () => {
    const bar = slotBar(web, start(0), account, en);
    expect(bar.fusions).toHaveLength(2);
    expect(bar.keystones).toHaveLength(2);
    expect(bar.fusions.every((slot) => slot.id === null && slot.refund === null)).toBe(true);
    expect(slotBar(web, start(0), { singularityBeaten: true }, en).fusions).toHaveLength(3);
  });

  it('fills a slot with an owned core, whose click refunds it and its branch', () => {
    const gate = critGate();
    const withCore = buy(web, gate, account, CRIT_CORE);
    const withRank = buy(web, withCore, account, 'fusion.fire.crit.r1');
    const bar = slotBar(web, withRank, account, zh);
    const slot = bar.fusions[0];
    expect(slot?.id).toBe(CRIT_CORE);
    expect(slot?.name).toMatch(/「.+」$/);
    expect(slot?.refund?.dropped).toEqual([CRIT_CORE, 'fusion.fire.crit.r1']);
    expect(toNumber(slot?.refund?.refund.shards ?? num(0))).toBeGreaterThan(0);
    expect(bar.fusions[1]?.id).toBeNull();
  });
});

describe('spokeText (gd §2.3)', () => {
  it('writes 「中心 8/8・暴擊 6/6」, and the fusion’s name once its core is owned', () => {
    const gate = critGate();
    const model = webModel(web, layout, gate, account);
    const spoke = model.spokes.find((s) => s.outer === 'crit');
    expect(spoke?.gate.unlocked).toBe(true);
    if (spoke === undefined) return;
    expect(spokeText(web, spoke, zh)).toBe(
      `中心 ${spoke.gate.center}/8・暴擊 ${spoke.gate.outer}/6`,
    );
    const owned = webModel(web, layout, buy(web, gate, account, CRIT_CORE), account);
    const done = owned.spokes.find((s) => s.outer === 'crit');
    expect(done?.owned).toBe(true);
    if (done !== undefined) expect(spokeText(web, done, en)).toBe('Fire Crit');
  });
});

describe('the prestige', () => {
  const at = (cycleBest: number, extra: Partial<CharacterProgress> = {}): CharacterProgress => ({
    ...start(Math.max(cycleBest, 33)),
    cycleBest,
    ...extra,
  });

  it('offers a prestige from wave 30 with the 迴響 it pays and the damage it holds', () => {
    expect(prestigeOffer(at(29))).toBeNull();
    expect(prestigeOffer(at(30))).toEqual({ resonance: 11, damagePercent: 55, cycleBest: 30 });
    // The damage reads the 迴響 earned in total, this prestige's included.
    expect(prestigeOffer(at(40, { resonanceEarned: 11 }))).toEqual({
      resonance: 58,
      damagePercent: 345,
      cycleBest: 40,
    });
  });

  it('says what resets, what is kept and what it pays, in both locales', () => {
    const offer = prestigeOffer(at(30));
    if (offer === null) throw new Error('no offer at wave 30');
    expect(prestigeLines(offer, en)).toEqual([
      "Resets this character's talents (fusion cores included), shards, cores and this cycle's best wave (30).",
      'Keeps the all-time best wave and the outers it revealed.',
      'You gain 11 resonance: damage +55% for good, and 1 resonance buys each ascendancy node.',
    ]);
    expect(prestigeLines(offer, zh)[2]).toBe(
      '得到 11 迴響：永久傷害 +55%，每個昇華節點花 1 迴響。',
    );
  });

  it('asks for 1 of the 2 ascendancies after a prestige, then names the chosen one', () => {
    expect(ascendancyLine(web, at(30), en)).toBeNull();
    expect(ascendancyLine(web, at(0, { prestiges: 1 }), en)).toBe(
      'Choose 1 of 2 ascendancies: buy its first node with resonance',
    );
    const chosen = ascendancyLine(web, at(0, { prestiges: 1, ascendancy: 'path-one' }), zh);
    expect(chosen?.startsWith('昇華：')).toBe(true);
    expect(chosen).not.toContain('web.asc.');
    // 熔核's registered web has no ascendancies yet: no line.
    const real = assembleWeb(loadContent(), 'fire', FULL_SCOPE);
    if (real.boards.every((board) => board.kind !== 'asc')) {
      expect(ascendancyLine(real, at(0, { prestiges: 1 }), en)).toBeNull();
    }
  });

  it('makes the chosen chain buyable with 迴響 and the other refused after a prestige', () => {
    let progress: CharacterProgress = {
      ...start(30),
      prestiges: 1,
      wallet: { ...RICH, resonance: 3 },
    };
    const route = planPath(web, progress, account, 'fire.asc.path-one.n1');
    if (!route.ok) throw new Error('no route to the ascendancy');
    for (const id of route.ids.slice(0, -1)) progress = buy(web, progress, account, id);
    const model = (p: CharacterProgress) =>
      new Map(webModel(web, layout, p, account).nodes.map((node) => [node.id, node]));
    expect(model(progress).get('fire.asc.path-one.n1')?.state).toBe('buyable');
    expect(model(progress).get('fire.asc.path-two.n1')?.state).toBe('buyable');
    progress = buy(web, progress, account, 'fire.asc.path-one.n1');
    const after = model(progress);
    expect(after.get('fire.asc.path-one.n2')?.state).toBe('buyable');
    expect(after.get('fire.asc.path-two.n1')?.check).toMatchObject({
      ok: false,
      reason: 'otherAscendancy',
    });
  });
});

describe('legacyLine (傳承)', () => {
  it('writes the parts held, and nothing without any', () => {
    expect(legacyLine({ shardMore: 0, damageMore: 0, startWaveFloor: 1 }, zh)).toBeNull();
    expect(legacyLine({ shardMore: 0.1, damageMore: 0.155, startWaveFloor: 10 }, zh)).toBe(
      '傳承：傷害 +16%・碎片 +10%・可從第 10 波開始',
    );
  });
});

describe('搜尋 and 外盤篩選 (searchMatches, outerMatches, highlightOf)', () => {
  const real = assembleWeb(loadContent(), 'fire', FULL_SCOPE);
  const enReal = fixtureLookups().en;

  it('finds nothing for a blank query, and only nodes whose text holds every word', () => {
    expect(searchMatches(real, '   ', enReal)).toBeNull();
    const found = searchMatches(real, 'damage', enReal);
    expect(found).not.toBeNull();
    expect(found?.size).toBeGreaterThan(0);
    expect(searchMatches(real, 'zzzz-no-such-word', enReal)?.size).toBe(0);
  });

  it('lights an outer board and its fusion, and intersects the two filters', () => {
    const poison = outerMatches(real, 'poison');
    expect(poison.size).toBeGreaterThan(0);
    for (const id of poison) {
      const board = real.byId.get(id)?.board ?? '';
      expect(board === 'outer.poison' || /^fusion\..+\.poison$/.test(board), id).toBe(true);
    }
    const some = new Set([...poison].slice(0, 2));
    expect(highlightOf(null, null)).toBeNull();
    expect(highlightOf(some, null)).toBe(some);
    expect(highlightOf(null, poison)).toBe(poison);
    expect(highlightOf(new Set(['nope', ...some]), poison)).toEqual(some);
  });
});
