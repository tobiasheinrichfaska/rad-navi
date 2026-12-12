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
const NORMAL = 58;
/** Fullwidth, CJK, kana, Hangul: one square em (a little more: measured runs of CJK come to 1.01 em per character). */
const WIDE_UNITS = 102;
const WIDE =
  /[\u1100-\u11FF\u2E80-\uA4CF\uAC00-\uD7AF\uF900-\uFAFF\uFE30-\uFE6F\uFF00-\uFF60\uFFE0-\uFFE6]|[\u{20000}-\u{3FFFF}]/u;
/**
 * Colour emoji, flags, ZWJ families, keycaps: 1.25 em (measured in Chromium with Noto Color Emoji: one
 * emoji, a flag, a family and a keycap are each 1.25 em, `1️⃣2️⃣3️⃣4️⃣5️⃣6️⃣` is 7.5 em).
 */
const EMOJI_UNITS = 125;
/** Marks that make a character an emoji picture: emoji presentation, a flag letter, VS16, keycap, a skin tone. */
const EMOJI_MARK =
  /\p{Emoji_Presentation}|\p{Regional_Indicator}|[\uFE0F\u20E3\u{1F3FB}-\u{1F3FF}]/u;
/** A symbol that is a text character unless it carries U+FE0F: its own width, measured (Chromium, bold sans). */
const TEXT_SYMBOL: Readonly<Record<string, number>> = {
  '\u00A9': 92, // © measured 0.914
  '\u00AE': 70, // ® 0.667
  '\u2122': 70, // ™ 0.640
};
/** Characters that take no room: zero-width space/joiners, direction marks and controls, word joiner, BOM, tags. */
const ZERO_WIDTH =
  /^[\u00AD\u061C\u200B-\u200F\u202A-\u202E\u2060\u2066-\u2069\uFEFF\u{E0000}-\u{E007F}]$/u;
/** Narrow letters and punctuation. */
const NARROW = /^[ijl.,:;!|'`]$/;
/** Widths (hundredths of an em) of the wide Latin letters: M and W are far wider than the average. */
const WIDE_LATIN: Readonly<Record<string, number>> = {
  W: 105,
  M: 90,
  m: 90,
  w: 85,
  Æ: 90,
  Œ: 90,
};
/**
 * Widths of narrow characters that are above the 0.30 of the group `NARROW` (measured in Chromium,
 * bold sans, in hundredths of an em, rounded up): `I` 0.281, `t` 0.366, `f` 0.398, `r` 0.407, brackets
 * 0.377, a space inside a text 0.237.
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
/** The Hebrew block: measured 0.57 to 0.60 em per letter (a little above the average letter). */
const HEBREW = /^[\u0590-\u05FF]$/;
const HEBREW_UNITS = 60;

/**
 * Width of one character (grapheme) in hundredths of an em (whole numbers, so sums do not drift:
 * six letters are exactly 348, not 347.99999999999994). A character built of several code points (a
 * flag, a ZWJ family, a letter with marks) counts once, by its first code point that takes room;
 * zero-width characters (U+200B, direction marks, BOM, tags) count 0, an emoji picture 1.25 em.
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
  return NARROW.test(first) ? 30 : NORMAL;
}

/** Width of the ellipsis `…` (hundredths of an em), as an average letter. */
export const ELLIPSIS_UNITS = NORMAL;

/**
 * Estimated width of a text in em, deterministic and without a DOM: fullwidth and CJK 1.02; emoji,
 * flags, joined emoji and keycaps 1.25; `W` 1.05, `M` and `m` 0.9 and a few more wide letters; `i l j
 * . , : ; ! | ' \`` 0.3, `I`, a space, `t f r ( ) [ ]` 0.3 to 0.41; Hebrew 0.6; zero-width characters
 * 0; everything else 0.58. A flag, a joined emoji, a keycap or a letter with marks counts once.
 */
export function textWidthEm(text: string): number {
  let units = 0;
  for (const character of graphemes(text)) units += characterUnits(character);
  return units / 100;
}
