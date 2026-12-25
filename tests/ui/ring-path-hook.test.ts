// useRingPath (public export): `open`, `backTo`, `change` and `goTo` with React's hooks replaced by a
// tiny runner and a fake position, so the contracts run without a DOM. Wave 73: mutants in `position.ts`
// survived every other test: `backTo` of the last step or of an index that is not on the way, `change`
// without a neighbour or without an open page, the place 0 remembered for a ring (a falsy 0 must count),
// the first request's seeded places, and the glide to an area. Each mutant named in a test turns it
// red; the browser behaviour is in e2e/tests/navigate-to.spec.ts and open-close.spec.ts.
// Wave 74: `backTo` from a ring that is not a page returns `undefined` (not -1), and a container that is
// not the first page of its ring (k = 2, its inner ring opens at 0) shows `change`'s own `setT(k)` and
// the place `open` remembers for the way back.
import { describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = {
  states: [] as unknown[],
  refs: [] as Ref[],
  si: 0,
  ri: 0,
};

vi.mock('react', () => ({
  useState: <T>(init: T | (() => T)) => {
    const i = runner.si++;
    if (!(i in runner.states))
      runner.states[i] = typeof init === 'function' ? (init as () => T)() : init;
    return [runner.states[i], (v: unknown) => (runner.states[i] = v)];
  },
  useRef: (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  },
  useMemo: (fn: () => unknown) => fn(),
  useCallback: (fn: unknown) => fn,
  useEffect: () => undefined,
}));

import { useRingPath, type Step } from '../../src/ui/position.ts';
import { distributor, type NavNode } from '../../src/logic/tree.ts';

const page = (id: string): NavNode => ({ id, name: id, page: id });
const box = distributor('box', 'Box', [page('x1'), page('x2')]);
const a2 = page('a2');
const a3 = page('a3');
const areaA = distributor('A', 'A', [box, a2, a3]);
const areaB = distributor('B', 'B', [page('b1'), page('b2')]);
const tree = distributor('root', 'Root', [areaA, areaB]);
// wave 74: the container is the third page of its area (k = 2); its inner ring opens at 0
const box2 = distributor('box2', 'Box2', [page('y1'), page('y2'), page('y3')]);
const areaC = distributor('C', 'C', [page('c1'), page('c2'), box2]);
const tree2 = distributor('root', 'Root', [areaC, areaB]);
// the root ring's row: box 0, a2 1, a3 2, b1 3, b2 4; area A's middle is 1, area B's 3.5

function setup(
  startPage?: number,
  initial?: Parameters<typeof useRingPath>[5],
  ofTree: NavNode = tree,
) {
  runner.states = [];
  runner.refs = [];
  const now = { current: 0 };
  const position = {
    now,
    setT: vi.fn((t: number) => {
      now.current = t;
    }),
    glide: vi.fn(),
    stop: vi.fn(),
  };
  const onStep = vi.fn();
  const onPage = vi.fn();
  const render = () => {
    runner.si = 0;
    runner.ri = 0;
    return useRingPath(ofTree, position as never, onStep, onPage, startPage, initial);
  };
  const path = (): readonly Step[] => render().path;
  return { render, path, position, onStep, onPage };
}

const names = (steps: readonly Step[]) => steps.map((s) => `${s.type}:${s.node.id}`);

describe('useRingPath', () => {
  describe('backTo', () => {
    it('the last step, an index below 0 and one beyond the way do nothing', () => {
      const t = setup(1); // a2 open: ring, area A, page a2
      expect(names(t.path())).toEqual(['ring:root', 'group:A', 'page:a2']);
      // `>=` → `>`: the last step would set the same way again and count a step
      expect(t.render().backTo(2)).toBeUndefined();
      // `||` → `&&`: no step at -1 or 9 would read `.type` of undefined
      expect(t.render().backTo(-1)).toBeUndefined();
      expect(t.render().backTo(9)).toBeUndefined();
      expect(t.onStep).not.toHaveBeenCalled();
      expect(names(t.path())).toEqual(['ring:root', 'group:A', 'page:a2']);
    });

    it('from the open page to its area: the page left behind, one step, the wheel stays where it stands', () => {
      const t = setup(1);
      t.position.now.current = 1; // a2 at the contact
      expect(t.render().backTo(1)).toBe(1); // the page's index in the ring: it shrinks into its piece
      expect(t.onStep).toHaveBeenCalledTimes(1);
      expect(names(t.path())).toEqual(['ring:root']);
      expect(t.position.setT).not.toHaveBeenCalled(); // the same ring
      expect(t.position.glide).not.toHaveBeenCalled(); // the wheel already stands on area A
    });

    it('to an area the wheel does not stand on, it glides to the area (also area 0)', () => {
      // from a page not reachable in the UI (the wheel keeps standing on its area), the contract of the hook; from an
      // inner ring it is: `settle-on-page.spec.ts`, "a container opened by a hub while the wheel stands in another area: …"
      const t = setup(1);
      t.position.now.current = 3; // b1 at the contact: area B
      t.render().backTo(1);
      // `gi >= 0` → `gi > 0`: area 0 would not glide
      expect(t.position.glide).toHaveBeenCalledTimes(1);
      expect(t.position.glide).toHaveBeenCalledWith(1); // the middle of area A, 0.4 of a turn away
    });

    it('from a page of an area inside an inner ring to that area: the inner ring stays, not the root ring (wave 180)', () => {
      // `i - 1` → `1 - i`: the same step for the area of the top ring (i = 1), but here (i = 3) there is no step
      // -2: the way would end on the area P instead of the inner ring
      const p2 = page('p2');
      const areaP = distributor('P', 'P', [page('p1'), p2]);
      const inner = distributor('inner', 'Inner', [areaP, distributor('Q', 'Q', [page('q1')])]);
      const areaN = distributor('N', 'N', [inner, page('n2')]);
      const deep = distributor('root', 'Root', [areaN, areaB]);
      const plan = {
        type: 'set',
        path: [
          { node: deep, type: 'ring' },
          { node: areaN, type: 'group' },
          { node: inner, type: 'ring' },
          { node: areaP, type: 'group' },
          { node: p2, type: 'page' },
        ],
        stack: [{ index: 0, t: 0 }],
        t: 1,
        glide: false,
        step: true,
      } as const;
      const t = setup(undefined, plan, deep);
      t.position.now.current = 1; // p2 at the contact
      expect(t.render().backTo(3)).toBe(1); // the page's index in the inner ring
      expect(names(t.path())).toEqual(['ring:root', 'group:N', 'ring:inner']);
      expect(t.position.setT).not.toHaveBeenCalled(); // the same ring, the wheel stays
      expect(t.position.glide).not.toHaveBeenCalled(); // it stands on area P already
      expect(t.onStep).toHaveBeenCalledTimes(1);
      // and on to the area of the top ring that holds the container: the root ring, on the container
      expect(t.render().backTo(1)).toBeUndefined();
      expect(names(t.path())).toEqual(['ring:root']);
      expect(t.position.setT.mock.calls).toEqual([[0]]);
    });

    it('to an outer ring: a wheel still on its way is stopped before the remembered place is set (wave 182)', () => {
      const t = setup();
      t.position.now.current = 0;
      t.render().open(0); // the container Box: its inner ring
      expect(names(t.path())).toEqual(['ring:root', 'group:A', 'ring:box']);
      t.position.setT.mockClear();
      expect(t.position.stop).not.toHaveBeenCalled();
      t.position.now.current = 0.6; // the inner ring glides
      t.render().backTo(0);
      expect(t.position.stop).toHaveBeenCalledTimes(1);
      expect(t.position.setT.mock.calls).toEqual([[0]]);
      expect(t.position.stop.mock.invocationCallOrder[0]!).toBeLessThan(
        t.position.setT.mock.invocationCallOrder[0]!,
      );
    });

    it('three rings: back to the middle one stands on ITS place, and on to the root ring (wave 184)', () => {
      // `toRing < ringIndex` as `… && toRing === 0`: the middle ring keeps the place of the innermost one;
      // `tStack.current[toRing]` as `[0]`: it gets the place of the root ring; `path.slice(0, toRing + 1)` as
      // `slice(0, 1)`: the way ends on the root ring
      const deep = distributor('deep', 'Deep', [page('d1'), page('d2'), page('d3')]);
      const areaP = distributor('P', 'P', [page('m1'), page('m2'), deep]);
      const middle = distributor('middle', 'Middle', [areaP]);
      const areaM = distributor('M', 'M', [page('n1'), middle]);
      const nested = distributor('root', 'Root', [areaM, areaB]);
      const t = setup(undefined, undefined, nested);
      t.position.now.current = 1; // the container `middle`
      t.render().open(1);
      t.position.now.current = 2; // the container `deep` in it
      t.render().open(2);
      expect(names(t.path())).toEqual([
        'ring:root',
        'group:M',
        'ring:middle',
        'group:P',
        'ring:deep',
      ]);
      t.position.now.current = 0; // d1 at the contact
      t.position.setT.mockClear();
      t.render().backTo(2);
      expect(names(t.path())).toEqual(['ring:root', 'group:M', 'ring:middle']);
      expect(t.position.setT.mock.calls).toEqual([[2]]);
      expect(t.position.stop).toHaveBeenCalledTimes(1);
      t.render().backTo(0);
      expect(names(t.path())).toEqual(['ring:root']);
      expect(t.position.setT.mock.calls).toEqual([[2], [1]]);
    });

    it('the glide lands on a page, also for an area of an even number of pages (middle at x.5; wave 83)', () => {
      // area B has two pages (3 and 4): its middle is 3.5, and the nearest whole turn from 0 is -1.5
      const t = setup(3);
      expect(names(t.path())).toEqual(['ring:root', 'group:B', 'page:b1']);
      t.position.now.current = 0; // box at the contact: area A
      t.render().backTo(1);
      // `position.glide(snapToPage(toGroup(...)))` → `position.glide(toGroup(...))`: -1.5, no page
      expect(t.position.glide).toHaveBeenCalledTimes(1);
      expect(t.position.glide).toHaveBeenCalledWith(-1);
    });

    it('an area that is not on the ring it returns to does not glide', () => {
      const t = setup(1);
      const stranger = distributor('Z', 'Z', [page('z1')]);
      t.render().goTo({
        type: 'set',
        path: [
          { node: tree, type: 'ring' },
          { node: stranger, type: 'group' },
          { node: a2, type: 'page' },
        ],
        stack: [],
        glide: false,
        step: false,
      });
      t.position.now.current = 3;
      t.render().backTo(1);
      expect(t.position.glide).not.toHaveBeenCalled();
    });

    it('back to the root ring: it stands where it stood when the container opened, also at 0', () => {
      const t = setup(1);
      t.position.now.current = 0; // the container is the first page of the ring
      t.render().open(0);
      expect(names(t.path())).toEqual(['ring:root', 'group:A', 'ring:box']);
      t.position.setT.mockClear();
      t.render().backTo(0);
      // `??` → `||`: the remembered 0 would be taken for "nothing" and the middle of area A (1) used
      expect(t.position.setT).toHaveBeenCalledTimes(1);
      expect(t.position.setT).toHaveBeenCalledWith(0);
      expect(names(t.path())).toEqual(['ring:root']);
    });

    it('back to the root ring with nothing remembered: the middle of the first area', () => {
      const t = setup(undefined, {
        type: 'set',
        path: [
          { node: tree, type: 'ring' },
          { node: areaA, type: 'group' },
          { node: box, type: 'ring' },
        ],
        stack: [],
        glide: false,
        step: false,
      });
      t.render().backTo(0);
      expect(t.position.setT).toHaveBeenCalledWith(1);
    });

    it('the place remembered for the way back is a page, also when the wheel stands between two (wave 83)', () => {
      const t = setup(1);
      t.position.now.current = 1.5; // a turn that has not settled yet
      t.render().open(0); // the container: its ring opens at the inner place
      t.position.setT.mockClear();
      t.render().backTo(0);
      // `tStack.current[ringIndex] = snapToPage(position.now.current)` → `= position.now.current`: 1.5, no page
      expect(t.position.setT.mock.calls).toEqual([[2]]);
    });

    it('a ring whose first area has an even number of pages opens on a page (middle at x.5), and the way back with nothing remembered too (wave 83)', () => {
      // the first area of the inner ring `evenBox` has two pages: its middle is 0.5
      const pair = distributor('pair', 'Pair', [page('e1'), page('e2')]);
      const evenBox = distributor('evenBox', 'EvenBox', [pair, page('e3')]);
      const evenFirst = distributor('F', 'F', [page('f1'), evenBox]);
      const evenTree = distributor('root', 'Root', [evenFirst, areaB]);
      const t = setup(undefined, undefined, evenTree);
      t.render().open(1); // the container evenBox: ring:root, group:F, ring:evenBox
      // `position.setT(snapToPage(groupMiddle(layoutOf(s.node), 0)))` → without the snap: 0.5
      expect(t.position.setT.mock.calls.at(-1)).toEqual([1]);
      // way back with no place remembered (a start request seeded the way, not the stack):
      const u = setup(undefined, {
        type: 'set',
        path: [
          { node: evenTree, type: 'ring' },
          { node: evenFirst, type: 'group' },
          { node: evenBox, type: 'ring' },
        ],
        stack: [],
        glide: false,
        step: false,
      });
      u.render().backTo(0);
      // `?? snapToPage(groupMiddle(layoutNew, 0))` without the snap: 0.5 (the middle of the first area, 2 pages; the snapped value, which the assertion expects, is 1)
      expect(u.position.setT.mock.calls).toEqual([[1]]);
    });

    it('from a ring that is not a page nothing is left behind: undefined, not -1 (wave 74)', () => {
      const t = setup(1);
      t.render().open(0); // the container: ring:root, group:A, ring:box
      expect(names(t.path())).toEqual(['ring:root', 'group:A', 'ring:box']);
      // `return page >= 0 ? page : undefined` → `return page`: -1 would be taken for a page index
      expect(t.render().backTo(1)).toBeUndefined();
      expect(names(t.path())).toEqual(['ring:root']);
    });

    // wave 77: `return page >= 0 ? page : undefined` as `page >= 1` or `page > 0`: the page at index 0 of the
    // ring is a page too (the close transition shrinks it into its piece)
    it('from the open page at index 0 of the ring: its index 0, not undefined (wave 77)', () => {
      const first = distributor('F', 'F', [page('f1'), page('f2')]);
      const firstTree = distributor('root', 'Root', [first, areaB]);
      const t = setup(0, undefined, firstTree); // f1, the first page of the root ring
      expect(names(t.path())).toEqual(['ring:root', 'group:F', 'page:f1']);
      expect(t.render().backTo(1)).toBe(0);
      expect(t.onStep).toHaveBeenCalledTimes(1);
      expect(names(t.path())).toEqual(['ring:root']);
    });

    it('a first request seeds the places of the rings it passes', () => {
      const t = setup(undefined, {
        type: 'set',
        path: [
          { node: tree, type: 'ring' },
          { node: areaA, type: 'group' },
          { node: box, type: 'ring' },
        ],
        stack: [{ index: 0, t: 0 }],
        glide: false,
        step: false,
      });
      // `useRef(false)` → `true` (or the test of it inverted): the seed is never read, the middle (1) is used
      t.render().backTo(0);
      expect(t.position.setT).toHaveBeenCalledWith(0);
    });
  });

  describe('change', () => {
    it('another page of the same area takes the place of the open page and the wheel turns along', () => {
      const t = setup(1);
      t.render().change(a3);
      expect(t.position.setT).toHaveBeenCalledWith(2);
      expect(names(t.path())).toEqual(['ring:root', 'group:A', 'page:a3']);
      expect(t.onStep).toHaveBeenCalledTimes(1);
      expect(t.onPage).toHaveBeenCalledWith('a3');
    });

    // wave 84: `if (node.page) onPage(node.page)` as `if (true)`; `NavNode.page` is optional, a leaf without
    // one is still a neighbour: the way changes and the step is reported, but no page is (not `undefined`)
    it('a neighbour leaf without a page id changes the way and reports the step, but no page', () => {
      const nameless: NavNode = { id: 'a3', name: 'a3' };
      const ofTree = distributor('root', 'Root', [distributor('A', 'A', [box, a2, nameless])]);
      const t = setup(1, undefined, ofTree);
      t.render().change(nameless);
      expect(names(t.path())).toEqual(['ring:root', 'group:A', 'page:a3']);
      expect(t.onStep).toHaveBeenCalledTimes(1);
      expect(t.onPage).not.toHaveBeenCalled();
    });

    it('a node that is not on this level changes nothing', () => {
      const t = setup(1);
      // `!target ||` → `&&`: the missing move would be read
      t.render().change(page('nowhere'));
      expect(t.onStep).not.toHaveBeenCalled();
      expect(t.position.setT).not.toHaveBeenCalled();
      expect(names(t.path())).toEqual(['ring:root', 'group:A', 'page:a2']);
    });

    it('without an open page nothing changes', () => {
      const t = setup(); // the root ring only
      expect(names(t.path())).toEqual(['ring:root']);
      // `here.type !== 'page'` → `===`: a ring would become a page (and with `&&` too)
      t.render().change(a3);
      expect(t.onStep).not.toHaveBeenCalled();
      expect(t.onPage).not.toHaveBeenCalled();
      expect(t.position.setT).not.toHaveBeenCalled();
      expect(names(t.path())).toEqual(['ring:root']);
    });

    it('a neighbour with children opens as a ring, the wheel standing on it first', () => {
      // a3 is open (k = 1, the wheel stands on it); the container beside it is page 2 of the ring and
      // its inner ring opens at 0, so the two calls of `setT` cannot be mistaken for each other
      const t = setup(1, undefined, tree2);
      t.position.now.current = 1;
      t.render().change(box2);
      expect(names(t.path())).toEqual(['ring:root', 'group:C', 'ring:box2']);
      // `position.setT(target.k)` removed: the only call would be the inner ring's place (0)
      expect(t.position.setT.mock.calls).toEqual([[2], [0]]);
      expect(t.onStep).toHaveBeenCalledTimes(1);
    });

    it('the way back from that container finds it at the contact where it stood, not at 0 (wave 74)', () => {
      const t = setup(1, undefined, tree2);
      t.position.now.current = 1;
      t.render().change(box2); // the wheel turned to the container (2), then onto its inner ring (0)
      t.position.setT.mockClear();
      t.render().backTo(0);
      // `tStack.current[ringIndex] = snapToPage(position.now.current)` → `= 0` gives 0 here, and
      // without the wheel standing on the container first (`setT(target.k)` removed) it would be 1 (where the wheel stood before)
      expect(t.position.setT.mock.calls).toEqual([[2]]);
      expect(names(t.path())).toEqual(['ring:root']);
    });
  });
});
