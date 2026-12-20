// Gaps found by the wave-55 mutation sweep: each test fails with the hand-applied mutant named in its
// comment and passes without it. No clocks, no DOM; markup from renderToString.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WheelNav } from '../../src/index.ts';
import { Frame } from '../../src/ui/Frame.tsx';
import { Ring, type RingPiece } from '../../src/ui/Ring.tsx';
import { fieldWedge } from '../../src/logic/wheel.ts';
import { areaNode } from '../../src/logic/tree.ts';
import { surfaces } from '../../src/ui/colors.ts';
import { smallTree } from '../logic/fixtures.ts';

/** The opening tag of the first element that matches `pattern` (attributes in any order). */
const tagOf = (html: string, pattern: RegExp) =>
  html.match(new RegExp(`<g[^>]*${pattern.source}[^>]*>`))?.[0] ?? '';

describe('wave 55: a piece with opacity 0 stays at 0', () => {
  const ring = (opacity: number | undefined, focused = false) =>
    renderToString(
      createElement(Ring, {
        pieces: [
          {
            id: 'p',
            node: { id: 'p', name: 'Pea' },
            wedge: fieldWedge(0, 0, 2),
            color: '#123456',
            opacity,
            badge: '3',
            choose: () => undefined,
          } satisfies RingPiece,
        ],
        cx: 0,
        cy: 0,
        inner: 40,
        outer: 100,
        baseFont: 14,
        surfaces: surfaces(false),
        initialFocusedId: focused ? 'p' : undefined,
      }),
    );

  // mutants: `(s.opacity ?? 1)` as `(s.opacity || 1)` in the piece, in the badge group, in the focus
  // group (a piece that is moving in during the open animation has opacity 0 in some frames and must
  // not flash at full strength)
  it('the piece, its badge pill and its focus contour keep opacity 0', () => {
    const html = ring(0, true);
    expect(tagOf(html, /role="button"/)).toContain('opacity="0"');
    expect(tagOf(html, /data-badge="p"/)).toContain('opacity="0"');
    const focus = html.match(/<g[^>]*>(?=<path class="rn-focus)/)?.[0] ?? '';
    expect(focus).toContain('opacity="0"');
  });

  it('a missing opacity is 1, a given one is kept', () => {
    for (const html of [ring(undefined, true), ring(1, true)]) {
      expect(tagOf(html, /role="button"/)).toContain('opacity="1"');
      expect(tagOf(html, /data-badge="p"/)).toContain('opacity="1"');
      expect(html.match(/<g[^>]*>(?=<path class="rn-focus)/)?.[0]).toContain('opacity="1"');
    }
    const half = ring(0.5, true);
    expect(tagOf(half, /role="button"/)).toContain('opacity="0.5"');
    expect(tagOf(half, /data-badge="p"/)).toContain('opacity="0.5"');
  });
});

/** The text nodes of a markup string, read with a small tokenizer (a `<` opens a tag up to the next `>`). */
function textOf(markup: string): string {
  let out = '';
  let inTag = false;
  for (const c of markup) {
    if (c === '<') inTag = true;
    else if (c === '>' && inTag) inTag = false;
    else if (!inTag) out += c;
  }
  return out;
}

describe('wave 55: the path bar', () => {
  // mutant: `i > 0 &&` as `i > 1 &&` (no separator between the first two entries)
  it('a separator stands right after the first entry and between all the others', () => {
    const nodes = ['Root', 'Wide', 'Page 30'].map((name, i) =>
      areaNode({ [`p${i}`]: { name } }, `n${i}`, name, [`p${i}`]),
    );
    const html = renderToString(
      createElement(Frame, { path: nodes, onJump: () => undefined, children: 'x' }),
    );
    // the text of the bar: tags removed, the separators stay. They are plain text, not `aria-hidden`, so a
    // screen reader reads them too (Known Limitations, wave 76: a DOM change after v0.2.0 is the owner's call)
    const text = textOf(html.split('role="status"')[0]!).replace(/\s+/g, '');
    expect(text).toContain('Root›Wide›Page30');
    expect(text.startsWith('›')).toBe(false);
  });
});

describe('wave 55: no positive tabindex', () => {
  // mutant: `tabIndex: 0` of a piece as `tabIndex: 1` (it would jump the queue before everything else)
  it('the wheel view has no positive tabindex (0 or -1 only; the pieces and hubs are tab stops)', () => {
    const html = renderToString(createElement(WheelNav, { tree: smallTree() }));
    const values = [...html.matchAll(/tabindex="(-?\d+)"/g)].map((m) => Number(m[1]));
    expect(values.length).toBeGreaterThan(2); // the pieces and the two hubs are tab stops
    expect(values.filter((v) => v > 0)).toEqual([]);
    expect(values.every((v) => v === 0 || v === -1)).toBe(true);
  });

  it('a Ring piece is a tab stop with tabindex 0', () => {
    const html = renderToString(
      createElement(Ring, {
        pieces: [
          {
            id: 'p',
            node: { id: 'p', name: 'Pea' },
            wedge: fieldWedge(0, 0, 2),
            color: '#123456',
            choose: () => undefined,
          },
        ],
        cx: 0,
        cy: 0,
        inner: 40,
        outer: 100,
        baseFont: 14,
        surfaces: surfaces(false),
      }),
    );
    expect(tagOf(html, /role="button"/)).toContain('tabindex="0"');
  });
});
