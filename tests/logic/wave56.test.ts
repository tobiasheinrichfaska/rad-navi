import { describe, expect, it } from 'vitest';
import { fitBadge } from '../../src/logic/badge.ts';
import { loadLastNode, type NodeStorage } from '../../src/logic/lastNode.ts';
import { fontSizeForRay } from '../../src/logic/ring.ts';

// Audit wave 56: smaller fixes in the pure logic.

describe('fitBadge: the pill is as wide for a decomposed Hangul text as for a composed one', () => {
  it('"한국" in NFD (conjoining jamo U+1100 to U+11FF) and NFC give the same width', () => {
    const nfc = '한국';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    const wedge = { middle: 0, width: 1 };
    const a = fitBadge(nfc, wedge, 60, 200);
    const b = fitBadge(nfd, wedge, 60, 200);
    expect(a).toBeDefined();
    expect(b?.width).toBe(a?.width);
    // two wide characters: 2 * 1.15 * font + 10, not the 2 * 0.62 * font of Latin letters
    expect(b!.width).toBeGreaterThan(fitBadge('ab', wedge, 60, 200)!.width);
  });

  it('a CJK character beyond the basic plane (U+20000) is as wide as a basic one', () => {
    const wedge = { middle: 0, width: 1 };
    expect(fitBadge('\u{20000}\u{20001}', wedge, 60, 200)?.width).toBe(
      fitBadge('日本', wedge, 60, 200)?.width,
    );
  });
});

describe('fontSizeForRay: never negative', () => {
  it('a ray shorter than the 12 px margin gives size 0, not a negative size', () => {
    for (const length of [-50, 0, 5, 11.9]) {
      expect(fontSizeForRay('Apple', length), `${length}`).toBe(0);
    }
    expect(fontSizeForRay('Apple', 12)).toBe(0);
    expect(fontSizeForRay('Apple', 100)).toBeGreaterThan(0);
  });
});

describe('loadLastNode: only a string is an id', () => {
  const storageOf = (value: unknown): NodeStorage => ({
    getItem: () => value as string | null,
    setItem: () => undefined,
  });
  const valid = () => true;

  it('an object, a number or an array from a faulty storage is not returned as an id', () => {
    for (const odd of [{ length: 3 }, 42, ['a'], true, { length: 1, toString: () => 'x' }]) {
      expect(loadLastNode(storageOf(odd), 'k', valid), JSON.stringify(odd)).toBeUndefined();
    }
  });

  it('a string still works, null and empty give none', () => {
    expect(loadLastNode(storageOf('page-1'), 'k', valid)).toBe('page-1');
    expect(loadLastNode(storageOf(null), 'k', valid)).toBeUndefined();
    expect(loadLastNode(storageOf(''), 'k', valid)).toBeUndefined();
  });
});
