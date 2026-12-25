// useGrip: the hold of a wheel (second finger, safety nets) with React's hooks replaced by a tiny
// runner and a fake window; the browser behaviour is in e2e/ (turn-swipe) and the manual tests.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = {
  refs: [] as Ref[],
  ri: 0,
  ei: 0,
  mounted: [] as boolean[],
  cleanups: [] as Array<() => void>,
};

vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  },
  // the effects here have no dependencies that change: run each once, keep the cleanup
  useEffect: (fn: () => void | (() => void)) => {
    const i = runner.ei++;
    if (runner.mounted[i]) return;
    runner.mounted[i] = true;
    const cleanup = fn();
    if (cleanup) runner.cleanups.push(cleanup);
  },
}));

import { useGrip, type GripWheel } from '../../src/ui/position.ts';
import { layoutOf, TOP } from '../../src/logic/ring.ts';
import { smallTree } from '../logic/fixtures.ts';

const fakeWindow = new EventTarget();

function setup(now = 3) {
  const position = {
    t: 0,
    now: { current: now },
    setT: vi.fn(),
    stop: vi.fn(),
    glide: vi.fn(),
    coast: vi.fn(),
  };
  const wheel: GripWheel = {
    cx: 100,
    cy: 100,
    placement: TOP,
    zone: 'piece',
    snap: (t) => Math.round(t),
    tap: vi.fn(),
  };
  const idle = vi.fn();
  const layout = layoutOf(smallTree());
  const render = () => {
    runner.ri = 0;
    runner.ei = 0;
    return useGrip(layout, position as never, () => wheel, false, idle);
  };
  const captured: number[] = [];
  const event = (
    pointerId: number,
    x = 100,
    y = 40,
    timeStamp = 0,
    /** Where the svg sits in the window (the client coordinates are relative to it). */
    at: { left: number; top: number } = { left: 0, top: 0 },
  ) =>
    ({
      pointerId,
      pointerType: 'touch',
      button: 0,
      clientX: x,
      clientY: y,
      timeStamp,
      currentTarget: {
        getBoundingClientRect: () => at,
        setPointerCapture: (id: number) => void captured.push(id),
      },
    }) as never;
  return { grip: render(), position, idle, event, wheel, captured };
}

afterEach(() => {
  // the effect cleanups still need the fake `window`, so they run before it goes
  runner.cleanups.splice(0).forEach((c) => c());
  vi.unstubAllGlobals(); // and it must not leak into other tests of this worker
});

beforeEach(() => {
  runner.refs = [];
  runner.mounted = [];
  runner.cleanups.splice(0).forEach((c) => c());
  vi.stubGlobal('window', fakeWindow);
});

describe('useGrip: one hold at a time', () => {
  it("a second press takes the hold over; the first finger's up is ignored, the second one's ends it", () => {
    const t = setup();
    t.grip.onPointerDown(t.event(1));
    expect(t.grip.busy()).toBe(true);
    t.grip.onPointerDown(t.event(2, 120, 40));
    expect(t.grip.busy()).toBe(true);
    t.grip.onPointerUp(t.event(1));
    expect(t.grip.busy()).toBe(true); // not the holder: nothing happens
    t.grip.onPointerMove(t.event(1, 150, 60)); // nor does its move turn anything
    expect(t.position.setT).not.toHaveBeenCalled();
    t.grip.onPointerUp(t.event(2, 120, 40, 50));
    expect(t.grip.busy()).toBe(false);
  });
});

describe('useGrip: safety nets', () => {
  // Wave 186: `pagehide` as well (a document kept for Back is shown again as it was left, with the hold)
  it.each([
    ['losing the window', 'blur'],
    ['leaving the document', 'pagehide'],
  ])('%s drops the hold, settles the wheel and tells the app', (_, type) => {
    const t = setup();
    t.grip.onPointerDown(t.event(1));
    expect(t.grip.busy()).toBe(true);
    fakeWindow.dispatchEvent(new Event(type));
    expect(t.grip.busy()).toBe(false);
    expect(t.position.glide).toHaveBeenCalledWith(3, 160);
    expect(t.idle).toHaveBeenCalledTimes(1);
  });

  it("a pointer cancel of the window drops the holding pointer's hold only", () => {
    const t = setup();
    t.grip.onPointerDown(t.event(1));
    fakeWindow.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 2 }));
    expect(t.grip.busy()).toBe(true); // another finger's cancel
    fakeWindow.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 1 }));
    expect(t.grip.busy()).toBe(false);
    expect(t.idle).toHaveBeenCalledTimes(1);
  });

  // Audit wave 91 (A-B3): `latest.current = { position, onIdle }` left out survived. `usePosition(reducedMotion)`
  // builds a new `glide` when the setting changes (reduced motion snaps at once), so the end of a hold by
  // the window must use the position and `onIdle` of the latest render, not those of the first one.
  it.each(['blur', 'pointercancel'])(
    'the end of a hold by the window (%s) uses the position and onIdle of the latest render',
    (type) => {
      const t = setup();
      t.grip.onPointerDown(t.event(1));
      // a later render: another position object (its glide is the one that knows the new setting) and
      // another onIdle
      const later = { ...t.position, glide: vi.fn() };
      const laterIdle = vi.fn();
      runner.ri = 0;
      runner.ei = 0;
      useGrip(layoutOf(smallTree()), later as never, () => t.wheel, false, laterIdle);
      fakeWindow.dispatchEvent(Object.assign(new Event(type), { pointerId: 1 }));
      expect(later.glide).toHaveBeenCalledWith(3, 160);
      expect(t.position.glide).not.toHaveBeenCalled();
      expect(laterIdle).toHaveBeenCalledTimes(1);
      expect(t.idle).not.toHaveBeenCalled();
    },
  );

  it('nothing held: blur does nothing and tells nobody', () => {
    const t = setup();
    fakeWindow.dispatchEvent(new Event('blur'));
    expect(t.position.glide).not.toHaveBeenCalled();
    expect(t.idle).not.toHaveBeenCalled();
  });

  it('the listeners are removed again on unmount', () => {
    const t = setup();
    runner.cleanups.splice(0).forEach((c) => c());
    t.grip.onPointerDown(t.event(1));
    fakeWindow.dispatchEvent(new Event('blur'));
    expect(t.grip.busy()).toBe(true); // no listener left to end it
  });

  // Wave 60: the mutant that left out `removeEventListener('pointercancel', ...)` survived.
  it('the pointercancel listener is removed on unmount too, and all are removed as added', () => {
    const adds: Array<[string, unknown]> = [];
    const removes: Array<[string, unknown]> = [];
    const add = fakeWindow.addEventListener.bind(fakeWindow);
    const remove = fakeWindow.removeEventListener.bind(fakeWindow);
    vi.spyOn(fakeWindow, 'addEventListener').mockImplementation((type, fn, o) => {
      adds.push([type, fn]);
      add(type, fn, o);
    });
    vi.spyOn(fakeWindow, 'removeEventListener').mockImplementation((type, fn, o) => {
      removes.push([type, fn]);
      remove(type, fn, o);
    });
    try {
      const t = setup();
      runner.cleanups.splice(0).forEach((c) => c());
      t.grip.onPointerDown(t.event(1));
      expect(adds.map(([type]) => type).sort()).toEqual(['blur', 'pagehide', 'pointercancel']);
      expect(removes).toEqual(expect.arrayContaining(adds));
      expect(removes).toHaveLength(adds.length);
      fakeWindow.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 1 }));
      expect(t.grip.busy()).toBe(true); // no listener left to end it
      expect(t.idle).not.toHaveBeenCalled();
    } finally {
      vi.restoreAllMocks();
    }
  });
});

// Wave 60: mutants of the pointer capture, of the position inside the svg and of the two handlers that
// end a hold (`onPointerCancel`, `onLostPointerCapture`).
describe('useGrip: capture, position and the end of a hold', () => {
  it('captures the pointer of the press', () => {
    const t = setup();
    t.grip.onPointerDown(t.event(7));
    expect(t.captured).toEqual([7]);
  });

  it('a press that cannot be captured (the pointer is gone) still holds', () => {
    const t = setup();
    const e = t.event(1) as unknown as { currentTarget: { setPointerCapture: () => void } };
    e.currentTarget.setPointerCapture = () => {
      throw new Error('InvalidPointerId');
    };
    t.grip.onPointerDown(e as never);
    expect(t.grip.busy()).toBe(true);
  });

  it('measures the point from the svg, not from the window: a tap reports the angle and distance around the centre', () => {
    const t = setup();
    // the svg sits at (30, 20) in the window; the press is at (100, 40) inside it: straight above the
    // centre (100, 100), 60 away
    const at = { left: 30, top: 20 };
    t.grip.onPointerDown(t.event(1, 130, 60, 0, at));
    t.grip.onPointerUp(t.event(1, 130, 60, 50, at));
    expect(t.wheel.tap).toHaveBeenCalledTimes(1);
    const [angle, distance] = vi.mocked(t.wheel.tap).mock.calls[0]!;
    expect(distance).toBeCloseTo(60, 8);
    // the same press without an offset gives the same angle
    const u = setup();
    u.grip.onPointerDown(u.event(1, 100, 40, 0));
    u.grip.onPointerUp(u.event(1, 100, 40, 50));
    expect(angle).toBeCloseTo(vi.mocked(u.wheel.tap).mock.calls[0]![0], 8);
  });

  it('the cancel of the holding pointer settles the wheel and ends the hold; another finger changes nothing', () => {
    const t = setup();
    t.grip.onPointerDown(t.event(1));
    t.grip.onPointerCancel(t.event(2));
    expect(t.grip.busy()).toBe(true);
    expect(t.position.glide).not.toHaveBeenCalled();
    t.grip.onPointerCancel(t.event(1));
    expect(t.grip.busy()).toBe(false);
    expect(t.position.glide).toHaveBeenCalledWith(3, 160);
    t.grip.onPointerCancel(t.event(1)); // nothing held any more: nothing happens
    expect(t.position.glide).toHaveBeenCalledTimes(1);
  });

  it('a lost pointer capture of the holding pointer settles the wheel and ends the hold; another finger changes nothing', () => {
    const t = setup();
    t.grip.onPointerDown(t.event(1));
    t.grip.onLostPointerCapture(t.event(2));
    expect(t.grip.busy()).toBe(true);
    t.grip.onLostPointerCapture(t.event(1));
    expect(t.grip.busy()).toBe(false);
    expect(t.position.glide).toHaveBeenCalledWith(3, 160);
    t.grip.onLostPointerCapture(t.event(1));
    expect(t.position.glide).toHaveBeenCalledTimes(1);
  });
});

// Wave 180: `g.wheel.snap(...)` left out where the window (blur, pointercancel), the svg's cancel or a lost capture
// ends a hold: the wheels of these tests stood on a page already (3), so nothing was red and the wheel would have
// stayed between two pages. The two ends of an ordinary lift are held by other tests too.
describe('useGrip: a hold that ends between two pages settles on the nearest page', () => {
  type Held = ReturnType<typeof setup>;
  const ends: Array<[string, (t: Held) => void]> = [
    ['the window losing the focus', () => void fakeWindow.dispatchEvent(new Event('blur'))],
    [
      'a pointer cancel of the window',
      () =>
        void fakeWindow.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 1 })),
    ],
    ['a pointer cancel of the svg', (t) => t.grip.onPointerCancel(t.event(1))],
    ['a lost pointer capture', (t) => t.grip.onLostPointerCapture(t.event(1))],
    ['a lift after a long rest', (t) => t.grip.onPointerUp(t.event(1, 100, 40, 2000))],
  ];
  it.each(ends)('%s', (_, end) => {
    const t = setup(3.4);
    t.grip.onPointerDown(t.event(1));
    end(t);
    expect(t.grip.busy()).toBe(false);
    expect(t.position.glide.mock.calls).toEqual([[3, 160]]); // 3, not 3.4
  });
});
