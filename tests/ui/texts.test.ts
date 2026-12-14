// The texts of the wheel: defaults, overrides, `undefined` values and the label of the jump hub.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WheelNav as Nav } from '../../src/index.ts';
import { DEFAULT_TEXTS, mergeTexts, type WheelTexts } from '../../src/ui/props.ts';
import { SMALL_PAGES, smallTree } from '../logic/fixtures.ts';

const render = (texts?: Partial<WheelTexts>, extra: Record<string, unknown> = {}) =>
  renderToString(
    createElement(Nav, {
      tree: smallTree(),
      pages: SMALL_PAGES,
      jumpTarget: () => 'two/delta',
      pageFor: (p: string) => createElement('p', null, p),
      ...(texts ? { texts } : {}),
      ...extra,
    }),
  );

describe('mergeTexts', () => {
  it('without overrides it is the defaults', () => {
    expect(mergeTexts(undefined)).toEqual(DEFAULT_TEXTS);
    expect(mergeTexts({})).toEqual(DEFAULT_TEXTS);
  });

  it('an override wins, the rest stays', () => {
    const t = mergeTexts({ planned: ' (soon)' });
    expect(t.planned).toBe(' (soon)');
    expect(t.navigation).toBe(DEFAULT_TEXTS.navigation);
  });

  it('a value that is undefined keeps the default instead of erasing it', () => {
    // from plain JS, or `cond ? f : undefined` (without exactOptionalPropertyTypes)
    const t = mergeTexts({
      neighbour: undefined,
      navigation: undefined,
    } as unknown as Partial<WheelTexts>);
    expect(t.neighbour).toBe(DEFAULT_TEXTS.neighbour);
    expect(t.navigation).toBe('Navigation');
    expect(() => render({ neighbour: undefined } as unknown as Partial<WheelTexts>)).not.toThrow();
    expect(
      render({ neighbour: undefined } as unknown as Partial<WheelTexts>, {
        startNode: 'two/gamma',
      }),
    ).toContain('aria-label="Previous page: Beta"');
  });

  it('the jump label has the visible name in it', () => {
    expect(mergeTexts(undefined).jumpToTargetNamed('Apricot')).toBe(
      'Jump to the suggested page: Apricot',
    );
    // only jumpToTarget set (the app's own words): they are kept, the name is appended
    expect(mergeTexts({ jumpToTarget: 'Zum Vorschlag' }).jumpToTargetNamed('Apricot')).toBe(
      'Zum Vorschlag: Apricot',
    );
    // an own named text wins
    expect(
      mergeTexts({
        jumpToTarget: 'x',
        jumpToTargetNamed: (n) => `Spring zu ${n}`,
      }).jumpToTargetNamed('A'),
    ).toBe('Spring zu A');
  });
});

describe('mergeTexts hardening', () => {
  it("takes only the package's own text names: __proto__ and constructor do not reach the result", () => {
    const evil = JSON.parse(
      '{"__proto__":{"polluted":1},"constructor":"x","navigation":"Nav","extra":1}',
    ) as Partial<WheelTexts>;
    const merged = mergeTexts(evil);
    expect(Object.getPrototypeOf(merged)).toBe(Object.prototype);
    expect((merged as unknown as { polluted?: number }).polluted).toBeUndefined();
    expect(Object.hasOwn(merged, 'constructor')).toBe(false);
    expect(Object.hasOwn(merged, 'extra')).toBe(false);
    expect(merged.navigation).toBe('Nav'); // a real key still works
    expect(({} as { polluted?: number }).polluted).toBeUndefined(); // no global pollution either
  });

  it('has defaults for the shortcut announcements, which an app may override', () => {
    const t = mergeTexts(undefined);
    expect(t.shortcutAssigned('Apricot')).toBe('Shortcut set to Apricot');
    expect(t.shortcutRemoved).toBe('Shortcut removed');
    expect(t.shortcutRemovedFrom('lower')).toBe('Shortcut removed from the lower hub');
    expect(t.shortcutRemovedFrom('upper')).toBe('Shortcut removed from the upper hub');
    // an app that only sets the fixed text keeps it for both hubs; its own function wins
    const own = mergeTexts({ shortcutRemoved: 'Weg' });
    expect(own.shortcutRemovedFrom('upper')).toBe('Weg');
    expect(
      mergeTexts({ shortcutRemoved: 'Weg', shortcutRemovedFrom: (h) => h }).shortcutRemovedFrom(
        'lower',
      ),
    ).toBe('lower');
    expect(mergeTexts({ shortcutAssigned: (n) => `Gesetzt: ${n}` }).shortcutAssigned('A')).toBe(
      'Gesetzt: A',
    );
  });
});

describe('the lower hub that jumps', () => {
  it('its accessible name contains the name it shows (WCAG 2.5.3)', () => {
    const html = render();
    expect(html).toMatch(
      /<g[^>]*aria-label="Jump to the suggested page: Delta"[^>]*data-hub="bottom"/,
    );
    expect(html).toContain('>Delta<');
  });

  it('own words for jumpToTarget are kept and still carry the name', () => {
    expect(render({ jumpToTarget: 'Zum Vorschlag' })).toContain(
      'aria-label="Zum Vorschlag: Delta"',
    );
  });
});

// wave 89: `backTo` and `placeholder` were read back only by substring (e2e `Back to Test` as a
// substring of the accessible name, `toContain` in the render test), so a stray `!` after the name
// survived everything; the defaults are literal, exact texts
describe('the default back and placeholder texts', () => {
  it('backTo is exactly "Back to <name>"', () => {
    expect(DEFAULT_TEXTS.backTo('Test')).toBe('Back to Test');
    expect(mergeTexts(undefined).backTo('Box')).toBe('Back to Box');
  });

  it('placeholder is exactly the page name in curly quotes and "will go here."', () => {
    expect(DEFAULT_TEXTS.placeholder('Beta')).toBe('The page \u201CBeta\u201D will go here.');
    expect(mergeTexts(undefined).placeholder('Gamma')).toBe(
      'The page \u201CGamma\u201D will go here.',
    );
  });
});

// wave 79: the default planned suffix was only ever read back from `DEFAULT_TEXTS` by the other tests,
// so a changed word or a stray space (`' (qlanned)'`, `' (planned) '`) passed everywhere
describe('the planned suffix', () => {
  it('is the literal " (planned)" by default', () => {
    expect(DEFAULT_TEXTS.planned).toBe(' (planned)');
  });

  it('reaches the label of a planned piece as a literal, and an own word replaces it', () => {
    const html = renderToString(
      createElement(Nav, {
        tree: smallTree(),
        pageFor: (p: string) => createElement('p', null, p),
        badge: (n: { id: string }) => (n.id === 'four/delta' ? '2' : undefined),
      }),
    );
    expect(html).toContain('aria-label="Delta · Four (planned), 2"');
    expect(html).not.toContain('(planned) ,');
    const own = renderToString(
      createElement(Nav, {
        tree: smallTree(),
        pageFor: (p: string) => createElement('p', null, p),
        texts: { planned: ' [geplant]' },
      }),
    );
    expect(own).toContain('aria-label="Delta · Four [geplant]"');
    expect(own).not.toContain('(planned)');
  });
});
