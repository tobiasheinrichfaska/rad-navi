// Back gesture: at which of its entries the history stands (pure, no DOM). Wave 192: one entry for the page and one for
// every view open inside it; `depthNow` says how many of them lie at or below the current one, so "a step back" is a depth
// below the number of entries, and a fragment navigation inside the page is not. Wave 194: an entry stays when its view is
// closed in the app (`spare`); which events count as an input of the user (`isTouch`).
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ENTRY,
  browserNavigation,
  depthNow,
  depthOf,
  isStep,
  isTouch,
  shapeOf,
  keyBelow,
  keyUnder,
  onTop,
  onRoute,
  stateAt,
  stepsAfter,
  stepsToUndo,
  told,
  toldBy,
  type NavigationLike,
  type OwnEntry,
} from '../../src/ui/backEntry.ts';

const BASE = 'https://app.example/x/index.html?a=1';
/** The page's entry, added on this url. */
const page = (href = BASE): OwnEntry[] => [{ key: undefined, href, onOwn: false }];
/** Without the Navigation API: the url and the state decide. */
const plain = (own: OwnEntry[], href: string, state: unknown) =>
  depthNow(own, href, state, undefined);

describe('depthNow without the Navigation API: the page alone', () => {
  it('a hash link inside the open page is not a back gesture', () => {
    expect(plain(page(), `${BASE}#x`, null)).toBe(1);
  });
  it('a hash change on an entry that already had a hash counts too', () => {
    expect(plain(page(`${BASE}#a`), `${BASE}#b`, null)).toBe(1);
    expect(plain(page(`${BASE}#a`), BASE, null)).toBe(1);
  });
  it('landing on the page entry itself (back from a hash entry) stays in the page', () => {
    expect(plain(page(), BASE, { ...ENTRY })).toBe(1);
  });
  it('a real back lands on the entry before: same url without the entry state', () => {
    expect(plain(page(), BASE, null)).toBe(0);
    expect(plain(page(`${BASE}#a`), `${BASE}#a`, { other: 1 })).toBe(0);
  });
  it('a real back to another document or query is a back gesture', () => {
    expect(plain(page(), 'https://app.example/x/other.html', null)).toBe(0);
    expect(plain(page(), 'https://app.example/x/index.html?a=2', null)).toBe(0);
  });
});

describe('depthNow without the Navigation API: views inside the page', () => {
  /** The page and two views; `hash`: a fragment link was followed before the last one opened. */
  const views = (hash = false): OwnEntry[] => [
    ...page(),
    { key: undefined, href: BASE, onOwn: true },
    { key: undefined, href: hash ? `${BASE}#x` : BASE, onOwn: !hash },
  ];
  it('the state of the entry says which one it is', () => {
    for (const depth of [1, 2, 3]) expect(plain(views(), BASE, stateAt(depth))).toBe(depth);
  });
  it('an entry without ours, on the url of the lowest one: below them all, however many steps it was', () => {
    expect(plain(views(), BASE, null)).toBe(0);
  });
  it('the entry of a fragment link between two views: one step, not all of them', () => {
    expect(plain(views(true), `${BASE}#x`, null)).toBe(2);
    expect(plain(views(true), BASE, null)).toBe(0);
  });
  it('a fragment link in the last view is a step inside it, also when the app has changed the query since the page opened', () => {
    expect(plain(views(), `${BASE}#y`, null)).toBe(3);
    const moved = [...page(), { key: undefined, href: `${BASE}&q=2`, onOwn: false }];
    expect(plain(moved, `${BASE}&q=2#y`, null)).toBe(2);
  });
  it('the state of the entry of the page replaced by a router before the view opened: one step, not two', () => {
    const replaced = [...page(), { key: undefined, href: BASE, onOwn: false }];
    expect(plain(replaced, BASE, { router: 1 })).toBe(1);
  });
});

const traverseTo = (): never => {
  throw new Error('not here');
};
/** The history k0 to k5, standing at `idx`. */
const nav = (idx: number): NavigationLike => ({
  currentEntry: { key: `k${idx}`, index: idx },
  entries: () => [0, 1, 2, 3, 4, 5].map((i) => ({ key: `k${i}`, index: i })),
  traverseTo,
});

describe('depthNow with the Navigation API: the places decide', () => {
  // the page at 1, a fragment entry at 2, views at 3 and 4
  const own: OwnEntry[] = ['k1', 'k3', 'k4'].map((key, i) => ({
    key,
    href: `${BASE}#b`,
    onOwn: i === 2,
  }));
  it('counts the entries at or below the current one, whatever the state and the url say', () => {
    for (const [at, depth] of [0, 1, 1, 2, 3, 3].entries())
      for (const state of [null, { ...ENTRY }, { router: 1 }])
        for (const href of [BASE, `${BASE}#a`, 'https://app.example/x/other.html'])
          expect(depthNow(own, href, state, nav(at))).toBe(depth);
  });
  it('before the page entry is always a real back, even onto a same-document hash entry', () => {
    expect(depthNow(own.slice(0, 1), `${BASE}#a`, null, nav(0))).toBe(0);
  });
  it('an entry of ours that is gone (the browser dropped it): the url and the state decide as without the API', () => {
    const gone = [{ ...own[0]!, key: 'gone' }];
    expect(depthNow(gone, `${BASE}#x`, null, nav(3))).toBe(1);
    expect(depthNow(gone, `${BASE}#b`, null, nav(3))).toBe(0);
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('stepsAfter, keyBelow, keyUnder, browserNavigation', () => {
  it('says how far the current entry lies after the one with the key', () => {
    expect(stepsAfter(nav(3), 'k1')).toBe(2);
    expect(stepsAfter(nav(1), 'k1')).toBe(0);
    expect(stepsAfter(nav(0), 'k1')).toBe(-1);
  });
  it('reads the key of the current entry and of those below it', () => {
    expect(keyBelow(nav(2))).toBe('k2');
    expect(keyBelow(nav(2), 2)).toBe('k0');
    expect(keyBelow(nav(2), 3)).toBeUndefined();
  });
  it('is undefined without the API, without a key or when the entry is gone', () => {
    expect(stepsAfter(undefined, 'k1')).toBeUndefined();
    expect(stepsAfter(nav(1), undefined)).toBeUndefined();
    expect(stepsAfter(nav(1), 'gone')).toBeUndefined();
    expect(keyBelow(undefined)).toBeUndefined();
    expect(keyBelow({ currentEntry: null, entries: () => [], traverseTo })).toBeUndefined();
  });
  it('the key under an entry, while the history stands on it or above it', () => {
    expect(keyUnder(nav(4), 'k2')).toBe('k1');
    expect(keyUnder(nav(2), 'k2')).toBe('k1');
    expect(keyUnder(nav(1), 'k2')).toBeUndefined();
    expect(keyUnder(nav(4), 'k0')).toBeUndefined();
    expect(keyUnder(nav(4), 'gone')).toBeUndefined();
    expect(keyUnder(undefined, 'k2')).toBeUndefined();
  });
  it('is undefined when reading the API throws', () => {
    const throwing = {
      get currentEntry(): never {
        throw new Error('not fully active');
      },
      entries: () => [],
      traverseTo,
    };
    const throwingEntries = {
      currentEntry: { key: 'k1', index: 1 },
      entries: (): never => {
        throw new Error('not fully active');
      },
      traverseTo,
    };
    expect(stepsAfter(throwing, 'k1')).toBeUndefined();
    expect(stepsAfter(throwingEntries, 'k1')).toBeUndefined();
    expect(keyBelow(throwingEntries)).toBeUndefined();
    vi.stubGlobal('navigation', throwing);
    expect(browserNavigation()).toBeUndefined();
    vi.stubGlobal('navigation', { currentEntry: null, entries: () => [], traverseTo });
    expect(browserNavigation()).toBeUndefined();
    const there = nav(1);
    vi.stubGlobal('navigation', there);
    expect(browserNavigation()).toBe(there);
  });
});

describe('depthOf, stateAt', () => {
  it('recognises only the state of our entries', () => {
    expect(depthOf({ radNavi: 'page' })).toBe(1);
    expect(depthOf(null)).toBe(0);
    expect(depthOf(undefined)).toBe(0);
    expect(depthOf('page')).toBe(0);
    expect(depthOf({ radNavi: 'other' })).toBe(0);
    expect(depthOf({ level: 2 })).toBe(0);
  });
  it('the page keeps the state it has always had, a view carries its number', () => {
    expect(stateAt(1)).toEqual({ radNavi: 'page' });
    expect(stateAt(3)).toEqual({ radNavi: 'page', level: 2 });
    for (const depth of [1, 2, 3]) expect(depthOf(stateAt(depth))).toBe(depth);
  });
  it('keeps what the current entry carries, without our number or one of the app, each time in an object of its own', () => {
    const current = { key: 'x', idx: 3, usr: { a: 1 }, level: 7 };
    expect(stateAt(1, current)).toEqual({ key: 'x', idx: 3, usr: { a: 1 }, radNavi: 'page' });
    expect(stateAt(2, current)).toEqual({ ...current, radNavi: 'page', level: 1 });
    expect(stateAt(2, stateAt(3, current))).toEqual(stateAt(2, current));
    expect(stateAt(1, stateAt(3, current))).not.toHaveProperty('level');
    expect(stateAt(1, { radNavi: 1 })).toEqual({ radNavi: 'page' });
    expect(current).toEqual({ key: 'x', idx: 3, usr: { a: 1 }, level: 7 });
    // whoever writes into the state of one entry changes no other one
    Object.assign(stateAt(1), { route: 1 });
    expect(stateAt(1)).toEqual({ radNavi: 'page' });
    expect(stateAt(2)).toEqual({ radNavi: 'page', level: 1 });
  });
  it('a current state that has no fields of its own adds none', () => {
    for (const current of [null, undefined, 'text', 5, true, ['a']])
      expect(stateAt(1, current)).toEqual({ radNavi: 'page' });
  });
  it('a level that is no number above 0 counts as the page', () => {
    for (const level of [0, -1, NaN, '2', null])
      expect(depthOf({ radNavi: 'page', level })).toBe(1);
  });
});

describe('told, toldBy: entries of the app between ours, for the time after a reload (wave 212)', () => {
  const entry = (place: number, onOwn: boolean, spare?: boolean): OwnEntry => ({
    key: `k${place}`,
    href: `${BASE}&p=${place - 1}`,
    onOwn,
    place: place + 1,
    ...(spare && { spare }),
  });
  // the page at 1, a list that has left its entry at 2, one of the app's at 3, a form at 4
  const own = [entry(1, false), entry(2, true, true), entry(4, false)];
  /** The browser on the form; it knows the address of every entry. */
  const at4 = {
    ...nav(4),
    entries: () =>
      [0, 1, 2, 3, 4, 5].map((i) => ({ key: `k${i}`, index: i, url: `${BASE}&p=${i}` })),
  };
  it('nothing where ours lie one above the other, whatever lies below the page', () => {
    for (const n of [undefined, at4]) {
      expect(told([], n)).toEqual({});
      expect(told([entry(3, false)], n)).toEqual({});
      expect(told([entry(1, false), entry(2, true, true), entry(3, true)], n)).toEqual({});
    }
  });
  it('all of ours, without their shapes, as soon as one of the app lies between two', () => {
    const state = told(
      own.map((e) => ({ ...e, shape: 'x' })),
      undefined,
    );
    expect(state).toEqual({ radNaviOwn: own });
    for (const e of state.radNaviOwn!) expect(e).not.toHaveProperty('shape');
  });
  it('with the Navigation API without the addresses, which the browser knows: an app may have taken something out of one (wave 214)', () => {
    const { radNaviOwn } = told(own, at4);
    expect(radNaviOwn).toEqual(own.map(({ href: _, ...e }) => e));
    for (const e of radNaviOwn!) expect(e).not.toHaveProperty('href');
    expect(toldBy({ radNaviOwn }, at4)).toEqual(own);
  });
  it('an address that the browser does not tell is that of the state, or else the current one (wave 214)', () => {
    const silent = { ...at4, entries: () => at4.entries().map((e) => ({ ...e, url: null })) };
    vi.stubGlobal('location', { href: 'here' });
    expect(toldBy({ radNaviOwn: own }, silent)).toEqual(own);
    expect(toldBy(told(own, at4), silent).map((e) => e.href)).toEqual(['here', 'here', 'here']);
    vi.unstubAllGlobals();
  });
  it('are read again after a reload, the last one with the key of the current entry', () => {
    // when the state was written that one had no key yet
    const unkeyed = [own[0]!, own[1]!, { ...own[2]!, key: undefined }];
    const state = { ...stateAt(3), ...told(unkeyed, at4) };
    expect(toldBy(state, at4)).toEqual(own);
    const without = { ...stateAt(3), ...told(unkeyed, undefined) };
    expect(toldBy(without, undefined).map((e) => e.href)).toEqual(own.map((e) => e.href));
    expect(toldBy(stateAt(3), at4)).toEqual([]);
    expect(toldBy(stateAt(3), undefined)).toEqual([]);
  });
  it('those below an entry of the app are spare unless their view is open again: it had opened with the one below, or its state stands in the address (waves 214 and 216)', () => {
    // the page at 1, its views at 2 and 3, one of the app's, a form at 5 with a view inside it at 6
    const at6 = { ...at4, currentEntry: { key: 'k6', index: 6 }, entries: () => keys };
    const keys = Array.from({ length: 7 }, (_, i) => ({
      key: `k${i}`,
      index: i,
      url: 'https://x.example/',
    }));
    const read = (...facts: Partial<OwnEntry>[]) => {
      const own = [false, true, true, false, true].map((onOwn, i) => ({
        ...entry([1, 2, 3, 5, 6][i]!, onOwn),
        ...facts[i],
      }));
      const lists = [undefined, at6].map((n) => toldBy(told(own, n), n));
      expect(lists[1]!.map((e) => e.spare)).toEqual(lists[0]!.map((e) => e.spare));
      return lists[0]!.map((e) => (e.spare ? 'spare' : ''));
    };
    expect(read()).toEqual(['', 'spare', 'spare', '', '']);
    expect(read({}, { again: true })).toEqual(['', '', 'spare', '', '']);
    expect(read({}, { bound: true }, { bound: true })).toEqual(['', '', '', '', '']);
    // closed before the reload: open again with the page; one in the address is not
    const spare = { spare: true };
    expect(read({}, { ...spare, again: true }, { ...spare, bound: true })).toEqual([
      '',
      '',
      'spare',
      '',
      '',
    ]);
  });
  it('not when the browser does not know one of the keys: that entry is gone', () => {
    for (const i of [0, 1]) {
      const other = own.map((e, j) => (i === j ? { ...e, key: 'gone' } : e));
      expect(toldBy({ radNaviOwn: other }, at4)).toEqual([]);
    }
  });
  it('do not go on to the next entry and are no change of the state', () => {
    const state = { ...stateAt(3), radNaviOwn: own };
    expect(stateAt(3, state)).toEqual(stateAt(3));
    expect(shapeOf(state)).toBe(shapeOf(stateAt(3)));
  });
});

describe('entries left over by views that were closed in the app (wave 194)', () => {
  /** Entries of ours at these places of the history k0 to k5; `spare`: which of them are left over. */
  const at = (places: number[], spare: number[] = []): OwnEntry[] =>
    places.map((place, i) => ({
      key: `k${place}`,
      href: BASE,
      onOwn: i > 0 && places[i - 1] === place - 1,
      place: place + 1,
      spare: spare.includes(place),
    }));

  it.each([true, false])('stepsToUndo (Navigation API: %s)', (withNavigation) => {
    /** The history stands on `place` after a step back; that many of our entries lie at or below it. */
    const steps = (own: OwnEntry[], place: number) =>
      stepsToUndo(
        own,
        own.filter((e) => e.place! <= place + 1).length,
        withNavigation ? nav(place) : undefined,
      );
    // the page at 1, a link at 2, the entry left over at 3 has just gone
    expect(steps(at([1, 3], [3]), 2)).toBe(1);
    // two left over at 3 and 4: the one at 3 is still there
    expect(steps(at([1, 3, 4], [3, 4]), 3)).toBe(2);
    // the page at 1, one left over right above it, a link at 3
    expect(steps(at([1, 2, 4], [2, 4]), 3)).toBe(1);
    // nothing of the app's between them
    expect(steps(at([1, 2], [2]), 1)).toBe(0);
    expect(steps(at([1, 2, 3], [2, 3]), 2)).toBe(0);
    // a link lies below an entry in use: that one closes its view first
    expect(steps(at([1, 3, 4], [4]), 3)).toBe(0);
    // below the page
    expect(steps(at([1, 2], [2]), 0)).toBe(0);
  });

  it('without the Navigation API: the state of the entry below replaced by a router is no entry of its own', () => {
    const own = at([1, 2], [2]);
    own[1]!.onOwn = false;
    expect(stepsToUndo(own, 1, undefined)).toBe(0);
  });

  it('onTop: only on the topmost of ours', () => {
    expect(onTop(at([1, 3]), nav(3))).toBe(true);
    expect(onTop(at([1, 3]), nav(4))).toBe(false);
    expect(onTop([], nav(3))).toBe(false);
    expect(onTop([], undefined)).toBe(false);
  });
  it('onTop without the Navigation API: the state, and the url or nothing newer', () => {
    const own = [...page(), { key: undefined, href: `${BASE}#v`, onOwn: true, place: 4 }];
    const on = (state: unknown, href: string, length: number) => {
      vi.stubGlobal('history', { state, length });
      vi.stubGlobal('location', { href });
      return onTop(own, undefined);
    };
    expect(on(stateAt(2), `${BASE}#v`, 4)).toBe(true);
    expect(on(stateAt(2), `${BASE}#v`, 5)).toBe(true); // an entry of a link lies ahead: the user has gone back
    expect(on(stateAt(2), `${BASE}#other`, 4)).toBe(true); // the app has replaced the url
    expect(on(stateAt(2), `${BASE}#other`, 5)).toBe(false); // an entry of the app with a copy of our state
    expect(on(stateAt(1), `${BASE}#v`, 4)).toBe(false);
    expect(on(stateAt(3), `${BASE}#v`, 4)).toBe(false);
    expect(on(null, `${BASE}#v`, 4)).toBe(false);
  });
});

describe('isStep: a step back or forward of the user, no fragment link', () => {
  it('a link stands on the newest entry, without a state', () => {
    expect(isStep(nav(5), null)).toBe(false);
    expect(isStep(nav(4), null)).toBe(true);
    expect(isStep(nav(5), ENTRY)).toBe(true);
  });
  it('without the Navigation API only the state tells', () => {
    expect(isStep(undefined, null)).toBe(false);
    expect(isStep(undefined, { router: 1 })).toBe(true);
  });
});

describe('shapeOf: has the app changed the state of an entry?', () => {
  const own = { key: 'a1', idx: 2, usr: null, radNavi: 'page', level: 1 };
  it('not by a router that renews its key', () => {
    expect(shapeOf({ ...own, key: 'b7' })).toBe(shapeOf(own));
  });
  it.each([
    ['a field more', { ...own, question: 1 }],
    ['a field less', { ...own, idx: undefined }],
    ['another value', { ...own, usr: { question: true } }],
    ['another number', { ...own, idx: 3 }],
    ['nothing left', null],
  ])('%s', (_, state) => {
    expect(shapeOf(state)).not.toBe(shapeOf(own));
  });
  it('a state that JSON does not know does not throw', () => {
    const state: Record<string, unknown> = { n: 1n };
    expect(shapeOf(state)).toBe('');
    state['n'] = state;
    expect(shapeOf(state)).toBe('');
  });
});

describe('isTouch: what Chromium counts as an input of the user', () => {
  const e = (type: string, more: object = {}) => isTouch({ type, isTrusted: true, ...more });
  it('a mouse button as it is pressed, a finger or a pen as it is lifted, a click', () => {
    expect(e('pointerdown', { pointerType: 'mouse' })).toBe(true);
    expect(e('pointerup', { pointerType: 'mouse' })).toBe(false);
    for (const pointerType of ['touch', 'pen']) {
      expect(e('pointerdown', { pointerType })).toBe(false);
      expect(e('pointerup', { pointerType })).toBe(true);
    }
    expect(e('click', { pointerType: '' })).toBe(true);
  });
  it.each(['a', 'Enter', ' ', 'Tab', 'ArrowLeft', 'F2', 'ContextMenu', 'Insert'])(
    'the key "%s" counts',
    (key) => expect(e('keydown', { key })).toBe(true),
  );
  it.each('Escape Shift Control Alt AltGraph Meta CapsLock NumLock ScrollLock'.split(' '))(
    'the key "%s" does not',
    (key) => expect(e('keydown', { key })).toBe(false),
  );
  it('an event that a script has dispatched never does', () => {
    for (const type of ['pointerdown', 'pointerup', 'click', 'keydown'])
      for (const pointerType of ['mouse', 'touch'])
        expect(isTouch({ type, isTrusted: false, key: 'a', pointerType })).toBe(false);
  });
});

describe('onRoute: is the view still there whose route has led from one address to another (wave 216)', () => {
  const at = (path: string) => `https://app.example${path}`;
  it.each([
    ['its own address', '/p/form', '/p', '/p/form', true],
    ['its state in the history, the address as before', '/p', '/p', '/p', true],
    ['a tab inside it', '/p/form', '/p', '/p/form?tab=2', true],
    ['its route in a parameter, another one added', '/p?form=1', '/p', '/p?form=1&tab=2', true],
    ['its route in a parameter, with another value', '/p?form=1', '/p', '/p?form=2', true],
    [
      'its route in a parameter, a list that it took along closed',
      '/p?form=1&l=1',
      '/p',
      '/p?form=1',
      true,
    ],
    ['its route in the fragment, a filter added', '/p#/form', '/p#/', '/p?f=1#/form', true],
    ['a list in the address that it took along, closed', '/p/form?l=1', '/p', '/p/form', true],
    ['gone, with a list in the address still there', '/p/form?l=1', '/p', '/p?l=1', false],
    ['back where it came from', '/p/form', '/p', '/p', false],
    ['there with a word of the form', '/p/form', '/p', '/p?saved=1', false],
    ['there with another filter', '/p?f=1&form=1', '/p?f=1', '/p?f=2', false],
    ['a filter that it took along, gone', '/p/form?f=1', '/p?f=1', '/p', false],
    ['the fragment it came from', '/p#/form', '/p#/', '/p?f=1#/', false],
  ])('%s', (_, to, from, now, there) => {
    expect(onRoute(at(now), at(to), at(from), false)).toBe(there);
  });
  it('without the address it came from only its own counts', () => {
    expect(onRoute(at('/p/form'), at('/p/form'), undefined, false)).toBe(true);
    expect(onRoute(at('/p/form?tab=2'), at('/p/form'), undefined, false)).toBe(false);
  });
  it.each([
    ['a route in the path, a tab inside it', '/p/form', '/p/form?tab=2', true],
    ['gone', '/p/form', '/p?l=1', false],
    ['a route in a parameter, its own address', '/p?form=1', '/p?form=1', true],
    [
      'a route in a parameter, a tab inside it: nobody can tell',
      '/p?form=1',
      '/p?form=1&tab=2',
      false,
    ],
  ])('the address below is a guess: %s', (_, to, now, there) => {
    expect(onRoute(at(now), at(to), at('/p'), true)).toBe(there);
  });
});
