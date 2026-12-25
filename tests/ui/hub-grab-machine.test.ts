// The hub grab state machine with fake events (no DOM): cancel only for the grabbing pointer, lost
// capture, stale holds, double firing.
import { describe, expect, it } from 'vitest';
import { createHubGrab, type GripEvent } from '../../src/ui/hubGrabMachine.ts';
import { TAP_MS, TOUCH_LIFT, type Hub } from '../../src/logic/zones.ts';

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

  // Wave 190: only which hub was dropped was asked, so the finger's own place at the lift survived every test. The copy
  // is drawn 56 px above a finger, and what lies under the copy is what the user aims at.
  it.each([
    ['touch', 100 - TOUCH_LIFT],
    ['mouse', 100],
  ])('a drop counts where the copy was drawn, not where the %s is', (pointerType, y) => {
    const places: Array<[string, number, number]> = [];
    const m = createHubGrab({
      zoneOf: () => ({ zone: 'hub', hub: 'bottom' as Hub }),
      locked: () => false,
      onTap: () => {},
      onDrop: (_, atX, atY) => places.push(['drop', atX, atY]),
      setDrag: (d) => d && places.push(['copy', d.x, d.y]),
      hasCapture: () => true,
      capture: () => {},
    });
    m.down(ev(1, 10, 10, 0, pointerType));
    m.move(ev(1, 60, 100, 20, pointerType));
    m.up(ev(1, 60, 100, 40, pointerType));
    expect(places).toEqual([
      ['copy', 60, y],
      ['drop', 60, y],
    ]);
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

  it('a blur without a hold tells nobody (wave 112: no setDrag(null) for nothing)', () => {
    const { m, log } = setup();
    m.blur();
    expect(log).toEqual([]);
    m.down(ev(1));
    m.up(ev(1, 10, 10, 900)); // a late release: a hold that ended
    log.length = 0;
    m.blur();
    expect(log).toEqual([]);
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

  // Wave 144 (audit A of wave 143): `hold.id !== e.pointerId && deps.hasCapture(hold.id)` as `deps.hasCapture(hold.id)`
  // survived the whole suite: only another pointer id was tested. A new pointer-down with the id of the old hold
  // is a new press (the old one lost its up without us hearing of it), whatever the capture says. Whether a
  // browser can reach this state (the same id twice with the capture kept) does not matter here: the machine's
  // rule is "a second finger" means another id.
  it('a pointer-down with the same id as the hold is not a second finger: the old hold ends, and a press outside every hub starts no new one', () => {
    const { m, log, captured } = setup();
    m.down(ev(1, 10, 10, 0));
    expect(captured.has(1)).toBe(true); // the capture of the old hold is still there
    expect(m.down(ev(1, 500, 10, 100))).toBe(false); // outside every hub: the old hold went, no new one
    expect(m.held()).toBe(false);
    expect(log).toEqual(['nodrag']);
  });

  it('a pointer-down with the same id on a hub restarts the hold: its press time counts', () => {
    const { m, log } = setup();
    m.down(ev(1, 10, 10, 0));
    expect(m.down(ev(1, 20, 20, 1000))).toBe(true);
    expect(m.held()).toBe(true);
    m.up(ev(1, 20, 20, 1100)); // 100 ms after the new press (1100 after the old one: no tap then)
    expect(log).toEqual(['nodrag', 'nodrag', 'tap bottom']);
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

describe('hub grab machine: return values, tap window, lost capture (audit wave 52)', () => {
  it('a move or release without a hold is not taken', () => {
    const { m, log } = setup();
    expect(m.move(ev(1, 60, 10))).toBe(false);
    expect(m.up(ev(1))).toBe(false);
    expect(log).toEqual([]);
  });

  it('a move of the grabbing pointer is taken, before and after the grab', () => {
    const { m } = setup();
    m.down(ev(1));
    expect(m.move(ev(1, 12, 10))).toBe(true); // within the tap slop
    expect(m.move(ev(1, 60, 10))).toBe(true); // grabbed
    expect(m.move(ev(1, 61, 10))).toBe(true);
  });

  it("another finger's move is swallowed: it neither grabs nor moves the copy", () => {
    const drags: unknown[] = [];
    const m = createHubGrab({
      zoneOf: () => ({ zone: 'hub', hub: 'bottom' }),
      locked: () => false,
      onTap: () => {},
      onDrop: () => {},
      setDrag: (d) => drags.push(d),
      hasCapture: () => true,
      capture: () => {},
    });
    m.down(ev(1));
    expect(m.move(ev(2, 200, 10))).toBe(true);
    expect(drags).toEqual([]); // not grabbed by the other finger's far move
    m.move(ev(1, 60, 10)); // grabbed by its own
    expect(drags).toHaveLength(1);
    m.move(ev(2, 300, 10));
    expect(drags).toHaveLength(1); // the copy did not follow the other finger
  });

  it("another finger's far move does not turn the tap of the first one into a drop", () => {
    // wave 180: the check of the pointer id behind the line that sets `grabbed` (instead of before it) calls no
    // `setDrag` for the other finger, so the test above stays green, but the first finger's up drops the gear
    const { m, log } = setup();
    m.down(ev(1, 10, 10, 0));
    expect(m.move(ev(2, 200, 200, 20))).toBe(true);
    m.up(ev(1, 10, 10, 50));
    expect(log).toEqual(['nodrag', 'tap bottom']);
  });

  it('the carried copy follows the grabbing pointer: touch lifted, mouse not', () => {
    const drags: Array<{ hub: Hub; x: number; y: number } | null> = [];
    const mk = () =>
      createHubGrab({
        zoneOf: () => ({ zone: 'hub', hub: 'top' }),
        locked: () => false,
        onTap: () => {},
        onDrop: () => {},
        setDrag: (d) => drags.push(d),
        hasCapture: () => true,
        capture: () => {},
      });
    const touch = mk();
    touch.down(ev(1, 10, 100));
    touch.move(ev(1, 60, 100, 5, 'touch'));
    const mouse = mk();
    mouse.down(ev(1, 10, 100, 0, 'mouse'));
    mouse.move(ev(1, 60, 100, 5, 'mouse'));
    expect(drags[0]).toMatchObject({ hub: 'top', x: 60 });
    expect(drags[0]!.y).toBeLessThan(100);
    expect(drags[1]).toEqual({ hub: 'top', x: 60, y: 100 });
  });

  it('a tap is a release less than TAP_MS after the press, counted from the press time', () => {
    for (const [since, up, tap] of [
      [1000, 1000 + TAP_MS - 1, true],
      [1000, 1000 + TAP_MS, false],
      [1000, 1000 + TAP_MS + 1, false],
      [1000, 1000, true],
      [250, 250 + TAP_MS - 1, true],
    ] as const) {
      const { m, log } = setup();
      m.down(ev(1, 10, 10, since));
      m.up(ev(1, 10, 10, up));
      expect(log.includes('tap bottom'), `press ${since}, release ${up}`).toBe(tap);
    }
  });

  it('a lost capture without any hold changes nothing and does not throw', () => {
    const { m, log } = setup();
    expect(() => m.lostCapture({ pointerId: 1 })).not.toThrow();
    expect(m.held()).toBe(false);
    expect(log).toEqual([]);
  });
});
