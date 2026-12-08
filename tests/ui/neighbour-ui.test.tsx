// The two buttons to the pages beside an open page: a label with the direction, the name as shown.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXTS, WheelNav } from '../../src/index.ts';
import { smallTree } from '../logic/fixtures.ts';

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
