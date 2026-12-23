import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Source guards for the `touch-action` claims. In a full Chromium a rightward touch drag on an open
// page is the browser's history swipe unless the page claims the horizontal pan, and the claim has to
// sit on the swipe area AND on both scrollers inside it (the page scroller, the placeholder): the
// e2e swipe tests catch each one only in a full Chromium (see CLAUDE.md), this guard catches them on
// every machine. Replacing any of the values below with `auto` makes a test here fail.

const src = (f: string) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');
const CLAIM = /touchAction:\s*'pan-y pinch-zoom'/;

/** The text from the first `start` to the next `end` after it (both must exist). */
function between(text: string, start: string, end: string): string {
  const from = text.indexOf(start);
  expect(from, `missing: ${start}`).toBeGreaterThanOrEqual(0);
  const to = text.indexOf(end, from + start.length);
  expect(to, `missing: ${end}`).toBeGreaterThan(from);
  return text.slice(from, to);
}

describe('source guard: touch-action: the page claims the horizontal pan (pan-y, pinch zoom stays)', () => {
  const nav = src('ui/WheelNav.tsx');

  it('the swipe area has it', () => {
    const area = between(nav, 'function SwipeArea(', 'function ownGesture(');
    expect(area).toMatch(CLAIM);
    // on the outer element, before the handlers
    expect(area.search(CLAIM)).toBeLessThan(area.indexOf('onTouchStart'));
  });

  it('the page scroller has it', () => {
    const scroller = between(nav, 'data-page-scroll=""', 'data-sheet="light"');
    expect(scroller).toMatch(CLAIM);
    expect(scroller).toMatch(/overflowY:/);
  });

  it('the placeholder has it', () => {
    const frame = src('ui/Frame.tsx');
    const placeholder = frame.slice(frame.indexOf('export function Placeholder('));
    expect(placeholder).toContain('data-placeholder=""');
    expect(placeholder).toMatch(CLAIM);
  });

  it('no other element of the open page view claims it, and nothing says pan-x or auto', () => {
    expect(nav.match(/touchAction:\s*'pan-y pinch-zoom'/g)).toHaveLength(2); // swipe area, scroller
    expect(src('ui/Frame.tsx').match(/touchAction:/g)).toHaveLength(1);
    expect(nav + src('ui/Frame.tsx')).not.toMatch(/touchAction:\s*'(auto|manipulation|pan-x)/);
  });

  it('the wheel view stays at none (turning with a finger), intentionally', () => {
    const svg = between(nav, 'className="rn-wheel"', 'userSelect');
    expect(svg).toMatch(/touchAction:\s*'none'/);
  });
});
