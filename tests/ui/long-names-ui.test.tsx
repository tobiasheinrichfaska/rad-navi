// Long page names: the path bar and the placeholder must not run out of their boxes. The layout itself
// is measured in the browser (e2e/tests/long-names.spec.ts); here the styles that guarantee it.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Frame, Placeholder } from '../../src/ui/Frame.tsx';

const LONG = 'Straßenverkehrsordnungsänderungsgesetzentwurf';
const path = [
  { id: 'root', name: LONG },
  { id: 'area', name: 'Alpha' },
  { id: 'page', name: LONG },
];

describe('Frame path bar with long names', () => {
  const html = renderToString(
    createElement(Frame, { path, onJump: () => undefined, children: createElement('div') }),
  );
  it('cuts every entry with an ellipsis, buttons and the current one alike', () => {
    const entries = html.match(/<(?:button|strong)\b[^>]*>/g) ?? [];
    expect(entries).toHaveLength(3);
    for (const tag of entries) {
      expect(tag).toContain('text-overflow:ellipsis');
      expect(tag).toContain('white-space:nowrap');
      expect(tag).toContain('overflow:hidden');
      expect(tag).toContain('max-width:100%');
      expect(tag).toMatch(/ title="[^"]+"/); // the full name on hover
    }
  });
  it('keeps the full name as the accessible name (the text, not a shortened one)', () => {
    expect(html.split(LONG).length - 1).toBeGreaterThanOrEqual(4); // text + title, twice
    expect(html).toContain('aria-current="page"');
    expect(html).not.toContain('…</');
  });
  it('lets an entry shrink instead of pushing the bar wider', () => {
    expect(html).toMatch(/<span style="[^"]*max-width:100%;[^"]*min-width:0/);
  });
});

describe('Placeholder with a long name', () => {
  const html = renderToString(
    createElement(Placeholder, { node: { id: 'n', name: LONG }, color: '#369' }),
  );
  it('is never a sideways scroller and wraps the name anywhere', () => {
    expect(html).toMatch(/data-placeholder=""[^>]*overflow-x:hidden/);
    expect(html).toContain('overflow-wrap:anywhere');
    expect(html).toContain(LONG);
  });
});
