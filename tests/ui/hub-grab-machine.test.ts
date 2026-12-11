// The hub grab state machine with fake events (no DOM): cancel only for the grabbing pointer, lost
// capture, stale holds, double firing.
import { describe, expect, it } from 'vitest';
import { createHubGrab, type GripEvent } from '../../src/ui/hubGrabMachine.ts';
import type { Hub } from '../../src/logic/zones.ts';

const ev = (
  pointerId: number,
  x = 10,
  y = 10,
  timeStamp = 0,
  pointerType = 'touch',
): GripEvent => ({
  pointerId,
  pointerType,
  timeStamp,
  x,
  y,
});

function setup(options: { captured?: Set<number>; locked?: boolean } = {}) {
  const log: string[] = [];
  const captured = options.captured ?? new Set<number>();
  const m = createHubGrab({
    zoneOf: (x) => (x < 100 ? { zone: 'hub', hub: 'bottom' as Hub } : { zone: 'none' }),
    locked: () => options.locked ?? false,
    onTap: (h) => log.push(`tap ${h}`),
    onDrop: (h) => log.push(`drop ${h}`),
    setDrag: (d) => log.push(d ? 'drag' : 'nodrag'),
    hasCapture: (id) => captured.has(id),
    capture: (id) => void captured.add(id),
  });
  return { m, log, captured };
}

describe('hub grab machine', () => {
  it('a short touch is a tap, once', () => {
    const { m, log } = setup();
    expect(m.down(ev(1))).toBe(true);
    expect(m.up(ev(1, 10, 10, 100))).toBe(true);
    expect(m.up(ev(1, 10, 10, 100))).toBe(false);
    expect(log.filter((l) => l === 'tap bottom')).toHaveLength(1);
  });

  it('a late release is no tap', () => {
    const { m, log } = setup();
    m.down(ev(1));
    m.up(ev(1, 10, 10, 900));
    expect(log).not.toContain('tap bottom');
  });

  it('a move of 3 px (within the tap slop) is still a tap: no drag, no drop', () => {
    const { m, log } = setup();
    m.down(ev(1, 10, 10, 0));
    m.move(ev(1, 13, 10, 20));
    m.up(ev(1, 13, 10, 50));
    expect(log).toEqual(['nodrag', 'tap bottom']); // 'nodrag' is the clean-up at the end, never a 'drag'
  });

  it('a move of more than 8 px grabs: drag and drop, no tap', () => {
    const { m, log } = setup();
    m.down(ev(1, 10, 10, 0));
    m.move(ev(1, 19, 10, 20));
    m.up(ev(1, 19, 10, 50));
    expect(log).toEqual(['drag', 'nodrag', 'drop bottom']);
  });

  it('a drag drops once', () => {
    const { m, log } = setup();
    m.down(ev(1));
    m.move(ev(1, 60, 10));
    m.up(ev(1, 60, 10, 50));
    m.up(ev(1, 60, 10, 50));
    expect(log.filter((l) => l.startsWith('drop'))).toHaveLength(1);
    expect(log).not.toContain('tap bottom');
  });

  it("another finger's cancel is swallowed and does not end the grab", () => {
    const { m } = setup();
    m.down(ev(1));
    expect(m.cancel({ pointerId: 2 })).toBe(true);
    expect(m.held()).toBe(true);
  });

  it("the grabbing pointer's cancel ends the grab", () => {
    const { m, log } = setup();
    m.down(ev(1));
    expect(m.cancel({ pointerId: 1 })).toBe(true);
    expect(m.held()).toBe(false);
    expect(log).toContain('nodrag');
    expect(m.cancel({ pointerId: 1 })).toBe(false);
  });

  it('a lost capture of the grabbing pointer ends the grab without tap or drop', () => {
    const { m, log } = setup();
    m.down(ev(1));
    m.move(ev(1, 60, 10));
    m.lostCapture({ pointerId: 1 });
    expect(m.held()).toBe(false);
    expect(log.some((l) => l.startsWith('drop') || l.startsWith('tap'))).toBe(false);
  });

  it("another pointer's lost capture changes nothing", () => {
    const { m } = setup();
    m.down(ev(1));
    m.lostCapture({ pointerId: 2 });
    expect(m.held()).toBe(true);
  });

  it('blur ends the grab', () => {
    const { m } = setup();
    m.down(ev(1));
    m.blur();
    expect(m.held()).toBe(false);
  });

  it('a second finger is swallowed while the first still holds the capture', () => {
    const { m } = setup();
    m.down(ev(1));
    expect(m.down(ev(2))).toBe(true);
    expect(m.held()).toBe(true);
    expect(m.up(ev(2))).toBe(true);
    expect(m.held()).toBe(true);
  });

  it('a stale hold (capture gone) is dropped at the next pointer-down', () => {
    const { m, captured } = setup();
    m.down(ev(1));
    captured.delete(1);
    expect(m.down(ev(2, 500))).toBe(false);
    expect(m.held()).toBe(false);
  });

  it('a throwing capture still starts the hold', () => {
    const m = createHubGrab({
      zoneOf: () => ({ zone: 'hub', hub: 'top' }),
      locked: () => false,
      onTap: () => {},
      onDrop: () => {},
      setDrag: () => {},
      hasCapture: () => false,
      capture: () => {
        throw new Error('gone');
      },
    });
    expect(m.down(ev(1))).toBe(true);
    expect(m.held()).toBe(true);
  });

  it('a locked wheel takes no hub grab', () => {
    const { m } = setup({ locked: true });
    expect(m.down(ev(1))).toBe(false);
  });
});
