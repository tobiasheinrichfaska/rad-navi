import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  DEAD_ZONE,
  NO_NOTCH_YET,
  followsQuickly,
  turnAngle,
  wheelIsSideways,
  wheelIsTaken,
  wheelIsZoom,
  wheelSteps,
} from '../../src/logic/scroll.ts';

describe('wheelSteps', () => {
  it('turns one page per mouse notch, either way', () => {
    expect(wheelSteps(0, 100, 0)).toEqual({ steps: 1, rest: 0 });
    expect(wheelSteps(0, -100, 0)).toEqual({ steps: -1, rest: 0 });
  });
  it('turns at most one page per event in page mode (deltaMode 2), whatever the delta', () => {
    expect(wheelSteps(0, 1, 2)).toEqual({ steps: 1, rest: 0 }); // one screen: one page, not 8
    expect(wheelSteps(0, -1, 2)).toEqual({ steps: -1, rest: 0 });
    expect(wheelSteps(0, 5, 2)).toEqual({ steps: 1, rest: 0 });
    expect(wheelSteps(0, -50, 2)).toEqual({ steps: -1, rest: 0 });
    expect(wheelSteps(40, 3, 2)).toEqual({ steps: 1, rest: 0 }); // a notch drops the leftover
    // a fraction of a screen is clamped too, a tiny one adds up like a touchpad delta
    expect(wheelSteps(0, 0.5, 2)).toEqual({ steps: 1, rest: 0 });
    expect(wheelSteps(0, 0.05, 2)).toEqual({ steps: 0, rest: 40 });
    // not a number or not finite: nothing turns, the rest stays
    expect(wheelSteps(30, Infinity, 2)).toEqual({ steps: 0, rest: 30 });
    expect(wheelSteps(30, NaN, 2)).toEqual({ steps: 0, rest: 30 });
  });
  it('the other modes are unchanged: pixels (0) and lines (1) are not clamped to a page', () => {
    expect(wheelSteps(0, 300, 0)).toEqual({ steps: 3, rest: 0 });
    expect(wheelSteps(0, 10, 1).steps).toBe(3); // 340 px
    expect(wheelSteps(0, 1, 0)).toEqual({ steps: 0, rest: 1 });
  });
  it('counts a Firefox notch (3 lines) as one page', () => {
    expect(wheelSteps(0, 3, 1).steps).toBe(1);
  });
  it('adds up fine touchpad deltas', () => {
    let rest = 0;
    let total = 0;
    for (let i = 0; i < 10; i++) {
      const r = wheelSteps(rest, 25, 0);
      rest = r.rest;
      total += r.steps;
    }
    expect(total).toBe(2);
    expect(rest).toBe(50);
  });
  it('drops the leftover when the direction changes', () => {
    expect(wheelSteps(80, -30, 0)).toEqual({ steps: 0, rest: -30 });
  });
  it('counts every 120 px notch as exactly one page (no drift)', () => {
    let rest = 0;
    const steps: number[] = [];
    for (let i = 0; i < 5; i++) {
      const r = wheelSteps(rest, 120, 0);
      rest = r.rest;
      steps.push(r.steps);
    }
    expect(steps).toEqual([1, 1, 1, 1, 1]);
    expect(rest).toBe(0);
  });
  it('counts every 100 or 120 px notch as exactly one page, backwards too', () => {
    expect(wheelSteps(0, -100, 0)).toEqual({ steps: -1, rest: 0 });
    expect(wheelSteps(0, -120, 0)).toEqual({ steps: -1, rest: 0 });
    expect(wheelSteps(60, 100, 0)).toEqual({ steps: 1, rest: 0 });
  });
  it('keeps adding up touchpad deltas below a notch', () => {
    let rest = 0;
    let total = 0;
    for (const d of [40, 40, 40, 40, 40]) {
      const r = wheelSteps(rest, d, 0);
      rest = r.rest;
      total += r.steps;
    }
    expect(total).toBe(2);
    expect(rest).toBe(0);
  });
  it('turns several pages for a big jump', () => {
    expect(wheelSteps(0, 250, 0).steps).toBe(2);
  });
});

describe('turnAngle', () => {
  it('scrolling down turns the right half anticlockwise, the left half clockwise', () => {
    expect(turnAngle(1, 50, 0.5)).toBe(-0.5);
    expect(turnAngle(1, -50, 0.5)).toBe(0.5);
  });
  it('scrolling up reverses it', () => {
    expect(turnAngle(-2, 50, 0.5)).toBe(1);
  });
  it('turns nothing on the middle line', () => {
    expect(turnAngle(1, 0, 0.5)).toBe(0);
    expect(turnAngle(1, DEAD_ZONE - 1, 0.5)).toBe(0);
    expect(turnAngle(1, -(DEAD_ZONE - 1), 0.5)).toBe(0);
  });
  it('turns nothing just inside the dead zone', () => {
    expect(turnAngle(1, DEAD_ZONE - 0.01, 0.5)).toBe(0);
    expect(turnAngle(1, -(DEAD_ZONE - 0.01), 0.5)).toBe(0);
  });
  it('turns at exactly the dead zone edge', () => {
    expect(turnAngle(1, DEAD_ZONE, 0.5)).toBe(-0.5);
    expect(turnAngle(1, -DEAD_ZONE, 0.5)).toBe(0.5);
  });
  it('turns nothing for zero steps', () => {
    expect(turnAngle(0, 50, 0.5)).toBe(0);
  });
});

describe('wheelIsTaken', () => {
  it('takes a vertical event off the middle line even when it turns nothing yet (touchpad deltas)', () => {
    expect(wheelIsTaken(30, 50)).toBe(true);
    expect(wheelIsTaken(-5, -50)).toBe(true);
    expect(wheelIsTaken(100, DEAD_ZONE)).toBe(true);
    expect(wheelIsTaken(100, -DEAD_ZONE)).toBe(true);
  });
  it('leaves deltaY 0 and a non-finite delta to the page', () => {
    expect(wheelIsTaken(0, 50)).toBe(false);
    expect(wheelIsTaken(NaN, 50)).toBe(false);
    expect(wheelIsTaken(Infinity, 50)).toBe(false);
  });
  it('leaves the dead zone around the middle line to the page', () => {
    expect(wheelIsTaken(100, 0)).toBe(false);
    expect(wheelIsTaken(100, DEAD_ZONE - 0.01)).toBe(false);
    expect(wheelIsTaken(100, -(DEAD_ZONE - 0.01))).toBe(false);
  });
});

describe('wheelSteps non-finite input', () => {
  it('ignores a non-finite delta and keeps a finite rest', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(wheelSteps(30, bad, 0)).toEqual({ steps: 0, rest: 30 });
    }
  });
  it('resets a non-finite rest', () => {
    expect(wheelSteps(NaN, NaN, 0)).toEqual({ steps: 0, rest: 0 });
    expect(wheelSteps(Infinity, 10, 0)).toEqual({ steps: 0, rest: 10 });
  });
});

describe('wheelIsZoom', () => {
  it('is true with Ctrl or Meta (browser zoom, touchpad pinch), false otherwise', () => {
    expect(wheelIsZoom({ ctrlKey: true, metaKey: false })).toBe(true);
    expect(wheelIsZoom({ ctrlKey: false, metaKey: true })).toBe(true);
    expect(wheelIsZoom({ ctrlKey: false, metaKey: false })).toBe(false);
  });
});

describe('followsQuickly (first notch after the page load)', () => {
  it('a notch 100 ms after the load is not a follow-up of an earlier one', () => {
    expect(followsQuickly(NO_NOTCH_YET, 100)).toBe(false);
    expect(followsQuickly(NO_NOTCH_YET, 0)).toBe(false);
  });
  it('notches within 250 ms of each other are, later ones are not', () => {
    expect(followsQuickly(1000, 1100)).toBe(true);
    expect(followsQuickly(1000, 1249)).toBe(true);
    expect(followsQuickly(1000, 1250)).toBe(false);
  });
  it('WheelNav starts without a place on its way: the first notch counts from the page shown (source guard)', () => {
    const src = readFileSync(
      fileURLToPath(new URL('../../src/ui/WheelNav.tsx', import.meta.url)),
      'utf8',
    );
    // wave 184: one memory for notches and arrow keys without a time; a number here would be a target nobody set
    expect(src).toMatch(/const heading = useRef<number \| undefined>\(undefined\);/);
    expect(src).not.toMatch(/followsQuickly|NO_NOTCH_YET/);
  });
});

describe('wheelIsSideways', () => {
  it('is true only when the sideways travel is the larger one', () => {
    expect(wheelIsSideways({ deltaX: 60, deltaY: 8 })).toBe(true);
    expect(wheelIsSideways({ deltaX: -30, deltaY: 0 })).toBe(true); // Shift+wheel
    expect(wheelIsSideways({ deltaX: 0, deltaY: 100 })).toBe(false);
    expect(wheelIsSideways({ deltaX: 40, deltaY: 40 })).toBe(false); // diagonal: vertical
    expect(wheelIsSideways({ deltaX: 3, deltaY: -9 })).toBe(false);
  });

  it('is true with Shift held, whatever the deltas (Chromium on Linux: deltaX 0, deltaY 120)', () => {
    expect(wheelIsSideways({ deltaX: 0, deltaY: 120, shiftKey: true })).toBe(true);
    expect(wheelIsSideways({ deltaX: 0, deltaY: -100, shiftKey: true })).toBe(true);
    expect(wheelIsSideways({ deltaX: 5, deltaY: 100, shiftKey: true })).toBe(true);
    expect(wheelIsSideways({ deltaX: 0, deltaY: 120, shiftKey: false })).toBe(false);
    expect(wheelIsSideways({ deltaX: 0, deltaY: 120 })).toBe(false); // old callers: unchanged
  });
});

describe('wheelSteps: absurd deltas', () => {
  it('clamps the pages per event and ignores non-finite deltas', () => {
    for (const mode of [0, 1]) {
      expect(wheelSteps(0, 1e300, mode)).toEqual({ steps: 100, rest: 0 });
      expect(wheelSteps(0, -1e300, mode)).toEqual({ steps: -100, rest: 0 });
    }
    expect(wheelSteps(0, Infinity, 0).steps).toBe(0);
    expect(wheelSteps(0, -Infinity, 1).steps).toBe(0);
    expect(wheelSteps(0, NaN, 0).steps).toBe(0);
    expect(wheelSteps(30, 1e300, 0).rest).toBe(0);
  });
});
