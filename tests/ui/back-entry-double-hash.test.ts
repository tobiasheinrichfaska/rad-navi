// Wave 120 (finding of the wave 119 audit): `withoutHash` (backEntry.ts) cuts at the FIRST `#`. A hash that
// itself holds a `#` (hash routers: `#/a#b`) is still one fragment of the same document. The mutant
// `lastIndexOf('#')` survived `npm test` and the whole e2e suite: Chromium has the Navigation API, so the
// e2e tests never reach the url-only branch. Without the Navigation API (`stepsFromEntry` undefined) the url
// alone decides, so a fragment step between such urls must not count as the back gesture.
import { describe, expect, it } from 'vitest';
import { isFragmentStep } from '../../src/ui/backEntry.ts';

const BASE = 'https://app.example/x/index.html?a=1';

describe('isFragmentStep: a hash that contains a second #', () => {
  it('entry url with a double hash, link to another fragment: still inside the page', () => {
    expect(isFragmentStep(`${BASE}#/a#b`, `${BASE}#c`, null)).toBe(true);
  });
  it('and the other way round (double hash target)', () => {
    expect(isFragmentStep(`${BASE}#c`, `${BASE}#/a#b`, null)).toBe(true);
  });
  it('two different double-hash fragments of the same document', () => {
    expect(isFragmentStep(`${BASE}#/a#b`, `${BASE}#/a#c`, null)).toBe(true);
  });
  it('a double hash on another document is still a real back', () => {
    expect(isFragmentStep(`${BASE}#/a#b`, 'https://app.example/x/other.html#c', null)).toBe(false);
  });
});
