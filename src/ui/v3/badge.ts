/**
 * The web panel's node badges: every node a hexagon sized by its tier, its frame coloured by its
 * state, with a small code-drawn icon of what it does inside. The icon comes from the node's first
 * modifier (the stat its name comes from, src/ui/web/names.ts nodeName): a stat family's glyph,
 * or for damage the glyph of its tag or its board's school. Pure: strings of SVG markup.
 */

import type { CharacterId, OuterId } from '../../data/sources';
import type { Modifier, StatId } from '../../data/stats';
import type { AppliedAilment, ConversionTarget, EffectSpec } from '../../data/triggers';
import type { DamageTag } from '../../data/tags';
import type { AssembledWeb, ShapeId, WebNode, WebNodeKind } from '../../data/web/types';

/** A stat family's glyph, a school's (an outer skin's shape), or the signature's gem. */
export type IconId =
  | ShapeId
  | 'power'
  | 'speed'
  | 'crit'
  | 'area'
  | 'count'
  | 'duration'
  | 'life'
  | 'guard'
  | 'pierce'
  | 'frost'
  | 'weaken'
  | 'special'
  | 'gem';

type Family = Exclude<IconId, ShapeId | 'power' | 'special' | 'gem'> | 'damage' | 'coin' | ShapeId;

/** Each stat's family; 'damage' takes its tag's or its board's glyph. */
const FAMILY: Readonly<Record<StatId, Family>> = {
  damage: 'damage',
  attackSpeed: 'speed',
  projectileCount: 'count',
  critChance: 'crit',
  critMultiplier: 'crit',
  critAlways: 'crit',
  igniteChance: 'flame',
  igniteAlways: 'flame',
  burnDamage: 'flame',
  burnDuration: 'duration',
  burnMaxStacks: 'count',
  chainCount: 'count',
  chainRetention: 'arc',
  chainRange: 'area',
  maxLife: 'life',
  projectileSpeed: 'speed',
  shardGain: 'coin',
  coreGain: 'coin',
  poisonChance: 'bubble',
  poisonDamage: 'bubble',
  poisonDuration: 'duration',
  poisonAlways: 'bubble',
  bleedChance: 'trail',
  bleedDamage: 'trail',
  bleedDuration: 'duration',
  bleedAlways: 'trail',
  bleedStationaryMult: 'trail',
  shockChance: 'arc',
  shockEffect: 'arc',
  shockMaxStacks: 'count',
  shockDuration: 'duration',
  shockAlways: 'arc',
  frostOnHit: 'frost',
  frostSlowCap: 'frost',
  freezeDuration: 'duration',
  shatterDamage: 'crystal',
  shatterRadius: 'area',
  frozenDamageTaken: 'frost',
  auraRadius: 'area',
  orbitCount: 'count',
  contactDamageTaken: 'guard',
  lifeRegen: 'life',
  extraLives: 'life',
  dashRepel: 'guard',
  bossHoldSec: 'duration',
  bulletDodgeSec: 'guard',
  bulletDodgeCombo: 'guard',
  orbitBlocksBullets: 'guard',
  reflectBullets: 'guard',
  shieldPoolSec: 'guard',
  ignoreShield: 'pierce',
  ignoreArmour: 'pierce',
  ailmentOnBlock: 'guard',
  enemyRegen: 'weaken',
  toughDropMult: 'coin',
  treasureRate: 'coin',
  barrageCount: 'count',
  areaSize: 'area',
  bombRadius: 'area',
  spreadRadius: 'area',
  droneSpeed: 'speed',
  summonDuration: 'duration',
  barragePierce: 'pierce',
  barrageSplit: 'count',
  comboCap: 'count',
  orbitSpeed: 'speed',
  thornsArea: 'area',
  walletWeight: 'coin',
  interestRate: 'coin',
  bonusWaveInterest: 'coin',
  shardExponent: 'coin',
};

/** A damage tag's glyph, in priority order; tags not listed fall back to the board's. */
const TAG_GLYPH: readonly (readonly [DamageTag, IconId])[] = [
  ['burn', 'flame'],
  ['poison', 'bubble'],
  ['bleed', 'trail'],
  ['cold', 'crystal'],
  ['lightning', 'arc'],
  ['chain', 'arc'],
  ['minion', 'drone'],
  ['thorns', 'spike'],
  ['aura', 'ring'],
  ['orbit', 'ring'],
  ['projectile', 'bullet'],
  ['crit', 'crit'],
  ['area', 'area'],
  ['zone', 'area'],
];

/** Each character's school glyph: its center board's and its ascendancies'. */
export const CHARACTER_GLYPH: Readonly<Record<CharacterId, ShapeId>> = {
  fire: 'flame',
  ice: 'crystal',
  lightning: 'arc',
  summon: 'drone',
};

/** The glyph of a board's school: the character's, an outer's skin, a fusion's outer; the hub's is plain power. */
export function boardGlyph(web: AssembledWeb, board: string): IconId {
  if (board === 'hub') return 'power';
  const outer = board.startsWith('outer.')
    ? board.slice('outer.'.length)
    : board.startsWith('fusion.')
      ? board.split('.').at(-1)
      : undefined;
  if (outer !== undefined) {
    return web.outers.get(outer as OuterId)?.skin.shape ?? 'power';
  }
  return CHARACTER_GLYPH[web.character];
}

/** An ailment's or a conversion target's glyph. */
const AILMENT_GLYPH: Readonly<Record<AppliedAilment | ConversionTarget, IconId>> = {
  burn: 'flame',
  poison: 'bubble',
  bleed: 'trail',
  shock: 'arc',
  cold: 'crystal',
  lightning: 'arc',
};

/** A trigger effect's glyph. */
const EFFECT_GLYPH: Readonly<
  Record<Exclude<EffectSpec['kind'], 'applyAilment' | 'spreadAilment'>, IconId>
> = {
  nova: 'area',
  explode: 'area',
  detonate: 'area',
  groundZone: 'area',
  pull: 'area',
  push: 'area',
  projectiles: 'bullet',
  chainBolt: 'arc',
  slashLine: 'slash',
  spawnDrone: 'drone',
  repeatAttack: 'count',
  comboStack: 'afterimage',
  execute: 'pierce',
  heal: 'life',
  shield: 'guard',
  gainShards: 'coin',
  coinHit: 'coin',
  interest: 'coin',
  spendShards: 'coin',
  addFrost: 'frost',
  thaw: 'frost',
  buff: 'power',
};

/** A modifier's glyph: its stat family's, or for damage its tag's or its board's school. */
function modifierGlyph(web: AssembledWeb, node: WebNode, mod: Modifier): IconId {
  const family = FAMILY[mod.stat];
  if (family !== 'damage') return family;
  const tags: readonly string[] = mod.tags ?? [];
  for (const [tag, glyph] of TAG_GLYPH) if (tags.includes(tag)) return glyph;
  return boardGlyph(web, node.board);
}

/**
 * A node's icon. The signature is a gem. A ranked node shows its first modifier (the stat its
 * name comes from); any other node what it mainly does: its first trigger's first effect, its
 * conversion, its first modifier, else a keystone's rule spark or its board's school.
 */
export function nodeIcon(web: AssembledWeb, node: WebNode): IconId {
  if (node.kind === 'signature') return 'gem';
  const { modifiers, triggers, conversions, rules } = node.effects;
  const mod = modifiers[0];
  if (node.kind !== 'ranked') {
    const effect = triggers[0]?.do[0];
    if (effect !== undefined) {
      return effect.kind === 'applyAilment' || effect.kind === 'spreadAilment'
        ? AILMENT_GLYPH[effect.ailment]
        : EFFECT_GLYPH[effect.kind];
    }
    const conversion = conversions[0];
    if (conversion !== undefined) return AILMENT_GLYPH[conversion.to];
  }
  if (mod !== undefined) return modifierGlyph(web, node, mod);
  if (rules.length > 0 && (node.kind === 'keystone' || node.kind === 'ascFinal')) return 'special';
  return boardGlyph(web, node.board);
}

/** The badge's tier: its hexagon's radius in layout units (nodes stand about 100 apart). */
export type Tier = 'minor' | 'notable' | 'keystone' | 'signature';

export const TIER_OF: Readonly<Record<WebNodeKind, Tier>> = {
  signature: 'signature',
  ranked: 'minor',
  entry: 'minor',
  mastery: 'minor',
  might: 'minor',
  notable: 'notable',
  threshold: 'notable',
  core: 'notable',
  asc: 'notable',
  keystone: 'keystone',
  ascFinal: 'keystone',
};

export const TIER_RADIUS: Readonly<Record<Tier, number>> = {
  minor: 27,
  notable: 35,
  keystone: 42,
  signature: 54,
};

export const KEYSTONE_GOLD = '#f0c75e';

const n = (value: number): string => String(Math.round(value * 10) / 10 || 0);

/** A pointy-top hexagon's points at radius r. */
export function hexPoints(r: number): string {
  const points: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 3;
    points.push(`${n(r * Math.cos(a))},${n(r * Math.sin(a))}`);
  }
  return points.join(' ');
}

/** `#rrggbb` mixed toward `#rrggbb` by t (0 keeps a). */
export function mix(a: string, b: string, t: number): string {
  const pa = Number.parseInt(a.slice(1), 16);
  const pb = Number.parseInt(b.slice(1), 16);
  let out = 0;
  for (const shift of [16, 8, 0]) {
    const ca = (pa >> shift) & 255;
    const cb = (pb >> shift) & 255;
    out |= Math.round(ca + (cb - ca) * t) << shift;
  }
  return `#${out.toString(16).padStart(6, '0')}`;
}

/** A skin shape's glyph, `r` units wide (the collapsed outer circles' icons too). */
export function iconSvg(shape: ShapeId, r: number, color: string, hole = '#161b27'): string {
  const s = (v: number): string => n(v * r);
  const line = `stroke="${color}" stroke-width="${s(0.18)}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  switch (shape) {
    case 'flame': {
      const p = (pts: readonly number[]): string => pts.map((v) => s(v)).join(' ');
      const outer = `M${p([0, -1])} C ${p([0.45, -0.55, 0.85, -0.15, 0.75, 0.35])} C ${p([0.65, 0.8, 0.3, 1, 0, 1])} C ${p([-0.3, 1, -0.65, 0.8, -0.75, 0.35])} C ${p([-0.8, 0, -0.55, -0.25, -0.35, -0.45])} C ${p([-0.35, -0.15, -0.2, 0, -0.05, 0.05])} C ${p([-0.1, -0.4, 0, -0.7, 0, -1])} Z`;
      const inner = `M${p([0, 0.15])} C ${p([0.25, 0.35, 0.4, 0.5, 0.3, 0.72])} C ${p([0.2, 0.9, -0.2, 0.9, -0.3, 0.72])} C ${p([-0.38, 0.5, -0.2, 0.38, 0, 0.15])} Z`;
      return `<path d="${outer}" fill="${color}"/><path d="${inner}" fill="${hole}" opacity="0.55"/>`;
    }
    case 'bubble':
      return `<circle cx="${s(-0.3)}" cy="${s(0.2)}" r="${s(0.55)}" ${line}/><circle cx="${s(0.5)}" cy="${s(-0.4)}" r="${s(0.35)}" ${line}/>`;
    case 'trail':
      return `<path d="M${s(-1)} 0 Q ${s(-0.5)} ${s(-0.7)} 0 0 T ${s(1)} 0" ${line}/>`;
    case 'arc':
      return `<path d="M${s(-0.3)} ${s(-1)} L ${s(0.3)} ${s(-0.1)} L ${s(-0.3)} ${s(0.1)} L ${s(0.3)} ${s(1)}" ${line}/>`;
    case 'afterimage':
      return `<circle cx="${s(-0.35)}" r="${s(0.5)}" ${line} opacity="0.5"/><circle cx="${s(0.35)}" r="${s(0.5)}" fill="${color}"/>`;
    case 'slash':
      return `<path d="M${s(-0.9)} ${s(0.9)} L ${s(0.9)} ${s(-0.9)}" ${line}/>`;
    case 'crystal':
      return `<path d="M0 ${s(-1)} L ${s(0.55)} 0 L 0 ${s(1)} L ${s(-0.55)} 0 Z" fill="${color}"/>`;
    case 'ring':
      return `<circle r="${s(0.75)}" ${line}/>`;
    case 'spike':
      return `<path d="M0 ${s(-1)} L ${s(0.8)} ${s(0.8)} L ${s(-0.8)} ${s(0.8)} Z" fill="${color}"/>`;
    case 'drone':
      return `<rect x="${s(-0.6)}" y="${s(-0.4)}" width="${s(1.2)}" height="${s(0.8)}" fill="${color}"/><circle cy="${s(-0.75)}" r="${s(0.2)}" fill="${color}"/>`;
    case 'bullet':
      return `<rect x="${s(-0.3)}" y="${s(-0.9)}" width="${s(0.6)}" height="${s(1.8)}" rx="${s(0.3)}" fill="${color}"/>`;
    case 'coin':
      return `<circle r="${s(0.8)}" fill="${color}"/><circle r="${s(0.45)}" ${line} stroke="${hole}"/>`;
  }
}

/** A node icon's glyph, `r` units from its centre to its edge, in `color` on a `hole` fill. */
export function glyphSvg(icon: IconId, r: number, color: string, hole: string): string {
  const s = (v: number): string => n(v * r);
  const line = (w = 0.17): string =>
    `stroke="${color}" stroke-width="${s(w)}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  const star = (points: number, outer: number, inner: number): string => {
    const out: string[] = [];
    for (let i = 0; i < points * 2; i++) {
      const radius = i % 2 === 0 ? outer : inner;
      const a = -Math.PI / 2 + (i * Math.PI) / points;
      out.push(`${s(radius * Math.cos(a))},${s(radius * Math.sin(a))}`);
    }
    return out.join(' ');
  };
  switch (icon) {
    case 'power':
      return `<path d="M0 ${s(-0.95)} L ${s(0.75)} ${s(0.15)} L ${s(0.28)} ${s(0.15)} L ${s(0.28)} ${s(0.9)} L ${s(-0.28)} ${s(0.9)} L ${s(-0.28)} ${s(0.15)} L ${s(-0.75)} ${s(0.15)} Z" fill="${color}"/>`;
    case 'speed':
      return `<path d="M${s(-0.85)} ${s(-0.7)} L ${s(-0.15)} 0 L ${s(-0.85)} ${s(0.7)} M ${s(0.05)} ${s(-0.7)} L ${s(0.75)} 0 L ${s(0.05)} ${s(0.7)}" ${line(0.2)}/>`;
    case 'crit':
      return `<polygon points="${star(8, 1, 0.38)}" fill="${color}"/>`;
    case 'area':
      return `<circle r="${s(0.85)}" ${line(0.13)}/><circle r="${s(0.5)}" ${line(0.13)}/><circle r="${s(0.17)}" fill="${color}"/>`;
    case 'count':
      return (
        `<circle cx="0" cy="${s(-0.5)}" r="${s(0.3)}" fill="${color}"/>` +
        `<circle cx="${s(-0.52)}" cy="${s(0.4)}" r="${s(0.3)}" fill="${color}"/>` +
        `<circle cx="${s(0.52)}" cy="${s(0.4)}" r="${s(0.3)}" fill="${color}"/>`
      );
    case 'duration':
      return `<path d="M${s(-0.6)} ${s(-0.9)} L ${s(0.6)} ${s(-0.9)} L ${s(-0.6)} ${s(0.9)} L ${s(0.6)} ${s(0.9)} Z" ${line(0.15)}/><path d="M${s(-0.3)} ${s(0.75)} L ${s(0.3)} ${s(0.75)} L 0 ${s(0.3)} Z" fill="${color}"/>`;
    case 'life':
      return `<path d="M${s(-0.3)} ${s(-0.9)} H ${s(0.3)} V ${s(-0.3)} H ${s(0.9)} V ${s(0.3)} H ${s(0.3)} V ${s(0.9)} H ${s(-0.3)} V ${s(0.3)} H ${s(-0.9)} V ${s(-0.3)} H ${s(-0.3)} Z" fill="${color}"/>`;
    case 'guard':
      return `<path d="M0 ${s(-0.95)} L ${s(0.8)} ${s(-0.6)} L ${s(0.65)} ${s(0.3)} L 0 ${s(0.95)} L ${s(-0.65)} ${s(0.3)} L ${s(-0.8)} ${s(-0.6)} Z" ${line(0.16)}/><path d="M0 ${s(-0.5)} L 0 ${s(0.5)}" ${line(0.16)}/>`;
    case 'pierce':
      return `<path d="M${s(-0.9)} ${s(0.9)} L ${s(0.7)} ${s(-0.7)}" ${line(0.17)}/><path d="M${s(0.9)} ${s(-0.9)} L ${s(0.1)} ${s(-0.7)} L ${s(0.7)} ${s(-0.1)} Z" fill="${color}"/><path d="M${s(-0.75)} ${s(-0.15)} L ${s(0.15)} ${s(0.75)}" ${line(0.13)} opacity="0.6"/>`;
    case 'frost':
      return `<path d="M0 ${s(-0.95)} V ${s(0.95)} M ${s(-0.82)} ${s(-0.47)} L ${s(0.82)} ${s(0.47)} M ${s(-0.82)} ${s(0.47)} L ${s(0.82)} ${s(-0.47)}" ${line(0.15)}/>`;
    case 'weaken':
      return `<path d="M0 ${s(-0.9)} V ${s(0.6)} M ${s(-0.6)} 0 L 0 ${s(0.7)} L ${s(0.6)} 0" ${line(0.2)}/>`;
    case 'special':
      return `<polygon points="${star(4, 1, 0.3)}" fill="${color}"/><circle r="${s(0.14)}" fill="${hole}"/>`;
    case 'gem':
      return (
        `<polygon points="0,${s(-1)} ${s(0.8)},${s(-0.25)} ${s(0.5)},${s(0.9)} ${s(-0.5)},${s(0.9)} ${s(-0.8)},${s(-0.25)}" fill="${color}"/>` +
        `<polygon points="0,${s(-1)} ${s(0.3)},${s(-0.25)} 0,${s(0.9)} ${s(-0.3)},${s(-0.25)}" fill="#ffffff" opacity="0.45"/>` +
        `<path d="M${s(-0.8)} ${s(-0.25)} H ${s(0.8)}" stroke="#ffffff" stroke-width="${s(0.06)}" opacity="0.6"/>`
      );
    default:
      return iconSvg(icon, r, color, hole);
  }
}

/** How a badge is lit: its state's frame, fill, icon and glow. */
export type BadgeState = 'owned' | 'maxed' | 'buyable' | 'blocked' | 'far';

const DARK = '#121826';
const FAR = '#0f131c';

/**
 * A node's badge centred on its position: a hexagon of its tier's radius filled and framed by its
 * state in `color` (its board's), a notable's inner frame, a keystone's gold rim, a faint glow
 * around an owned one, and its icon inside; `outline` replaces the frame's colour (a planned path).
 */
export function badgeSvg(
  tier: Tier,
  state: BadgeState,
  color: string,
  icon: IconId,
  outline?: string,
): string {
  const r = TIER_RADIUS[tier];
  const lit = state === 'owned' || state === 'maxed';
  const frame =
    outline ?? (lit || state === 'buyable' ? color : state === 'blocked' ? '#3d465c' : '#2c3344');
  const fill = lit ? mix(color, DARK, 0.62) : state === 'far' ? FAR : DARK;
  const glyph = lit
    ? mix(color, '#ffffff', 0.55)
    : state === 'buyable'
      ? color
      : state === 'blocked'
        ? '#5d6680'
        : '#3e465a';
  const width = lit ? 5 : state === 'buyable' ? 4 : 3;
  const parts: string[] = [];
  if (lit) {
    parts.push(
      `<polygon class="v3p-glow" points="${hexPoints(r + 9)}" fill="${color}" opacity="0.15"/>`,
      `<polygon points="${hexPoints(r + 4)}" fill="${color}" opacity="0.22"/>`,
    );
  }
  if (tier === 'keystone') {
    parts.push(
      `<polygon points="${hexPoints(r + 6)}" fill="${FAR}" stroke="${lit ? KEYSTONE_GOLD : mix(KEYSTONE_GOLD, DARK, 0.55)}" stroke-width="4"/>`,
    );
  }
  parts.push(
    `<polygon class="v3p-badge" points="${hexPoints(r)}" fill="${fill}" stroke="${frame}" stroke-width="${width}"/>`,
  );
  if (tier === 'notable' || tier === 'signature') {
    parts.push(
      `<polygon points="${hexPoints(r - 7)}" fill="none" stroke="${frame}" stroke-width="2" opacity="${lit ? 0.7 : 0.45}"/>`,
    );
  }
  const glyphR = tier === 'signature' ? r * 0.55 : r * 0.5;
  parts.push(glyphSvg(icon, glyphR, glyph, fill));
  return parts.join('');
}

/** A ranked node's rank pips, a row of dots `y` units under its centre: filled up to `rank`. */
export function pipsSvg(rank: number, maxRank: number, y: number, color: string): string {
  const gap = 11;
  const start = (-(maxRank - 1) * gap) / 2;
  const parts: string[] = [];
  for (let i = 0; i < maxRank; i++) {
    const on = i < rank;
    parts.push(
      `<circle class="v3p-pip" cx="${n(start + i * gap)}" cy="${n(y)}" r="3.6" fill="${on ? color : '#141a26'}" stroke="${on ? color : '#4a536b'}" stroke-width="1.4"/>`,
    );
  }
  return parts.join('');
}
