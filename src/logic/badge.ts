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

/** Characters the way a reader sees them: graphemes (a flag or a family emoji stays whole), else code points. */
function characters(text: string): string[] {
  if (!segmenter) return Array.from(text);
  return Array.from(segmenter.segment(text), (s) => s.segment);
}

/** Most code points of a badge text that are looked at (more is cut before it is segmented). */
const MAX_CODEPOINTS = 64;
/** Most code points one character (grapheme) keeps; the longest emoji sequences have 11, so they stay whole. */
const MAX_PER_GRAPHEME = 12;

/**
 * The text bounded in work and in looks: only its first `MAX_CODEPOINTS` code points are used (so a
 * huge text is never segmented whole), and a character keeps at most `MAX_PER_GRAPHEME` code points
 * (a stack of 200000 combining marks would otherwise draw far over the pill). Linear in the length
 * of the text; a text within both limits comes back unchanged.
 */
function bounded(text: string): string {
  let cut = 0;
  for (let n = 0; n < MAX_CODEPOINTS && cut < text.length; n++)
    cut += text.codePointAt(cut)! > 0xffff ? 2 : 1;
  let result = '';
  for (const letter of characters(text.slice(0, cut))) {
    const points = Array.from(letter);
    result +=
      points.length <= MAX_PER_GRAPHEME ? letter : points.slice(0, MAX_PER_GRAPHEME).join('');
  }
  return result;
}

/** Whitespace or a zero-width character (U+200B–U+200D, U+2060, U+FEFF): cut at the edges of a badge. */
function isEdgeBlank(char: string): boolean {
  return /^[\s\u200B-\u200D\u2060\uFEFF]$/.test(char);
}

/**
 * The text the app gave, made safe: only strings (and finite numbers) count, whitespace is trimmed
 * and runs of it (line breaks, tabs) become one space; nothing left = no badge. Invisible format
 * characters (zero-width space, joiners, word joiner, BOM, tag characters: `\p{Cf}`) do not count as
 * text: a text of nothing else is no badge, and the zero-width ones at its edges are cut. Inside a
 * visible text they stay (a joiner holds an emoji sequence together). The same goes for the fillers
 * that draw nothing (U+034F, U+2800, U+3164, U+FE0F). The result is bounded (`bounded`): at most 64
 * code points, at most 12 per character.
 */
export function cleanBadge(raw: unknown): string | undefined {
  const text =
    typeof raw === 'string' ? raw : typeof raw === 'number' && Number.isFinite(raw) ? `${raw}` : '';
  if (!/[^\s\p{Cf}\u034F\u2800\u3164\uFE0F]/u.test(text)) return undefined;
  const folded = text.replace(/\s+/g, ' ');
  // edges cut by a linear scan (no regex backtracking on long runs of zero-width characters)
  let start = 0;
  let end = folded.length;
  while (start < end && isEdgeBlank(folded[start]!)) start++;
  while (end > start && isEdgeBlank(folded[end - 1]!)) end--;
  const clean = bounded(folded.slice(start, end));
  // the cut may leave zero-width characters at the end
  let last = clean.length;
  while (last > 0 && isEdgeBlank(clean[last - 1]!)) last--;
  return last === 0 ? undefined : clean.slice(0, last);
}

/** What the pill shows: at most `BADGE_MAX_CHARS` characters, a longer text cut with `…` as the last one. */
export function clipBadge(text: string, max = BADGE_MAX_CHARS): string {
  const safe = bounded(text);
  const letters = characters(safe);
  if (letters.length <= max) return safe;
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
  for (const c of characters(text))
    width += /[⺀-￿]|\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(c)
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
