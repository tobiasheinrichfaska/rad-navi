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

  it('reduced motion switched on while a transition runs: the next start ends it at once, state null (wave 112)', () => {
    // `setState(null)` in the reduced branch of `start`: `loop.stop()` has cancelled the running frame, so without it
    // the state of the old transition would stay for good (only reachable when the setting changes mid-transition)
    let h = render(() => useProgress<string>(false));
    h.start('open', 300);
    tick(2);
    h = render(() => useProgress<string>(false));
    expect(h.state).not.toBeNull();
    const after = vi.fn();
    h = render(() => useProgress<string>(true));
    h.start('close', 300, after);
    expect(after).toHaveBeenCalledTimes(1);
    expect(render(() => useProgress<string>(true)).state).toBeNull();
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
  it('the first state after `start` is the move at p = 0, then p grows with the frames and the state ends at p = 1', () => {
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
    tick(5); // 144 ms of 160: still running, just before the end
    h = render(() => useProgress<string>(false));
    expect(h.state?.p).toBeCloseTo(144 / 160, 9);
    tick(1); // 160 ms: p reaches 1, the state ends instead of showing p = 1
    h = render(() => useProgress<string>(false));
    expect(h.state).toBeNull();
    expect(frames.size).toBe(0);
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

// Wave 78: the bookkeeping of the loop itself. Each test names the mutant of `src/ui/position.ts` that
// it turns red: the `stop()` / `loop.stop()` at the start of `glide`, `coast` and `useProgress`'s
// `start` (a second animation would run beside the first), the `loop.end()` of an ended glide and of an
// ended transition (the ended step would be asked for again by the next show).
describe('one loop at a time', () => {
  it('a glide started while another runs replaces it: one frame pending, the second target wins', () => {
    const p = render(() => usePosition(false));
    p.glide(1, 200);
    tick(2);
    p.glide(2, 200);
    expect(frames.size).toBe(1);
    tick(20);
    expect(p.now.current).toBe(2);
    expect(frames.size).toBe(0);
  });

  it('a flick started while a glide runs replaces it: one frame pending', () => {
    const p = render(() => usePosition(false));
    p.glide(5, 200);
    tick(2);
    p.coast(0.01, 0.015, Math.round);
    expect(frames.size).toBe(1);
  });

  it('a glide started while a flick runs replaces it: one frame pending, it ends on its target', () => {
    const p = render(() => usePosition(false));
    p.coast(0.01, 0.015, Math.round);
    tick(3);
    p.glide(7, 200);
    expect(frames.size).toBe(1);
    tick(30);
    expect(p.now.current).toBe(7);
    expect(frames.size).toBe(0);
  });

  it('a transition started while another runs replaces it: one frame, the first `after` never runs', () => {
    const first = vi.fn();
    const second = vi.fn();
    const h = render(() => useProgress<string>(false));
    h.start('open', 300, first);
    tick(2);
    h.start('close', 100, second);
    expect(frames.size).toBe(1);
    tick(30);
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
    expect(frames.size).toBe(0);
  });
});

describe('an ended loop is not resumed by a hide and show', () => {
  it('a glide that has reached its target asks for no frame after the show', () => {
    const p = render(() => usePosition(false));
    p.glide(3, 200);
    tick(20);
    expect(p.now.current).toBe(3);
    expect(frames.size).toBe(0);
    hide();
    show();
    expect(frames.size).toBe(0);
  });

  it('a transition that has ended does not run its `after` a second time after the show', () => {
    const after = vi.fn();
    const h = render(() => useProgress<string>(false));
    h.start('open', 160, after);
    tick(20);
    expect(after).toHaveBeenCalledTimes(1);
    hide();
    show();
    expect(frames.size).toBe(0);
    tick(5);
    expect(after).toHaveBeenCalledTimes(1);
  });
});
