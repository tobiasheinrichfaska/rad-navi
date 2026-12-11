import { describe, expect, it, vi } from 'vitest';
import { cleanBadge, clipBadge } from '../../src/logic/badge.ts';

/** Deterministic generator (mulberry32), so a failure can be reproduced. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every critical class: visible, marks, joiners, fillers, controls, unassigned, private use, surrogates, Prepend, jamo. */
const POOL = [
  'a',
  '7',
  ' ',
  '\n',
  ' ',
  'é',
  '中',
  '́',
  '̖',
  '​',
  '‌',
  '‍',
  '⁠',
  '﻿',
  '️',
  '\u{E0100}',
  '\u{1F44B}',
  '\u{1F3FD}',
  '\u{1F468}',
  '\u{1F469}',
  '❤',
  '\u{1F1E6}',
  '\u{1F1F9}',
  '\u{E0067}',
  '\u{E007F}',
  '\u{E0001}',
  '\u0000',
  '\u0007',
  '\u007F',
  '\u0085',
  '\u009F',
  '￾',
  '￿',
  '\u{10FFFF}',
  '͸',
  '',
  '\u{F0000}',
  '\uD800',
  '\uDC00',
  '⠀',
  'ㅤ',
  'ᅟ',
  'ᅠ',
  'ﾠ',
  '͏',
  '­',
  '᠎',
  '‮',
  '‎',
  '؜',
  '⁦',
  '￹',
  '؀',
  '۝',
  '࣢',
  '١',
  'ำ',
  'ก',
  'ᄀ',
  'ᅡ',
  'ᆨ',
  '가',
  'क',
  '्',
  'ष',
];

function sample(rand: () => number): string {
  const long = rand() < 0.03;
  const length = Math.floor(rand() * (long ? 150 : 20));
  let text = '';
  for (let i = 0; i < length; i++) text += POOL[Math.floor(rand() * POOL.length)];
  return text;
}

const NOT_DRAWN = /^[\s\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cn}\p{Co}\p{Cs}\p{M}⠀￹-￻]$/u;
const NEVER = /[\p{Cc}\p{Cn}\p{Co}\p{Cs}]/u;

/** The invariants every result of the badge pipeline keeps, for one text: the broken one, or `undefined`. */
function check(
  api: { cleanBadge: typeof cleanBadge; clipBadge: typeof clipBadge },
  text: string,
): string | undefined {
  const cleaned = api.cleanBadge(text);
  const clipped = api.clipBadge(text);
  if (cleaned === undefined) return clipped === '' ? undefined : 'clipBadge of nothing';
  const points = Array.from(cleaned);
  if (points.length > 64) return 'more than 64 code points';
  // never only something invisible, no control/unassigned/private-use/surrogate code point
  if (!points.some((c) => !NOT_DRAWN.test(c))) return 'only invisible';
  if (NEVER.test(cleaned)) return 'control, unassigned, private use or surrogate left';
  if (/^\s|\s$|\u200D$|\u200C$/.test(cleaned)) return 'space or joiner at an end';
  // idempotent, and the pill does not change when it is fed the cleaned text
  if (api.cleanBadge(cleaned) !== cleaned) return 'cleanBadge is not idempotent';
  if (api.clipBadge(cleaned) !== clipped) return 'clipBadge of the cleaned text differs';
  return undefined;
}

/** Runs `check` over `count` random texts; the first failures with their text. */
function run(api: Parameters<typeof check>[0], seed: number, count: number): string[] {
  const rand = random(seed);
  const failures: string[] = [];
  for (let i = 0; i < count; i++) {
    const text = sample(rand);
    const broken = check(api, text);
    if (broken !== undefined && failures.length < 5)
      failures.push(`${broken}: ${JSON.stringify(text)}`);
  }
  return failures;
}

describe('badge pipeline (fuzz, fixed seed)', () => {
  it('keeps its invariants on 20000 random texts from every critical class, fast', () => {
    const t = performance.now();
    expect(run({ cleanBadge, clipBadge }, 41, 20000)).toEqual([]);
    expect(performance.now() - t).toBeLessThan(2000);
  });

  it('keeps them without Intl.Segmenter too', async () => {
    vi.resetModules();
    vi.stubGlobal('Intl', {});
    try {
      const fallback = await import('../../src/logic/badge.ts');
      expect(run(fallback, 4141, 5000)).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      vi.resetModules();
    }
  });
});
