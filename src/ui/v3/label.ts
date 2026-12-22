/**
 * A node's name as the web panel writes it under the badge (docs/v3/game-design-v3.md §3). Near,
 * nodes stand about 85 px apart, so a name drops its bracketed note (the tooltip keeps it), then
 * takes the largest size that fits one line, else two lines broken where they balance best. The
 * drawing is a plain string, so widths are estimates in em. Pure.
 */

export interface NodeLabel {
  readonly lines: readonly string[];
  /** The text's size in screen px. */
  readonly px: number;
}

/** The widest line that clears the badges beside it, in screen px. */
export const LABEL_WIDTH = 92;

/** The sizes tried on one line, largest first; two lines take the last. */
const SIZES = [12, 11, 10] as const;
const SMALLEST = 10;

const NOTE = /\s*(?:（[^）]*）|\([^)]*\))/gu;
/** Han, kana and full-width marks: one em wide, and a line may break between two of them. */
const IDEOGRAPH = /[\u3000-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uff00-\uffef]/u;
const HANGUL = /[\u1100-\u11ff\u3130-\u318f\uac00-\ud7af]/u;
const HIRAGANA = /[\u3041-\u309f]/u;
const KATAKANA = /[\u30a0-\u30ff]/u;
/** A quoted title's opening mark; a break before it is the best one. */
const TITLE = /[「『“„«"]/u;
const TITLE_BONUS = -1.5;
/** What ends no line, and what starts none (closing marks, small kana, the long-vowel mark). */
const NO_END = /[「『（《„«]/u;
const NO_START = /[」』）》”»、。，！？；：:;!?・ーぁぃぅぇぉっゃゅょァィゥェォッャュョ]/u;

/** The estimated width of `text`, in em. */
export function textEm(text: string): number {
  let em = 0;
  for (const char of text) {
    if (IDEOGRAPH.test(char) || HANGUL.test(char)) em += 1;
    else if (/\s/u.test(char)) em += 0.28;
    else if (/\p{Lu}/u.test(char)) em += 0.68;
    else if (/[\p{L}\p{N}]/u.test(char)) em += 0.56;
    else em += 0.4;
  }
  return em;
}

/** `name` for under a node: without its bracketed note, on one line where it fits, else on two. */
export function nodeLabel(name: string): NodeLabel {
  const text = name.replace(NOTE, '').trim() || name;
  const em = textEm(text);
  const px = SIZES.find((size) => em * size <= LABEL_WIDTH);
  if (px !== undefined) return { lines: [text], px };
  return { lines: inTwo(text), px: SMALLEST };
}

/** `text` broken in two where the wider line is narrowest, or whole when it has no place to break. */
function inTwo(text: string): readonly string[] {
  const chars = [...text];
  let best: { readonly cost: number; readonly lines: readonly string[] } | null = null;
  for (let i = 1; i < chars.length; i++) {
    const cost = breakCost(chars[i - 1] as string, chars[i] as string);
    if (cost === null) continue;
    const head = chars.slice(0, i).join('').trim();
    const tail = chars.slice(i).join('');
    // French sets « off with a space, which must not part it from its title.
    if (NO_END.test(head.slice(-1))) continue;
    const total = Math.max(textEm(head), textEm(tail)) + cost;
    if (best === null || total < best.cost) best = { cost: total, lines: [head, tail] };
  }
  return best?.lines ?? [text];
}

/**
 * What a break between two characters costs next to the widths, in em; null where none may be.
 * Before a quoted title is best. Latin, Cyrillic and Korean break at spaces and hyphens; Chinese
 * and Japanese anywhere, where a word more likely starts being cheaper.
 */
function breakCost(before: string, after: string): number | null {
  if (NO_END.test(before) || NO_START.test(after)) return null;
  if (/[\s-]/u.test(before)) return TITLE.test(after) ? TITLE_BONUS : 0;
  if (!IDEOGRAPH.test(before)) return null;
  if (TITLE.test(after)) return TITLE_BONUS;
  if (!IDEOGRAPH.test(after)) return null;
  if (HIRAGANA.test(before)) return HIRAGANA.test(after) ? 3 : 0.3;
  if (KATAKANA.test(before)) return KATAKANA.test(after) ? 4 : HIRAGANA.test(after) ? 1.5 : 0.8;
  return HIRAGANA.test(after) ? 3 : KATAKANA.test(after) ? 0.8 : 1.5;
}
