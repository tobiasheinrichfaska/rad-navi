// The badge prop in the first render and in the source: with the prop absent (or giving nothing)
// the markup is the one of the version without it; with it a small pill and a screen reader label.
// Looks and taps in a browser: see MT-11.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXTS, WheelNav, type NavNode } from '../../src/index.ts';
import { areaNode, distributor } from '../../src/logic/tree.ts';
import { smallTree } from '../logic/fixtures.ts';

const src = (file: string) => readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
const render = (props: Partial<Parameters<typeof WheelNav>[0]> = {}) =>
  renderToString(createElement(WheelNav, { tree: smallTree(), ...props }));
const count = (html: string, part: string) => html.split(part).length - 1;

describe('badge prop', () => {
  it('does not change the markup when absent or when it gives nothing', () => {
    const plain = render();
    expect(render({ badge: undefined })).toBe(plain);
    expect(render({ badge: () => undefined })).toBe(plain);
    expect(render({ badge: () => '' })).toBe(plain);
    expect(render({ badge: () => '  ' })).toBe(plain);
    expect(plain).not.toContain('data-badge');
  });

  it('draws a pill and names the badge in the label of a piece', () => {
    const html = render({ badge: (n: NavNode) => (n.id === 'one/alpha' ? '3' : undefined) });
    expect(html).toContain('data-badge="page-one/alpha"');
    expect(count(html, 'data-badge=')).toBe(1);
    expect(html).toContain('aria-label="Alpha · One, 3"');
    // the label of a piece without a badge stays
    expect(html).toContain('aria-label="Alpha · Three"');
    expect(html).toContain('>3</text>');
  });

  it('gives the areas below a badge too', () => {
    const html = render({ badge: (n: NavNode) => (n.id === 'two' ? '12' : undefined) });
    expect(html).toContain('data-badge="area-two"');
    expect(html).toContain('aria-label="Two, 12"');
  });

  it('hides the pill from screen readers and from taps', () => {
    const html = render({ badge: () => '5' });
    const pills = html.match(/<g[^>]*data-badge=[^>]*>/g) ?? [];
    expect(pills.length).toBeGreaterThan(0);
    for (const p of pills) {
      expect(p).toContain('aria-hidden="true"');
      expect(p).toContain('pointer-events:none');
    }
    expect(html.match(/<text[^>]*>5<\/text>/)?.[0]).toContain('pointer-events:none');
  });

  it('cuts a long text on the pill but keeps it whole in the label', () => {
    const html = render({ badge: (n: NavNode) => (n.id === 'one/alpha' ? '12345' : undefined) });
    expect(html).toContain('>12…</text>');
    expect(html).toContain('aria-label="Alpha · One, 12345"');
  });

  it('keeps the label with the badge where the piece has no room for a pill', () => {
    // 300 pages: far too narrow for a pill
    const pages = Object.fromEntries(
      Array.from({ length: 300 }, (_, i) => [`p${i}`, { name: `P${i}` }]),
    );
    const tree = distributor('root', 'Root', [areaNode(pages, 'big', 'Big', Object.keys(pages))]);
    const html = renderToString(
      createElement(WheelNav, {
        tree,
        badge: (n: NavNode) => (n.id === 'big/p3' ? '7' : undefined),
      }),
    );
    expect(html).toContain('aria-label="P3 · Big, 7"');
    expect(html).not.toContain('data-badge="page-big/p3"');
  });

  it('puts the badge after the planned suffix and lets the app word it', () => {
    const planned = render({ badge: (n: NavNode) => (n.id === 'four/delta' ? '2' : undefined) });
    expect(planned).toContain(`aria-label="Delta · Four${DEFAULT_TEXTS.planned}, 2"`);
    const worded = render({
      badge: (n: NavNode) => (n.id === 'one/alpha' ? '3' : undefined),
      texts: { badged: (name, badge) => `${name} (${badge} open)` },
    });
    expect(worded).toContain('aria-label="Alpha · One (3 open)"');
  });

  it('survives a badge function that throws or answers with non-text', () => {
    const plain = render();
    expect(
      render({
        badge: () => {
          throw new Error('boom');
        },
      }),
    ).toBe(plain);
    expect(render({ badge: (() => ({})) as never })).toBe(plain);
    expect(render({ badge: (() => Promise.resolve('1')) as never })).toBe(plain);
  });

  it('moves with its piece: light and dark colours come from the surfaces', () => {
    const ring = src('ui/Ring.tsx');
    expect(ring).toContain('fill={surfaces.text}');
    expect(ring).toContain('fill={surfaces.ground}');
  });

  it('is a shape without a tap box and takes no pointer events', () => {
    const ring = src('ui/Ring.tsx');
    const block = ring.slice(
      ring.indexOf('data-badge'),
      ring.indexOf('pills.get(s.id)', ring.indexOf('data-badge')) + 1,
    );
    expect(ring).toContain('aria-hidden="true"');
    const pillPart = ring.slice(
      ring.indexOf('key={`badge-'),
      ring.indexOf('.filter((s) => s.choose && s.id === focusedId)'),
    );
    expect(pillPart).toContain("pointerEvents: 'none'");
    expect(pillPart).not.toMatch(/onClick|onPointer|onTouch|tabIndex|role=/);
    expect(block).toBeDefined();
  });

  it('is wired: WheelNav hands the cleaned badge and the label text to the rings', () => {
    const nav = src('ui/WheelNav.tsx');
    expect(count(nav, 'badge: badgeFor(badge,')).toBe(2);
    expect(count(nav, 'badgedLabel={texts.badged}')).toBe(2);
  });

  it('adds the optional text without breaking a complete WheelTexts object', () => {
    const props = src('ui/props.ts');
    expect(props).toMatch(/readonly badged\?: \(name: string, badge: string\) => string;/);
    expect(DEFAULT_TEXTS.badged('Page', '4')).toBe('Page, 4');
  });
});
