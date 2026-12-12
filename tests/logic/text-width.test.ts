import { afterEach, describe, expect, it, vi } from 'vitest';
import { fontSizeForRay } from '../../src/logic/ring.ts';
import { fitLabel } from '../../src/logic/shortcuts.ts';
import { characterUnits, graphemes, textWidthEm } from '../../src/logic/text.ts';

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
    expect(textWidthEm('illij.,')).toBe(7 * 0.3);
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
    expect(textWidthEm('1')).toBe(0.58);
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
    expect(characterUnits('Æ')).toBe(90);
    expect(characterUnits('Œ')).toBe(90);
    for (const ch of "ijl.,:;!|'`") expect(characterUnits(ch), ch).toBe(30);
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
