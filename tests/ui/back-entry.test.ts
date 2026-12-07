// Back gesture: which popstate leaves the page (pure, no DOM) plus a source guard on the hook.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENTRY, isEntryState, isFragmentStep } from '../../src/ui/backEntry.ts';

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
    expect(src).toMatch(/isFragmentStep\(entryHref\.current, location\.href, history\.state\)/);
    expect(src.indexOf('isFragmentStep(')).toBeLessThan(src.indexOf('closeInnerLevel()'));
  });
  it('reuses an entry that survived a reload instead of pushing a second one', () => {
    expect(src).toMatch(/if \(!isEntryState\(history\.state\)\) history\.pushState\(ENTRY/);
  });
});
