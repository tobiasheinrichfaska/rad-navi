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
const FAMILY = '\u{1F468}‍\u{1F469}‍\u{1F467}'; // man, woman, girl joined

afterEach(() => vi.unstubAllGlobals());

describe('textWidthEm', () => {
  it('counts the average letter 0.58 em, wide capitals more, narrow letters less', () => {
    expect(textWidthEm('abcdeg')).toBe(3.48);
    expect(textWidthEm('')).toBe(0);
    expect(textWidthEm('W')).toBe(1.05);
    expect(textWidthEm('M')).toBe(0.9);
    expect(textWidthEm('MMMMMMMM')).toBeGreaterThan(8 * 0.58 * 1.4);
    expect(textWidthEm('illij')).toBe(5 * 0.3);
    expect(textWidthEm('illij.,')).toBe(2.22);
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
    expect(textWidthEm('1')).toBe(0.45);
    expect(textWidthEm('1⃣')).toBe(1.25);
  });

  it('counts the text symbols (c), (R) and TM by their own, narrower width', () => {
    expect(characterUnits('©')).toBe(92);
    expect(characterUnits('®')).toBe(70);
    expect(characterUnits('™')).toBe(70);
    expect(characterUnits('\u263A')).toBe(102); // another text symbol: as wide as CJK
  });

  it('counts a letter with marks once', () => {
    expect(textWidthEm('é')).toBe(0.58);
    expect(textWidthEm('Ḿ')).toBe(0.9);
  });

  it('counts zero-width and direction characters as nothing', () => {
    const zero = [
      '​',
      '‌',
      '‍',
      '‎',
      '‏',
      '‪',
      '‫',
      '‬',
      '‭',
      '‮',
      '⁦',
      '⁧',
      '⁨',
      '⁩',
      '﻿',
      '⁠',
      '؜',
      '\u{E0067}',
    ];
    for (const ch of zero) expect(characterUnits(ch), ch.codePointAt(0)?.toString(16)).toBe(0);
    expect(textWidthEm('a​b‎c')).toBe(1.74);
    expect(textWidthEm('﻿abc')).toBe(1.74);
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
    for (const ch of ".,:;!|'`") expect(characterUnits(ch), ch).toBe(36);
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
    expect(characterUnits('×')).toBe(58); // not a letter
    expect(characterUnits('E\u0301')).toBe(78); // a capital with a mark, as the precomposed one
    expect(characterUnits('\u00C9')).toBe(78);
    expect(textWidthEm('QUOKKAQUOKKA')).toBe(12 * 0.78);
    expect(textWidthEm('DATENSCHUTZERKLÄRUNG')).toBe(15); // 17 capitals at 0.78 and E, E, L at 0.58
    expect(textWidthEm('Apple')).toBe(2.82); // A 0.78, p p 0.58, l 0.30, e 0.58
  });

  it('counts digits 0.67 and the digit one 0.45; other decimal digits as an average letter', () => {
    for (const ch of '0234567890'.replace('1', '')) expect(characterUnits(ch), ch).toBe(67);
    expect(characterUnits('1')).toBe(45);
    expect(textWidthEm('100')).toBeCloseTo(0.45 + 0.67 + 0.67, 10);
    expect(characterUnits('٣')).toBe(58); // an Arabic-Indic digit is not in the table
  });

  it('counts % @ 1.00, per mille 1.40, numero 1.12, vulgar fractions 0.92 and the ellipsis 0.95', () => {
    expect(characterUnits('%')).toBe(100);
    expect(characterUnits('@')).toBe(100);
    expect(characterUnits('‰')).toBe(140);
    expect(characterUnits('№')).toBe(112);
    for (const ch of '¼½¾') expect(characterUnits(ch), ch).toBe(92);
    expect(characterUnits('…')).toBe(95);
    expect(ELLIPSIS_UNITS).toBe(95);
    expect(characterUnits('&')).toBe(58); // not measured: stays the average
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
    for (const ch of '★☆') expect(characterUnits(ch), ch).toBe(105);
    expect(textWidthEm('★☆★☆★')).toBe(5 * 1.05);
    expect(characterUnits('\u2190')).toBe(95);
    expect(characterUnits('\u21FF')).toBe(95);
    expect(characterUnits('\u25A0')).toBe(92);
    expect(characterUnits('\u25FF')).toBe(92);
    expect(characterUnits('\u2605')).toBe(105);
    expect(characterUnits('\u26FF')).toBe(105);
    expect(characterUnits('\u2700')).toBe(92);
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
    // 8 flags are 10 em: at 30 px and size 8 only (30/8 - 0.58) / 1.25 = 2 flags are left
    expect(fitLabel(FLAG.repeat(8), 30, 12)).toEqual({ text: `${FLAG.repeat(2)}…`, size: 8 });
  });

  it('cuts a joined emoji only whole, with no joiner before the ellipsis', () => {
    for (let width = 8; width < 140; width += 2) {
      const { text } = fitLabel(FAMILY.repeat(6), width, 12);
      expect(text, `width ${width}`).not.toMatch(/‍…?$/);
      expect(text.replace('…', '').length % FAMILY.length).toBe(0);
    }
  });

  it('keeps a letter with its marks together', () => {
    const { text } = fitLabel('é'.repeat(12), 20, 12);
    expect(text.startsWith('é')).toBe(true);
    expect(text.replace(/é/gu, '').replace('…', '')).toBe('');
  });

  it('counts a CJK name by its em width', () => {
    // 16.32 em at 8 px is 131 px: 100 px keeps (100/8 - 0.58) = 11 characters and the ellipsis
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
