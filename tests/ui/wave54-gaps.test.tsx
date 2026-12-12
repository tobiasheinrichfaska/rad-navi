// Gaps found by the wave-54 mutation sweep: each test fails with the hand-applied mutant named in its
// comment and passes without it. No clocks, no DOM; markup from renderToString.
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_TEXTS, WheelNav } from '../../src/index.ts';
import { Frame } from '../../src/ui/Frame.tsx';
import { FADED, GearsBehind, HubGears } from '../../src/ui/GearTrain.tsx';
import { gearTrain } from '../../src/logic/gears.ts';
import { areaNode } from '../../src/logic/tree.ts';
import { smallTree } from '../logic/fixtures.ts';
import { escapeRegExp } from '../escape-regexp.ts';

const render = (props: Partial<Parameters<typeof WheelNav>[0]>) =>
  renderToString(
    createElement(WheelNav, {
      tree: smallTree(),
      startNode: 'two/gamma',
      pageFor: (page: string) => createElement('p', null, `real ${page}`),
      ...props,
    }),
  );

/**
 * The style attribute of the element that carries `marker`, whatever the order of its attributes
 * (React writes them in the order of the props, which a refactor may change).
 */
const styleOf = (html: string, marker: string) => {
  const tag = html.split('<').find((t) => t.includes(marker));
  return /\sstyle="([^"]*)"/.exec(tag?.split('>')[0] ?? '')?.[1] ?? '';
};

/** The sheet of an open page: its style attribute (the element that carries `data-sheet`). */
const sheetStyle = (html: string) => styleOf(html, 'data-sheet="light"');

describe('wave 54: texts that no other test read', () => {
  it('the default wording of three texts', () => {
    expect(DEFAULT_TEXTS.placeholderPlanned).toBe('This page is planned and will come later.');
    expect(DEFAULT_TEXTS.shortcutDelete).toBe('Remove shortcut');
    // no direction (an app that only has the old one-name call): "Next to"
    expect(DEFAULT_TEXTS.neighbour('Beta')).toBe('Next to: Beta');
    expect(DEFAULT_TEXTS.neighbour('Beta', 'previous')).toBe('Previous page: Beta');
    expect(DEFAULT_TEXTS.neighbour('Beta', 'next')).toBe('Next page: Beta');
  });

  it('a planned page shows the default planned text', () => {
    const html = render({ startNode: 'four/delta', pageFor: undefined });
    expect(html).toContain(DEFAULT_TEXTS.placeholderPlanned);
  });
});

describe('wave 54: fullHeight', () => {
  // mutant: `overflow: 'hidden'` / `'auto'` swapped, or `whole` ignored
  it('a whole-height page clips itself, any other page scrolls', () => {
    const whole = sheetStyle(render({ fullHeight: () => true }));
    expect(whole).toContain('overflow:hidden');
    expect(whole).toContain('height:100%');
    const normal = sheetStyle(render({ fullHeight: () => false }));
    expect(normal).not.toContain('overflow:hidden');
    expect(normal).toContain('min-height:100%');
    expect(sheetStyle(render({}))).toContain('min-height:100%');
  });

  // mutant: `overflowY: whole ? 'hidden' : 'auto'` with the two swapped
  it('the scroller around the page scrolls only for a page that does not fill the height itself', () => {
    const scroller = (html: string) => styleOf(html, 'data-page-scroll=""');
    expect(scroller(render({ fullHeight: () => true }))).toContain('overflow-y:hidden');
    expect(scroller(render({ fullHeight: () => false }))).toContain('overflow-y:auto');
    expect(scroller(render({}))).toContain('overflow-y:auto');
  });

  it('is asked with the page id of the open page', () => {
    const asked: string[] = [];
    render({
      fullHeight: (page: string) => {
        asked.push(page);
        return false;
      },
    });
    expect(asked).toContain('gamma');
  });
});

describe('wave 54: the gears', () => {
  const train = gearTrain({ x: 200, y: 600 }, { x: 200, y: 100 });
  const colors = { light: '#eee', middle: '#999', dark: '#222', mist: '#fff' };
  const hubs = (faded?: 'top' | 'bottom') =>
    renderToString(createElement(HubGears, { train, bottom: 0, colors, opacity: 1, faded }));
  const gearTag = (html: string, name: string) =>
    new RegExp(`<g data-gear="${escapeRegExp(name)}"[^>]*>`).exec(html)?.[0] ?? '';

  // mutants: `gear.name === faded ? FADED : 1` with `===` as `!==`, or FADED for both
  it('only the carried hub gear is see-through', () => {
    expect(gearTag(hubs('bottom'), 'bottom')).toContain(`opacity="${FADED}"`);
    expect(gearTag(hubs('bottom'), 'top')).toContain('opacity="1"');
    expect(gearTag(hubs('top'), 'top')).toContain(`opacity="${FADED}"`);
    expect(gearTag(hubs('top'), 'bottom')).toContain('opacity="1"');
    expect(hubs()).not.toContain(`opacity="${FADED}"`);
  });

  // mutant: the default `opacity = 1` of the gear shape
  it('the gears behind the wheels are drawn at full opacity of their own (the group fades them)', () => {
    const html = renderToString(
      createElement(GearsBehind, { train, bottom: 0, colors, opacity: 0.5 }),
    );
    expect(html).toMatch(/^<g opacity="0.5"/);
    for (const name of ['idler', 'compoundSmall', 'compoundLarge'])
      expect(gearTag(html, name), name).toContain('opacity="1"');
  });
});

describe('wave 54: the path bar', () => {
  const nodes = ['a', 'b', 'c'].map((id) => areaNode({ [id]: { name: id } }, id, id, [id]));
  const bar = (n: number, status?: string) =>
    renderToString(
      createElement(Frame, {
        path: nodes.slice(0, n),
        onJump: () => undefined,
        status,
        children: 'x',
      }),
    );

  // mutant: `i > 0` as `i >= 0` (a separator before the first entry)
  it('a separator stands between entries, not before the first', () => {
    expect(bar(1).split('›')).toHaveLength(1);
    expect(bar(2).split('›')).toHaveLength(2);
    expect(bar(3).split('›')).toHaveLength(3);
  });

  // mutant: `title={status || undefined}` as `title={status}`
  it('the status line has a title only while there is a status', () => {
    expect(bar(1)).not.toMatch(/role="status"[^>]*title=/);
    expect(bar(1, '')).not.toMatch(/role="status"[^>]*title=/);
    expect(bar(1, 'Syncing')).toMatch(/role="status"[^>]*title="Syncing"/);
  });
});
