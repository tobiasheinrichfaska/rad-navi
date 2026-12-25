// The opt-in memory of the open page in the first render, and a source guard for its wiring.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WheelNav, type NodeStorage } from '../../src/index.ts';
import { smallTree } from '../logic/fixtures.ts';

const spy = (stored: Record<string, string>) => {
  const calls: string[] = [];
  const storage: NodeStorage = {
    getItem: (k) => {
      calls.push(`get ${k}`);
      return stored[k] ?? null;
    },
    setItem: (k) => void calls.push(`set ${k}`),
  };
  return { calls, storage };
};
const render = (props: Partial<Parameters<typeof WheelNav>[0]>) =>
  renderToString(
    createElement(WheelNav, {
      tree: smallTree(),
      pageFor: (page: string) => createElement('p', null, `real ${page}`),
      ...props,
    }),
  );

/** The page the upper wheel stands on (the marked piece), or none: with a page open no piece is drawn. */
const standsOn = (html: string) =>
  [...html.matchAll(/aria-label="([^"]*)" aria-current="true"/g)].map((m) => m[1]);
/** No page is open: no sheet, no page of the app, and the path says "here" for the wheel, not for a page. */
const expectNoPage = (html: string) => {
  expect(html).not.toContain('data-sheet');
  expect(html).not.toContain('real ');
  expect(html).toContain('aria-current="location"');
  expect(html).not.toContain('aria-current="page"');
};

describe('WheelNav rememberKey', () => {
  it('opens the remembered page', () => {
    const { storage } = spy({ last: 'two/gamma' });
    expect(render({ rememberKey: 'last', rememberStorage: storage })).toContain('real gamma');
  });

  // The first area (One) has two pages, Alpha and Beta: its middle lies between them and the wheel settles on
  // Beta, so "the first page" (Alpha) and "the middle of the first area" are told apart here (wave 176).
  it('an unknown remembered id opens no page: the wheel stands on the middle page of the first area, or of startArea', () => {
    const { storage } = spy({ last: 'gone/page' });
    const props = { rememberKey: 'last', rememberStorage: storage };
    const html = render(props);
    expectNoPage(html);
    expect(standsOn(html)).toEqual(['Beta · One']);
    const two = render({ ...props, startArea: 'two' });
    expectNoPage(two);
    expect(standsOn(two)).toEqual(['Delta · Two (planned)']);
  });

  it('blocked storage throws nothing and opens no page: the wheel stands on the middle page of the first area', () => {
    const blocked: NodeStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('SecurityError');
      },
    };
    const html = render({ rememberKey: 'last', rememberStorage: blocked });
    expectNoPage(html);
    expect(standsOn(html)).toEqual(['Beta · One']);
  });

  it('startNode wins over the remembered page', () => {
    const { storage } = spy({ last: 'two/gamma' });
    const html = render({ rememberKey: 'last', rememberStorage: storage, startNode: 'one/beta' });
    expect(html).toContain('real beta');
  });

  it('a startNode the tree no longer has does not block the remembered page', () => {
    const { storage } = spy({ last: 'two/gamma' });
    const html = render({ rememberKey: 'last', rememberStorage: storage, startNode: 'gone/page' });
    expect(html).toContain('real gamma');
  });

  it('source: loading and saving use the same check of the start pages', () => {
    const text = readFileSync(new URL('../../src/ui/WheelNav.tsx', import.meta.url), 'utf8');
    expect(text).toMatch(/loadLastNode\([^;]*, isStartPage\)/);
    expect(text).toMatch(/saveLastNode\([^;]*, openNode, isStartPage\)/);
  });

  // renderToString runs no effects: this test covers reading while rendering only; that nothing is
  // written without the key is guarded by the source test below
  it('without the key the storage is not read while rendering', () => {
    const { calls, storage } = spy({ last: 'two/gamma' });
    const html = render({ rememberStorage: storage });
    expect(calls).toEqual([]);
    expect(html).not.toContain('real ');
  });

  it('source: saving happens only under the key, through saveLastNode', () => {
    const text = readFileSync(new URL('../../src/ui/WheelNav.tsx', import.meta.url), 'utf8');
    expect(text).toMatch(/if \(rememberKey && !prerendering\)\s+saveLastNode\(/);
  });
});
