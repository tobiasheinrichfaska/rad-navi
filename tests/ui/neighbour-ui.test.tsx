// The two buttons to the pages beside an open page: a label with the direction, the name as shown.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { areaNode, DEFAULT_TEXTS, distributor, WheelNav } from '../../src/index.ts';
import { SMALL_PAGES, smallTree } from '../logic/fixtures.ts';

const render = (props: Partial<Parameters<typeof WheelNav>[0]>) =>
  renderToString(
    createElement(WheelNav, {
      tree: smallTree(),
      startNode: 'two/gamma', // Beta before it, Delta after it
      pageFor: (page: string) => createElement('p', null, `real ${page}`),
      ...props,
    }),
  );

describe('neighbour buttons', () => {
  it('the default labels say the direction', () => {
    const html = render({});
    expect(html).toContain('aria-label="Previous page: Beta"');
    expect(html).toContain('aria-label="Next page: Delta"');
    expect(html).not.toContain('Next to:');
  });

  it("the name is the one the page table gives (the rings show the tree's name)", () => {
    const html = render({ pages: { beta: { name: 'Beta, renamed' }, delta: { name: 'Delta!' } } });
    expect(html).toContain('aria-label="Previous page: Beta, renamed"');
    expect(html).toContain('aria-label="Next page: Delta!"');
    expect(html).toMatch(/‹<\/span><span[^>]*>Beta, renamed<\/span>/);
    expect(html).toMatch(/<span[^>]*>Delta!<\/span><span[^>]*>›<\/span>/);
  });

  it('an own text written before the direction existed labels both buttons alike', () => {
    const html = render({
      texts: { ...DEFAULT_TEXTS, neighbour: (name: string) => `Neben: ${name}` },
    });
    expect(html).toContain('aria-label="Neben: Beta"');
    expect(html).toContain('aria-label="Neben: Delta"');
  });

  it('an own text can use the direction', () => {
    const html = render({
      texts: {
        ...DEFAULT_TEXTS,
        neighbour: (name: string, direction) =>
          `${direction === 'next' ? 'Weiter' : 'Zurück'}: ${name}`,
      },
    });
    expect(html).toContain('aria-label="Zurück: Beta"');
    expect(html).toContain('aria-label="Weiter: Delta"');
  });

  it('the name span is the only part cut (overflow hidden, ellipsis); the defensive min-width/flex-shrink styles stay as written', () => {
    const html = render({});
    const buttons = [...html.matchAll(/<button[^>]*class="rn-neighbour"[^>]*>(.*?)<\/button>/g)];
    expect(buttons).toHaveLength(2);
    const spans = buttons.flatMap((b) =>
      [...b[1]!.matchAll(/<span style="([^"]*)">([^<]*)<\/span>/g)].filter((m) => m[2]),
    );
    expect(spans.map((m) => m[2])).toEqual(['‹', 'Beta', 'Delta', '›']);
    for (const m of spans.filter((s) => s[2]!.length > 1)) {
      expect(m[1], m[2]).toContain('overflow:hidden');
      expect(m[1], m[2]).toContain('text-overflow:ellipsis');
      expect(m[1], m[2]).toContain('min-width:0');
    }
    for (const m of spans.filter((s) => s[2]!.length === 1)) {
      expect(m[1], m[2]).toContain('flex-shrink:0');
      expect(m[1], m[2]).not.toContain('overflow');
    }
  });
});

describe('neighbour buttons at the ends of an area (wave 76)', () => {
  // mutant: `if (!previous && !next) return null;` as `if (previous && !next) return null;` (the last page of an
  // area lost its "Previous" button, a one-page area drew two empty disabled buttons)
  const buttons = (html: string) => [...html.matchAll(/<button[^>]*class="rn-neighbour"/g)];

  it('the last page of an area has only the Previous button', () => {
    const html = render({ startNode: 'two/epsilon' });
    expect(html).toContain('aria-label="Previous page: Delta"');
    expect(html).not.toContain('aria-label="Next page');
    expect(buttons(html)).toHaveLength(2); // the empty side stays as a hidden, disabled spacer
    expect(html).toContain('disabled=""');
  });

  // wave 79, mutant (`WheelNav.tsx`, `aria-hidden={node ? undefined : true}` removed: a screen reader found an
  // unnamed button): the empty side is hidden from it and disabled, the full one is neither
  it('the empty spacer is aria-hidden and disabled, the button beside it is neither', () => {
    const html = render({ startNode: 'two/epsilon' });
    const [full, empty] = buttons(html).map((m) => {
      const start = m.index!;
      return html.slice(start, html.indexOf('>', start) + 1);
    });
    expect(full).toContain('aria-label="Previous page: Delta"');
    expect(full).not.toContain('aria-hidden');
    expect(full).not.toContain('disabled');
    expect(empty).toContain('aria-hidden="true"');
    expect(empty).toContain('disabled=""');
    expect(empty).not.toContain('aria-label');
  });

  it('the first page of an area has only the Next button', () => {
    const html = render({ startNode: 'two/beta' });
    expect(html).toContain('aria-label="Next page: Gamma"');
    expect(html).not.toContain('aria-label="Previous page');
    expect(buttons(html)).toHaveLength(2);
  });

  it('a page alone in its area has no neighbour buttons at all', () => {
    const tree = distributor('root', 'Root', [
      areaNode(SMALL_PAGES, 'solo', 'Solo', ['alpha']),
      areaNode(SMALL_PAGES, 'two', 'Two', ['beta', 'gamma']),
    ]);
    const html = render({ tree, startNode: 'solo/alpha' });
    expect(html).not.toContain('rn-neighbour"');
    expect(html).not.toContain('aria-label="Previous page');
    expect(html).not.toContain('aria-label="Next page');
  });
});
