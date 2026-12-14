import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSizeForRay } from '../../src/logic/ring.ts';
import { fitLabel } from '../../src/logic/shortcuts.ts';
import { characterUnits, ELLIPSIS_UNITS, graphemes, textWidthEm } from '../../src/logic/text.ts';

// The shared, DOM-free width estimate behind `fontSizeForRay` (names on the wheel), `fitLabel` (hub
// labels) and, through `fontSizeForRay`, `fitBadge`. Audit wave 55: it used to be 0.58 em for every
// UTF-16 unit, which let CJK, wide capitals and emoji run out of the ring.

const CJK = '日本語のとても長いページ名前です'; // 16 characters, about one em (1.02)
const FLAG = '\u{1F1E9}\u{1F1EA}'; // Germany: two regional indicators
const KEYCAP = '1\uFE0F\u20E3'; // digit one, U+FE0F, combining keycap
const FAMILY = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}'; // man, woman, girl joined

afterEach(() => vi.unstubAllGlobals());

describe('textWidthEm', () => {
  it('counts the average letter 0.58 em, wide capitals more, narrow letters less', () => {
    expect(textWidthEm('abcdeg')).toBe(3.48);
    expect(textWidthEm('')).toBe(0);
    expect(textWidthEm('W')).toBe(1.05);
    expect(textWidthEm('M')).toBe(0.9);
    expect(textWidthEm('MMMMMMMM')).toBeGreaterThan(8 * 0.58 * 1.4);
    expect(textWidthEm('illij')).toBe(5 * 0.3);
    expect(textWidthEm('illij.,')).toBe(2.26);
    expect(textWidthEm('Wide')).toBeCloseTo(1.05 + 0.3 + 0.58 + 0.58, 10);
  });

  it('counts CJK, fullwidth forms, kana and Hangul as about one em (1.02) each', () => {
    expect(textWidthEm(CJK)).toBeCloseTo(16 * 1.02, 10);
    expect(textWidthEm('ＡＢＣ')).toBeCloseTo(3.06, 10); // fullwidth Latin
    expect(textWidthEm('한국어')).toBeCloseTo(3.06, 10);
    expect(textWidthEm('\u{20000}\u{20001}')).toBeCloseTo(2.04, 10); // CJK extension B
  });

  it('counts an emoji, a flag, a joined emoji and a keycap 1.25 em, once each', () => {
    // Noto Color Emoji measured in Chromium: all of them 1.25 em, six keycaps 7.5 em
    expect(textWidthEm('\u{1F4C5}\u{1F4C5}')).toBe(2.5); // a surrogate pair is one character
    expect(textWidthEm(FLAG)).toBe(1.25);
    expect(textWidthEm(FAMILY)).toBe(1.25);
    expect(textWidthEm(KEYCAP)).toBe(1.25);
    expect(textWidthEm('#️⃣')).toBe(1.25);
    expect(textWidthEm(KEYCAP.repeat(6))).toBe(7.5);
    expect(textWidthEm('\u{1F44D}\u{1F3FD}')).toBe(1.25); // thumbs up with a skin tone
    expect(textWidthEm('❤️')).toBe(1.25); // a text symbol made an emoji by U+FE0F
    expect(textWidthEm('©️')).toBe(1.25);
    expect(characterUnits('\u{1F4C5}')).toBe(125);
  });

  it('takes a digit for a keycap only with the keycap mark', () => {
    expect(textWidthEm('1')).toBe(0.57);
    expect(textWidthEm('1\u20E3')).toBe(1.25);
  });

  it('counts the text symbols (c), (R) and TM by their own width', () => {
    expect(characterUnits('©')).toBe(92);
    expect(characterUnits('®')).toBe(74); // Inter 0.665, Liberation Sans Bold 0.737
    expect(characterUnits('™')).toBe(102); // Inter 0.640, Liberation Sans Bold 1.000
    expect(characterUnits('\u263A')).toBe(102); // another text symbol: as wide as CJK
  });

  it('counts a letter with marks once', () => {
    expect(textWidthEm('é')).toBe(0.58);
    expect(textWidthEm('Ḿ')).toBe(0.9);
  });

  it('counts zero-width and direction characters as nothing', () => {
    const zero = [
      '\u200B',
      '\u200C',
      '\u200D',
      '\u200E',
      '\u200F',
      '\u202A',
      '\u202B',
      '\u202C',
      '\u202D',
      '\u202E',
      '\u2066',
      '\u2067',
      '\u2068',
      '\u2069',
      '\uFEFF',
      '\u2060',
      '\u061C',
      '\u{E0067}',
    ];
    for (const ch of zero) expect(characterUnits(ch), ch.codePointAt(0)?.toString(16)).toBe(0);
    expect(textWidthEm('a\u200Bb\u200Ec')).toBe(1.74);
    expect(textWidthEm('\uFEFFabc')).toBe(1.74);
  });

  it('gives the narrow letters their measured width, never less', () => {
    // measured in Chromium, bold sans (em): I .281, t .366, f .398, r .407, ( ) [ ] .377, space .237
    expect(characterUnits('I')).toBe(30);
    expect(characterUnits(' ')).toBe(30);
    expect(characterUnits('t')).toBe(37);
    expect(characterUnits('f')).toBe(40);
    expect(characterUnits('r')).toBe(41);
    for (const ch of '()[]') expect(characterUnits(ch), ch).toBe(38);
  });

  it('counts a Hebrew letter 0.6 em (measured 0.57 to 0.60), Arabic as the average letter', () => {
    expect(characterUnits('א')).toBe(60);
    expect(textWidthEm('שלום')).toBe(2.4);
    expect(characterUnits('ب')).toBe(58);
  });

  it('fixes the widths of m, w, AE, OE and the narrow punctuation', () => {
    expect(characterUnits('m')).toBe(90);
    expect(characterUnits('w')).toBe(85);
    expect(characterUnits('Æ')).toBe(105);
    expect(characterUnits('æ')).toBe(95);
    expect(characterUnits('Œ')).toBe(105);
    expect(characterUnits('œ')).toBe(95);
    for (const ch of 'ijl') expect(characterUnits(ch), ch).toBe(30);
    for (const ch of ".,:;!|'`") expect(characterUnits(ch), ch).toBe(38);
  });

  // Audit wave 57: the classes below were measured 11 to 17 % wider than the 0.58 average (Chromium,
  // system sans, bold). Exact values, so a changed table shows up here.
  it('counts Latin capitals 0.78, but E F J L alone, I and small letters as before', () => {
    for (const ch of 'ABCDGHKNOPQRSTUVXYZÀÖØÞÄÜŁŠ') expect(characterUnits(ch), ch).toBe(78);
    for (const ch of 'EFJL') expect(characterUnits(ch), ch).toBe(58);
    for (const ch of 'abcdeghnopqsuvxyz') expect(characterUnits(ch), ch).toBe(58);
    expect(characterUnits('I')).toBe(30);
    expect(characterUnits('M')).toBe(90);
    expect(characterUnits('W')).toBe(105);
    expect(characterUnits('×')).toBe(69); // not a letter: an operator (wave 58)
    expect(characterUnits('E\u0301')).toBe(78); // a capital with a mark, as the precomposed one
    expect(characterUnits('\u00C9')).toBe(78);
    expect(textWidthEm('QUOKKAQUOKKA')).toBe(12 * 0.78);
    expect(textWidthEm('DATENSCHUTZERKLÄRUNG')).toBe(15); // 17 capitals at 0.78 and E, E, L at 0.58
    expect(textWidthEm('Apple')).toBe(2.82); // A 0.78, p p 0.58, l 0.30, e 0.58
  });

  it('counts digits 0.68 and the digit one 0.57; non-ASCII decimal digits (Arabic-Indic) as an average letter', () => {
    // wave 58: Inter 0.58 to 0.68 (up to 0.676; 0 and 4 set the width; the digit one 0.431), Liberation Sans Bold 0.556 for all ten
    for (const ch of '023456789') expect(characterUnits(ch), ch).toBe(68);
    expect(characterUnits('1')).toBe(57);
    expect(textWidthEm('100')).toBeCloseTo(0.57 + 0.68 + 0.68, 10);
    expect(textWidthEm('1111 1111 1111 1111 1111')).toBeCloseTo(20 * 0.57 + 4 * 0.3, 10);
    expect(characterUnits('٣')).toBe(58); // an Arabic-Indic digit is not in the table
  });

  it('counts % @ 1.02, per mille 1.40, numero 1.12, vulgar fractions 0.92 and the ellipsis 1.02', () => {
    expect(characterUnits('%')).toBe(102);
    expect(characterUnits('@')).toBe(102);
    expect(characterUnits('‰')).toBe(140);
    expect(characterUnits('№')).toBe(112);
    for (const ch of '¼½¾') expect(characterUnits(ch), ch).toBe(92);
    expect(characterUnits('…')).toBe(102);
    expect(ELLIPSIS_UNITS).toBe(102);
    expect(characterUnits('&')).toBe(73); // Liberation Sans Bold 0.722
  });

  it('counts the digraph letters Ǆ ǅ ǆ Ǉ ǈ ǉ Ǌ ǋ ǌ Ǳ ǲ ǳ 1.40', () => {
    for (const ch of 'ǄǅǆǇǈǉǊǋǌǱǲǳ') expect(characterUnits(ch), ch).toBe(140);
    expect(characterUnits('\u01C3')).toBe(58); // ǃ, just below the block
    expect(characterUnits('\u01CD')).toBe(78); // Ǎ, just above it: a capital
    expect(characterUnits('\u01F0')).toBe(58); // ǰ, just below the second block (a small letter)
    expect(characterUnits('\u01F4')).toBe(78); // Ǵ, just above it
  });

  it('counts Cyrillic: capitals 0.76, wide capitals 1.05, Ы 0.95, small letters 0.66, wide small 0.88', () => {
    for (const ch of 'АБВГДЕЗИКЛНОПРСТУХЧЭЯ') expect(characterUnits(ch), ch).toBe(76);
    for (const ch of 'ЖШЩЮЉЊ') expect(characterUnits(ch), ch).toBe(105);
    expect(characterUnits('Ы')).toBe(95);
    for (const ch of 'абвгдезиклнопрстухчэя') expect(characterUnits(ch), ch).toBe(66);
    for (const ch of 'жшщюымфљњ') expect(characterUnits(ch), ch).toBe(88);
    expect(textWidthEm('ПОЛЬЗОВАТЕЛЬСКОЕ СОГЛАШЕНИЕ')).toBeGreaterThan(27 * 0.7);
    expect(characterUnits('\u03FF')).toBe(78); // Ͽ is Greek, a capital
    expect(characterUnits('Ѐ')).toBe(76); // U+0400, the first of the block
    expect(characterUnits('\u052F')).toBe(66); // the last of the Cyrillic Supplement: a small letter
  });

  it('counts Greek: capitals 0.78, small letters 0.65', () => {
    for (const ch of 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩ') expect(characterUnits(ch), ch).toBe(78);
    for (const ch of 'αβγδεζηθικλμνξοπρστυφχψω') expect(characterUnits(ch), ch).toBe(65);
    expect(characterUnits('\u1F08')).toBe(78); // Ἀ: polytonic capital
    expect(characterUnits('\u1F00')).toBe(65); // ἀ
  });

  it('counts Armenian, Georgian, Ethiopic and Thai per character', () => {
    expect(characterUnits('Ա')).toBe(77);
    expect(characterUnits('ა')).toBe(77);
    expect(characterUnits('\u10A0')).toBe(77); // Georgian block start
    expect(characterUnits('ሀ')).toBe(72);
    expect(characterUnits('ก')).toBe(64);
    expect(characterUnits('ກ')).toBe(64); // Lao, not measured: as Thai
    expect(characterUnits('\u0530')).toBe(77); // block start
    expect(characterUnits('\u058F')).toBe(77); // block end
  });

  it('counts a grapheme of an Indic script, Khmer, Myanmar or Mongolian by its script', () => {
    const table: Array<[string, number]> = [
      ['क', 85], // Devanagari
      ['ক', 88], // Bengali
      ['ਕ', 92], // Gurmukhi
      ['ક', 82], // Gujarati
      ['କ', 85], // Oriya
      ['க', 112], // Tamil
      ['క', 105], // Telugu
      ['ಕ', 105], // Kannada (not measured)
      ['ക', 100], // Malayalam
      ['ක', 85], // Sinhala
      ['ក', 160], // Khmer
      ['က', 72], // Myanmar
      ['ᠠ', 105], // Mongolian
    ];
    for (const [ch, units] of table) expect(characterUnits(ch), ch).toBe(units);
    // block edges: the first and last code point of each block, and the one just outside
    expect(characterUnits('\u0900')).toBe(85);
    expect(characterUnits('\u097F')).toBe(85);
    expect(characterUnits('\u0980')).toBe(88);
    expect(characterUnits('\u0A00')).toBe(92);
    expect(characterUnits('\u0A80')).toBe(82);
    expect(characterUnits('\u0B00')).toBe(85);
    expect(characterUnits('\u0B80')).toBe(112);
    expect(characterUnits('\u0C00')).toBe(105);
    expect(characterUnits('\u0D00')).toBe(100);
    expect(characterUnits('\u0D80')).toBe(85);
    expect(characterUnits('\u17FF')).toBe(160);
    expect(characterUnits('\u19E0')).toBe(160);
    expect(characterUnits('\u1000')).toBe(72);
    expect(characterUnits('\u109F')).toBe(72);
    expect(characterUnits('\u1800')).toBe(105);
    expect(characterUnits('\u18AF')).toBe(105);
    // an Indic conjunct (one grapheme with Intl.Segmenter) counts once
    expect(textWidthEm('क्ष')).toBeGreaterThanOrEqual(0.85);
    expect(textWidthEm('கணக்கு மற்றும் அமைப்புகள்')).toBeGreaterThan(10);
  });

  it('counts arrows 0.95, geometric shapes and dingbats 0.92, miscellaneous symbols 1.05', () => {
    for (const ch of '←↑→↓') expect(characterUnits(ch), ch).toBe(95);
    expect(characterUnits('■')).toBe(92);
    expect(characterUnits('✓')).toBe(92);
    // wave 83: ★ (U+2605) is `Extended_Pictographic` on Unicode 16 engines (then wide, 1.02) and not on
    // Unicode 17 ones (then 1.05); ☆ (U+2606) is not on either. The engine's own answer picks one of the two.
    const pictograph = (ch: string) => /\p{Extended_Pictographic}/u.test(ch);
    const star = pictograph('★') ? 102 : 105;
    expect(characterUnits('★')).toBe(star);
    expect(characterUnits('☆')).toBe(105);
    expect(textWidthEm('★☆★☆★')).toBeCloseTo((3 * star + 2 * 105) / 100, 10);
    expect(characterUnits('\u2190')).toBe(95);
    expect(characterUnits('\u21FF')).toBe(95);
    expect(characterUnits('\u25A0')).toBe(92);
    expect(characterUnits('\u25FF')).toBe(92);
    expect(characterUnits('\u2605')).toBe(star);
    expect(characterUnits('\u26FF')).toBe(pictograph('\u26FF') ? 102 : 105);
    expect(characterUnits('\u2700')).toBe(pictograph('\u2700') ? 102 : 92);
    expect(characterUnits('\u2713')).toBe(92);
    expect(characterUnits('\u2600')).toBe(102); // a pictograph (sun): the 1.02 of the pictographs
    expect(characterUnits('\u219F')).toBe(95);
  });

  it('a small Latin name is as before (0.58 per small letter)', () => {
    // s c h e b s c h 0.58 each, r 0.41, i i 0.30, t 0.37
    expect(textWidthEm('schreibtisch')).toBe(6.02);
  });

  it('gives the same numbers without Intl.Segmenter', async () => {
    const texts = ['MMMM', CJK, FLAG + FLAG, FAMILY, 'éW', 'abc'];
    const want = texts.map(textWidthEm);
    vi.resetModules();
    vi.stubGlobal('Intl', {});
    try {
      const fallback = await import('../../src/logic/text.ts');
      expect(typeof Intl.Segmenter).toBe('undefined');
      expect(texts.map(fallback.textWidthEm)).toEqual(want);
      expect([...fallback.graphemes(FLAG + FLAG)]).toEqual([FLAG, FLAG]);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});

// Audit wave 58: the dashes, the rest of the punctuation and the digit one were too narrow in Liberation
// Sans Bold (the em dash is 1.00 em in both fonts, the estimate was 0.58). Measured with
// `getComputedTextLength` at 100 px in Chromium (bold, one character per measurement): code point, Inter,
// Liberation Sans Bold (em). Every character of the groups below is in the table, listed or not: ASCII
// punctuation and digits, Latin-1 punctuation, General Punctuation U+2010 to U+2027 and U+2030 to U+205E,
// the minus sign and the euro sign. The estimate must be at least the larger of the two.
const MEASURED: ReadonlyArray<readonly [number, number, number]> = [
  [0x0021, 0.338, 0.333],
  [0x0022, 0.552, 0.474],
  [0x0023, 0.649, 0.556],
  [0x0024, 0.655, 0.556],
  [0x0025, 1.016, 0.889],
  [0x0026, 0.672, 0.722],
  [0x0027, 0.339, 0.238],
  [0x0028, 0.377, 0.333],
  [0x0029, 0.377, 0.333],
  [0x002a, 0.559, 0.389],
  [0x002b, 0.679, 0.584],
  [0x002c, 0.334, 0.278],
  [0x002d, 0.468, 0.333],
  [0x002e, 0.334, 0.278],
  [0x002f, 0.388, 0.278],
  [0x0030, 0.674, 0.556],
  [0x0031, 0.431, 0.556],
  [0x0032, 0.63, 0.556],
  [0x0033, 0.646, 0.556],
  [0x0034, 0.676, 0.556],
  [0x0035, 0.639, 0.556],
  [0x0036, 0.65, 0.556],
  [0x0037, 0.582, 0.556],
  [0x0038, 0.651, 0.556],
  [0x0039, 0.65, 0.556],
  [0x003a, 0.334, 0.333],
  [0x003b, 0.343, 0.333],
  [0x003c, 0.679, 0.584],
  [0x003d, 0.679, 0.584],
  [0x003e, 0.679, 0.584],
  [0x003f, 0.56, 0.611],
  [0x0040, 1.016, 0.975],
  [0x005b, 0.377, 0.333],
  [0x005c, 0.388, 0.278],
  [0x005d, 0.377, 0.333],
  [0x005e, 0.487, 0.584],
  [0x005f, 0.476, 0.556],
  [0x0060, 0.365, 0.333],
  [0x007b, 0.469, 0.389],
  [0x007c, 0.372, 0.28],
  [0x007d, 0.469, 0.389],
  [0x007e, 0.679, 0.584],
  [0x00a1, 0.338, 0.333],
  [0x00a2, 0.588, 0.556],
  [0x00a3, 0.639, 0.556],
  [0x00a4, 0.762, 0.556],
  [0x00a5, 0.57, 0.556],
  [0x00a6, 0.339, 0.28],
  [0x00a7, 0.59, 0.556],
  [0x00a8, 0.623, 0.333],
  [0x00a9, 0.914, 0.737],
  [0x00aa, 0.484, 0.37],
  [0x00ab, 0.66, 0.556],
  [0x00ac, 0.679, 0.584],
  [0x00ae, 0.665, 0.737],
  [0x00af, 0.439, 0.552],
  [0x00b0, 0.46, 0.4],
  [0x00b1, 0.679, 0.549],
  [0x00b2, 0.46, 0.333],
  [0x00b3, 0.472, 0.333],
  [0x00b4, 0.365, 0.333],
  [0x00b5, 0.628, 0.576],
  [0x00b6, 0.599, 0.556],
  [0x00b7, 0.334, 0.333],
  [0x00b8, 0.364, 0.333],
  [0x00b9, 0.333, 0.333],
  [0x00ba, 0.482, 0.365],
  [0x00bb, 0.66, 0.556],
  [0x00bc, 0.846, 0.834],
  [0x00bd, 0.881, 0.834],
  [0x00be, 0.92, 0.834],
  [0x00bf, 0.56, 0.611],
  [0x00d7, 0.679, 0.584],
  [0x00f7, 0.679, 0.549],
  [0x2010, 0.454, 0.333],
  [0x2011, 0.454, 0.333],
  [0x2012, 0.647, 0.556],
  [0x2013, 0.5, 0.556],
  [0x2014, 1.0, 1.0],
  [0x2015, 1.0, 1.0],
  [0x2016, 0.565, 0.498],
  [0x2017, 0.476, 0.552],
  [0x2018, 0.311, 0.278],
  [0x2019, 0.311, 0.278],
  [0x201a, 0.289, 0.278],
  [0x201b, 0.311, 0.278],
  [0x201c, 0.54, 0.5],
  [0x201d, 0.532, 0.5],
  [0x201e, 0.51, 0.5],
  [0x201f, 0.532, 0.5],
  [0x2020, 0.583, 0.556],
  [0x2021, 0.583, 0.556],
  [0x2022, 0.474, 0.35],
  [0x2023, 0.474, 0.56],
  [0x2024, 0.334, 0.29],
  [0x2025, 0.668, 0.58],
  [0x2026, 1.002, 1.0],
  [0x2027, 0.334, 0.29],
  [0x2030, 1.39, 1.0],
  [0x2031, 1.764, 1.69],
  [0x2032, 0.275, 0.24],
  [0x2033, 0.547, 0.479],
  [0x2034, 0.82, 0.479],
  [0x2035, 0.275, 0.22],
  [0x2036, 0.547, 0.44],
  [0x2037, 0.82, 0.66],
  [0x2038, 0.548, 0.46],
  [0x2039, 0.431, 0.333],
  [0x203a, 0.431, 0.333],
  [0x203b, 0.809, 0.64],
  [0x203c, 0.676, 0.604],
  [0x203d, 0.558, 0.51],
  [0x203e, 0.499, 0.333],
  [0x203f, 0.85, 0.82],
  [0x2040, 0.85, 0.82],
  [0x2041, 0.478, 0.45],
  [0x2042, 0.764, 0.72],
  [0x2043, 0.474, 0.56],
  [0x2044, 0.21, 0.167],
  [0x2045, 0.377, 0.36],
  [0x2046, 0.377, 0.36],
  [0x2047, 1.119, 1.02],
  [0x2048, 0.897, 0.8],
  [0x2049, 0.897, 0.8],
  [0x204a, 0.467, 0.44],
  [0x204b, 0.599, 0.6],
  [0x204c, 0.609, 0.59],
  [0x204d, 0.609, 0.59],
  [0x204e, 0.559, 0.5],
  [0x204f, 0.343, 0.3],
  [0x2050, 0.848, 0.81],
  [0x2051, 0.576, 0.54],
  [0x2052, 0.821, 0.74],
  [0x2053, 0.761, 0.73],
  [0x2054, 0.85, 0.82],
  [0x2055, 0.717, 0.55],
  [0x2056, 0.59, 0.59],
  [0x2057, 1.093, 0.88],
  [0x2058, 0.84, 0.84],
  [0x2059, 0.84, 0.84],
  [0x205a, 0.32, 0.32],
  [0x205b, 0.8, 0.8],
  [0x205c, 0.84, 0.84],
  [0x205d, 0.32, 0.32],
  [0x205e, 0.333, 0.333],
  [0x2212, 0.679, 0.584],
  [0x20ac, 0.685, 0.556],
];

describe('wave 58: dashes, punctuation and digits', () => {
  it('counts the em dash and the horizontal bar 1.02 em, not the average letter', () => {
    expect(characterUnits('\u2014')).toBe(102);
    expect(characterUnits('\u2015')).toBe(102);
    // the audit's name without spaces around the dashes: 5 dashes and 15 letters (I 0.30, r 0.41, w 0.85 ...)
    expect(textWidthEm('Ich\u2014du\u2014er\u2014sie\u2014es\u2014wir')).toBe(12.89);
    // the dash is wider than a letter next to it: a name made of dashes and letters is longer than before
    expect(textWidthEm('a\u2014b\u2014c\u2014d\u2014e\u2014f\u2014g\u2014h')).toBe(11.6); // f is 0.40
    expect(textWidthEm('\u2013')).toBe(0.58); // the en dash is narrower than a letter: the average stays
  });

  it('keeps the estimate at or above what both fonts measured, for every character of the groups', () => {
    const under = MEASURED.filter(
      ([cp, inter, liberation]) =>
        characterUnits(String.fromCodePoint(cp)) < Math.max(inter, liberation) * 100 - 1e-9,
    ).map(([cp]) => cp.toString(16));
    expect(under).toEqual([]);
  });

  it('adds only a small reserve to what is measured for the characters wider than the average', () => {
    for (const [cp, inter, liberation] of MEASURED) {
      const measured = Math.max(inter, liberation) * 100;
      if (cp >= 0x30 && cp <= 0x39) continue; // the digits are one class: 0 and 4 set the width
      if (/\p{Extended_Pictographic}/u.test(String.fromCodePoint(cp))) continue; // text symbols: 1.02 (or their own entry)
      if (measured <= 58.01) continue; // at or below the average letter: the average is the estimate
      const units = characterUnits(String.fromCodePoint(cp));
      expect(units, cp.toString(16)).toBeLessThanOrEqual(measured + 8);
    }
  });

  it('fixes the widths of the symbol groups (exact values)', () => {
    const groups: Array<[string, number]> = [
      ['\u2014\u2015\u2026%@', 102],
      ['\u2031', 180],
      ['\u2030', 140],
      ['\u2116', 112],
      ['\u00A4', 77],
      ['\u2047', 113],
      ['\u2048', 91],
      ['\u2057', 110],
      ['\u2058\u2059\u205C', 85],
      ['\u203F\u2040\u2050\u2054', 86],
      ['\u205B', 81],
      ['\u2034\u2037', 83],
      ['\u2052', 83],
      ['\u203B', 82],
      ['\u2042\u2053', 77],
      ['\u2055', 72],
      ['\u2025', 68],
      ['\u00AB\u00BB', 67],
      ['\u2012', 66],
      ['#$', 66],
      ['&', 73],
      ['\u00A3', 65],
      ['\u00A8\u00B5', 63],
      ['?\u00BF\u00B6\u204B\u204C\u204D', 62],
      ['\u2020\u2021\u00A2\u00A7^\u2056', 60],
      ['+<=>~\u00AC\u00B1\u00D7\u00F7\u2212', 69],
      ['\u20AC', 70],
    ];
    for (const [chars, units] of groups) {
      for (const ch of chars)
        expect(characterUnits(ch), `U+${ch.codePointAt(0)?.toString(16)}`).toBe(units);
    }
  });

  it('leaves the narrow dashes and quotes at the average letter', () => {
    for (const ch of '\u2010\u2011\u2013\u2018\u2019\u201A\u201C\u201D\u201E\u2022\u2039\u203A')
      expect(characterUnits(ch), `U+${ch.codePointAt(0)?.toString(16)}`).toBe(58);
  });

  it('counts a text symbol joined by a zero-width joiner as one emoji (1.25 em) without U+FE0F', () => {
    // man bouncing a ball, joiner, female sign: Extended_Pictographic only, no emoji presentation
    expect(textWidthEm('\u26F9\u200D\u2640')).toBe(1.25);
    expect(textWidthEm('\u26F9')).toBe(1.02); // alone it is a text symbol
    expect(textWidthEm('\u2640\u200D\u2642')).toBe(1.25);
  });

  it('gives the last code point of an assigned script block the width of the block', () => {
    const ends: Array<[number, number]> = [
      [0x058f, 77], // Armenian
      [0x1cbf, 77], // Georgian Extended
      [0x2d2f, 77], // Georgian Supplement
      [0x139f, 72], // Ethiopic Supplement
      [0x2ddf, 72], // Ethiopic Extended
      [0x0e7f, 64], // Thai
      [0x0eff, 64], // Lao
      [0x097f, 85], // Devanagari
      [0x09ff, 88], // Bengali
      [0x0a7f, 92], // Gurmukhi
      [0x0aff, 82], // Gujarati
      [0x0b7f, 85], // Oriya
      [0x0bff, 112], // Tamil
      [0x0c7f, 105], // Telugu
      [0x0cff, 105], // Kannada
      [0x0d7f, 100], // Malayalam
      [0x0dff, 85], // Sinhala
      [0x17ff, 160], // Khmer
      [0x19ff, 160], // Khmer Symbols
      [0x109f, 72], // Myanmar
      [0x18af, 105], // Mongolian
    ];
    for (const [cp, units] of ends)
      expect(characterUnits(String.fromCodePoint(cp)), `U+${cp.toString(16)}`).toBe(units);
    // and the first code point after each block is not in it
    expect(characterUnits('\u1CC0')).toBe(58); // Sundanese Supplement
    expect(characterUnits('\u0D80')).toBe(85); // Sinhala starts right after Malayalam
  });

  it('counts the digit names of the audit with the digit one at 0.57', () => {
    // 1111 1111 1111 1111 1111 overflowed 3.5 px per side at 320x568 in Liberation Sans Bold
    expect(textWidthEm('1111 1111 1111 1111 1111')).toBeCloseTo(20 * 0.57 + 4 * 0.3, 10);
  });
});

describe('graphemes', () => {
  it('splits by what a reader sees', () => {
    expect([...graphemes(`a${FLAG}${FAMILY}é`)]).toEqual(['a', FLAG, FAMILY, 'é']);
  });
});

describe('names fit the ring: the estimate holds for what browsers measured', () => {
  // widths measured in Chromium (16 px, bold sans): 16 CJK characters 259 px, MMMMMMMM 109 px,
  // WWWWWWWWWWWW 200 px (the old 0.58 em estimate gave 148, 74 and 111 px)
  const measured: Array<[string, number]> = [
    [CJK, 259],
    ['MMMMMMMM', 109],
    ['WWWWWWWWWWWW', 200],
  ];
  it.each(measured)('%s: the chosen font size keeps the real width inside the ray', (name, px) => {
    for (const length of [60, 120, 208, 400]) {
      const size = fontSizeForRay(name, length, 16);
      const real = (px / 16) * size; // the browser's width at the chosen size
      expect(real, `${name} at ${length}`).toBeLessThanOrEqual(length - 12 + 1e-9);
    }
  });

  it('a long CJK name is not given the size of a Latin one', () => {
    expect(fontSizeForRay(CJK, 208)).toBeCloseTo(196 / (16 * 1.02), 10);
    expect(fontSizeForRay('Page 30 name', 208)).toBe(16);
  });

  it('a name never gets a size larger than a shorter name of the same kind', () => {
    for (const unit of ['M', 'W', '日', 'i', 'a', '\u{1F4C5}']) {
      for (let n = 1; n < 30; n += 1) {
        const a = fontSizeForRay(unit.repeat(n), 150, 16);
        const b = fontSizeForRay(unit.repeat(n + 1), 150, 16);
        expect(b).toBeLessThanOrEqual(a);
      }
    }
  });
});

describe('fitLabel with wide and joined characters', () => {
  const lone = /(?<![\u{1F1E6}-\u{1F1FF}])[\u{1F1E6}-\u{1F1FF}](?![\u{1F1E6}-\u{1F1FF}])/u;

  it('cuts a row of flags between flags, never inside one', () => {
    for (let width = 8; width < 120; width += 3) {
      const { text } = fitLabel(FLAG.repeat(8), width, 12);
      expect(text, `width ${width}`).not.toMatch(lone);
      const body = text.endsWith('…') ? text.slice(0, -1) : text;
      expect(body.length % FLAG.length).toBe(0);
    }
    // 8 flags are 10 em: at 30 px and size 8 only (30/8 - 1.02) / 1.25 = 2.18, so 2 flags are left
    expect(fitLabel(FLAG.repeat(8), 30, 12)).toEqual({ text: `${FLAG.repeat(2)}…`, size: 8 });
  });

  it('cuts a joined emoji only whole, with no joiner before the ellipsis', () => {
    for (let width = 8; width < 140; width += 2) {
      const { text } = fitLabel(FAMILY.repeat(6), width, 12);
      expect(text, `width ${width}`).not.toMatch(/\u200D…?$/);
      expect(text.replace('…', '').length % FAMILY.length).toBe(0);
    }
  });

  it('keeps a letter with its marks together', () => {
    const { text } = fitLabel('é'.repeat(12), 20, 12);
    expect(text.startsWith('é')).toBe(true);
    expect(text.replace(/é/gu, '').replace('…', '')).toBe('');
  });

  it('counts a CJK name by its em width', () => {
    // 16.32 em at 8 px is 131 px: 100 px keeps (100/8 - 1.02) / 1.02 = 11.25, so 11 characters and the ellipsis
    expect(fitLabel(CJK, 100, 12)).toEqual({ text: `${[...CJK].slice(0, 11).join('')}…`, size: 8 });
    expect(fitLabel(CJK, 200, 12)).toEqual({ text: CJK, size: 12 });
    const shrunk = fitLabel(CJK, 160, 12);
    expect(shrunk.text).toBe(CJK);
    expect(shrunk.size).toBeCloseTo(160 / (16 * 1.02), 10);
  });

  it('wide capitals shrink the font before narrow letters do', () => {
    expect(fitLabel('WWWW', 40, 14).size).toBeLessThan(fitLabel('iiii', 40, 14).size);
    expect(fitLabel('MMMMMMMMMM', 40, 14).text).toBe('MMMM…');
  });

  it('shows a single character as is, however wide', () => {
    expect(fitLabel('日', 1, 14)).toEqual({ text: '日', size: 8 });
    expect(fitLabel(FAMILY, 1, 14)).toEqual({ text: FAMILY, size: 8 });
  });
});
