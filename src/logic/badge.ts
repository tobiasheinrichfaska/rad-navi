// Counter badge on a ring piece (`WheelNav` prop `badge`): the pure part. The app gives a short text
// per node; this file cleans it, cuts it for the small pill and decides where the pill sits and
// whether it fits at all. No DOM, no colours (those live in `src/ui`).

import { fontSizeForRay } from './ring.ts';
import type { NavNode } from './tree.ts';
import type { Wedge } from './wheel.ts';

/** Visible characters (graphemes) in the pill; a longer text is cut and ends with `…`. */
export const BADGE_MAX_CHARS = 3;
/** Font size and height of the pill (px, in the wheel's drawing units). */
export const BADGE_FONT = 11;
export const BADGE_HEIGHT = 16;
/** Room the name keeps at least (px along the ray) next to the pill; below it the pill is not drawn. */
const MIN_NAME_ROOM = 36;
/** Smallest name size (px) the pill may push a name down to; below it the pill is not drawn. */
export const MIN_NAME_FONT = 9;

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : undefined;

/** Most code points a badge keeps (spaces included); the cut falls on a character boundary. */
const MAX_CODEPOINTS = 64;
/** Most code points one character (grapheme) keeps; the longest RGI emoji sequence has 10 (a family with four skin tones, not RGI, 11), so they stay whole. */
const MAX_PER_GRAPHEME = 12;
/** Most combining marks (`\p{M}`) one character keeps, so a stack of them stays inside the pill. */
const MAX_MARKS = 4;

/** Variation selectors and U+034F: marks that draw nothing, not counted against `MAX_MARKS`. */
const NO_DRAW_MARK = /^[\u034F\uFE00-\uFE0F\u{E0100}-\u{E01EF}]$/u;
/** Control characters, unassigned, private use, lone surrogates: never kept, not even inside a character. */
const NEVER = /^[\p{Cc}\p{Cn}\p{Co}\p{Cs}]$/u;
/**
 * One code point of a character that draws nothing: the classes named in the definition at
 * `cleanBadge` (whitespace, `Default_Ignorable_Code_Point`, `Cc`, `Cn`, `Co`, `Cs`, `\p{M}`, U+2800,
 * U+FFF9 to U+FFFB). Format characters that do draw (the Arabic number signs) are not in it.
 */
const BLANK =
  /^[\s\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cn}\p{Co}\p{Cs}\p{M}\u2800\uFFF9-\uFFFB]$/u;
const TAG = /^[\u{E0020}-\u{E007F}]$/u;
/** Whitespace, but not U+FEFF (zero width: nothing, not a space). */
const SPACE = /^[^\S\uFEFF]$/u;
/** Fallback only: marks, joiners, skin tones, tag characters, Thai/Lao sara am, Hangul vowel/final jamo. */
const EXTEND =
  /^[\p{M}\u200C\u200D\u{1F3FB}-\u{1F3FF}\u{E0020}-\u{E007F}\u0E33\u0EB3\u1160-\u11FF\uD7B0-\uD7FF]$/u;
/** Fallback only: prepended format characters (Arabic number signs ...) stick to the character after them. */
const PREPEND = /^[\u0600-\u0605\u06DD\u070F\u08E2\u{110BD}\u{110CD}]$/u;
/** Fallback only: characters nothing sticks to (control, line/paragraph separators, format characters except joiners). */
const CONTROL = /^[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]$/u;
/** Fallback only: what a zero-width joiner joins to. */
const PICTOGRAPH = /^\p{Extended_Pictographic}$/u;
const REGIONAL = /^[\u{1F1E6}-\u{1F1FF}]$/u;

/**
 * Characters the way a reader sees them, one at a time (lazy: a huge text is read only as far as
 * needed): graphemes with `Intl.Segmenter`, else a small stand-in (marks, joiners, skin tones, tag
 * characters, sara am and Hangul vowel/final jamo stick to the character before, so do the code points
 * after a prepended Arabic number sign, a pictograph sticks after a joiner, flags are pairs, control
 * characters stand alone). The stand-in does not know
 * Indic conjuncts (consonant + virama + consonant) and Hangul initial-consonant runs: without
 * `Intl.Segmenter` Devanagari and similar scripts count finer.
 */
function* graphemes(text: string): Generator<string> {
  if (segmenter) {
    for (const s of segmenter.segment(text)) yield s.segment;
    return;
  }
  let cur = '';
  let joined = false; // the last code point is a zero-width joiner
  let prepended = false; // the last code point is a prepended format character
  let curControl = false; // cur is one control character, which nothing sticks to
  let lone = false; // cur is one regional indicator, waiting for its partner
  for (const ch of text) {
    const control = CONTROL.test(ch) && !EXTEND.test(ch) && !PREPEND.test(ch);
    const pair = lone && REGIONAL.test(ch);
    const sticks =
      !control &&
      !curControl &&
      (prepended || pair || EXTEND.test(ch) || (joined && PICTOGRAPH.test(ch)));
    if (cur !== '' && !sticks) {
      yield cur;
      cur = '';
    }
    lone = cur === '' ? REGIONAL.test(ch) : false;
    curControl = control;
    cur += ch;
    joined = ch === '\u200D';
    prepended = PREPEND.test(ch);
  }
  if (cur !== '') yield cur;
}

/**
 * One character as it is drawn: its code points, whitespace as a plain space,
 * at most `MAX_MARKS` combining marks, a run of invisible format characters (not tag characters)
 * reduced to one, no control, unassigned, private-use or lone surrogate code point, and at most
 * `MAX_PER_GRAPHEME` code points in all. `''` for a character that draws nothing (only "draws nothing"
 * code points and marks), `' '` when it holds only whitespace besides.
 */
function cleanCharacter(letter: string): string {
  // fast path for a single code point (nearly always): printable ASCII, or one that draws nothing
  if (letter.length === 1 || (letter.length === 2 && letter.codePointAt(0)! > 0xffff)) {
    if (letter.length === 1 && letter > ' ' && letter < '\x7f') return letter;
    if (BLANK.test(letter)) return SPACE.test(letter) ? ' ' : '';
  }
  let out = '';
  let count = 0;
  let marks = 0;
  let blank = true;
  let space = false;
  let lastFormat = false;
  for (const ch of letter) {
    const isSpace = SPACE.test(ch);
    if (isSpace) space = true;
    else if (!BLANK.test(ch)) blank = false;
    if (count >= MAX_PER_GRAPHEME || NEVER.test(ch)) continue;
    let keep = ch;
    if (isSpace) keep = ' ';
    else if (/^\p{M}$/u.test(ch) && !NO_DRAW_MARK.test(ch)) {
      if (marks >= MAX_MARKS) continue;
      marks++;
    }
    const format = /^\p{Cf}$/u.test(ch) && !TAG.test(ch);
    if (format && lastFormat) continue;
    lastFormat = format;
    out += keep;
    count++;
  }
  return blank ? (space ? ' ' : '') : out;
}

/**
 * The one pipeline behind `cleanBadge`, `clipBadge` and the pill's width. Characters (graphemes) of
 * the text, read lazily in order:
 * 1. a character that draws nothing (see `cleanBadge`) is dropped; a run of whitespace in between becomes
 *    one space;
 * 2. every other character is cleaned (`cleanCharacter`: at most 4 marks, at most
 *    12 code points, so emoji sequences and flags stay whole);
 * 3. reading stops before the character that would take the text past 64 code points (never in the
 *    middle of a character); invisible characters do not use up that budget;
 * 4. no space at either end (also inside the first or last character), no joiner at the very end;
 * 5. what was removed can make neighbouring characters grow together (a Hangul pair around a word
 *    joiner, two joiners around a zero-width space), so the result is cleaned again until it stays
 *    the same (at most 3 more runs over text of at most 64 code points), which makes the pipeline
 *    idempotent.
 * Linear in the length of the text. Not a string or finite number = nothing.
 */
function badgeCharacters(raw: unknown): string[] {
  const text =
    typeof raw === 'string' ? raw : typeof raw === 'number' && Number.isFinite(raw) ? `${raw}` : '';
  let out = badgeRun(text);
  for (let run = 0; run < 3; run++) {
    if (out.join('') === text && run === 0) return out;
    const next = badgeRun(out.join(''));
    const same = next.length === out.length && next.every((c, i) => c === out[i]);
    out = next;
    if (same) break;
  }
  return out;
}

/** One run of the pipeline (steps 1 to 4 of `badgeCharacters`). */
function badgeRun(text: string): string[] {
  const out: string[] = [];
  let used = 0;
  let gap = false;
  for (const letter of graphemes(text)) {
    let clean = cleanCharacter(letter);
    if (clean === '') continue;
    if (clean === ' ') {
      gap = true;
      continue;
    }
    if (out.length === 0) {
      let start = 0;
      while (clean[start] === ' ') start++;
      clean = clean.slice(start);
    }
    const spaced = gap && out.length > 0 && !out[out.length - 1]!.endsWith(' ');
    const size = Array.from(clean).length + (spaced ? 1 : 0);
    if (used + size > MAX_CODEPOINTS) break;
    if (spaced) out.push(' ');
    gap = false;
    out.push(clean);
    used += size;
  }
  const last = out.length - 1;
  if (last >= 0) {
    let end = out[last]!.length;
    while (end > 0 && /^[\u200C\u200D ]$/.test(out[last]![end - 1]!)) end--;
    out[last] = out[last]!.slice(0, end);
    if (out[last] === '') out.pop();
  }
  return out;
}

/**
 * The text the app gave, made safe (pipeline in `badgeCharacters`): only strings and finite numbers
 * count. Nothing left = `undefined` (no badge). Idempotent.
 *
 * What draws nothing, the canonical wording (repeated word for word in the README, CLAUDE.md and,
 * by reference, `docs/api-mapping.md`; change them together): A character (grapheme) that stands for
 * itself and is made only of whitespace, default-ignorable code points (soft hyphen, U+034F, Hangul
 * fillers, zero-width and bidi controls, variation selectors, tag characters), control characters,
 * unassigned code points and noncharacters, private-use code points, lone surrogates, combining
 * marks, U+2800 or the interlinear annotation marks U+FFF9 to U+FFFB draws nothing and is dropped; a
 * run of whitespace becomes one space. Inside a visible character joiners, variation selectors,
 * U+034F, tag characters and up to 4 combining marks stay (emoji sequences, flags, `a` + joiner);
 * control, unassigned, private-use and surrogate code points go even there. Format characters that
 * draw stay (not an exhaustive list: every Cf character that is not default-ignorable, except
 * U+FFF9 to U+FFFB), e.g. the Arabic number signs U+0600 to U+0605, U+06DD, U+0890/U+0891, U+08E2,
 * the Syriac abbreviation mark U+070F and the Kaithi number signs U+110BD/U+110CD. Consecutive format
 * code points inside a visible character collapse to the first (`a` + ZWJ + ZWJ + `b` gives `a` +
 * ZWJ + `b`; tag characters excepted). Icon-font glyphs (private use) are dropped; use real
 * characters or emoji.
 *
 * Limits: a character keeps at most 12 code points, at most 64 code points are kept, cut between
 * characters; spaces at the ends are trimmed.
 */
export function cleanBadge(raw: unknown): string | undefined {
  const text = badgeCharacters(raw).join('');
  return text === '' ? undefined : text;
}

/**
 * What the pill shows: the text as `cleanBadge` would keep it (so at most 64 code points, 4 marks per
 * character), then at most `BADGE_MAX_CHARS` characters; a longer text is cut and ends with `…`.
 * A space between characters counts as a character of the pill (`' a b c d'` gives `'a …'`).
 */
export function clipBadge(text: string, max = BADGE_MAX_CHARS): string {
  const letters = badgeCharacters(text);
  if (letters.length <= max) return letters.join('');
  return `${letters.slice(0, Math.max(1, max - 1)).join('')}…`;
}

/**
 * The app's badge for a node, or none. A function that throws (or answers with something that is
 * not text) gives no badge and no crash: a counter must never take the navigation down.
 */
export function badgeFor(
  badge: ((node: NavNode) => string | undefined) | undefined,
  node: NavNode,
): string | undefined {
  if (!badge) return undefined;
  try {
    return cleanBadge(badge(node));
  } catch {
    return undefined;
  }
}

/** Estimated width of a text in the pill: wide characters (emoji, CJK) take more than Latin ones. */
function textWidth(text: string, size: number): number {
  let width = 0;
  for (const c of badgeCharacters(text))
    width += /[\u2E80-\uFFFF]|\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(c)
      ? 1.15 * size
      : 0.62 * size;
  return width;
}

export interface BadgeBox {
  /** What is written in the pill (already cut). */
  readonly text: string;
  readonly fontSize: number;
  readonly width: number;
  readonly height: number;
  /** Centre of the pill, relative to the ring's centre. */
  readonly x: number;
  readonly y: number;
  /** Length along the ray taken from the ring's outer end; the name makes room for it. */
  readonly reserve: number;
}

/**
 * Where the pill of a piece sits, or none when it does not fit: the piece is too narrow for it
 * (checked at the pill, independent of the angle, so it does not flicker while the wheel turns) or
 * the ring is too thin to leave the name its room (with `name` given: the pill would shrink the name
 * below `MIN_NAME_FONT`; a name already smaller than that keeps its size and so gets no pill). The pill lies upright, hugging the outer rim on
 * the piece's middle ray (the wedge is widest there). Angle 0 = top, clockwise, as everywhere.
 */
export function fitBadge(
  text: string | undefined,
  wedge: Wedge,
  inner: number,
  outer: number,
  name?: { readonly text: string; readonly base: number },
): BadgeBox | undefined {
  const shown = text === undefined ? '' : clipBadge(text);
  if (shown === '') return undefined;
  if (![wedge.middle, wedge.width, inner, outer].every(Number.isFinite)) return undefined;
  const height = BADGE_HEIGHT;
  const width = Math.max(height, textWidth(shown, BADGE_FONT) + 10);
  const reserve = (width + height) / 2 + 4;
  if (!(outer - inner - reserve >= MIN_NAME_ROOM)) return undefined;
  if (name) {
    const withPill = fontSizeForRay(name.text, outer - inner - reserve, name.base);
    const without = fontSizeForRay(name.text, outer - inner, name.base);
    if (withPill < MIN_NAME_FONT && withPill < without) return undefined;
  }
  const rim = outer - reserve / 2;
  const across = wedge.width >= Math.PI ? 2 * rim : 2 * rim * Math.sin(wedge.width / 2);
  if (!(across >= width + 2)) return undefined;
  const ux = Math.sin(wedge.middle);
  const uy = -Math.cos(wedge.middle);
  const half = (width * Math.abs(ux) + height * Math.abs(uy)) / 2;
  const radius = outer - 2 - half;
  return {
    text: shown,
    fontSize: BADGE_FONT,
    width,
    height,
    x: radius * ux,
    y: radius * uy,
    reserve,
  };
}
