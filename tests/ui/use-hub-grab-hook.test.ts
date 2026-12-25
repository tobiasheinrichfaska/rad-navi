// useHubGrab: the glue between React's pointer events and the state machine (position relative to the
// svg, pointer capture of the event's own target, the window safety nets) with React's hooks replaced
// by a tiny runner and a fake window. The machine itself is in hub-grab-machine.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const runner = {
  refs: [] as Array<{ current: unknown }>,
  states: [] as unknown[],
  memos: [] as unknown[],
  ri: 0,
  si: 0,
  mi: 0,
  ei: 0,
  mounted: [] as boolean[],
  cleanups: [] as Array<() => void>,
};

vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  },
  useState: (initial: unknown) => {
    const i = runner.si++;
    if (!(i in runner.states)) runner.states[i] = initial;
    return [
      runner.states[i],
      (v: unknown) => {
        runner.states[i] = v;
      },
    ];
  },
  useMemo: (fn: () => unknown) => {
    const i = runner.mi++;
    if (!(i in runner.memos)) runner.memos[i] = fn();
    return runner.memos[i];
  },
  useEffect: (fn: () => void | (() => void)) => {
    const i = runner.ei++;
    if (runner.mounted[i]) return;
    runner.mounted[i] = true;
    const cleanup = fn();
    if (cleanup) runner.cleanups.push(cleanup);
  },
}));

import { useHubGrab } from '../../src/ui/useHubGrab.ts';
import { TAP_MS } from '../../src/logic/zones.ts';

const fakeWindow = new EventTarget();

interface Target {
  rect: { left: number; top: number };
  captured: Set<number>;
  withHas: boolean;
}

function setup(opts: { withHas?: boolean; rect?: { left: number; top: number } } = {}) {
  const target: Target = {
    rect: opts.rect ?? { left: 30, top: 20 },
    captured: new Set(),
    withHas: opts.withHas ?? true,
  };
  const svg = {
    getBoundingClientRect: () => target.rect,
    setPointerCapture: (id: number) => target.captured.add(id),
    ...(target.withHas ? { hasPointerCapture: (id: number) => target.captured.has(id) } : {}),
  };
  const seen: Array<[number, number]> = [];
  const taps: string[] = [];
  const drops: Array<[string, number, number]> = [];
  const onIdle = vi.fn();
  const options = {
    zoneOf: (x: number, y: number) => {
      seen.push([x, y]);
      return { zone: 'hub' as const, hub: 'bottom' as const };
    },
    locked: () => false,
    onTap: (h: string) => taps.push(h),
    onDrop: (h: string, x: number, y: number) => drops.push([h, x, y]),
    onIdle,
  };
  const render = () => {
    runner.ri = runner.si = runner.mi = runner.ei = 0;
    return useHubGrab(options as never);
  };
  const event = (pointerId: number, clientX: number, clientY: number, timeStamp = 0) =>
    ({
      pointerId,
      pointerType: 'mouse',
      button: 0,
      ctrlKey: false,
      clientX,
      clientY,
      timeStamp,
      currentTarget: svg,
    }) as never;
  return { hub: render(), render, target, seen, taps, drops, onIdle, event };
}

afterEach(() => {
  // the effect cleanups still need the fake `window`, so they run before it goes
  runner.cleanups.splice(0).forEach((c) => c());
  vi.unstubAllGlobals(); // and it must not leak into other tests of this worker
});

beforeEach(() => {
  runner.refs = [];
  runner.states = [];
  runner.memos = [];
  runner.mounted = [];
  runner.cleanups.splice(0).forEach((c) => c());
  vi.stubGlobal('window', fakeWindow);
});

describe('useHubGrab', () => {
  it('hands the machine the pointer position relative to the svg', () => {
    const { hub, seen, event } = setup({ rect: { left: 30, top: 20 } });
    hub.onPointerDown(event(1, 130, 70));
    expect(seen).toEqual([[100, 50]]);
  });

  it('a tap (down and quick up) reports the hub; a drag drops at the relative point', () => {
    const { hub, taps, drops, event } = setup({ rect: { left: 10, top: 5 } });
    hub.onPointerDown(event(1, 110, 105, 1000));
    hub.onPointerUp(event(1, 110, 105, 1000 + TAP_MS - 1));
    expect(taps).toEqual(['bottom']);
    hub.onPointerDown(event(2, 110, 105, 0));
    hub.onPointerMove(event(2, 210, 105, 10));
    hub.onPointerUp(event(2, 210, 105, 20));
    expect(drops).toEqual([['bottom', 200, 100]]); // a mouse: the copy is not lifted
  });

  // Wave 95, mutant (`useHubGrab.ts`, `grip()`): `button: e.button` as `button: 0`. The machine only sees
  // what `grip()` hands it, so a right click (mouse button 2, the barrel button of a pen is 2 as well, the
  // eraser 5) was a primary press for it: a hub tap or grab that the context menu then interrupts.
  it('passes the button on: a right click or a middle click does not take the hub', () => {
    const { hub, taps, event } = setup();
    for (const button of [1, 2, 3, 4]) {
      const press = Object.assign(event(10 + button, 40, 30, 0), { button });
      expect(hub.onPointerDown(press), `button ${button}`).toBe(false);
      expect(hub.held()).toBe(false);
    }
    const pen = Object.assign(event(20, 40, 30, 0), { pointerType: 'pen', button: 5 });
    expect(hub.onPointerDown(pen)).toBe(false);
    expect(hub.held()).toBe(false);
    expect(taps).toEqual([]);
    // the primary button still takes it
    expect(hub.onPointerDown(event(30, 40, 30, 0))).toBe(true);
    expect(hub.held()).toBe(true);
  });

  // Wave 95, mutant: the `onDrop` of the machine as `options.onDrop(...)` (the options of the first render,
  // captured once by `useMemo(…, [])`) instead of `opts.current.onDrop(...)`. The app's drop handler is a new
  // function every render (it closes over the shortcuts), so a drop must reach the newest one.
  it('a drop goes to the onDrop of the latest render, not to the one of the first', () => {
    const { drops, event } = setup();
    const later: Array<[string, number, number]> = [];
    // a second render with new options (new functions, as an app's render makes them)
    const options = {
      zoneOf: () => ({ zone: 'hub' as const, hub: 'bottom' as const }),
      locked: () => false,
      onTap: () => undefined,
      onDrop: (h: string, x: number, y: number) => later.push([h, x, y]),
    };
    runner.ri = runner.si = runner.mi = runner.ei = 0;
    const second = useHubGrab(options as never);
    second.onPointerDown(event(1, 40, 30, 0));
    second.onPointerMove(event(1, 140, 30, 10));
    second.onPointerUp(event(1, 140, 30, 20));
    expect(later).toEqual([['bottom', 110, 10]]);
    expect(drops).toEqual([]);
    expect(second.held()).toBe(false);
  });

  it('takes the capture of the event target, so its own capture is the proof of a live hold', () => {
    const { hub, target, event } = setup();
    expect(hub.onPointerDown(event(1, 40, 30))).toBe(true);
    expect(target.captured.has(1)).toBe(true);
    // a second finger while the first is captured: swallowed, the hold stays
    expect(hub.onPointerDown(event(2, 40, 30))).toBe(true);
    expect(hub.held()).toBe(true);
  });

  it('a target without hasPointerCapture counts as no capture: the stale hold is dropped', () => {
    const { hub, event } = setup({ withHas: false });
    expect(hub.onPointerDown(event(1, 40, 30))).toBe(true);
    // the next press finds no capture of the old pointer: the hold is dropped and replaced
    expect(hub.onPointerDown(event(2, 40, 30))).toBe(true);
    expect(hub.held()).toBe(true);
    hub.onPointerUp(event(1, 40, 30, 10)); // the old pointer's up is another finger's: swallowed
    expect(hub.held()).toBe(true);
    hub.onPointerUp(event(2, 40, 30, 10));
    expect(hub.held()).toBe(false);
  });

  it('a lost pointer capture ends the grab', () => {
    const { hub, event } = setup();
    hub.onPointerDown(event(1, 40, 30));
    hub.onLostPointerCapture({ pointerId: 1 } as never);
    expect(hub.held()).toBe(false);
  });

  // Wave 186: `pagehide` as well (a document kept for Back is shown again as it was left, with the hold)
  it.each(['blur', 'pagehide'])(
    'window %s ends the grab and tells the app once; no hold, no message',
    (type) => {
      const { hub, onIdle, event } = setup();
      fakeWindow.dispatchEvent(new Event(type));
      expect(onIdle).not.toHaveBeenCalled();
      hub.onPointerDown(event(1, 40, 30));
      fakeWindow.dispatchEvent(new Event(type));
      expect(hub.held()).toBe(false);
      expect(onIdle).toHaveBeenCalledTimes(1);
    },
  );

  it("the grabbing pointer's window cancel ends the grab and tells the app; another finger's does not", () => {
    const { hub, onIdle, event } = setup();
    hub.onPointerDown(event(1, 40, 30));
    const cancel = (id: number) => Object.assign(new Event('pointercancel'), { pointerId: id });
    fakeWindow.dispatchEvent(cancel(2));
    expect(hub.held()).toBe(true);
    expect(onIdle).not.toHaveBeenCalled();
    fakeWindow.dispatchEvent(cancel(1));
    expect(hub.held()).toBe(false);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('release drops a hold and says whether there was one', () => {
    const { hub, event } = setup();
    expect(hub.release()).toBe(false);
    hub.onPointerDown(event(1, 40, 30));
    expect(hub.release()).toBe(true);
    expect(hub.held()).toBe(false);
  });

  it('the listeners are removed on unmount', () => {
    const { hub, onIdle, event } = setup();
    hub.onPointerDown(event(1, 40, 30));
    runner.cleanups.splice(0).forEach((c) => c());
    fakeWindow.dispatchEvent(new Event('blur'));
    expect(onIdle).not.toHaveBeenCalled();
    expect(hub.held()).toBe(true);
  });

  // Wave 60: the mutant that left out `removeEventListener('pointercancel', ...)` survived (the test
  // above only fires blur). All window listeners must be added and removed with the same function.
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
      const { hub, onIdle, event } = setup();
      hub.onPointerDown(event(1, 40, 30));
      runner.cleanups.splice(0).forEach((c) => c());
      expect(adds.map(([t]) => t).sort()).toEqual(['blur', 'pagehide', 'pointercancel']);
      expect(removes).toEqual(expect.arrayContaining(adds));
      expect(removes).toHaveLength(adds.length);
      fakeWindow.dispatchEvent(Object.assign(new Event('pointercancel'), { pointerId: 1 }));
      expect(onIdle).not.toHaveBeenCalled();
      expect(hub.held()).toBe(true);
    } finally {
      vi.restoreAllMocks();
    }
  });
});
