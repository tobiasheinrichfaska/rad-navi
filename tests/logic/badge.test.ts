import { describe, expect, it } from 'vitest';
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
  it('cuts zero-width characters at the edges but keeps joiners inside a visible text', () => {
    expect(cleanBadge('\u200B12\uFEFF')).toBe('12');
    expect(cleanBadge(' \u2060a\u200Bb ')).toBe('a\u200Bb');
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    expect(cleanBadge(family)).toBe(family);
    expect(cleanBadge(` ${family} `)).toBe(family);
    const england = '\u{1F3F4}\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}';
    expect(cleanBadge(england)).toBe(england);
  });
  it('stays fast on very long runs of zero-width characters (no quadratic regex)', () => {
    const zw = '\u200B'.repeat(200000);
    const mix = '\u200B \u2060\uFEFF\t'.repeat(50000);
    const t = performance.now();
    expect(cleanBadge(`${zw}x`)).toBe('x');
    expect(cleanBadge(`${zw}x${zw}`)).toBe('x');
    expect(cleanBadge(`${mix}x${mix}`)).toBe('x');
    // the zero-width run uses up the 64 code points that are looked at: nothing visible follows
    expect(cleanBadge(`${zw}x${zw}y`)).toBe('x');
    expect(cleanBadge('a\u200B\u200Bb')).toBe('a\u200B\u200Bb');
    expect(cleanBadge(zw)).toBeUndefined();
    expect(cleanBadge(mix)).toBeUndefined();
    expect(performance.now() - t).toBeLessThan(3000);
  });
  it('treats a text of only fillers that draw nothing as none, but keeps them in a visible text', () => {
    for (const v of [
      '\u3164',
      '\u2800',
      '\u034F',
      '\uFE0F',
      ' \u3164\u2800\u034F\uFE0F\u200B ',
      '\u2800\n\u3164',
    ])
      expect(cleanBadge(v)).toBeUndefined();
    expect(cleanBadge('1\u2800')).toBe('1\u2800');
    expect(cleanBadge('\u2764\uFE0F')).toBe('\u2764\uFE0F');
  });
  it('keeps the combining marks of a character within a limit (no stack over the pill)', () => {
    const marks = '\u0301'.repeat(200000);
    const t = performance.now();
    const out = cleanBadge(`a${marks}`)!;
    expect(performance.now() - t).toBeLessThan(3000);
    expect(Array.from(out).length).toBeLessThanOrEqual(12);
    expect(out.startsWith('a\u0301')).toBe(true);
    expect(clipBadge(`a${marks}`)).toBe(out);
    expect(Array.from(clipBadge(`a${marks}`)).length).toBeLessThanOrEqual(12);
    // a text with several characters stays readable and bounded
    expect(Array.from(cleanBadge('x'.repeat(100000))!).length).toBeLessThanOrEqual(64);
    expect(clipBadge('x'.repeat(100000))).toBe('xx…');
  });
  it('does not cut the longest realistic emoji sequences', () => {
    const family =
      '\u{1F468}\u{1F3FD}\u200D\u{1F469}\u{1F3FD}\u200D\u{1F467}\u{1F3FD}\u200D\u{1F466}\u{1F3FD}';
    const kiss = '\u{1F469}\u{1F3FD}\u200D\u2764\uFE0F\u200D\u{1F48B}\u200D\u{1F468}\u{1F3FE}';
    expect(Array.from(family).length).toBe(11);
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
    expect(clipBadge('👨‍👩‍👧x1234')).toBe('👨‍👩‍👧x…');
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
