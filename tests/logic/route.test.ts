import { describe, expect, it } from 'vitest';
import { isNewRequest, planGoTo, routeTo, type RouteStep } from '../../src/logic/route.ts';
import { groupMiddle, layoutOf, snapToPage } from '../../src/logic/ring.ts';
import { distributor, areaNode, type NavNode } from '../../src/logic/tree.ts';
import { SMALL_PAGES, smallTree } from './fixtures.ts';

const leaf = (id: string): NavNode => ({ id, name: id, page: id });

/** root > x (p1, c) , w (w1, w2); c is a container: areas y (q1, q2) and z (q3). */
function nested(): NavNode {
  const y = distributor('y', 'Y', [leaf('q1'), leaf('q2')]);
  const z = distributor('z', 'Z', [leaf('q3')]);
  const c = distributor('c', 'C', [y, z]);
  const x = distributor('x', 'X', [leaf('p1'), c]);
  const w = distributor('w', 'W', [leaf('w1'), leaf('w2')]);
  return distributor('root', 'Root', [x, w]);
}
const ids = (path: readonly RouteStep[]) => path.map((s) => `${s.type}:${s.node.id}`);

describe('routeTo', () => {
  it('a page of a level: ring, area, page', () => {
    const r = routeTo(smallTree(), 'two/gamma')!;
    expect(ids(r.path)).toEqual(['ring:root', 'group:two', 'page:two/gamma']);
    expect(r.kind).toBe('page');
    expect(r.ringIndex).toBe(0);
    expect(r.k).toBe(layoutOf(smallTree()).pages.findIndex((s) => s.node.id === 'two/gamma'));
    expect(r.stack).toEqual([]);
  });

  it('the same page in two areas is two nodes with their own routes', () => {
    const a = routeTo(smallTree(), 'one/beta')!;
    const b = routeTo(smallTree(), 'two/beta')!;
    expect(ids(a.path)).toEqual(['ring:root', 'group:one', 'page:one/beta']);
    expect(ids(b.path)).toEqual(['ring:root', 'group:two', 'page:two/beta']);
    expect(a.k).not.toBe(b.k);
  });

  it('an area of the level: turn to it, the route stays on the ring', () => {
    const r = routeTo(smallTree(), 'three')!;
    expect(r.kind).toBe('area');
    expect(ids(r.path)).toEqual(['ring:root']);
    expect(r.group).toBe(2);
  });

  it('a page standing as its own area (no children) has no group step', () => {
    const tree = distributor('root', 'Root', [
      leaf('solo'),
      areaNode(SMALL_PAGES, 'one', 'One', ['alpha']),
    ]);
    const r = routeTo(tree, 'solo')!;
    expect(ids(r.path)).toEqual(['ring:root', 'page:solo']);
    expect(r.kind).toBe('page');
    expect(r.k).toBe(0);
  });

  it('a container deep in the tree: its ring opens, the ring below it remembers its place', () => {
    const tree = nested();
    const r = routeTo(tree, 'c')!;
    expect(ids(r.path)).toEqual(['ring:root', 'group:x', 'ring:c']);
    expect(r.kind).toBe('ring');
    expect(r.ringIndex).toBe(2);
    expect(r.stack).toEqual([{ index: 0, t: 1 }]); // c is the second page of the root ring
    expect(r.t).toBe(snapToPage(groupMiddle(layoutOf(tree.children![0]!.children![1]!), 0)));
  });

  it('a page inside the container: the way passes through its ring', () => {
    const r = routeTo(nested(), 'q2')!;
    expect(ids(r.path)).toEqual(['ring:root', 'group:x', 'ring:c', 'group:y', 'page:q2']);
    expect(r.ringIndex).toBe(2);
    expect(r.k).toBe(1);
  });

  it('a page two containers deep: every ring on the way remembers its place (wave 186)', () => {
    const inner = distributor('inner', 'Inner', [distributor('i', 'I', [leaf('r1')])]);
    const outer = distributor('outer', 'Outer', [distributor('o', 'O', [leaf('s1'), inner])]);
    const first = distributor('f', 'F', [leaf('t1'), leaf('t2'), outer]);
    const r = routeTo(distributor('root', 'Root', [first]), 'r1')!;
    expect(ids(r.path)).toEqual([
      'ring:root',
      'group:f',
      'ring:outer',
      'group:o',
      'ring:inner',
      'group:i',
      'page:r1',
    ]);
    expect(r.stack).toEqual([
      { index: 0, t: 2 },
      { index: 2, t: 1 },
    ]);
  });

  it('an area inside the container', () => {
    const r = routeTo(nested(), 'z')!;
    expect(ids(r.path)).toEqual(['ring:root', 'group:x', 'ring:c']);
    expect(r.kind).toBe('area');
    expect(r.group).toBe(1);
  });

  it('the root is the top ring', () => {
    const r = routeTo(nested(), 'root')!;
    expect(ids(r.path)).toEqual(['ring:root']);
    expect(r.kind).toBe('ring');
  });

  it('unknown and empty ids give nothing, without throwing', () => {
    expect(routeTo(smallTree(), 'nope')).toBeUndefined();
    expect(routeTo(smallTree(), '')).toBeUndefined();
    expect(routeTo(smallTree(), 'alpha')).toBeUndefined(); // a page id is not a node id
  });
});

describe('planGoTo', () => {
  const tree = nested();
  const rootRing: RouteStep[] = [{ node: tree, type: 'ring' }];
  const route = (id: string) => routeTo(tree, id)!;

  it('wheel shown, page on that ring: exactly a tap (open)', () => {
    expect(planGoTo(route('w2'), rootRing, 0)).toEqual({
      type: 'open',
      k: layoutOf(tree).pages.findIndex((s) => s.node.id === 'w2'),
    });
  });

  it('without animation (first render) a page of the shown ring is set at once, not opened by a tap', () => {
    const plan = planGoTo(route('w2'), rootRing, 0, false);
    expect(plan).toMatchObject({ type: 'set', glide: false, step: true, page: 'w2', t: 3 });
  });

  it('page open, another page: set at once, no animation, one step, page id for onPage', () => {
    const open = route('p1').path;
    const plan = planGoTo(route('w2'), open, 0);
    expect(plan).toMatchObject({ type: 'set', glide: false, step: true, page: 'w2' });
    if (plan.type !== 'set') throw new Error('set expected');
    expect(ids(plan.path)).toEqual(['ring:root', 'group:w', 'page:w2']);
    expect(plan.t).toBe(3);
  });

  it('the page that is open already: nothing (no step, no history entry)', () => {
    expect(planGoTo(route('p1'), route('p1').path, 0)).toEqual({ type: 'none' });
  });

  it('wheel shown on the container ring, page of another ring: set, not a tap', () => {
    const inContainer = route('c').path;
    const plan = planGoTo(route('w1'), inContainer, 0);
    expect(plan.type).toBe('set');
  });

  it('wheel shown on the same inner ring: open', () => {
    expect(planGoTo(route('q3'), route('c').path, 0).type).toBe('open');
  });

  it('a container: set with the remembered place of the ring below', () => {
    const plan = planGoTo(route('c'), rootRing, 0);
    expect(plan).toMatchObject({ type: 'set', glide: false, step: true });
    if (plan.type !== 'set') throw new Error('set expected');
    expect(plan.stack).toEqual([{ index: 0, t: 1 }]);
    expect(plan.page).toBeUndefined();
  });

  it('the container ring that is shown already: nothing', () => {
    expect(planGoTo(route('c'), route('c').path, 0)).toEqual({ type: 'none' });
  });

  it('an area on the shown ring glides to it by the shorter way, no step', () => {
    const n = layoutOf(tree).pages.length; // 4
    const plan = planGoTo(route('w'), rootRing, n - 0.2); // standing near the end: w is the nearest
    expect(plan).toMatchObject({ type: 'set', glide: true, step: false });
    if (plan.type !== 'set') throw new Error('set expected');
    expect(plan.t! % 1).toBe(0);
    expect(Math.abs(plan.t! - (n - 0.2))).toBeLessThanOrEqual(2);
  });

  it('an area while a page is open: the page closes (set at once, one step)', () => {
    const plan = planGoTo(route('w'), route('p1').path, 0);
    expect(plan).toMatchObject({ type: 'set', glide: false, step: true });
    if (plan.type !== 'set') throw new Error('set expected');
    expect(ids(plan.path)).toEqual(['ring:root']);
  });

  it('an area of another ring than the one shown: absolute place of its middle', () => {
    const plan = planGoTo(route('z'), rootRing, 0);
    if (plan.type !== 'set') throw new Error('set expected');
    expect(plan.glide).toBe(false);
    expect(plan.t).toBe(snapToPage(groupMiddle(layoutOf(route('c').path[2]!.node), 1)));
  });

  it('an area of two pages on another ring than the one shown: a whole page, not the middle between the two', () => {
    // wave 178: `snapToPage(groupMiddle(layout, gi))` without `snapToPage` was green: z above has one page
    const plan = planGoTo(route('y'), rootRing, 0);
    if (plan.type !== 'set') throw new Error('set expected');
    expect(groupMiddle(layoutOf(route('c').path[2]!.node), 0)).toBe(0.5);
    expect(plan.t).toBe(1);
  });

  it('the root while deeper: set with no place of its own (the ring remembers it)', () => {
    const plan = planGoTo(route('root'), route('q1').path, 0);
    expect(plan).toMatchObject({ type: 'set', step: true });
    if (plan.type !== 'set') throw new Error('set expected');
    expect(plan.t).toBeUndefined();
    expect(plan.path).toHaveLength(1);
  });
});

// Wave 65 (mutation gaps; the code was right)
describe('planGoTo: wave 65 gaps', () => {
  /** root > x (p1, c), w (w1, d); c and d are containers of the same depth (areas c1/c2 and d1/d2). */
  function twoContainers(): NavNode {
    const c = distributor('c', 'C', [
      distributor('ca', 'CA', [leaf('c1'), leaf('c2')]),
      distributor('cb', 'CB', [leaf('c3')]),
    ]);
    const d = distributor('d', 'D', [
      distributor('da', 'DA', [leaf('d1'), leaf('d2')]),
      distributor('db', 'DB', [leaf('d3')]),
    ]);
    return distributor('root', 'Root', [
      distributor('x', 'X', [leaf('p1'), c]),
      distributor('w', 'W', [leaf('w1'), d]),
    ]);
  }

  it('wheel shown on one container ring, page of a sibling container ring of the same depth: set, not a tap', () => {
    const tree = twoContainers();
    const shown = routeTo(tree, 'c')!;
    const target = routeTo(tree, 'd1')!;
    expect(target.ringIndex).toBe(shown.ringIndex); // same depth, other ring
    const plan = planGoTo(target, shown.path, 0);
    expect(plan.type).toBe('set');
    // control: the same ring still opens by a tap
    expect(planGoTo(routeTo(tree, 'c2')!, shown.path, 0).type).toBe('open');
  });

  it('page to page on the ring of the open page: set at once, no opening animation, no glide', () => {
    const tree = nested();
    const open = routeTo(tree, 'w1')!.path; // a page of the top ring is open
    const plan = planGoTo(routeTo(tree, 'w2')!, open, 0);
    expect(plan).toMatchObject({ type: 'set', glide: false, step: true, page: 'w2' });
    expect(planGoTo(routeTo(tree, 'w2')!, open, 0).type).not.toBe('open');
  });

  it('an area of the shown ring, wheel turned several times: glides to the nearest place, no rewind', () => {
    const tree = nested();
    const n = layoutOf(tree).pages.length; // 4
    const rootRing: RouteStep[] = [{ node: tree, type: 'ring' }];
    for (const now of [3 * n + 0.5, -3 * n + 0.5, 5 * n + 2.2]) {
      const plan = planGoTo(routeTo(tree, 'w')!, rootRing, now);
      if (plan.type !== 'set') throw new Error('set expected');
      expect(plan.glide).toBe(true);
      expect(Math.abs(plan.t! - now)).toBeLessThanOrEqual(n / 2 + 0.5);
      expect(((plan.t! % n) + n) % n).toBe(3); // the middle of w (2.5) settles on page 3
    }
  });
});

describe('isNewRequest', () => {
  it('acts on a changed nonce, once', () => {
    expect(isNewRequest(undefined, 0)).toBe(true);
    expect(isNewRequest(0, 0)).toBe(false);
    expect(isNewRequest(0, 1)).toBe(true);
    expect(isNewRequest(5, 4)).toBe(true); // any other value counts, not only larger ones
  });
  it('a nonce that is not a finite number never acts', () => {
    expect(isNewRequest(undefined, Number.NaN)).toBe(false);
    expect(isNewRequest(undefined, Number.POSITIVE_INFINITY)).toBe(false);
    expect(isNewRequest(undefined, '1' as unknown as number)).toBe(false);
  });
});

describe('planGoTo: a node with children AND a page id is no page route', () => {
  // `page` is set on the nodes that own a ring: the plan must carry a page id only for kind 'page'
  // (mutant `route.kind === 'page' || page`: onPage would fire for an area or a ring)
  const container = (): NavNode => ({
    id: 'c',
    name: 'C',
    page: 'c-page',
    children: [distributor('y', 'Y', [leaf('q1'), leaf('q2')])],
  });
  const tree = (): NavNode => ({
    id: 'root',
    name: 'Root',
    page: 'root-page',
    children: [
      distributor('x', 'X', [leaf('p1'), container()]),
      distributor('w', 'W', [leaf('w1')]),
    ],
  });

  it('an area of a ring whose node has a page: set without a page id', () => {
    const t = tree();
    const route = routeTo(t, 'w')!;
    expect(route.kind).toBe('area');
    expect(route.path.at(-1)?.node.page).toBe('root-page');
    const plan = planGoTo(route, [{ node: t, type: 'ring' }], 0);
    expect(plan.type).toBe('set');
    expect(plan).not.toHaveProperty('page');
  });

  it('a container with children and a page: its ring opens, no page id', () => {
    const t = tree();
    const route = routeTo(t, 'c')!;
    expect(route.kind).toBe('ring');
    expect(route.path.at(-1)?.node.page).toBe('c-page');
    const plan = planGoTo(route, [{ node: t, type: 'ring' }], 0);
    expect(plan.type).toBe('set');
    expect(plan).not.toHaveProperty('page');
  });

  it('a real page still carries its id (the guard is not dropped)', () => {
    const t = tree();
    const plan = planGoTo(routeTo(t, 'w1')!, [{ node: t, type: 'ring' }], 0, false);
    expect(plan).toMatchObject({ type: 'set', page: 'w1' });
  });
});

describe('routeTo: an empty id on a root whose own id is empty (wave 116)', () => {
  it('still gives no route (the empty id counts as unknown, not as the root)', () => {
    // `distributor('', ...)` is allowed; without the guard `pathTo(tree, '')` finds the root and the
    // route of the top ring would come back (`if (id === '') return undefined;` in `routeTo`).
    const tree = distributor('', 'Root', [distributor('a', 'A', [leaf('p1'), leaf('p2')])]);
    expect(routeTo(tree, '')).toBeUndefined();
    expect(routeTo(tree, 'a')).toBeDefined(); // control: the tree itself is fine
  });
});
