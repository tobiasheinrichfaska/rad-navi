// Render smoke tests: server rendering needs no DOM. Gestures, animation and layout measuring run
// in effects and are not covered here (browser only, see manual_tests).
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { WheelNav, DEFAULT_TEXTS, layoutOf } from '../../src/index.ts';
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

  it('without a jump target the extra action takes the lower hub', () => {
    const html = render({ extraAction: { label: 'Extra', onActivate: () => undefined } });
    expect(html).toContain('>Extra<');
    expect(html).not.toContain(DEFAULT_TEXTS.jumpToTarget);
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
