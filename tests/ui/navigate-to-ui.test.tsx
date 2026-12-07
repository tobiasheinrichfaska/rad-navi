// navigateTo in the first render and in the source: the prop alone changes nothing on the server
// (effects do not run there); the wiring is guarded in the source. Behaviour: Chromium, see MT-10.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { WheelNav } from '../../src/index.ts';
import { smallTree } from '../logic/fixtures.ts';

const src = (file: string) => readFileSync(new URL(`../../src/${file}`, import.meta.url), 'utf8');
const render = (props: Partial<Parameters<typeof WheelNav>[0]> = {}) =>
  renderToString(createElement(WheelNav, { tree: smallTree(), ...props }));

describe('navigateTo', () => {
  it('does not change the first render (the request is taken in an effect)', () => {
    const plain = render();
    expect(render({ navigateTo: { node: 'two/gamma', nonce: 1 } })).toBe(plain);
    expect(render({ navigateTo: { node: 'nope', nonce: 1, force: true } })).toBe(plain);
    expect(render({ navigateTo: undefined })).toBe(plain);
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

  it('is wired: WheelNav passes the prop and busy state to the hook, goTo applies the plan', () => {
    const nav = src('ui/WheelNav.tsx');
    expect(nav).toMatch(/useNavigateTo\(navigateTo, !!transition,/);
    expect(nav).toContain('planGoTo(route, path, position.now.current, !initial)');
    expect(nav).toMatch(/plan\.type === 'open'\) openPage\(plan\.k\)/);
    // the route is built on the first tree, as the way through the rings is
    expect(nav).toContain('routeTo(path[0]?.node ?? tree, id)');
  });

  it('adds no history code: the open page decides, as for a tap', () => {
    expect(src('ui/useNavigateTo.ts')).not.toMatch(/history\.|pushState|popstate/);
    expect(src('logic/route.ts')).not.toMatch(/history\.|pushState|popstate|window\.|document\./);
  });

  it('documents force as skipping canLeave', () => {
    const props = src('ui/props.ts');
    expect(props).not.toMatch(/Reserved for a later/);
    expect(props).toMatch(/skips the `canLeave` check/);
    // the flag is read in the hook and acted on only in WheelNav's request, not in the route logic
    expect(src('ui/WheelNav.tsx')).toMatch(/initial \|\| force \|\| openNode === null/);
    for (const f of ['ui/position.ts', 'logic/route.ts']) expect(src(f)).not.toMatch(/\bforce\b/);
  });
});
