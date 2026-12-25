// Back gesture: at which of its entries the history stands (pure, no DOM). Wave 192: one entry for the page and one for
// every view open inside it; `depthNow` says how many of them lie at or below the current one, so "a step back" is a depth
// below the number of entries, and a fragment navigation inside the page (or one of our own steps) is not.
import { describe, expect, it } from 'vitest';
import {
  ENTRY,
  depthNow,
  depthOf,
  indexNow,
  keyBelow,
  stateAt,
  stepsAfter,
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

/** The history k0 to k5, standing at `idx`. */
const nav = (idx: number): NavigationLike => ({
  currentEntry: { key: `k${idx}`, index: idx },
  entries: () => [0, 1, 2, 3, 4, 5].map((i) => ({ key: `k${i}`, index: i })),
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

describe('stepsAfter, keyBelow, indexNow', () => {
  it('says how far the current entry lies after the one with the key', () => {
    expect(stepsAfter(nav(3), 'k1')).toBe(2);
    expect(stepsAfter(nav(1), 'k1')).toBe(0);
    expect(stepsAfter(nav(0), 'k1')).toBe(-1);
  });
  it('reads the key of the current entry and of those below it, and its place', () => {
    expect(keyBelow(nav(2))).toBe('k2');
    expect(keyBelow(nav(2), 2)).toBe('k0');
    expect(keyBelow(nav(2), 3)).toBeUndefined();
    expect(indexNow(nav(2))).toBe(2);
  });
  it('is undefined without the API, without a key or when the entry is gone', () => {
    expect(stepsAfter(undefined, 'k1')).toBeUndefined();
    expect(stepsAfter(nav(1), undefined)).toBeUndefined();
    expect(stepsAfter(nav(1), 'gone')).toBeUndefined();
    expect(keyBelow(undefined)).toBeUndefined();
    expect(indexNow(undefined)).toBeUndefined();
    expect(indexNow({ currentEntry: null, entries: () => [] })).toBeUndefined();
  });
  it('is undefined when reading the API throws', () => {
    const throwing = {
      get currentEntry(): never {
        throw new Error('not fully active');
      },
      entries: () => [],
    };
    const throwingEntries = {
      currentEntry: { key: 'k1', index: 1 },
      entries: (): never => {
        throw new Error('not fully active');
      },
    };
    expect(stepsAfter(throwing, 'k1')).toBeUndefined();
    expect(stepsAfter(throwingEntries, 'k1')).toBeUndefined();
    expect(keyBelow(throwingEntries)).toBeUndefined();
    expect(indexNow(throwing)).toBeUndefined();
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
  it('a level that is no number above 0 counts as the page', () => {
    for (const level of [0, -1, NaN, '2', null])
      expect(depthOf({ radNavi: 'page', level })).toBe(1);
  });
});
