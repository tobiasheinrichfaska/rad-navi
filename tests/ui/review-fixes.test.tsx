import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { FOCUS_CSS, surfaces } from '../../src/ui/colors.ts';
import { Ring, type RingPiece } from '../../src/ui/Ring.tsx';
import { createHubGrab, type GripEvent } from '../../src/ui/hubGrabMachine.ts';
import { TAP_MS, type Hub } from '../../src/logic/zones.ts';

const src = (f: string) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');

const grab = (pointerType: string, button: number, timeStamp = 0): GripEvent => ({
  pointerId: 1,
  pointerType,
  button,
  timeStamp,
  x: 10,
  y: 10,
});

function machine() {
  const log: string[] = [];
  const m = createHubGrab({
    zoneOf: () => ({ zone: 'hub', hub: 'bottom' as Hub }),
    locked: () => false,
    onTap: () => log.push('tap'),
    onDrop: () => log.push('drop'),
    setDrag: () => undefined,
    hasCapture: () => true,
    capture: () => undefined,
  });
  return { m, log };
}

describe('non-primary mouse buttons', () => {
  it('a secondary mouse button does not grab a hub', () => {
    const { m } = machine();
    expect(m.down(grab('mouse', 2))).toBe(false);
    expect(m.held()).toBe(false);
  });
  it('primary mouse button, touch and pen still grab', () => {
    for (const [type, button] of [
      ['mouse', 0],
      ['touch', 0],
      ['pen', 2],
      ['touch', -1],
    ] as const) {
      const { m } = machine();
      expect(m.down(grab(type, button))).toBe(true);
    }
  });
  it('the wheel grip ignores a secondary mouse press', () => {
    expect(src('ui/position.ts')).toMatch(/locked \|\| !isPrimaryPress\(e\)/);
  });
});

describe('tap threshold', () => {
  it('is one constant of 500 ms used by hub and wheel taps', () => {
    expect(TAP_MS).toBe(500);
    expect(src('ui/position.ts')).not.toMatch(/< 500/);
    expect(src('ui/hubGrabMachine.ts')).not.toMatch(/< 500/);
    for (const [dt, taps] of [
      [499, 1],
      [500, 0],
    ] as const) {
      const { m, log } = machine();
      m.down(grab('touch', 0, 0));
      m.up(grab('touch', 0, dt));
      expect(log.filter((l) => l === 'tap').length).toBe(taps);
    }
  });
});

describe('focus css scope', () => {
  it('every selector starts with .rn-wheel', () => {
    const selectors = [...FOCUS_CSS.matchAll(/([^{}]+)\{[^}]*\}/g)].map((m) => m[1]!.trim());
    expect(selectors.length).toBeGreaterThan(3);
    for (const s of selectors) expect(s.startsWith('.rn-wheel ')).toBe(true);
  });
  it('the wheel svg carries the scope class', () => {
    expect(src('ui/WheelNav.tsx')).toContain('className="rn-wheel"');
  });
});

describe('focus contour of a ring piece', () => {
  const piece = (id: string, a: number): RingPiece => ({
    id,
    node: { id, name: id },
    wedge: { middle: a, width: 0.5 },
    color: '#123456',
    choose: () => undefined,
  });
  const html = (focus?: string) =>
    renderToString(
      createElement(
        'svg',
        null,
        createElement(Ring, {
          pieces: [piece('a', 0), piece('b', 1), piece('c', 2)],
          cx: 0,
          cy: 0,
          inner: 50,
          outer: 100,
          baseFont: 12,
          surfaces: surfaces(false),
          ...(focus ? { initialFocusedId: focus } : {}),
        }),
      ),
    );
  it('draws no contour without focus', () => {
    expect(html()).not.toContain('rn-focus');
  });
  it('draws the contour of the focused piece after the last filled wedge', () => {
    const out = html('a');
    expect(out).toContain('rn-focus-on');
    const lastFill = out.lastIndexOf('fill="#123456"');
    expect(out.indexOf('rn-focus')).toBeGreaterThan(lastFill);
    expect(out.match(/rn-focus-out/g)?.length).toBe(1);
  });
});

describe('jump target interval (audit round 3)', () => {
  it('the minute interval reads the current jumpTarget through a ref, not the first-render closure', () => {
    const nav = src('ui/WheelNav.tsx');
    expect(nav).toContain('jumpTargetRef.current = jumpTarget');
    expect(nav).toMatch(/setInterval\(\(\) => setTarget\(jumpTargetRef\.current\?\.\(\)\)/);
    expect(nav).not.toMatch(/setInterval\(\(\) => setTarget\(jumpTarget\?\.\(\)\)/);
  });
});
