import { describe, expect, it, vi } from 'vitest';
import { cleanBadge, clipBadge } from '../../src/logic/badge.ts';
import { expectNoHang } from './timing.ts';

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
  '\u{A0}',
  'é',
  '中',
  '\u{301}',
  '\u{316}',
  '\u{200B}',
  '\u{200C}',
  '\u{200D}',
  '\u{2060}',
  '\u{FEFF}',
  '\u{FE0F}',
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
  '\u{FFFE}',
  '\u{FFFF}',
  '\u{10FFFF}',
  '\u{378}',
  '\u{E000}',
  '\u{F0000}',
  '\uD800',
  '\uDC00',
  '\u{2800}',
  '\u{3164}',
  '\u{115F}',
  '\u{1160}',
  '\u{FFA0}',
  '\u{34F}',
  '\u{AD}',
  '\u{180E}',
  '\u{202E}',
  '\u{200E}',
  '\u{61C}',
  '\u{2066}',
  '\u{FFF9}',
  '\u{600}',
  '\u{6DD}',
  '\u{8E2}',
  '١',
  '\u{E33}',
  'ก',
  '\u{1100}',
  '\u{1161}',
  '\u{11A8}',
  '가',
  'क',
  '\u{94D}',
  'ष',
];

/**
 * The pool entries that draw by themselves and are never cut away by a neighbour (a character of the
 * text of its own, or the base of a cluster): a text with one of them must give a badge.
 */
const VISIBLE = new Set([
  'a',
  '7',
  'é',
  '中',
  '\u{1F44B}',
  '\u{1F468}',
  '\u{1F469}',
  '❤',
  '\u{1F1E6}',
  '\u{1F1F9}',
  '١',
  'ก',
  '가',
  'क',
  'ष',
]);

function sample(rand: () => number): string {
  const long = rand() < 0.03;
  const length = Math.floor(rand() * (long ? 150 : 20));
  let text = '';
  for (let i = 0; i < length; i++) text += POOL[Math.floor(rand() * POOL.length)];
  return text;
}

const NOT_DRAWN =
  /^[\s\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cn}\p{Co}\p{Cs}\p{M}\u{2800}\u{FFF9}-\u{FFFB}]$/u;
const NEVER = /[\p{Cc}\p{Cn}\p{Co}\p{Cs}]/u;

/** The invariants every result of the badge pipeline keeps, for one text: the broken one, or `undefined`. */
function check(
  api: { cleanBadge: typeof cleanBadge; clipBadge: typeof clipBadge },
  text: string,
): string | undefined {
  const cleaned = api.cleanBadge(text);
  const clipped = api.clipBadge(text);
  if (cleaned === undefined) {
    if (clipped !== '') return 'clipBadge of nothing';
    // a text with a character that draws must not come out as "no badge"
    if (Array.from(text).some((c) => VISIBLE.has(c))) return 'visible character lost';
    return undefined;
  }
  const points = Array.from(cleaned);
  if (points.length > 64) return 'more than 64 code points';
  // never only something invisible, no control/unassigned/private-use/surrogate code point
  if (!points.some((c) => !NOT_DRAWN.test(c))) return 'only invisible';
  if (NEVER.test(cleaned)) return 'control, unassigned, private use or surrogate left';
  if (/^\s|\s$|\u200D$|\u200C$/.test(cleaned)) return 'space or joiner at an end';
  // cleaning again changes nothing (true for these texts, not for every text: see `badge.test.ts`), and the pill
  // does not change when it is fed the cleaned text
  if (api.cleanBadge(cleaned) !== cleaned) return 'cleanBadge changes its own result';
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
  it('keeps its invariants on 20000 random texts from every critical class (no hang)', () => {
    expectNoHang(() => {
      expect(run({ cleanBadge, clipBadge }, 41, 20000)).toEqual([]);
    }, 'fuzz');
  });

  it('knows its visible characters and notices a pipeline that drops everything', () => {
    for (const c of VISIBLE) expect(POOL, JSON.stringify(c)).toContain(c);
    expect(check({ cleanBadge, clipBadge }, 'a')).toBeUndefined();
    const dropsAll = { cleanBadge: () => undefined, clipBadge: () => '' };
    expect(check(dropsAll, '\u200B7')).toBe('visible character lost');
    expect(run(dropsAll, 41, 20000)).not.toEqual([]);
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
