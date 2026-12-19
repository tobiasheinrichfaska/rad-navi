// Text helpers without a DOM: characters the way a reader sees them (graphemes) and an estimate of how
// wide a text is drawn, shared by the names on the wheel, the hub labels and the badge pill.

const segmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : undefined;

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
export function* graphemes(text: string): Generator<string> {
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

/** Width of a character the table below does not know: the average Latin letter (hundredths of an em). */
export const NORMAL_UNITS = 58;
const NORMAL = NORMAL_UNITS;
/** Fullwidth, CJK, kana, Hangul: one square em (a little more: measured runs of CJK come to 1.01 em per character). */
const WIDE_UNITS = 102;
const WIDE =
  /[\u1100-\u11FF\u2E80-\uA4CF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]|[\u{20000}-\u{3FFFF}]/u;
/**
 * Colour emoji, flags, ZWJ families, keycaps: 1.25 em (measured in Chromium with Noto Color Emoji: one
 * emoji, a flag, a family and a keycap are each 1.25 em, six keycaps (a digit, U+FE0F, U+20E3 each) are 7.5 em).
 */
const EMOJI_UNITS = 125;
/** Marks that make a character an emoji picture: emoji presentation, a flag letter, VS16, keycap, a skin tone. */
const EMOJI_MARK =
  /\p{Emoji_Presentation}|\p{Regional_Indicator}|[\uFE0F\u20E3\u{1F3FB}-\u{1F3FF}]/u;
/** A symbol that is a text character unless it carries U+FE0F: its own width, measured (Chromium, bold sans). */
const TEXT_SYMBOL: Readonly<Record<string, number>> = {
  '\u00A9': 92, // © measured 0.914
  '\u00AE': 74, // ® Inter 0.665, Liberation Sans Bold 0.737 (wave 58; was 70)
  '\u2122': 102, // ™ Inter 0.640, Liberation Sans Bold 1.000 (wave 58; was 70)
};
/**
 * Characters that take no room: soft hyphen (U+00AD), Arabic letter mark (U+061C), zero-width space,
 * joiners and direction marks (U+200B to U+200F), embedding and override controls (U+202A to U+202E),
 * word joiner (U+2060), isolates (U+2066 to U+2069), BOM (U+FEFF) and tag characters (U+E0000 to U+E007F).
 */
const ZERO_WIDTH =
  /^[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]$/u;
/** Narrow letters: `i j l` stay at 0.30. */
const NARROW_LETTER = /^[ijl]$/;
/** Narrow punctuation `. , : ; ! | ' \``: measured 0.32 to 0.37 (wave 57; the estimate used to be 0.30). */
const NARROW_PUNCT = /^[.,:;!|'`]$/;
const NARROW_PUNCT_UNITS = 38; // wave 58: Inter measures `|` 0.372 and the backquote 0.365 (was 36)
/** Widths (hundredths of an em) of the wide Latin letters: M and W are far wider than the average. */
const WIDE_LATIN: Readonly<Record<string, number>> = {
  W: 105,
  M: 90,
  m: 90,
  w: 85,
  '\u00C6': 105, // measured 1.022 in Inter Bold and 1.000 in Liberation Sans Bold (wave 120; wave 57 said 1.01; was 90)
  '\u00E6': 95, // measured 0.91
  '\u0152': 105, // not measured, as Æ
  '\u0153': 95, // not measured, as æ
};
/**
 * Widths of the narrow characters that stay at or near the 0.30 of the narrow group, in hundredths of
 * an em (measured in Chromium, bold sans): `I` 0.281 and a space inside a text 0.237 are both set to
 * 0.30 (above what was measured); `t` 0.366, `f` 0.398, `r` 0.407 and the brackets 0.377 are rounded
 * up to the next hundredth.
 */
const SLIM: Readonly<Record<string, number>> = {
  I: 30,
  ' ': 30,
  t: 37,
  f: 40,
  r: 41,
  '(': 38,
  ')': 38,
  '[': 38,
  ']': 38,
};
/*
 * Wave 57: the average of 0.58 was too tight for whole classes of characters (the audit measured
 * names 11 to 17 % over their piece in Chromium). The classes below are set at or above what was
 * measured with the system sans of that browser (Inter-like, bold), with the exceptions named at
 * the wide Cyrillic capitals and at Ы below. Hundredths of an em.
 */
/**
 * Latin capitals other than I, J, L, E, F, M, W: measured 0.61 (Liberation Sans Bold T and Z) to 0.78 (Liberation Sans
 * Bold G, Q, Ò to Ö and Ø; Inter Bold up to 0.78: Q 0.777, Ò to Ö and Ø 0.771), wave 116. À to Þ lie at 0.72 to 0.78
 * except È to Ë (0.61 Inter / 0.67 Liberation), Ý (0.73 / 0.67), Þ (0.67 / 0.67), Ì to Ï (0.28): 0.78 bounds.
 */
const LATIN_CAPITAL_UNITS = 78;
/**
 * E F J L stay at the average when they stand alone. A capital with marks takes the capital value above, which
 * is an upper bound for È to Ë (0.61 to 0.67) and Ì to Ï (0.28), not their width.
 */
const LATIN_NARROW_CAPITAL = /^[EFJL]$/;
/** Digraph letters Ǆ ǅ ǆ Ǉ ǈ ǉ Ǌ ǋ ǌ and Ǳ ǲ ǳ: Ǳ measured 1.37. */
const DIGRAPH = /^[\u01C4-\u01CC\u01F1-\u01F3]$/;
const DIGRAPH_UNITS = 140;
/** ASCII digits: Inter 0.58 to 0.68 (0 and 4 are the widest, 0.674 and 0.676, and set the width), Liberation Sans Bold 0.556; wave 58: 68. */
const DIGIT_UNITS = 68;
/** The `1`: Inter 0.431, Liberation Sans Bold 0.556 (wave 58: the estimate was 0.45, which ran 3.5 px per side over). */
const DIGIT_ONE_UNITS = 57;
/**
 * Symbols and punctuation that are wider than the average letter, by width (hundredths of an em).
 * Measured per character in Chromium with Inter Bold and Liberation Sans Bold (wave 58; the larger of
 * the two plus a small reserve): `getComputedTextLength` at 100 px. Covers the whole of General
 * Punctuation (U+2010 to U+2027, U+2030 to U+205E), the Latin-1 punctuation and the ASCII operators;
 * what is not listed is at or below 0.58 in both fonts (`¡ ¥ – ‐ ‑ " ' ‘ ’ “ ” „ ‹ › • ·` ...).
 */
const SYMBOL_GROUPS: ReadonlyArray<readonly [string, number]> = [
  ['\u2014\u2015', 102], // em dash, horizontal bar: 1.00 in both fonts (the average gave 0.58)
  ['%@', 102], // Inter 1.016
  ['\u2026', 102], // horizontal ellipsis: 1.002 (wave 57: 0.95)
  ['\u2030', 140], // per mille
  ['\u2031', 180], // per ten thousand: Inter 1.764
  ['\u2116', 112], // numero sign
  ['\u00BC\u00BD\u00BE', 92], // vulgar fractions
  ['\u00A4', 77], // currency sign: Inter 0.762
  ['\u2047', 113], // double question mark: Inter 1.119
  ['\u2048', 91], // question exclamation mark
  ['\u2057', 110], // quadruple prime
  ['\u2058\u2059\u205C', 85], // four dot punctuation, five dot punctuation, dotted cross
  ['\u203F\u2040\u2050\u2054', 86], // undertie, character tie, close up, inverted undertie
  ['\u205B', 81], // four dot mark
  ['\u2034\u2037', 83], // triple prime, reversed triple prime
  ['\u2052', 83], // commercial minus sign
  ['\u203B', 82], // reference mark
  ['\u2042\u2053', 77], // asterism, swung dash
  ['\u2055', 72], // flower punctuation mark
  ['\u2025', 68], // two dot leader
  ['\u00AB\u00BB', 67], // guillemets: Inter 0.660
  ['\u2012', 66], // figure dash
  ['#$', 66], // Inter 0.649 and 0.655
  ['\u2020\u2021\u00A2\u00A7^\u2056', 60], // dagger, double dagger, cent, section sign, caret, three dot punctuation (U+2056): 0.58 to 0.59
  ['&', 73], // Liberation 0.722
  ['\u00A3', 65], // pound sign: Inter 0.639
  ['\u00A8\u00B5', 63], // diaeresis, micro sign
  ['?\u00BF\u00B6\u204B\u204C\u204D', 62], // question marks, pilcrow, reversed pilcrow, black leftwards/rightwards bullet
  ['+<=>~\u00AC\u00B1\u00D7\u00F7\u2212', 69], // operators: Inter 0.679
  ['\u20AC', 70], // euro sign: Inter 0.685
];
const SYMBOLS: Readonly<Record<string, number>> = Object.fromEntries(
  SYMBOL_GROUPS.flatMap(([chars, units]) => [...chars].map((ch) => [ch, units] as const)),
);
const UPPER = /^\p{Lu}$/u;
const LATIN = /^\p{Script=Latin}$/u;
/** Not a capital (small letters, modifier letters ...): the small width of Cyrillic and Greek. */
const NOT_UPPER = /^\P{Lu}$/u;
const CYRILLIC = /^\p{Script=Cyrillic}$/u;
/**
 * Cyrillic capitals with a wide shape. Measured (Chromium, bold, Inter / Liberation Sans): Ж 1.07 /
 * 0.90, Ш 0.99 / 1.01, Щ 1.02 / 1.02, Ю 1.04 / 1.03, Љ 1.12 / 1.09, Њ 1.13 / 1.06. The value is
 * above the measurement for Ш, Щ and Ю but deliberately BELOW it for Ж (Inter) and for Љ and Њ
 * (both fonts), by up to 0.08 em: the "at or above" rule does not hold for these three.
 */
const CYRILLIC_WIDE_CAPITAL = /^[\u0416\u0428\u0429\u042E\u0409\u040A]$/;
const CYRILLIC_WIDE_CAPITAL_UNITS = 105;
/** Ы measured 0.92 in Inter and 0.98 in Liberation Sans (the audit's table did not list it); below the second. */
const CYRILLIC_YERU_UNITS = 95;
/** Cyrillic small letters with a wide shape: ж ш щ ю ы м 0.80 to 0.87; ф, љ and њ are set with them. */
const CYRILLIC_WIDE_SMALL = /^[\u0436\u0448\u0449\u044E\u044B\u043C\u0444\u0459\u045A]$/;
const CYRILLIC_WIDE_SMALL_UNITS = 88;
const CYRILLIC_CAPITAL_UNITS = 76;
const CYRILLIC_SMALL_UNITS = 66;
const GREEK = /^\p{Script=Greek}$/u;
const GREEK_CAPITAL_UNITS = 78;
const GREEK_SMALL_UNITS = 65;
/**
 * Scripts and symbols with a width of their own, by Unicode block (per grapheme, so an Indic
 * conjunct counts once where `Intl.Segmenter` joins it). Hundredths of an em. Measured in Chromium:
 * Armenian 0.67 to 0.77, Georgian 0.70, Ethiopic 0.71, Thai 0.63, Devanagari 0.72 to 0.83, Bengali 0.74
 * to 0.86, Gurmukhi 0.91, Gujarati 0.80, Oriya 0.83, Tamil 0.71 to 1.11, Telugu 1.02, Malayalam 0.98,
 * Sinhala 0.83, Khmer 1.59, Myanmar 0.71, Mongolian 1.03, arrows 0.93, ■ 0.91, ✓ 0.88, ★ ☆ 1.04. The Indic
 * scripts, Khmer and Mongolian were measured with a fallback font (the test machine had no font of its
 * own for them), so their values are set above the measurement; Kannada and Lao were not measured at
 * all (set as Telugu and Thai).
 */
const SCRIPT_BLOCKS: ReadonlyArray<readonly [RegExp, number]> = [
  [/^[\u0530-\u058F]$/, 77], // Armenian
  [/^[\u10A0-\u10FF\u1C90-\u1CBF\u2D00-\u2D2F]$/, 77], // Georgian
  [/^[\u1200-\u139F\u2D80-\u2DDF]$/, 72], // Ethiopic
  [/^[\u0E00-\u0E7F]$/, 64], // Thai
  [/^[\u0E80-\u0EFF]$/, 64], // Lao (not measured)
  [/^[\u0900-\u097F]$/, 85], // Devanagari
  [/^[\u0980-\u09FF]$/, 88], // Bengali
  [/^[\u0A00-\u0A7F]$/, 92], // Gurmukhi
  [/^[\u0A80-\u0AFF]$/, 82], // Gujarati
  [/^[\u0B00-\u0B7F]$/, 85], // Oriya
  [/^[\u0B80-\u0BFF]$/, 112], // Tamil
  [/^[\u0C00-\u0C7F]$/, 105], // Telugu
  [/^[\u0C80-\u0CFF]$/, 105], // Kannada (not measured)
  [/^[\u0D00-\u0D7F]$/, 100], // Malayalam
  [/^[\u0D80-\u0DFF]$/, 85], // Sinhala
  [/^[\u1780-\u17FF\u19E0-\u19FF]$/, 160], // Khmer
  [/^[\u1000-\u109F]$/, 72], // Myanmar
  [/^[\u1800-\u18AF]$/, 105], // Mongolian
  [/^[\u2190-\u21FF]$/, 95], // arrows
  [/^[\u25A0-\u25FF]$/, 92], // geometric shapes
  [/^[\u2600-\u26FF]$/, 105], // miscellaneous symbols
  [/^[\u2700-\u27BF]$/, 92], // dingbats
];
/** The Hebrew block: measured 0.57 to 0.60 em per letter (a little above the average letter). */
const HEBREW = /^[\u0590-\u05FF]$/;
const HEBREW_UNITS = 60;

/**
 * Width of one character (grapheme) in hundredths of an em (whole numbers, so sums do not drift:
 * six letters are exactly 348, not 347.99999999999994). A character built of several code points (a
 * flag, a ZWJ family, a letter with marks) counts once, by its first code point that takes room;
 * zero-width characters (soft hyphen, U+200B, direction marks, word joiner, BOM, tags) count 0, an emoji picture 1.25 em.
 */
export function characterUnits(character: string): number {
  let first: string | undefined;
  for (const ch of character) {
    if (!ZERO_WIDTH.test(ch)) {
      first = ch;
      break;
    }
  }
  if (first === undefined) return 0;
  const length = [...character].length;
  if (EMOJI_MARK.test(character)) return EMOJI_UNITS;
  if (/\p{Extended_Pictographic}/u.test(character)) {
    if (length > 1) return EMOJI_UNITS; // a ZWJ sequence or a symbol with a modifier
    return Object.hasOwn(TEXT_SYMBOL, first) ? (TEXT_SYMBOL[first] ?? WIDE_UNITS) : WIDE_UNITS;
  }
  if (WIDE.test(character)) return WIDE_UNITS;
  if (Object.hasOwn(WIDE_LATIN, first)) return WIDE_LATIN[first] ?? NORMAL;
  if (Object.hasOwn(SLIM, first)) return SLIM[first] ?? NORMAL;
  if (HEBREW.test(first)) return HEBREW_UNITS;
  if (NARROW_LETTER.test(first)) return 30;
  if (NARROW_PUNCT.test(first)) return NARROW_PUNCT_UNITS;
  if (first >= '0' && first <= '9') return first === '1' ? DIGIT_ONE_UNITS : DIGIT_UNITS;
  if (Object.hasOwn(SYMBOLS, first)) return SYMBOLS[first] ?? NORMAL;
  if (DIGRAPH.test(first)) return DIGRAPH_UNITS;
  if (CYRILLIC.test(first)) {
    if (CYRILLIC_WIDE_CAPITAL.test(first)) return CYRILLIC_WIDE_CAPITAL_UNITS;
    if (first === '\u042B') return CYRILLIC_YERU_UNITS;
    if (CYRILLIC_WIDE_SMALL.test(first)) return CYRILLIC_WIDE_SMALL_UNITS;
    return NOT_UPPER.test(first) ? CYRILLIC_SMALL_UNITS : CYRILLIC_CAPITAL_UNITS;
  }
  if (GREEK.test(first)) return NOT_UPPER.test(first) ? GREEK_SMALL_UNITS : GREEK_CAPITAL_UNITS;
  if (UPPER.test(first) && LATIN.test(first)) {
    return LATIN_NARROW_CAPITAL.test(first) && length === 1 ? NORMAL : LATIN_CAPITAL_UNITS;
  }
  for (const [block, units] of SCRIPT_BLOCKS) if (block.test(first)) return units;
  return NORMAL;
}

/** Width of the ellipsis `…` (hundredths of an em): measured 1.00 in both fonts, the same as the character in the table (wave 58; was 95). */
export const ELLIPSIS_UNITS = 102;

/**
 * Estimated width of a text in em, deterministic and without a DOM: fullwidth and CJK 1.02; emoji,
 * flags, joined emoji and keycaps 1.25; `W` 1.05, `M` and `m` 0.9 and a few more wide letters; `i l j`
 * 0.3, `. , : ; ! | ' \`` 0.38, `I`, a space, `t f r ( ) [ ]` 0.3 to 0.41; Latin capitals 0.78 (not `E F J L` on their own); digits
 * 0.68 (`1` 0.57); `% @`, the em dash, the ellipsis and the trade mark sign about 1; the other wide punctuation, operators
 * and symbols (`+ = < > ~ & # $` and the euro sign, the guillemets ... up to per mille 1.4, numero sign 1.12, double question mark 1.13 and per ten thousand 1.8; the table `SYMBOL_GROUPS`) 0.60 to 1.8; Cyrillic, Greek, Armenian, Georgian,
 * Hebrew, Thai, the Indic scripts, Khmer and Mongolian by their own entries; zero-width characters 0;
 * everything else (Latin small letters) 0.58. A flag, a joined emoji, a keycap or a letter with marks
 * counts once. A table calibrated on two fonts (Inter and Liberation Sans Bold): see the Known
 * Limitations in CLAUDE.md (waves 57 and 58).
 */
export function textWidthEm(text: string): number {
  let units = 0;
  for (const character of graphemes(text)) units += characterUnits(character);
  return units / 100;
}
