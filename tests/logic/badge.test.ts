import { describe, expect, it, vi } from 'vitest';
import {
  BADGE_HEIGHT,
  BADGE_MAX_CHARS,
  type BadgeBox,
  badgeFor,
  cleanBadge,
  clipBadge,
  fitBadge,
} from '../../src/logic/badge.ts';
import type { NavNode } from '../../src/logic/tree.ts';
import { expectNoHang } from './timing.ts';

const node: NavNode = { id: 'n', name: 'N' };

/** A pill that is really a pill: the text, its fixed height, at least as wide as high, a finite place. */
function expectPill(box: BadgeBox | undefined, text: string): BadgeBox {
  expect(box).not.toBeUndefined();
  const b = box!;
  expect(b.text).toBe(text);
  expect(b.height).toBe(BADGE_HEIGHT);
  expect(b.width).toBeGreaterThanOrEqual(b.height);
  expect(Number.isFinite(b.x) && Number.isFinite(b.y)).toBe(true);
  expect(b.reserve).toBeGreaterThan(b.height / 2);
  return b;
}

describe('cleanBadge', () => {
  it('keeps text, trims it and folds whitespace', () => {
    expect(cleanBadge('3')).toBe('3');
    expect(cleanBadge('  12 \n')).toBe('12');
    expect(cleanBadge('a\n\tb')).toBe('a b');
  });
  it('treats empty, blank and non-text as none', () => {
    for (const v of ['', '   ', '\n', undefined, null, {}, [], true, NaN, Infinity])
      expect(cleanBadge(v)).toBeUndefined();
  });
  it('treats a text of only invisible format characters as none', () => {
    for (const v of [
      '\u200B',
      ' \u200B',
      '\uFEFF',
      '\u2060',
      '\u200C\u200D',
      ' \u200B \uFEFF\u2060 ',
      '\u{E007F}',
    ])
      expect(cleanBadge(v)).toBeUndefined();
  });
  it('cuts zero-width characters at the edges and between characters, but keeps joiners inside emoji', () => {
    expect(cleanBadge('\u200B12\uFEFF')).toBe('12');
    expect(cleanBadge(' \u2060a\u200Bb ')).toBe('ab');
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    expect(cleanBadge(family)).toBe(family);
    expect(cleanBadge(` ${family} `)).toBe(family);
    const england = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}';
    expect(cleanBadge(england)).toBe(england);
  });
  it('reads x from 200000 zero-width characters around it, and nothing from them alone, without a hang', () => {
    const zw = '\u200B'.repeat(200000);
    const mix = '\u200B \u2060\uFEFF\t'.repeat(50000);
    expectNoHang(() => {
      expect(cleanBadge(`${zw}x`)).toBe('x');
      expect(cleanBadge(`${zw}x${zw}`)).toBe('x');
      expect(cleanBadge(`${mix}x${mix}`)).toBe('x');
      // invisible characters do not use up the 64 code points: what is visible behind them is kept
      expect(cleanBadge(`${zw}x${zw}y`)).toBe('xy');
      expect(cleanBadge('a\u200B\u200Bb')).toBe('ab');
      expect(cleanBadge(zw)).toBeUndefined();
      expect(cleanBadge(mix)).toBeUndefined();
    }, 'zero-width text');
  });
  it('is not used up by invisible characters before the text (fillers, braille blank, soft hyphen)', () => {
    expect(cleanBadge(`${'\u2800'.repeat(100)}x`)).toBe('x');
    expect(cleanBadge(`${'\u3164'.repeat(100)}x`)).toBe('x');
    expect(cleanBadge(`${'\u00AD'.repeat(100)}x`)).toBe('x');
    expect(cleanBadge(`${'\u2800'.repeat(100)}`)).toBeUndefined();
    expect(cleanBadge('\u3164\u3164\u3164\u3164 5')).toBe('5');
    expect(cleanBadge('\u200E\u200E\u200E5')).toBe('5');
    expect(cleanBadge('\u00AD\u00AD\u00AD5')).toBe('5');
    expect(clipBadge('\u3164\u3164\u3164\u3164 5')).toBe('5');
    expect(clipBadge('\u200E\u200E\u200E5')).toBe('5');
    expect(clipBadge('\u00AD\u00AD\u00AD5')).toBe('5');
  });
  it('keeps the sign of a right-to-left number format whole (LRM/ALM in front of it)', () => {
    for (const mark of ['\u200E', '\u200F', '\u061C']) {
      expect(cleanBadge(`${mark}-12`)).toBe('-12');
      expect(clipBadge(`${mark}-12`)).toBe('-12');
    }
    for (const locale of ['ar', 'fa', 'he']) {
      const shown = new Intl.NumberFormat(locale, { signDisplay: 'always' }).format(-12);
      expect(clipBadge(shown)).toBe(shown.replace(/[\u061C\u200E\u200F]/g, ''));
      expect(clipBadge(shown).length).toBeLessThanOrEqual(3);
    }
  });
  it('removes bidi controls that change the drawing', () => {
    for (const c of [
      '\u202A',
      '\u202B',
      '\u202C',
      '\u202D',
      '\u202E',
      '\u2066',
      '\u2067',
      '\u2068',
      '\u2069',
    ]) {
      expect(cleanBadge(`${c}abc`)).toBe('abc');
      expect(cleanBadge(`a${c}bc`)).toBe('abc');
    }
    expect(cleanBadge('\u202Eabc')).toBe('abc');
    expect(cleanBadge('\u2066abc')).toBe('abc');
    expect(cleanBadge('\u202E\u2066')).toBeUndefined();
  });
  it('keeps at most four combining marks per character, one stack per character', () => {
    expect(cleanBadge(`a${'\u0301'.repeat(200)}`)).toBe('a\u0301\u0301\u0301\u0301');
    expect(cleanBadge(`a${'\u0301'.repeat(4)}`)).toBe('a\u0301\u0301\u0301\u0301');
    expect(cleanBadge(`a${'\u0301'.repeat(5)}`)).toBe('a\u0301\u0301\u0301\u0301');
    expect(cleanBadge(`a${'\u0301'.repeat(3)}`)).toBe('a\u0301\u0301\u0301');
    expect(cleanBadge('a\u0301\u0316\u0302\u0317\u0303b')).toBe('a\u0301\u0316\u0302\u0317b');
    // marks without a base draw nothing alone
    expect(cleanBadge('\u0301\u0301')).toBeUndefined();
    expect(cleanBadge('a\u200B\u0301b')).toBe('ab');
    // variation selectors are not counted as marks
    expect(cleanBadge('\u2764\uFE0F')).toBe('\u2764\uFE0F');
    expect(cleanBadge('1\uFE0F\u20E3')).toBe('1\uFE0F\u20E3');
    const supplement = `a${'\u{E0100}\u{E01EF}'.repeat(5)}`;
    expect(cleanBadge(supplement)).toBe(supplement);
    // wave 174: the edges of that class: such a mark stays after four others, the marks beside it do not
    const four = `a${'\u0301'.repeat(4)}`;
    for (const free of ['\u034F', '\uFE00', '\uFE0F', '\u{E0100}', '\u{E01EF}'])
      expect(cleanBadge(four + free), JSON.stringify(free)).toBe(four + free);
    for (const counted of ['\u034E', '\u0350', '\uFE20'])
      expect(cleanBadge(four + counted), JSON.stringify(counted)).toBe(four);
  });
  it('does not let a run of joiners or variation selectors stack up behind a character', () => {
    expect(cleanBadge(`a${'\u200D'.repeat(500)}b`)).toBe('a\u200Db');
    expect(Array.from(cleanBadge(`a${'\uFE0F'.repeat(500)}`)!).length).toBe(12);
    expect(cleanBadge('a\u200D')).toBe('a');
    expect(cleanBadge('a\u200C')).toBe('a');
    // wave 174: tag characters are no such run, from the first (U+E0020) to the last (U+E007F)
    for (const tag of ['\u{E0020}', '\u{E007F}'])
      expect(cleanBadge(`a${tag}${tag}`), JSON.stringify(tag)).toBe(`a${tag}${tag}`);
  });
  it('keeps a cluster of exactly 12 code points whole and cuts one of 13 to 12', () => {
    const twelve = `\u{1F3F4}${'\u{E0067}'.repeat(11)}`;
    expect(Array.from(twelve).length).toBe(12);
    expect(cleanBadge(twelve)).toBe(twelve);
    const thirteen = `\u{1F3F4}${'\u{E0067}'.repeat(12)}`;
    expect(Array.from(thirteen).length).toBe(13);
    expect(cleanBadge(thirteen)).toBe(twelve);
    expect(Array.from(clipBadge(thirteen)).length).toBe(12);
  });
  it('cuts at 64 code points between characters, never inside one', () => {
    for (const [n, expected] of [
      [63, 63],
      [64, 64],
      [65, 64],
    ] as const)
      expect(Array.from(cleanBadge('a'.repeat(n))!).length).toBe(expected);
    // an astral character (surrogate pair) at the limit: it counts as one code point
    expect(Array.from(cleanBadge(`${'a'.repeat(63)}\u{1F600}`)!).length).toBe(64);
    expect(cleanBadge(`${'a'.repeat(63)}\u{1F600}\u{1F600}`)).toBe(`${'a'.repeat(63)}\u{1F600}`);
    expect(cleanBadge(`${'a'.repeat(64)}\u{1F600}`)).toBe('a'.repeat(64));
    // a family emoji that would cross the limit is left out whole
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}\u200D\u{1F466}';
    expect(cleanBadge(`${'a'.repeat(60)}${family}`)).toBe('a'.repeat(60));
    expect(cleanBadge(`${'a'.repeat(57)}${family}`)).toBe(`${'a'.repeat(57)}${family}`);
    // a space in between counts too
    expect(Array.from(cleanBadge(`${'a'.repeat(63)} b`)!).length).toBe(63);
    expect(cleanBadge(`${'a'.repeat(62)} b`)).toBe(`${'a'.repeat(62)} b`);
  });
  it('treats U+FEFF at the edges and inside as nothing, not as a space', () => {
    expect(cleanBadge('\uFEFFa\uFEFFb\uFEFF')).toBe('ab');
    expect(cleanBadge('a \uFEFF b')).toBe('a b');
  });
  it('folds runs of whitespace between characters into one space', () => {
    expect(cleanBadge('a \u200B \n\t b')).toBe('a b');
    expect(cleanBadge('  \u200B ')).toBeUndefined();
  });
  it('does not hang on 200000 and 400000 characters of every kind of filler (30 s guard)', () => {
    const runs = ['\u200B', '\u0301', '\u3164', '\u2800', ' ', '\u202E', '\u200D', '\uFE0F'];
    // no ratio of times (unstable under load): only the hang guard, at sizes where a quadratic
    // run is near the limit (21 to 34 s at 400000) and the linear code needs a fraction of a second
    for (const c of runs) {
      expectNoHang(() => cleanBadge(c.repeat(400000)), `cleanBadge ${JSON.stringify(c)}`);
      expectNoHang(() => clipBadge(`a${c.repeat(400000)}b`), `clipBadge ${JSON.stringify(c)}`);
    }
    for (const n of [200000, 400000])
      expectNoHang(() => cleanBadge(runs.join('').repeat(n / runs.length) + 'x'), `mixed ${n}`);
  });
  it('does not hang on 900000 characters (30 s guard with room to spare)', () => {
    // One more size, for the margin of the guard: a quadratic mutant (a loop of n * n / 4 simple steps in
    // `cleanBadge` or in `clipBadge`; both end in `badgeCharacters`): at 400000 characters the mutants
    // stay near the limit (21 to 34 s), at 900000 they exceed it by a factor of 4.7 to 5 (140 s and
    // 150 s, measured on a loaded machine); the linear code needs about 0.3 s.
    // `textWidth` cannot be reached with a long text by the public API (`fitBadge` cuts the text with
    // `clipBadge` first), so a quadratic mutant there is equivalent.
    const n = 900000;
    expectNoHang(() => cleanBadge('\u200B'.repeat(n)), 'cleanBadge 900000 zero-width spaces');
    expectNoHang(() => clipBadge(`a${'\u0301'.repeat(n)}b`), 'clipBadge 900000 combining marks');
    expectNoHang(() => cleanBadge(`a${' '.repeat(n)}b`), 'cleanBadge 900000 spaces');
  });
  it('treats a text of only fillers that draw nothing as none and drops them next to visible text', () => {
    for (const v of [
      '\u3164',
      '\u2800',
      '\u034F',
      '\uFE0F',
      ' \u3164\u2800\u034F\uFE0F\u200B ',
      '\u2800\n\u3164',
    ])
      expect(cleanBadge(v)).toBeUndefined();
    expect(cleanBadge('1\u2800')).toBe('1');
    expect(cleanBadge('\u2764\uFE0F')).toBe('\u2764\uFE0F');
  });
  it('keeps the combining marks of a character within a limit (no stack over the pill)', () => {
    const marks = '\u0301'.repeat(200000);
    let out: string | undefined;
    expectNoHang(() => {
      out = cleanBadge(`a${marks}`);
    }, 'combining marks');
    expect(out).toBe('a\u0301\u0301\u0301\u0301');
    expect(clipBadge(`a${marks}`)).toBe(out);
    // a text with several characters stays readable and bounded
    expect(Array.from(cleanBadge('x'.repeat(100000))!).length).toBeLessThanOrEqual(64);
    expect(clipBadge('x'.repeat(100000))).toBe('xx…');
  });
  it('does not cut the longest realistic emoji sequences', () => {
    const family =
      '\u{1F468}\u{1F3FD}\u200D\u{1F469}\u{1F3FD}\u200D\u{1F467}\u{1F3FD}\u200D\u{1F466}\u{1F3FD}';
    const kiss = '\u{1F469}\u{1F3FD}\u200D\u2764\uFE0F\u200D\u{1F48B}\u200D\u{1F468}\u{1F3FE}';
    expect(Array.from(family).length).toBe(11);
    expect(Array.from(kiss).length).toBe(10);
    for (const e of [family, kiss, `${family}${kiss}${family}`]) {
      expect(cleanBadge(e)).toBe(e);
      expect(clipBadge(e)).toBe(e);
    }
  });
  it('lets a finite number through as text', () => {
    expect(cleanBadge(7)).toBe('7');
    expect(cleanBadge(0)).toBe('0');
  });
});

describe('cleanBadge: what draws nothing is defined once', () => {
  const nothing = [
    '\u0000',
    '\u0007',
    '\u001B',
    '\u001F',
    '\u007F',
    '\u0085',
    '\u009F',
    '\uFFFE',
    '\uFFFF',
    '\u{10FFFF}',
    '\u0378', // unassigned
    '\uE000', // private use
    '\u{F0000}',
    '\uD800', // lone surrogates
    '\uDC00',
    '\u115F', // Hangul fillers
    '\u1160',
    '\u3164',
    '\uFFA0',
    '\u034F',
    '\u2800',
    '\u00AD',
    '\u180E',
    '\uFFF9',
    '\uFFFA',
    '\uFFFB',
    '\u{E0001}',
  ];
  it('treats a text of only such characters as none, also repeated or padded with spaces (clipBadge gives an empty text)', () => {
    for (const c of nothing) {
      expect(cleanBadge(c), JSON.stringify(c)).toBeUndefined();
      expect(cleanBadge(c.repeat(5))).toBeUndefined();
      expect(cleanBadge(` ${c} `)).toBeUndefined();
      expect(clipBadge(c)).toBe('');
    }
  });
  it('drops them between visible characters', () => {
    // U+034F and the tag characters are extending: after a visible character they stay with it
    for (const c of nothing.filter((c) => c !== '\u034F' && c !== '\u{E0001}')) {
      expect(cleanBadge(`a${c}b`), JSON.stringify(c)).toBe('ab');
      expect(cleanBadge(`${c}7${c}`)).toBe('7');
      expect(clipBadge(`${c}12${c}3${c}`)).toBe('123');
    }
    expect(cleanBadge('a\u0000b')).toBe('ab');
  });
  it('keeps the visible characters next to the annotation marks U+FFF9 to U+FFFB', () => {
    // wave 174: U+FFEE is the last assigned one before them, U+FFFC and U+FFFD follow them
    for (const c of ['\uFFEE', '\uFFFC', '\uFFFD'])
      expect(cleanBadge(c), JSON.stringify(c)).toBe(c);
  });
  it('removes control, unassigned, private-use and surrogate code points even inside a character', () => {
    expect(cleanBadge('a\u200D\u0000b')).toBe('a\u200Db');
    expect(cleanBadge('\u{1F44B}\u200D\uE000')).toBe('\u{1F44B}');
    expect(cleanBadge('\u0600\u0000\u0661')).toBe('\u0600\u0661');
    // wave 116: the unassigned (U+0378) and the lone surrogate halves, which the title promised and no line checked
    expect(cleanBadge('a\u200D\u0378b')).toBe('a\u200Db');
    expect(cleanBadge('\u{1F44B}\u200D\u0378')).toBe('\u{1F44B}');
    expect(cleanBadge('\u0600\u0378\u0661')).toBe('\u0600\u0661');
    expect(cleanBadge('a\u200D\uD800b')).toBe('a\u200Db');
    expect(cleanBadge('\u0600\uD800\u0661')).toBe('\u0600\u0661');
    expect(cleanBadge('\u0600\uDC00\u0661')).toBe('\u0600\u0661');
  });
  it('keeps format characters that do draw: the Arabic number signs', () => {
    for (const c of [
      '\u0600',
      '\u0601',
      '\u0602',
      '\u0603',
      '\u0604',
      '\u0605',
      '\u06DD',
      '\u070F',
      '\u08E2',
    ]) {
      expect(cleanBadge(`${c}\u0661\u0662\u0663`), JSON.stringify(c)).toBe(
        `${c}\u0661\u0662\u0663`,
      );
      expect(cleanBadge(`${c} \u0661`)).toBe(`${c} \u0661`);
      expect(cleanBadge(c)).toBe(c);
    }
    // the sign and its digit are one character: three characters stay whole, five are cut
    expect(clipBadge('\u0600\u0661\u0662\u0663')).toBe('\u0600\u0661\u0662\u0663');
    expect(clipBadge('\u0600\u0661\u0662\u0663\u0664')).toBe('\u0600\u0661\u0662…');
  });
  it('keeps joiners and variation selectors that stand inside a visible character', () => {
    expect(cleanBadge('a\u200Db')).toBe('a\u200Db');
    expect(cleanBadge('\u2764\uFE0F')).toBe('\u2764\uFE0F');
    // on their own they are gone
    expect(cleanBadge('a \u200D b')).toBe('a b');
    expect(cleanBadge('\u200D\uFE0F\u{E0067}')).toBeUndefined();
  });
  it('trims spaces that sit inside the first or last character (space + skin tone)', () => {
    expect(cleanBadge(' \u{1F3FD}x')).toBe('\u{1F3FD}x');
    expect(cleanBadge('x \u{1F3FD}')).toBe('x \u{1F3FD}');
    expect(cleanBadge('\u0600 ')).toBe('\u0600');
    expect(cleanBadge('  \u0600  ')).toBe('\u0600');
    // a space that belongs to the character before a gap is not doubled
    expect(cleanBadge('\u0600  a')).toBe('\u0600 a');
    expect(clipBadge(' \u{1F3FD}x')).toBe('\u{1F3FD}x');
  });
  it('gives the same text again where removing characters lets the rest grow together (five samples)', () => {
    for (const t of [
      '\u1100\u2060\u1161',
      '\u200D\u2060\u200D',
      'a\u200D\u2060\u200D\u200Bb',
      '\u1100\u00AD\u2060\u1161\u11A8',
      '\u{1F468}\u200D\u2060\u{1F469}',
    ]) {
      const once = cleanBadge(t);
      expect(cleanBadge(once), JSON.stringify(t)).toBe(once);
      expect(clipBadge(once ?? '')).toBe(clipBadge(t));
    }
    expect(cleanBadge('\u1100\u2060\u1161')).toBe('\u1100\u1161');
  });
  it('is not idempotent for every text: an artificial run of Hangul initials, fillers and marks changes once more', () => {
    // wave 178: the first run is followed by at most three more, this text needs a fourth
    const text = String.fromCodePoint(
      ...[0x115f, 0x1100, 0x115f, 0x1100, 0x1100, 0x200b, 0x115f, 0x1100, 0x1100, 0x115f, 0x1100],
      ...[0x1100, 0x115f, 0x301, 0x1100, 0x301, 0x1100, 0x301, 0x1100],
    );
    const once = cleanBadge(text)!;
    const twice = cleanBadge(once)!;
    expect([...once]).toHaveLength(13);
    expect([...twice]).toHaveLength(12);
    expect(cleanBadge(twice)).toBe(twice);
  });
  it('is not idempotent for every text: a broken emoji sequence changes once more, too', () => {
    // wave 180: no Hangul in it (people, skin tones, joiners, a keycap mark, both variation selectors); every run
    // cuts the last sequence differently, so no list of scripts names all the texts that need another run
    const text = String.fromCodePoint(
      ...[0x1f469, 0xfe0f, 0x1f3fb, 0xfe0f, 0xfe0f, 0x200d, 0x1f468, 0x20e3, 0xfe0f, 0x1f3fb],
      ...[0xfe0e, 0x200d, 0x1f467, 0x2764, 0x2764, 0x1f468, 0x1f469],
    );
    const once = cleanBadge(text)!;
    const twice = cleanBadge(once)!;
    expect([...once]).toHaveLength(13);
    expect([...twice]).toHaveLength(11);
    expect(cleanBadge(twice)).toBe(twice);
  });
  it('counts spaces as characters of the pill', () => {
    expect(clipBadge(' a b c d')).toBe('a …');
    expect(clipBadge('a b')).toBe('a b');
  });
  it('keeps one character and the ellipsis when the maximum is 0', () => {
    expect(clipBadge('abc', 0)).toBe('a…');
  });
});

describe('clipBadge', () => {
  it('leaves up to three characters alone', () => {
    expect(BADGE_MAX_CHARS).toBe(3);
    for (const t of ['1', '12', '123', '99+', 'ab']) expect(clipBadge(t)).toBe(t);
  });
  it('cuts a longer text to two characters and an ellipsis (three visible in all)', () => {
    expect(clipBadge('1234')).toBe('12…');
    expect(clipBadge('Hello world')).toBe('He…');
  });
  it('never cuts a surrogate pair in half', () => {
    expect(clipBadge('😀😀😀😀')).toBe('😀😀…');
    expect(clipBadge('😀😀😀')).toBe('😀😀😀');
    expect(clipBadge('a😀bc')).toBe('a😀…');
  });
  it('keeps a flag or a joined emoji whole (graphemes)', () => {
    expect(clipBadge('🇦🇹🇩🇪🇫🇷🇮🇹')).toBe('🇦🇹🇩🇪…');
    expect(clipBadge('👨\u200D👩\u200D👧x1234')).toBe('👨\u200D👩\u200D👧x…');
  });
  it('applies the same cleaning and bounds as cleanBadge', () => {
    expect(clipBadge('  \u200B ')).toBe('');
    expect(clipBadge(`${'\u2800'.repeat(100)}xyz9`)).toBe('xy…');
    expect(clipBadge(`a${'\u0301'.repeat(200)}`)).toBe('a\u0301\u0301\u0301\u0301');
    expect(clipBadge('\u202Eabc')).toBe('abc');
  });
  it('copes with a custom limit', () => {
    expect(clipBadge('abcdef', 5)).toBe('abcd…');
    expect(clipBadge('abc', 1)).toBe('a…');
  });
});

describe('badgeFor', () => {
  it('is none without a function', () => expect(badgeFor(undefined, node)).toBeUndefined());
  it('gives the cleaned text of the app function, with the node', () => {
    const seen: NavNode[] = [];
    expect(badgeFor((n) => (seen.push(n), ' 5 '), node)).toBe('5');
    expect(seen).toEqual([node]);
  });
  it('treats undefined and empty text as none', () => {
    expect(badgeFor(() => undefined, node)).toBeUndefined();
    expect(badgeFor(() => '', node)).toBeUndefined();
  });
  it('swallows a throwing function and non-text answers', () => {
    expect(
      badgeFor(() => {
        throw new Error('boom');
      }, node),
    ).toBeUndefined();
    expect(badgeFor((() => Promise.resolve('1')) as never, node)).toBeUndefined();
    expect(badgeFor((() => ({})) as never, node)).toBeUndefined();
  });
});

describe('fitBadge', () => {
  const wedge = (middle: number, width = 0.4) => ({ middle, width });
  const inner = 60;
  const outer = 150;

  it('is none for no or empty text', () => {
    expect(fitBadge(undefined, wedge(0), inner, outer)).toBeUndefined();
    expect(fitBadge('', wedge(0), inner, outer)).toBeUndefined();
  });

  it('puts an upright pill on the outer rim along the middle ray', () => {
    for (const middle of [0, 0.7, Math.PI / 2, 2.4, Math.PI, 4.1, -1.2]) {
      const box = expectPill(fitBadge('3', wedge(middle), inner, outer), '3');
      const r = Math.hypot(box.x, box.y);
      // the pill stays inside the ring, its far corner touches the rim from inside
      expect(r + Math.hypot(box.width, box.height) / 2).toBeGreaterThan(outer - 4);
      expect(r).toBeLessThan(outer);
      // on the ray: same direction as the middle angle (0 = top, clockwise)
      expect(box.x).toBeCloseTo(r * Math.sin(middle), 6);
      expect(box.y).toBeCloseTo(-r * Math.cos(middle), 6);
      // horizontal extent within the ring: the whole pill lies between rim and the name's room
      expect(box.height).toBe(BADGE_HEIGHT);
      expect(box.width).toBeGreaterThanOrEqual(box.height);
    }
  });

  it('cuts the text and grows the pill with it', () => {
    const one = fitBadge('1', wedge(0), inner, outer)!;
    const three = fitBadge('999', wedge(0), inner, outer)!;
    const long = fitBadge('9999999', wedge(0), inner, outer)!;
    expect(long.text).toBe('99…');
    expect(three.text).toBe('999');
    expect(three.width).toBeGreaterThan(one.width);
    expect(long.width).toBeLessThan(three.width + 8);
  });

  it('makes a wide emoji pill wider than a digit pill', () => {
    const digit = fitBadge('1', wedge(0), inner, outer)!;
    const emoji = fitBadge('😀😀', wedge(0), inner, outer)!;
    expect(emoji.width).toBeGreaterThan(digit.width);
  });

  it('counts a flag (two regional indicators) as one wide character, and invisible ones not at all', () => {
    const digit = fitBadge('1', wedge(0), inner, outer)!;
    const flag = fitBadge('\u{1F1E6}\u{1F1F9}', wedge(0), inner, outer)!;
    expect(flag.text).toBe('\u{1F1E6}\u{1F1F9}');
    expect(flag.width).toBeCloseTo(1.15 * 11 + 10, 6);
    expect(digit.width).toBeCloseTo(0.62 * 11 + 10, 6);
    const plain = fitBadge('12', wedge(0), inner, outer)!;
    expect(fitBadge('\u200E1\u200B2\u3164', wedge(0), inner, outer)!.width).toBe(plain.width);
  });

  it('counts a character as wide from the first to the last code point of each wide range, and as narrow right outside', () => {
    // wave 174 (finding of the wave 173 audit): the lower bound U+20000 of the astral range in `textWidth` as
    // U+19999 made the mathematical letters (U+1D400) wide and no test saw it. On each side of a bound stands
    // the nearest code point that can reach the pill and has been assigned since Unicode 15; between it and the
    // bound are only noncharacters (U+FFFE, U+1FFFF) and code points that no, or only a later, version assigns
    const width = (text: string) => fitBadge(text, wedge(0), inner, outer)!.width;
    for (const wide of [0x1100, 0x11ff, 0x2e80, 0xfffd, 0x20000, 0x323af])
      expect(width(String.fromCodePoint(wide)), wide.toString(16)).toBeCloseTo(1.15 * 11 + 10, 6);
    for (const narrow of [0x10ff, 0x1200, 0x2e5d, 0x10000, 0x1d400, 0x1fbf9])
      expect(width(String.fromCodePoint(narrow)), narrow.toString(16)).toBeCloseTo(
        0.62 * 11 + 10,
        6,
      );
    // above the last range only marks that draw nothing follow; inside a character they do not make it wide
    for (const mark of ['\u{E0020}', '\u{E0100}'])
      expect(width(`a${mark}`), mark.codePointAt(0)!.toString(16)).toBeCloseTo(0.62 * 11 + 10, 6);
  });

  it('reserves room on the name that does not depend on the angle', () => {
    const a = fitBadge('12', wedge(0), inner, outer)!;
    const b = fitBadge('12', wedge(1.9), inner, outer)!;
    expect(a.reserve).toBe(b.reserve);
    expect(a.reserve).toBeGreaterThan(a.height / 2);
  });

  it('hides the pill on a piece too narrow for it, independent of the angle', () => {
    const narrow = 0.1; // ~ 63 pieces on a wheel
    for (const middle of [0, 0.5, 1.6, 3, 5]) {
      expect(fitBadge('99+', wedge(middle, narrow), inner, outer)).toBeUndefined();
    }
    const same = [0, 0.5, 1.6, 3, 5].map(
      (m) => fitBadge('1', wedge(m, 0.18), inner, outer) !== undefined,
    );
    expect(new Set(same).size).toBe(1);
  });

  it('shows a short badge on a narrower piece than a long one', () => {
    const w = 0.16;
    expectPill(fitBadge('1', wedge(0, w), inner, outer), '1');
    expect(fitBadge('999', wedge(0, w), inner, outer)).toBeUndefined();
  });

  it('copes with one piece covering the whole wheel', () => {
    // the pill still sits on the middle ray (top, as the middle is 0), inside the ring
    const box = expectPill(fitBadge('1', wedge(0, 2 * Math.PI), inner, outer), '1');
    expect(box.x).toBeCloseTo(0, 6);
    expect(box.y).toBeLessThan(0);
    expect(Math.hypot(box.x, box.y)).toBeLessThan(outer);
  });

  it('hides the pill on a ring too thin to leave the name room', () => {
    expect(fitBadge('1', wedge(0), 100, 140)).toBeUndefined();
    // the same pill fits as soon as the ring leaves the name its room
    expectPill(fitBadge('1', wedge(0), 60, 150), '1');
  });

  it('leaves out the pill when it would push the name below a readable size', () => {
    const name = { text: 'A rather long name', base: 16 };
    // roomy ring: fine; thin ring: the name would get tiny, so no pill
    expectPill(fitBadge('1', wedge(0), 60, 250, name), '1');
    expect(fitBadge('1', wedge(0), 60, 150, name)).toBeUndefined();
    // a short name keeps its size with the pill
    expectPill(fitBadge('1', wedge(0), 60, 150, { text: 'Ok', base: 16 }), '1');
    // a name that was already below the floor is not pushed lower
    expect(fitBadge('1', wedge(0), 60, 150, { text: 'x'.repeat(40), base: 16 })).toBeUndefined();
  });

  it('survives nonsense geometry without throwing', () => {
    expect(fitBadge('1', wedge(NaN), inner, outer)).toBeUndefined();
    expect(fitBadge('1', wedge(0, NaN), inner, outer)).toBeUndefined();
    expect(fitBadge('1', wedge(0), NaN, outer)).toBeUndefined();
  });
});

describe('without Intl.Segmenter', () => {
  it('gives the same result as with it for everyday texts', async () => {
    const texts = [
      '3',
      '99+',
      ' 12 ',
      '\u00E9',
      'e\u0301',
      'Hello world',
      '\u{1F600}\u{1F600}x',
      '\u{1F1E6}\u{1F1F9}\u{1F1E9}\u{1F1EA}\u{1F1EB}\u{1F1F7}',
      '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}x1234',
      '\u{1F44B}\u{1F3FD}',
      '\u{1F44B}\u{1F3FD}\u{1F44B}\u{1F3FD}',
      '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}',
      '\u2764\uFE0F',
      '\u4E2D\u6587\u5B57',
      '\u200E-12',
      `a${'\u0301'.repeat(50)}`,
      '\u3164\u3164 5',
      '\u0600\u0661\u0662\u0663',
      '\u0600 \u0661',
      '\u06DD1',
      '\u0E01\u0E33',
      '\u1100\u1161\u11A8x',
      ' \u{1F3FD}x',
      'a\u0000b',
      'a\u200Dbcd',
      '\u0600\u2060\u0661',
      '\u0600\u0000\u0661',
      '\uFFFE\uFFFF',
      '\uD800a',
    ];
    const withSegmenter = texts.map((t) => [cleanBadge(t), clipBadge(t)]);
    vi.resetModules();
    vi.stubGlobal('Intl', {});
    try {
      const fallback = await import('../../src/logic/badge.ts');
      expect(typeof Intl.Segmenter).toBe('undefined');
      expect(texts.map((t) => [fallback.cleanBadge(t), fallback.clipBadge(t)])).toEqual(
        withSegmenter,
      );
      expect(fallback.clipBadge('\u{1F1E6}\u{1F1F9}\u{1F1E9}\u{1F1EA}\u{1F1EB}\u{1F1F7}')).toBe(
        '\u{1F1E6}\u{1F1F9}\u{1F1E9}\u{1F1EA}\u{1F1EB}\u{1F1F7}',
      );
      expect(fallback.cleanBadge(`${'\u2800'.repeat(100)}x`)).toBe('x');
      // prepended Arabic number signs stick to the next character, also with a space in between
      expect(fallback.cleanBadge('\u0600\u0661\u0662\u0663')).toBe('\u0600\u0661\u0662\u0663');
      expect(fallback.clipBadge('\u0600\u0661\u0662\u0663\u0664')).toBe('\u0600\u0661\u0662…');
      expect(fallback.cleanBadge('\u0600 \u0661')).toBe('\u0600 \u0661');
      // sara am and a Hangul syllable written as jamo count as one character each
      expect(fallback.clipBadge('\u0E01\u0E33\u0E01\u0E33\u0E01\u0E33\u0E01\u0E33')).toBe(
        '\u0E01\u0E33\u0E01\u0E33…',
      );
      expect(fallback.clipBadge('\u1100\u1161\u11A8'.repeat(4))).toBe(
        '\u1100\u1161\u11A8'.repeat(2) + '…',
      );
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
