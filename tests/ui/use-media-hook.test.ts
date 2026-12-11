// useMedia (useDark, useReducedMotion, the mouse query) under React 19.2 `<Activity mode="hidden">`:
// the effects are cleaned up on hide (the listener goes), the state stays, and the `change` events
// of the hidden time are lost. After the show the effect subscribes again and must read the current
// value, else the old one stays until the next change. React's hooks are replaced by a tiny runner,
// `window.matchMedia` by a fake list whose value the test changes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const runner = {
  states: [] as unknown[],
  effects: [] as Array<{ cleanup?: (() => void) | void }>,
  si: 0,
  ei: 0,
};

vi.mock('react', () => ({
  useState: (initial: unknown) => {
    const i = runner.si++;
    if (!(i in runner.states))
      runner.states[i] = typeof initial === 'function' ? (initial as () => unknown)() : initial;
    return [
      runner.states[i],
      (v: unknown) => {
        runner.states[i] = v;
      },
    ];
  },
  useEffect: (fn: () => void | (() => void)) => {
    const i = runner.ei++;
    if (runner.effects[i]) return; // set up once; the test hides and shows by hand
    runner.effects[i] = {};
    runner.effects[i]!.cleanup = fn();
  },
}));

import { useDark, useMedia, useReducedMotion } from '../../src/ui/colors.ts';

type Listener = (event: { matches: boolean }) => void;
let matches: boolean;
let listeners: Set<Listener>;
let queries: string[];

beforeEach(() => {
  runner.states = [];
  runner.effects = [];
  matches = false;
  listeners = new Set();
  queries = [];
  vi.stubGlobal('window', {
    matchMedia: (query: string) => {
      queries.push(query);
      return {
        get matches() {
          return matches;
        },
        addEventListener: (_: string, l: Listener) => listeners.add(l),
        removeEventListener: (_: string, l: Listener) => listeners.delete(l),
      };
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

/** One render of the hook: the hook indices restart, the state stays. */
function render<T>(hook: () => T): T {
  runner.si = 0;
  runner.ei = 0;
  return hook();
}
/** Hide: the effect's cleanup runs. Show: the effect is set up again (the runner calls it by hand). */
function hide(): void {
  runner.effects[0]!.cleanup?.();
}

describe('useMedia', () => {
  it('starts with the current value and follows change events', () => {
    matches = true;
    expect(render(() => useMedia('(x)'))).toBe(true);
    expect(listeners.size).toBe(1);
    [...listeners][0]!({ matches: false });
    expect(render(() => useMedia('(x)'))).toBe(false);
  });

  it('after hide and show it reads the value that changed while hidden', () => {
    render(() => useMedia('(x)'));
    expect(runner.states[0]).toBe(false);
    hide();
    expect(listeners.size).toBe(0);
    matches = true; // the change event went nowhere: nobody listened
    // the show: React runs the effect again; the runner's effect is replaced by a fresh setup
    runner.effects = [];
    runner.ei = 0;
    render(() => useMedia('(x)'));
    expect(listeners.size).toBe(1);
    expect(render(() => useMedia('(x)'))).toBe(true);
  });

  it('the same for dark mode and reduced motion', () => {
    for (const hook of [useDark, useReducedMotion]) {
      runner.states = [];
      runner.effects = [];
      matches = false;
      render(hook);
      hide();
      matches = true;
      runner.effects = [];
      render(hook);
      expect(render(hook)).toBe(true);
    }
    expect(queries).toContain('(prefers-color-scheme: dark)');
    expect(queries).toContain('(prefers-reduced-motion: reduce)');
  });

  it('without matchMedia nothing is subscribed and the value is false', () => {
    vi.stubGlobal('window', {});
    expect(render(() => useMedia('(x)'))).toBe(false);
    expect(listeners.size).toBe(0);
  });
});
