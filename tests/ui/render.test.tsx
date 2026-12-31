// Render smoke tests: server rendering needs no DOM. Gestures, animation and layout measuring run
// in effects and are not covered here (browser only, see manual_tests).
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WheelNav, RingGhost, DEFAULT_TEXTS, layoutOf } from '../../src/index.ts';
import { wedgePath, type Wedge } from '../../src/logic/wheel.ts';
import { smallTree, SMALL_PAGES } from '../logic/fixtures.ts';
import { areaNode, distributor } from '../../src/logic/tree.ts';

const render = (props: Partial<Parameters<typeof WheelNav>[0]> = {}) =>
  renderToString(createElement(WheelNav, { tree: smallTree(), ...props }));

describe('WheelNav server render', () => {
  it('names a page piece with its area only when the area is another node', () => {
    const html = render();
    expect(html).toContain('aria-label="Alpha · One"');
    expect(html).toContain('aria-label="Alpha · Three"');
    // a page that is its own area (no children): no "Solo · Solo", no dangling separator
    const solo = distributor('root', 'Root', [
      { id: 'solo', name: 'Solo', page: 'alpha' },
      areaNode(SMALL_PAGES, 'one', 'One', ['beta', 'gamma']),
    ]);
    const soloHtml = render({ tree: solo });
    expect(soloHtml).toContain('aria-label="Solo"');
    expect(soloHtml).not.toContain('Solo · Solo');
    expect(soloHtml).not.toMatch(/aria-label="[^"]* · "/);
  });

  it('an area and a page with the same name but other node ids: the piece says the name once (wave 74)', () => {
    // `pageLabel` leaves out the area when it is the same node (same id) OR has the same name: a
    // page called "Settings" in the area "Settings" is no "Settings · Settings" (mutant: `&&`)
    const pages = { settings: { name: 'Settings' }, other: { name: 'Other' } };
    const tree = distributor('root', 'Root', [
      areaNode(pages, 'area-settings', 'Settings', ['settings']),
      areaNode(pages, 'area-misc', 'Misc', ['other']),
    ]);
    const html = render({ tree, pages });
    expect(html).not.toContain('Settings · Settings');
    // the area piece and the page piece, both just "Settings"
    expect(html.match(/aria-label="Settings"/g)).toHaveLength(2);
    // a page with another name than its area still names both
    expect(html).toContain('aria-label="Other · Misc"');
  });

  it('renders the wheels with the area names without throwing', () => {
    const html = render();
    for (const name of ['One', 'Two', 'Three', 'Four']) expect(html).toContain(`>${name}<`);
    expect(html).toContain(`aria-label="${DEFAULT_TEXTS.navigation}"`);
  });

  it('shows the real page from the page renderer on the light sheet', () => {
    const html = render({
      startNode: 'one/alpha',
      pageFor: (page) => createElement('p', null, `real ${page}`),
    });
    expect(html).toContain('real alpha');
    expect(html).toContain('data-sheet="light"');
  });

  it('shows the planned placeholder text from the texts object', () => {
    const html = render({
      startNode: 'four/delta',
      texts: { placeholderPlanned: 'Coming later.' },
    });
    expect(html).toContain('Coming later.');
  });

  it.each([
    ['the wheels', {}, 0],
    ['an open page', { startNode: 'one/alpha', pageFor: () => undefined }, 1],
  ] as const)(
    "%s: the frame, the path bar and the small wheel take the app's texts, no default is left",
    (_, view, smallWheels) => {
      // wave 178: `texts={texts}` left out at the `Frame` or the `MiniWheel` of an open page was green everywhere
      const html = render({
        ...view,
        texts: { navigation: 'Own area', path: 'Own path', backTo: (name) => `Own way to ${name}` },
      });
      expect(html).toMatch(/<div role="region" aria-label="Own area"/);
      expect(html).toMatch(/<nav aria-label="Own path"/);
      // the small wheel is only there on an open page: label and tooltip
      expect(
        html.match(/aria-label="Own way to Root" title="Own way to Root"/g) ?? [],
      ).toHaveLength(smallWheels);
      for (const own of [
        DEFAULT_TEXTS.navigation,
        DEFAULT_TEXTS.path,
        DEFAULT_TEXTS.backTo('Root'),
      ])
        expect(html).not.toContain(`"${own}"`);
    },
  );

  it('shows the placeholder for a page without a renderer result', () => {
    const html = render({ startNode: 'one/beta', pageFor: () => undefined });
    expect(html).toContain('The page “Beta” will go here.');
  });

  it('an unknown start node or start area opens the wheels without crashing', () => {
    expect(render({ startNode: 'nope' })).toContain('>One<');
    expect(render({ startArea: 'nope' })).toContain('>One<');
  });

  it('the wheel opens on the start area', () => {
    const html = render({ startArea: 'three' });
    expect(html).toContain('>Three<');
    // The rendering differs from the default one (the wheels are turned to the start area).
    expect(html).not.toBe(render());
    // wave 128: the page at the contact is the middle page of that area, the second of its three (the default
    // one is "Beta · One", the second of two)
    expect(html).toMatch(/aria-label="Alpha · Three" aria-current="true"/);
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
  });

  it('shows the status line, the jump target name and the extra action label', () => {
    const html = render({
      status: 'synced',
      pages: SMALL_PAGES,
      jumpTarget: () => 'two/gamma',
      extraAction: { label: 'Extra', onActivate: () => undefined },
    });
    expect(html).toContain('synced');
    expect(html).toContain('>Gamma<');
    expect(html).toContain('aria-label="Extra"');
    // label in name (WCAG 2.5.3): the hub shows "Gamma", so its accessible name contains it
    expect(html).toContain(`aria-label="${DEFAULT_TEXTS.jumpToTarget}: Gamma"`);
  });

  it('the status region is always in the page; only the last path entry is the current page', () => {
    // a live region is only announced when its content changes: it must exist before it has any
    expect(render()).toMatch(/<span role="status"[^>]*><\/span>/);
    expect(render({ status: 'synced' })).toMatch(/<span role="status"[^>]*>synced<\/span>/);
    // the wheel view: the root is where the wheels are, no page is open
    expect(render().match(/aria-current="location"/g)).toHaveLength(1);
    expect(render()).not.toContain('aria-current="page"');
    const open = render({ startNode: 'one/alpha', pageFor: () => undefined });
    expect(open.match(/aria-current="page"/g)).toHaveLength(1);
    expect(open).toMatch(/<strong aria-current="page"[^>]*>Alpha<\/strong>/);
  });

  it('only the page piece at the contact is aria-current="true" (a button, no aria-pressed anywhere)', () => {
    const html = render();
    expect(html.match(/aria-current="true"/g)).toHaveLength(1);
    expect(html).toMatch(/<g role="button"[^>]*aria-label="Beta · One" aria-current="true"/);
    // not on the other pages, the area pieces or the hubs
    expect(html).not.toMatch(/aria-label="Alpha · One"[^>]*aria-current/);
    expect(html).not.toMatch(/aria-label="Gamma · Two"[^>]*aria-current/);
    expect(html).not.toMatch(/aria-label="(One|Two|Three)"[^>]*aria-current/);
    expect(html).not.toContain('aria-pressed');
    // with a page open the wheel is not shown: nothing is at the contact then
    expect(render({ startNode: 'one/alpha', pageFor: () => undefined })).not.toContain(
      'aria-current="true"',
    );
  });

  it('page and placeholder hold their scrolling unless the swipe area says that the page is zoomed in (wave 212)', () => {
    // also `Placeholder` on its own, which has no swipe area around it
    for (const pageFor of [() => undefined, () => createElement('p')])
      expect(render({ startNode: 'one/alpha', pageFor })).toMatch(
        /data-p(lace|age)[^>]*overscroll-behavior:var\(--rn-overscroll, contain\)/,
      );
  });

  it('without a jump target the extra action takes the lower hub', () => {
    const html = render({ extraAction: { label: 'Extra', onActivate: () => undefined } });
    expect(html).toContain('>Extra<');
    expect(html).not.toContain(DEFAULT_TEXTS.jumpToTarget);
    // wave 128: it is the lower hub that carries it, the upper one does not
    expect(html).toMatch(/aria-label="Extra" data-hub="bottom"/);
    expect(html).not.toMatch(/aria-label="Extra" data-hub="top"/);
  });

  it('an empty upper hub draws no disc and no text, the lower one always has its disc (README, wave 178)', () => {
    /** What a hub draws: its circles that are filled (the focus contours are not) and its text. */
    const drawn = (html: string, hub: 'top' | 'bottom') => {
      const g = html.split(`data-hub="${hub}"`)[1]!.split('</g>')[0]!;
      return {
        discs: (g.match(/<circle [^>]*>/g) ?? []).filter((c) => !c.includes('fill="none"')).length,
        texts: (g.match(/<text /g) ?? []).length,
      };
    };
    const empty = render();
    expect(drawn(empty, 'top')).toEqual({ discs: 0, texts: 0 });
    expect(drawn(empty, 'bottom')).toEqual({ discs: 1, texts: 0 });
    // control: with something to show both have a disc and a text
    const full = render({ shortcuts: { top: 'one/alpha', bottom: 'one/beta' } });
    expect(drawn(full, 'top')).toEqual({ discs: 1, texts: 1 });
    expect(drawn(full, 'bottom')).toEqual({ discs: 1, texts: 1 });
  });

  it('gives every page of the fixture tree a piece', () => {
    expect(layoutOf(smallTree()).pages).toHaveLength(11);
  });

  it('server rendering warns about nothing and starts on the default size (measured on the client)', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warns = vi.spyOn(console, 'warn').mockImplementation(() => {});
    try {
      const html = render();
      expect(html).toContain('viewBox="0 0 390 700"');
      expect(errors).not.toHaveBeenCalled();
      expect(warns).not.toHaveBeenCalled();
    } finally {
      errors.mockRestore();
      warns.mockRestore();
    }
  });
});

// Audit wave 101 (B101-2): `RingGhost`, the page that grows out of its piece (or shrinks back) while a page opens
// or closes, had no test; the mutant "returns null" survived the unit tests and the whole e2e suite. The numbers
// that WheelNav hands it while the transition runs are checked in the browser (`open-close.spec.ts`, frame by
// frame); here what the component makes of them.
describe('RingGhost', () => {
  const props = {
    wedge: { middle: 0.5, width: 0.4 } satisfies Wedge,
    cx: 195,
    cy: 14,
    inner: 150,
    outer: 359,
    color: '#e0481f',
    opacity: 1,
  };
  const html = (over: Partial<typeof props> = {}) =>
    renderToString(createElement('svg', null, createElement(RingGhost, { ...props, ...over })));
  const attr = (markup: string, name: string) =>
    new RegExp(`<path[^>]* ${name}="([^"]*)"`).exec(markup)?.[1];

  it('is one path, placed at its centre, in the colour and opacity given, and takes no taps', () => {
    const out = html();
    expect(out.match(/<path/g)).toHaveLength(1);
    expect(out).toContain('transform="translate(195 14)"');
    expect(attr(out, 'fill')).toBe('#e0481f');
    expect(attr(out, 'opacity')).toBe('1');
    expect(out).toMatch(/style="pointer-events:none"/);
    // nothing to focus or press: no role, no tabindex, no label, no text
    expect(out).not.toMatch(/role=|tabindex|aria-|<text|<g/);
  });

  it('the outline is the wedge between `inner` and `outer` (`wedgePath`), not another piece of it', () => {
    expect(attr(html(), 'd')).toBe(wedgePath(props.wedge, 359, 150));
    // the radii: the outer arcs carry `outer`, the inner arcs `inner`
    expect(attr(html(), 'd')).toMatch(/A359 359 0 0 1 /);
    expect(attr(html(), 'd')).toMatch(/A150 150 0 0 0 /);
    // each argument counts
    expect(attr(html({ inner: 60 }), 'd')).toBe(wedgePath(props.wedge, 359, 60));
    expect(attr(html({ outer: 300 }), 'd')).toBe(wedgePath(props.wedge, 300, 150));
    const wide = { middle: 1, width: 1.2 };
    expect(attr(html({ wedge: wide }), 'd')).toBe(wedgePath(wide, 359, 150));
    expect(attr(html({ wedge: wide }), 'd')).not.toBe(attr(html(), 'd'));
  });

  it('passes colour, opacity and position through', () => {
    const out = html({ color: '#2563c9', opacity: 0.25, cx: 10, cy: 20 });
    expect(attr(out, 'fill')).toBe('#2563c9');
    expect(attr(out, 'opacity')).toBe('0.25');
    expect(out).toContain('transform="translate(10 20)"');
  });

  it('opening: from the piece (a field and its hole) to the whole wheel (a full disc)', () => {
    // the start of a transition: a narrow field with the hole of its ring; the end: the full circle, no hole
    const start = attr(html(), 'd') ?? '';
    const full = attr(html({ wedge: { middle: 0.5, width: 2 * Math.PI }, inner: 0 }), 'd') ?? '';
    expect(start).not.toBe('');
    expect(full).not.toBe('');
    expect(full.match(/A359 359 0 0 1 /g)).toHaveLength(4); // arcs of at most a quarter turn: four of them
    expect(full).toMatch(/A0 0 0 0 0 /); // the hole is gone
    expect(start.match(/A359 359 0 0 1 /g)).toHaveLength(1);
  });

  it('a field of no width draws an empty outline (a ghost that has not started)', () => {
    expect(attr(html({ wedge: { middle: 1, width: 0 } }), 'd')).toBe('');
  });
});
