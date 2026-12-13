// usePosition / useProgress under React 19.2 `<Activity mode="hidden">`: every effect is cleaned up
// on hide and set up again on show, the state and refs stay. A loop whose frame the cleanup cancelled
// must go on after the show, else a transition never ends and the navigation stays locked. React's
// hooks are replaced by a tiny runner, `requestAnimationFrame` by a fake clock.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = {
  refs: [] as Ref[],
  states: [] as unknown[],
  effects: [] as Array<{ fn: () => void | (() => void); cleanup?: (() => void) | void }>,
  ri: 0,
  si: 0,
  ei: 0,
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
  useCallback: (fn: unknown) => fn,
  // the effects have no dependencies that change: set up once, the test hides and shows by hand
  useEffect: (fn: () => void | (() => void)) => {
    const i = runner.ei++;
    if (runner.effects[i]) return;
    runner.effects[i] = { fn };
    runner.effects[i]!.cleanup = fn();
  },
  useMemo: (fn: () => unknown) => fn(),
}));

import { usePosition, useProgress } from '../../src/ui/position.ts';

let frames: Map<number, (time: number) => void>;
let nextId: number;
let clock: number;
beforeEach(() => {
  runner.refs = [];
  runner.states = [];
  runner.effects = [];
  frames = new Map();
  nextId = 1;
  clock = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: (time: number) => void) => {
    frames.set(nextId, cb);
    return nextId++;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });
});
afterEach(() => vi.unstubAllGlobals());

/** Runs the pending frames `n` times, `ms` apart. */
function tick(n: number, ms = 16) {
  for (let i = 0; i < n; i++) {
    clock += ms;
    const due = [...frames.entries()];
    frames.clear();
    for (const [, cb] of due) cb(clock);
  }
}
const hide = () => {
  for (const e of runner.effects) if (typeof e.cleanup === 'function') e.cleanup();
};
const show = () => {
  for (const e of runner.effects) e.cleanup = e.fn();
};
function render<T>(hook: () => T): T {
  runner.ri = 0;
  runner.si = 0;
  runner.ei = 0;
  return hook();
}

describe('useProgress hidden and shown again', () => {
  it('a transition cut off by the hide ends after the show: state null, `after` once', () => {
    const after = vi.fn();
    let h = render(() => useProgress<string>(false));
    h.start('open', 300, after);
    tick(2);
    h = render(() => useProgress<string>(false));
    expect(h.state).not.toBeNull();
    hide();
    expect(frames.size).toBe(0); // the cleanup took the pending frame
    clock += 5000; // the page stays hidden for a while
    show();
    expect(frames.size).toBe(1);
    tick(1);
    h = render(() => useProgress<string>(false));
    expect(h.state).toBeNull();
    expect(after).toHaveBeenCalledTimes(1);
    tick(5);
    expect(after).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
  });

  it('StrictMode (cleanup, then setup at once) does not end the transition early nor twice', () => {
    const after = vi.fn();
    const h = render(() => useProgress<string>(false));
    h.start('open', 160, after);
    hide();
    show();
    expect(after).not.toHaveBeenCalled();
    tick(1);
    expect(after).not.toHaveBeenCalled();
    tick(12);
    expect(after).toHaveBeenCalledTimes(1);
    expect(render(() => useProgress<string>(false)).state).toBeNull();
  });

  it('an unmount (cleanup, no setup) runs nothing on afterwards', () => {
    const after = vi.fn();
    const h = render(() => useProgress<string>(false));
    h.start('open', 160, after);
    hide();
    tick(20);
    expect(after).not.toHaveBeenCalled();
    expect(frames.size).toBe(0);
  });

  it('hidden and shown with nothing running starts no frame', () => {
    render(() => useProgress<string>(false));
    hide();
    show();
    expect(frames.size).toBe(0);
  });

  // wave 77: `setState({ move, p: 0 })` as `p: 1` (the transition would begin at its end)
  it('the first state after `start` is the move at p = 0, then it grows to 1 and ends', () => {
    let h = render(() => useProgress<string>(false));
    h.start('open', 160);
    h = render(() => useProgress<string>(false));
    expect(h.state).toEqual({ move: 'open', p: 0 });
    tick(1); // the first frame is the beginning: p 0 again
    h = render(() => useProgress<string>(false));
    expect(h.state).toEqual({ move: 'open', p: 0 });
    tick(4); // 64 ms of 160
    h = render(() => useProgress<string>(false));
    expect(h.state?.p).toBeCloseTo(64 / 160, 9);
  });

  it('a new start after the show replaces the resumed loop (no second `after` of the old one)', () => {
    const first = vi.fn();
    const second = vi.fn();
    const h = render(() => useProgress<string>(false));
    h.start('open', 300, first);
    hide();
    show();
    h.start('close', 100, second);
    tick(10);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });
});

describe('usePosition hidden and shown again', () => {
  it('a glide cut off by the hide reaches its target after the show', () => {
    let p = render(() => usePosition(false));
    p.glide(3, 200);
    tick(3);
    hide();
    expect(frames.size).toBe(0);
    expect(p.now.current).toBeGreaterThan(0);
    expect(p.now.current).toBeLessThan(3);
    clock += 5000;
    show();
    tick(2);
    p = render(() => usePosition(false));
    expect(p.now.current).toBe(3);
    expect(p.t).toBe(3);
    expect(frames.size).toBe(0);
  });

  it('a flick running on settles on a whole page after the show', () => {
    let p = render(() => usePosition(false));
    p.coast(0.01, 0.015, Math.round);
    tick(4);
    hide();
    show();
    tick(400);
    p = render(() => usePosition(false));
    expect(Number.isInteger(p.now.current)).toBe(true);
    expect(frames.size).toBe(0);
  });

  it('`stop` drops the loop for good: it does not come back after a show', () => {
    const p = render(() => usePosition(false));
    p.glide(3, 200);
    p.stop();
    hide();
    show();
    expect(frames.size).toBe(0);
  });

  it('StrictMode (cleanup, then setup at once) lets the glide run on as it was', () => {
    let p = render(() => usePosition(false));
    p.glide(3, 200);
    hide();
    show();
    tick(1);
    expect(p.now.current).toBeLessThan(3);
    tick(20);
    p = render(() => usePosition(false));
    expect(p.now.current).toBe(3);
  });

  it('reduced motion: no loop, nothing to resume', () => {
    const p = render(() => usePosition(true));
    p.glide(2);
    hide();
    show();
    expect(p.now.current).toBe(2);
    expect(frames.size).toBe(0);
  });
});
