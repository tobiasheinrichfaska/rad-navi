// navigateTo in the first render and in the source: a request that is there on the first render is
// the start itself (the same first render as the equivalent `startNode`); the wiring is guarded in
// the source. Behaviour: Chromium, see MT-10.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WheelNav, areaNode, distributor, type NavNode } from '../../src/index.ts';
import { smallTree } from '../logic/fixtures.ts';

const src = (file: string) => readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
const render = (props: Partial<Parameters<typeof WheelNav>[0]> = {}) =>
  renderToString(createElement(WheelNav, { tree: smallTree(), ...props }));

/** A tree with a ring in a ring: area `one`, and a container `box` (an inner ring) with pages `x1`, `x2`. */
function nestedTree(): NavNode {
  const pages = {
    alpha: { name: 'Alpha' },
    beta: { name: 'Beta' },
    x1: { name: 'Xigua' },
    x2: { name: 'Xylo' },
  };
  const box = { ...areaNode(pages, 'box', 'Box', ['x1', 'x2']), id: 'c/box' };
  const c = distributor('c', 'Gamma', [
    ...(areaNode(pages, 'c', 'C', ['beta']).children ?? []),
    box,
  ]);
  return distributor('root', 'Root', [areaNode(pages, 'one', 'One', ['alpha']), c]);
}

describe('navigateTo', () => {
  it('a nonce that is not a number is no request on the first render either (NaN, Infinity)', () => {
    const pageFor = () => createElement('p', null, 'x');
    const plain = render({ pageFor });
    expect(plain).not.toContain('data-sheet="light"');
    for (const nonce of [NaN, Infinity, -Infinity])
      expect(render({ navigateTo: { node: 'two/gamma', nonce }, pageFor })).toBe(plain);
    expect(render({ navigateTo: { node: 'two/gamma', nonce: 0 }, pageFor })).toContain(
      'data-sheet="light"',
    );
  });

  it('a startNode deeper in the tree (a ring in a ring) opens there, like the same request', () => {
    const pageFor = () => createElement('p', null, 'x');
    const tree = nestedTree();
    const plain = renderToString(createElement(WheelNav, { tree, pageFor }));
    const viaStart = renderToString(
      createElement(WheelNav, { tree, pageFor, startNode: 'box/x2' }),
    );
    expect(plain).not.toContain('data-sheet="light"');
    expect(viaStart).toContain('data-sheet="light"');
    const viaRequest = renderToString(
      createElement(WheelNav, { tree, pageFor, navigateTo: { node: 'box/x2', nonce: 1 } }),
    );
    expect(viaRequest).toBe(viaStart);
    // a start node that is no page (an area, unknown) stays ignored
    for (const startNode of ['c', 'nope'])
      expect(renderToString(createElement(WheelNav, { tree, pageFor, startNode }))).toBe(plain);
  });

  it('an unknown node or no request leaves the first render as it is', () => {
    const plain = render();
    expect(render({ navigateTo: { node: 'nope', nonce: 1, force: true } })).toBe(plain);
    expect(render({ navigateTo: { node: '', nonce: 1 } })).toBe(plain);
    expect(render({ navigateTo: undefined })).toBe(plain);
  });

  it('a request on the first render is the start: the page is open at once, a different startNode loses', () => {
    const pageFor = () => createElement('p', null, 'x');
    const viaStart = render({ startNode: 'two/gamma', pageFor });
    expect(viaStart).toContain('data-sheet="light"');
    const viaRequest = render({ navigateTo: { node: 'two/gamma', nonce: 1 }, pageFor });
    expect(viaRequest).toBe(viaStart);
    // it wins over a different startNode
    expect(
      render({ startNode: 'one/alpha', navigateTo: { node: 'two/gamma', nonce: 1 }, pageFor }),
    ).toBe(viaStart);
    // an area (no page) leaves the wheel shown
    expect(render({ navigateTo: { node: 'two', nonce: 1 }, pageFor })).not.toContain(
      'data-sheet="light"',
    );
  });

  it('does not touch the open page of a start node on the server either', () => {
    const base = render({ startNode: 'one/alpha', pageFor: () => createElement('p', null, 'x') });
    const withProp = render({
      startNode: 'one/alpha',
      pageFor: () => createElement('p', null, 'x'),
      navigateTo: { node: 'one/alpha', nonce: 7 },
    });
    expect(withProp).toBe(base);
  });

  it('source guard: is wired: WheelNav passes the prop and busy state to the hook, goTo applies the plan', () => {
    const nav = src('ui/WheelNav.tsx');
    expect(nav).toMatch(
      /useNavigateTo\(navigateTo, !!transition \|\| grip\.busy\(\) \|\| hubs\.held\(\),/,
    );
    expect(nav).toContain('planGoTo(route, path, position.now.current, !initial)');
    expect(nav).toMatch(/plan\.type === 'open'\) openPage\(plan\.k\)/);
    // the route is built on the first tree, as the way through the rings is
    expect(nav).toContain('routeTo(tree, id)');
    expect(nav).toMatch(/const \[tree\] = useState\(treeProp\)/);
  });

  it('source guard: adds no history code: the open page decides, as for a tap', () => {
    expect(src('ui/useNavigateTo.ts')).toMatch(/export function useNavigateTo/);
    expect(src('logic/route.ts')).toMatch(/export function routeTo/);
    expect(src('ui/useNavigateTo.ts')).not.toMatch(/history\.|pushState|popstate/);
    expect(src('logic/route.ts')).not.toMatch(/history\.|pushState|popstate|window\.|document\./);
  });

  it('source guard: documents force as skipping canLeave', () => {
    const props = src('ui/props.ts');
    expect(props).not.toMatch(/Reserved for a later/);
    expect(props).toMatch(/skips the `canLeave` check/);
    // the flag is read in the hook and acted on only in WheelNav's request, not in the route logic
    expect(src('ui/WheelNav.tsx')).toMatch(/initial \|\| force \|\| openNode === null/);
    for (const f of ['ui/position.ts', 'logic/route.ts']) expect(src(f)).not.toMatch(/\bforce\b/);
  });
});
