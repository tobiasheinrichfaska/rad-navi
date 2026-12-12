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

function setup() {
  const position = {
    t: 0,
    now: { current: 3 },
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
  const event = (pointerId: number, x = 100, y = 40, timeStamp = 0) =>
    ({
      pointerId,
      pointerType: 'touch',
      button: 0,
      clientX: x,
      clientY: y,
      timeStamp,
      currentTarget: {
        getBoundingClientRect: () => ({ left: 0, top: 0 }),
        setPointerCapture: () => undefined,
      },
    }) as never;
  return { grip: render(), position, idle, event };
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
  it('losing the window drops the hold, settles the wheel and tells the app', () => {
    const t = setup();
    t.grip.onPointerDown(t.event(1));
    expect(t.grip.busy()).toBe(true);
    fakeWindow.dispatchEvent(new Event('blur'));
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
});
