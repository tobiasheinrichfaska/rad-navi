import { afterEach, describe, expect, it, vi } from 'vitest';
import { characterUnits, textWidthEm } from '../../src/logic/text.ts';

// Wave 60: the boundary code points of every range in `src/logic/text.ts`. The expected numbers are
// read off the table in that file (hundredths of an em), not computed with it: WIDE 102, the script
// blocks, the zero-width set 0, the average letter 58, an emoji picture 125. Every code point is
// written as a number, so the file holds no invisible character. A code point that is not assigned is
// tested too where the range names it (the table is by range).

const one = (code: number): string => String.fromCodePoint(code);
const hex = (code: number): string => 'U+' + code.toString(16).toUpperCase().padStart(4, '0');

afterEach(() => vi.unstubAllGlobals());

// Wave 83: whether U+26FF and U+2700 are `Extended_Pictographic` depends on the engine's
// Unicode version (Node 22.12 carries Unicode 16.0, where they are; Node 22.23 carries
// Unicode 17.0, where they are not).
// A pictograph is WIDE (102), anything else keeps the width of its block. Exactly two values are allowed
// per code point, chosen by the engine's own answer; nothing is skipped. (U+2605, the star, which depends on it
// as well, is checked in `text-width.test.ts`.)
const pictographic = (code: number): boolean => /\p{Extended_Pictographic}/u.test(one(code));
const WIDE_UNITS = 102;

// [code point, expected units]
const WIDE_EDGES: ReadonlyArray<readonly [number, number]> = [
  [0x10ff, 77], // last Georgian letter, just below Hangul Jamo
  [0x1100, 102], // first Hangul Jamo
  [0x11ff, 102], // last Hangul Jamo
  [0x1200, 72], // first Ethiopic
  [0x2e7f, 58], // below CJK Radicals Supplement (unassigned)
  [0x2e80, 102], // first CJK radical
  [0xa4c6, 102], // last assigned Yi radical
  [0xa4cf, 102], // the range ends here (unassigned)
  [0xa4d0, 58], // Lisu letter
  [0xabff, 58], // below Hangul Syllables (unassigned)
  [0xac00, 102], // first Hangul syllable
  [0xd7af, 102], // the range ends here (unassigned)
  [0xd7b0, 58], // Hangul Jamo Extended-B
  [0xf8ff, 58], // private use, just below CJK Compatibility Ideographs
  [0xf900, 102], // first compatibility ideograph
  [0xfaff, 102], // the range ends here
  [0xfb00, 58], // the ff ligature (a small Latin letter)
  [0xfe2f, 66], // combining Cyrillic half mark (a small Cyrillic letter width)
  [0xfe30, 102], // first CJK Compatibility Forms
  [0xfe6f, 102], // the range ends here
  [0xfe70, 58], // Arabic presentation form
  [0xfeff, 0], // BOM (zero width)
  [0xff00, 102], // fullwidth block starts
  [0xff60, 102], // last fullwidth form
  [0xff61, 58], // halfwidth ideographic full stop: not in the table
  [0xffdf, 58],
  [0xffe0, 102], // fullwidth cent sign
  [0xffe6, 102], // fullwidth won sign
  [0xffe7, 58],
  [0xffe8, 58], // halfwidth forms light vertical
  [0x1ffff, 58], // below the supplementary ideographic planes
  [0x20000, 102], // CJK extension B
  [0x3ffff, 102],
  [0x40000, 58],
];

const SCRIPT_EDGES: ReadonlyArray<readonly [number, number]> = [
  // Armenian 77, Hebrew 60
  [0x052f, 66], // Cyrillic Supplement small letter (Cyrillic small)
  [0x0530, 77],
  [0x058f, 77],
  [0x0590, 60],
  [0x05ff, 60],
  [0x0600, 58], // Arabic number sign (not zero width)
  // Georgian 77 (three blocks)
  [0x109f, 72], // Myanmar Extended-A
  [0x10a0, 77],
  [0x1c8f, 58],
  [0x1c90, 77],
  [0x1cbf, 77],
  [0x1cc0, 58],
  [0x2cff, 58],
  [0x2d00, 77],
  [0x2d2f, 77],
  [0x2d30, 58], // Tifinagh
  // Ethiopic 72 (two blocks)
  [0x139f, 72],
  [0x13a0, 58], // Cherokee
  [0x2d7f, 58], // Tifinagh consonant joiner
  [0x2d80, 72],
  [0x2ddf, 72],
  [0x2de0, 66], // Cyrillic Extended-A (a Cyrillic mark)
  // Thai and Lao 64
  [0x0dff, 85], // Sinhala block ends here
  [0x0e00, 64],
  [0x0e7f, 64],
  [0x0e80, 64],
  [0x0eff, 64],
  [0x0f00, 58], // Tibetan
  // the Indic scripts, block by block
  [0x08ff, 58], // Arabic Extended-A
  [0x0900, 85], // Devanagari 85
  [0x097f, 85],
  [0x0980, 88], // Bengali 88
  [0x09ff, 88],
  [0x0a00, 92], // Gurmukhi 92
  [0x0a7f, 92],
  [0x0a80, 82], // Gujarati 82
  [0x0aff, 82],
  [0x0b00, 85], // Oriya 85
  [0x0b7f, 85],
  [0x0b80, 112], // Tamil 112
  [0x0bff, 112],
  [0x0c00, 105], // Telugu 105
  [0x0c7f, 105],
  [0x0c80, 105], // Kannada 105
  [0x0cff, 105],
  [0x0d00, 100], // Malayalam 100
  [0x0d7f, 100],
  [0x0d80, 85], // Sinhala 85
  // Khmer 160 (two blocks), Myanmar 72, Mongolian 105
  [0x177f, 58],
  [0x1780, 160],
  [0x17ff, 160],
  [0x1800, 105],
  [0x18af, 105],
  [0x18b0, 58], // Unified Canadian Aboriginal Syllabics Extended
  [0x19df, 58],
  [0x19e0, 160],
  [0x19ff, 160],
  [0x1a00, 58], // Buginese
  [0x0fff, 58],
  [0x1000, 72],
  // arrows 95, geometric shapes 92, dingbats 92
  [0x218f, 58],
  [0x2190, 95],
  [0x21ff, 95],
  [0x2200, 58], // for all (math operators)
  [0x259f, 58], // block elements
  [0x25a0, 92],
  [0x25ff, 92],
  [0x26ff, pictographic(0x26ff) ? WIDE_UNITS : 105], // miscellaneous symbols end here (a pictograph on Unicode 16 engines)
  [0x2700, pictographic(0x2700) ? WIDE_UNITS : 92], // first dingbat (a pictograph on Unicode 16 engines)
  [0x27be, 92],
  [0x27c0, 58], // Miscellaneous Mathematical Symbols-A
];

const ZERO_EDGES: ReadonlyArray<readonly [number, number]> = [
  [0x00ac, 69], // not sign (operator group)
  [0x00ad, 0], // soft hyphen
  [0x00ae, 74], // registered sign
  [0x061b, 58],
  [0x061c, 0], // Arabic letter mark
  [0x061d, 58],
  [0x200a, 58], // hair space is NOT zero width
  [0x200b, 0],
  [0x200c, 0],
  [0x200d, 0],
  [0x200e, 0],
  [0x200f, 0],
  [0x2029, 58], // paragraph separator
  [0x202a, 0],
  [0x202b, 0],
  [0x202c, 0],
  [0x202d, 0],
  [0x202e, 0],
  [0x202f, 58], // narrow no-break space
  [0x205f, 58],
  [0x2060, 0], // word joiner
  [0x2061, 58],
  [0x2065, 58],
  [0x2066, 0],
  [0x2067, 0],
  [0x2068, 0],
  [0x2069, 0],
  [0x206a, 58],
  [0xfefe, 58],
  [0xfeff, 0],
  [0xdffff, 58],
  [0xe0000, 0],
  [0xe0001, 0],
  [0xe0020, 0],
  [0xe007f, 0],
  [0xe0080, 58],
];

describe('characterUnits: boundary code points of every range in the width table', () => {
  it.each(WIDE_EDGES)('wide ranges: %i', (code, units) => {
    expect(characterUnits(one(code)), hex(code)).toBe(units);
  });
  it.each(SCRIPT_EDGES)('script blocks: %i', (code, units) => {
    expect(characterUnits(one(code)), hex(code)).toBe(units);
  });
  it.each(ZERO_EDGES)('zero-width set: %i', (code, units) => {
    expect(characterUnits(one(code)), hex(code)).toBe(units);
  });

  it('only U+FE0F (emoji presentation) makes a text character a picture, not U+FE0E', () => {
    expect(characterUnits('1\uFE0F')).toBe(125);
    expect(characterUnits('1\uFE0E')).toBe(57);
    expect(characterUnits('1\u20E3')).toBe(125); // keycap
    expect(characterUnits('1\u20E2')).toBe(57); // enclosing screen: no picture
    expect(characterUnits('1\u20E4')).toBe(57); // enclosing upward pointing triangle
  });

  it('a symbol with a mark is a ZWJ-style sequence (1.25 em), the bare symbol keeps its own width', () => {
    // (c) alone measured 0.914; a combining acute accent after it makes two code points
    expect(characterUnits('\u00A9')).toBe(92);
    expect(characterUnits('\u00A9\u0301')).toBe(125);
    expect(textWidthEm('\u00A9\u0301')).toBe(1.25);
    expect(textWidthEm('\u00A9')).toBe(0.92);
    // the same for a text symbol with a zero-width tail: that tail takes no room, the symbol stays 0.92
    expect(textWidthEm('\u00A9\u200B')).toBe(0.92);
  });
});

// The stand-in without `Intl.Segmenter`: which pairs of code points stay one character.
type Graphemes = (text: string) => Generator<string>;
async function fallbackGraphemes(): Promise<Graphemes> {
  vi.resetModules();
  vi.stubGlobal('Intl', {});
  try {
    const mod = await import('../../src/logic/text.ts');
    expect(typeof Intl.Segmenter).toBe('undefined');
    return mod.graphemes;
  } finally {
    vi.unstubAllGlobals();
  }
}

/** [first code point, second code point, how many characters the pair makes]. */
const PAIRS: ReadonlyArray<readonly [number, number, number]> = [
  // zero width space is a control (stands alone), the joiners stick
  [0x61, 0x200b, 2],
  [0x61, 0x200c, 1],
  [0x61, 0x200d, 1],
  [0x61, 0x200e, 2],
  // skin tones U+1F3FB to U+1F3FF stick
  [0x61, 0x1f3fa, 2],
  [0x61, 0x1f3fb, 1],
  [0x61, 0x1f3ff, 1],
  [0x61, 0x1f400, 2],
  // tag characters U+E0020 to U+E007F stick
  [0x61, 0xe001f, 2],
  [0x61, 0xe0020, 1],
  [0x61, 0xe007f, 1],
  [0x61, 0xe0080, 2],
  // Thai and Lao sara am
  [0x61, 0x0e32, 2],
  [0x61, 0x0e33, 1],
  [0x61, 0x0eb2, 2],
  [0x61, 0x0eb3, 1],
  // Hangul vowel and final jamo U+1160 to U+11FF, U+D7B0 to U+D7FF
  [0x61, 0x115f, 2],
  [0x61, 0x1160, 1],
  [0x61, 0x11ff, 1],
  [0x61, 0x1200, 2],
  [0x61, 0xd7af, 2],
  [0x61, 0xd7b0, 1],
  [0x61, 0xd7ff, 1],
  // prepended format characters stick to what follows (first, then a letter)
  [0x05ff, 0x61, 2],
  [0x0600, 0x61, 1],
  [0x0605, 0x61, 1],
  [0x0606, 0x61, 2],
  [0x06dc, 0x61, 2],
  [0x06dd, 0x61, 1],
  [0x06de, 0x61, 2],
  [0x070e, 0x61, 2],
  [0x070f, 0x61, 1],
  [0x0710, 0x61, 2],
  [0x08e1, 0x61, 2],
  [0x08e2, 0x61, 1],
  [0x08e3, 0x61, 2],
  [0x110bc, 0x61, 2],
  [0x110bd, 0x61, 1],
  [0x110be, 0x61, 2],
  [0x110cc, 0x61, 2],
  [0x110cd, 0x61, 1],
  [0x110ce, 0x61, 2],
  // flags: a pair of regional indicators U+1F1E6 to U+1F1FF
  [0x1f1e6, 0x1f1ff, 1],
  [0x1f1ff, 0x1f1e6, 1], // South Africa stays one character
  [0x1f1ff, 0x1f1ff, 1],
  [0x1f1e5, 0x1f1e6, 2],
  [0x1f1e6, 0x1f1e5, 2],
  [0x1f1e6, 0x1f200, 2],
  [0x1f1ff, 0x1f200, 2],
];

describe('graphemes without Intl.Segmenter: the boundary code points of the stand-in', () => {
  it.each(PAIRS)('%i then %i', async (a, b, count) => {
    const graphemes = await fallbackGraphemes();
    const pieces = [...graphemes(one(a) + one(b))];
    expect(pieces, `${hex(a)} ${hex(b)}`).toHaveLength(count);
    expect(pieces.join('')).toBe(one(a) + one(b));
  });

  it('three regional indicators are a flag and a lone letter', async () => {
    const graphemes = await fallbackGraphemes();
    expect([...graphemes(one(0x1f1ff) + one(0x1f1e6) + one(0x1f1e6))]).toEqual([
      one(0x1f1ff) + one(0x1f1e6),
      one(0x1f1e6),
    ]);
  });

  it('an empty text has no character, as with Intl.Segmenter (the last piece is only yielded when there is one)', async () => {
    // wave 170 (finding of the wave 169 audit): `if (cur !== '') yield cur;` at the end of `graphemes` as `if (true) yield cur;`
    // survived: the stand-in then gave `['']` for an empty text where `Intl.Segmenter` gives nothing
    const graphemes = await fallbackGraphemes();
    expect([...graphemes('')]).toEqual([]);
    expect([...graphemes('a')]).toEqual(['a']);
  });

  it('a line or paragraph separator stands alone: no mark sticks to it, and a prepended number sign does not take it along', async () => {
    // wave 176: `CONTROL` without `\p{Zl}` and `\p{Zp}` was green; `Intl.Segmenter` gives the same pieces
    const graphemes = await fallbackGraphemes();
    const real = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
    for (const separator of [one(0x2028), one(0x2029)]) {
      for (const [first, second] of [
        [separator, one(0x0301)], // a combining acute accent after it
        [one(0x0600), separator], // an Arabic number sign before it
      ] as const) {
        const name = `${hex(first.codePointAt(0)!)} ${hex(second.codePointAt(0)!)}`;
        expect([...graphemes(first + second)], name).toEqual([first, second]);
        expect(
          [...real.segment(first + second)].map((s) => s.segment),
          `Intl.Segmenter: ${name}`,
        ).toEqual([first, second]);
      }
    }
  });

  it('a pictograph sticks after a zero-width joiner, a letter does not', async () => {
    const graphemes = await fallbackGraphemes();
    expect([...graphemes('\u{1F468}\u200D\u{1F469}')]).toHaveLength(1);
    expect([...graphemes('\u{1F468}\u200Da')]).toHaveLength(2);
  });
});
