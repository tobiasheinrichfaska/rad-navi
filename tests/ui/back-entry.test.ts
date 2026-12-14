// Back gesture: which popstate leaves the page (pure, no DOM) plus a source guard on the hook.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  ENTRY,
  currentEntryKey,
  isEntryState,
  isFragmentStep,
  locateEntry,
} from '../../src/ui/backEntry.ts';

const BASE = 'https://app.example/x/index.html?a=1';

describe('isFragmentStep', () => {
  it('a hash link inside the open page is not a back gesture', () => {
    expect(isFragmentStep(BASE, `${BASE}#x`, null)).toBe(true);
  });
  it('a hash change on an entry that already had a hash counts too', () => {
    expect(isFragmentStep(`${BASE}#a`, `${BASE}#b`, null)).toBe(true);
    expect(isFragmentStep(`${BASE}#a`, BASE, null)).toBe(true);
  });
  it('landing on the page entry itself (back from a hash entry) stays in the page', () => {
    expect(isFragmentStep(BASE, BASE, { ...ENTRY })).toBe(true);
  });
  it('a real back lands on the entry before: same url without the entry state', () => {
    expect(isFragmentStep(BASE, BASE, null)).toBe(false);
    expect(isFragmentStep(`${BASE}#a`, `${BASE}#a`, { other: 1 })).toBe(false);
  });
  it('a real back to another document or query is a back gesture', () => {
    expect(isFragmentStep(BASE, 'https://app.example/x/other.html', null)).toBe(false);
    expect(isFragmentStep(BASE, 'https://app.example/x/index.html?a=2', null)).toBe(false);
  });
});

describe('isFragmentStep with the position in the history (Navigation API)', () => {
  it('before the page entry is always a real back, even onto a same-document hash entry', () => {
    expect(isFragmentStep(`${BASE}#b`, `${BASE}#a`, null, -2)).toBe(false);
    expect(isFragmentStep(`${BASE}#b`, BASE, null, -1)).toBe(false);
  });
  it('on the page entry is inside the page, whatever the state and url say', () => {
    expect(isFragmentStep(BASE, BASE, null, 0)).toBe(true);
  });
  it('after the page entry the url still decides (hash step vs other document)', () => {
    expect(isFragmentStep(BASE, `${BASE}#x`, null, 1)).toBe(true);
    expect(isFragmentStep(BASE, 'https://app.example/x/other.html', null, 1)).toBe(false);
  });
});

describe('locateEntry', () => {
  const nav = (idx: number) => ({
    currentEntry: { key: `k${idx}`, index: idx },
    entries: () => [0, 1, 2, 3].map((i) => ({ key: `k${i}`, index: i, url: `u${i}` })),
  });
  it('returns the entry url and how far the current entry lies after it', () => {
    expect(locateEntry(nav(3), 'k1')).toEqual({ url: 'u1', steps: 2 });
    expect(locateEntry(nav(0), 'k1')).toEqual({ url: 'u1', steps: -1 });
  });
  it('is undefined without the API, without a key or when the entry is gone', () => {
    expect(locateEntry(undefined, 'k1')).toBeUndefined();
    expect(locateEntry(nav(1), undefined)).toBeUndefined();
    expect(locateEntry(nav(1), 'gone')).toBeUndefined();
    expect(currentEntryKey(undefined)).toBeUndefined();
    expect(currentEntryKey(nav(2))).toBe('k2');
  });
  it('is undefined when the entry has no url (the browser may report null for it)', () => {
    // wave 86: `entry.url === null` removed gave `{ url: null, steps: 0 }`
    const nullUrl = {
      currentEntry: { key: 'k1', index: 1 },
      entries: () => [
        { key: 'k0', index: 0, url: 'u0' },
        { key: 'k1', index: 1, url: null },
      ],
    };
    expect(locateEntry(nullUrl, 'k1')).toBeUndefined();
    expect(locateEntry(nullUrl, 'k0')).toEqual({ url: 'u0', steps: 1 }); // control: an entry with a url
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
    expect(locateEntry(throwing, 'k1')).toBeUndefined();
    expect(locateEntry(throwingEntries, 'k1')).toBeUndefined();
  });
});

describe('isEntryState', () => {
  it('recognises only the wheel entry state', () => {
    expect(isEntryState({ radNavi: 'page' })).toBe(true);
    expect(isEntryState(null)).toBe(false);
    expect(isEntryState(undefined)).toBe(false);
    expect(isEntryState('page')).toBe(false);
    expect(isEntryState({ radNavi: 'other' })).toBe(false);
  });
});

describe('useBackGesture source guard', () => {
  const src = readFileSync(new URL('../../src/ui/useBackGesture.ts', import.meta.url), 'utf8');
  it('remembers the entry url and ignores fragment steps before closing', () => {
    expect(src).toContain('entryHref.current = location.href');
    expect(src).toMatch(
      /isFragmentStep\(at\?\.url \?\? entryHref\.current, location\.href, history\.state, at\?\.steps\)/,
    );
    expect(src.indexOf('isFragmentStep(')).toBeLessThan(src.indexOf('closeInnerLevel()'));
  });
  it('reuses an entry that survived a reload instead of pushing a second one', () => {
    expect(src).toMatch(/if \(!isEntryState\(history\.state\)\) history\.pushState\(ENTRY/);
  });
});
