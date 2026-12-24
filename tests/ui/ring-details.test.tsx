import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { fitBadge } from '../../src/logic/badge.ts';
import { surfaces } from '../../src/ui/colors.ts';
import { Ring, type RingPiece } from '../../src/ui/Ring.tsx';
import { escapeRegExp } from '../escape-regexp.ts';
import { pointAt } from '../../src/ui/wheelDrawing.ts';

// Wave 60: what `Ring.tsx` draws around a badge pill and for a planned piece (mutants of the pill's
// rectangle, of the room the name leaves for it and of the planned dimming survived). The numbers
// follow from the file's own comments: the rectangle is centred on the pill's origin where the number
// is centred, the name's middle ray point lies between `inner` and `outer - reserve`, a planned piece
// is drawn at half opacity.

const INNER = 50;
const OUTER = 150;
const BASE = 14;
const SPACE = ' (soon)';

const piece = (id: string, middle: number, extra: Partial<RingPiece> = {}): RingPiece => ({
  id,
  node: { id, name: id.toUpperCase() },
  wedge: { middle, width: 1.2 },
  color: '#123456',
  choose: () => undefined,
  ...extra,
});

function html(pieces: RingPiece[], focus?: string): string {
  return renderToString(
    createElement(
      'svg',
      null,
      createElement(Ring, {
        pieces,
        cx: 0,
        cy: 0,
        inner: INNER,
        outer: OUTER,
        baseFont: BASE,
        surfaces: surfaces(false),
        plannedLabel: SPACE,
        ...(focus ? { initialFocusedId: focus } : {}),
      }),
    ),
  );
}

/** The attributes of the first tag of `name` in `markup`, as strings. */
function attrs(markup: string, name: string): Record<string, string> {
  const tag = new RegExp(`<${escapeRegExp(name)}\\s([^>]*)>`).exec(markup)?.[1] ?? '';
  return Object.fromEntries(
    [...tag.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]),
  );
}

/** The markup of the badge group of piece `id` (data-badge="<id>"). */
function badgeGroup(markup: string, id: string): string {
  const start = markup.indexOf(`data-badge="${id}"`);
  expect(start, `a pill for ${id}`).toBeGreaterThan(-1);
  const from = markup.lastIndexOf('<g', start);
  return markup.slice(from, markup.indexOf('</g>', start) + 4);
}

describe('the badge pill', () => {
  const out = html([piece('a', 0, { badge: '7' }), piece('b', 2.5, { badge: '123' })]);

  it('has its rectangle centred on the origin, behind the number, with fully rounded ends', () => {
    for (const [id, text, middle] of [
      ['a', '7', 0],
      ['b', '123', 2.5],
    ] as const) {
      const box = fitBadge(text, { middle, width: 1.2 }, INNER, OUTER, {
        text: id.toUpperCase(),
        base: BASE,
      });
      expect(box, `pill of ${id}`).toBeDefined();
      const group = badgeGroup(out, id);
      const rect = attrs(group, 'rect');
      const width = Number(rect['width']);
      const height = Number(rect['height']);
      expect(width).toBeCloseTo(box!.width, 8);
      expect(height).toBeCloseTo(box!.height, 8);
      expect(Number(rect['x'])).toBeCloseTo(-width / 2, 8);
      expect(Number(rect['y'])).toBeCloseTo(-height / 2, 8);
      expect(Number(rect['rx'])).toBeCloseTo(height / 2, 8);
      // the rectangle comes before the number (the number is drawn on it) and the number has no
      // offset of its own: both are centred on the pill's origin
      expect(group.indexOf('<rect')).toBeLessThan(group.indexOf('<text'));
      const number = attrs(group, 'text');
      expect(number['x']).toBeUndefined();
      expect(number['y']).toBeUndefined();
      expect(number['text-anchor']).toBe('middle');
      expect(number['dominant-baseline']).toBe('central');
      expect(group).toContain(
        `transform="translate(${attrs(group, 'g')['transform']!.slice(10, -1)})"`,
      );
      const [tx, ty] = attrs(group, 'g')['transform']!.slice(10, -1).split(' ').map(Number);
      expect(tx).toBeCloseTo(box!.x, 8);
      expect(ty).toBeCloseTo(box!.y, 8);
    }
  });

  it('makes the name give way: it is centred between the inner edge and the start of the pill', () => {
    const withBadge = html([piece('a', 0.7, { badge: '7' })]);
    const without = html([piece('a', 0.7)]);
    const box = fitBadge('7', { middle: 0.7, width: 1.2 }, INNER, OUTER, {
      text: 'A',
      base: BASE,
    })!;
    const nameOf = (markup: string) => {
      const t = attrs(markup.slice(markup.indexOf('<text')), 'text');
      return { x: Number(t['x']), y: Number(t['y']) };
    };
    const room = (end: number) => pointAt(0.7, (INNER + end) / 2);
    expect(nameOf(without).x).toBeCloseTo(room(OUTER).x, 8);
    expect(nameOf(without).y).toBeCloseTo(room(OUTER).y, 8);
    expect(nameOf(withBadge).x).toBeCloseTo(room(OUTER - box.reserve).x, 8);
    expect(nameOf(withBadge).y).toBeCloseTo(room(OUTER - box.reserve).y, 8);
    // and really closer to the centre than without a pill, by half of the reserve
    const distance = (p: { x: number; y: number }) => Math.hypot(p.x, p.y);
    expect(distance(nameOf(without)) - distance(nameOf(withBadge))).toBeCloseTo(box.reserve / 2, 8);
  });
});

describe('a pill that would make the name too small (wave 180)', () => {
  // `fitBadge` is told the name and its base size only by `Ring`; without them the pill was drawn all the same and
  // the name shrank below 11 px
  const hasPill = (name: string, label?: string) =>
    renderToString(
      createElement(
        'svg',
        null,
        createElement(Ring, {
          pieces: [piece('a', 0, { node: { id: 'a', name }, label, badge: '7' })],
          cx: 0,
          cy: 0,
          inner: INNER,
          outer: OUTER,
          baseFont: BASE,
          surfaces: surfaces(false),
        }),
      ),
    ).includes('data-badge="a"');

  it('a short name has its pill, a long one keeps its size and has none', () => {
    expect(hasPill('Alpha')).toBe(true);
    expect(hasPill('Household expenses')).toBe(false);
    // the name as drawn counts, not the longer label for screen readers
    expect(hasPill('Alpha', 'Alpha · Household expenses')).toBe(true);
  });
});

describe('a planned piece is dimmed', () => {
  const pieces = [
    piece('a', 0, { badge: '7' }),
    {
      ...piece('b', 2, { badge: '7', labelOpacity: 0.5 }),
      node: { id: 'b', name: 'B', planned: true as const },
    },
    { ...piece('c', 4, { opacity: 0.8 }), node: { id: 'c', name: 'C', planned: true as const } },
    piece('d', 5.5, { opacity: 0.8 }),
  ];
  const out = html(pieces, 'b');

  /** The opacity of the group that carries the aria-label starting with `label`. */
  const pieceOpacity = (label: string): number =>
    Number(
      attrs(out.slice(out.lastIndexOf('<g', out.indexOf(`aria-label="${label}`))), 'g')['opacity'],
    );

  it('draws a normal piece at its own opacity and a planned one at half of it', () => {
    expect(pieceOpacity('A')).toBe(1);
    expect(pieceOpacity('B')).toBe(0.5);
    expect(pieceOpacity('C')).toBeCloseTo(0.4, 10);
    expect(pieceOpacity('D')).toBe(0.8);
  });

  it('dims the pill and the focus contour of a planned piece the same way', () => {
    // the pill of A is not dimmed, the pill of B is half, times the name's own fade (0.5)
    expect(Number(attrs(badgeGroup(out, 'a'), 'g')['opacity'])).toBe(1);
    expect(Number(attrs(badgeGroup(out, 'b'), 'g')['opacity'])).toBeCloseTo(0.25, 10);
    const focusStart = out.lastIndexOf('<g', out.indexOf('rn-focus'));
    expect(Number(attrs(out.slice(focusStart), 'g')['opacity'])).toBe(0.5);
  });

  it('adds the planned text to the label of a planned piece only', () => {
    expect(out).toContain('aria-label="B (soon), 7"');
    expect(out).toContain('aria-label="C (soon)"');
    expect(out).toContain('aria-label="A, 7"');
    expect(out).toContain('aria-label="D"');
  });
});

describe('a name faded out to 0 takes its badge with it (wave 76)', () => {
  // mutant: `(s.labelOpacity ?? 1)` as `(s.labelOpacity || 1)` in the pill's opacity (0 counted as "not set",
  // the pill stayed fully visible next to a name that is gone)
  const out = html([
    piece('a', 0, { badge: '7', labelOpacity: 0 }),
    piece('b', 2.5, { badge: '7', labelOpacity: 0.5 }),
    piece('c', 5, { badge: '7' }),
  ]);

  it('draws the pill at opacity 0, as the name is not drawn at all', () => {
    expect(Number(attrs(badgeGroup(out, 'a'), 'g')['opacity'])).toBe(0);
    expect(out).not.toMatch(/<text[^>]*>A<\/text>/);
  });

  it('keeps the in-between value and the default of the other pills', () => {
    expect(Number(attrs(badgeGroup(out, 'b'), 'g')['opacity'])).toBe(0.5);
    expect(Number(attrs(badgeGroup(out, 'c'), 'g')['opacity'])).toBe(1);
  });
});

describe('the opacity of the name and the keyboard stop of a piece (wave 112)', () => {
  // `opacity={s.labelOpacity ?? 1}` at the name's <text>: the mutant `?? 0` hid every name and no test went red
  // (only 0 and 0.5 were tested); `&&` for `??` changes only a value between 0 and 1 (0.5 became 1).
  const out = html([
    piece('a', 0),
    piece('b', 2.5, { labelOpacity: 0.5 }),
    piece('c', 5, { labelOpacity: 1 }),
  ]);
  /** The attributes of the name's <text> of piece `name` (the label as drawn, upper case). */
  const nameTag = (name: string): Record<string, string> => {
    const tag = new RegExp(`<text\\s([^>]*)>${name}</text>`).exec(out)?.[1] ?? '';
    return Object.fromEntries(
      [...tag.matchAll(/([a-zA-Z-]+)="([^"]*)"/g)].map((m) => [m[1]!, m[2]!]),
    );
  };

  it('draws a name without a labelOpacity fully opaque (exactly 1, not 0 and not a clamped 2)', () => {
    expect(nameTag('A')['opacity']).toBe('1');
  });

  it('passes an explicit labelOpacity on unchanged', () => {
    expect(nameTag('B')['opacity']).toBe('0.5');
    expect(nameTag('C')['opacity']).toBe('1');
  });

  it('gives a piece without choose neither a role nor a tab stop (a stop without an action)', () => {
    const bare = html([
      piece('a', 0, { choose: undefined }),
      piece('b', 2.5, { choose: undefined }),
    ]);
    expect(bare).not.toContain('role="button"');
    expect(bare).not.toContain('tabindex');
    expect(bare).not.toContain('aria-label');
    // the names are still drawn
    expect(bare).toMatch(/<text[^>]*>A<\/text>/);
    // and one piece with an action is a button with a tab stop
    const mixed = html([piece('a', 0, { choose: undefined }), piece('b', 2.5)]);
    expect(mixed.match(/role="button"/g)).toHaveLength(1);
    expect(mixed.match(/tabindex="0"/g)).toHaveLength(1);
  });
});

describe('the default see-through of a bare Ring (wave 94)', () => {
  it('a Ring without seeThrough draws its pieces fully opaque; an explicit value is passed on', () => {
    // `seeThrough = 1` in `Ring` (public export): `WheelNav` always passes 0.84, so only a bare Ring shows the default
    const bare = html([piece('a', 0)]);
    expect(attrs(bare, 'path')['fill-opacity']).toBe('1');
    const marked = renderToString(
      createElement(
        'svg',
        null,
        createElement(Ring, {
          pieces: [piece('a', 0)],
          cx: 0,
          cy: 0,
          inner: INNER,
          outer: OUTER,
          baseFont: BASE,
          seeThrough: 0.84,
          surfaces: surfaces(false),
        }),
      ),
    );
    expect(attrs(marked, 'path')['fill-opacity']).toBe('0.84');
  });
});
