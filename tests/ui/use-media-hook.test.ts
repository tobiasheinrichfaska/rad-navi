// useMedia (useDark, useReducedMotion, the mouse query) under React 19.2 `<Activity mode="hidden">`:
// the effects are cleaned up on hide (the listener goes), the state stays, and the `change` events
// of the hidden time are lost. After the show the effect subscribes again and must read the current
// value, else the old one stays until the next change. React's hooks are replaced by a tiny runner,
// `window.matchMedia` by a fake list whose value the test changes.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const runner = {
  states: [] as unknown[],
  effects: [] as Array<{ cleanup?: (() => void) | void; deps?: unknown[] | undefined }>,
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
  // Set up once per dependency list (wave 93: the runner compares the dependencies, so a changed `query` runs
  // the old cleanup and the effect again; before it ignored them and the dependency list was untested);
  // the tests hide and show by hand
  useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
    const i = runner.ei++;
    const old = runner.effects[i];
    if (old && deps && old.deps && deps.every((d, k) => Object.is(d, old.deps![k]))) return;
    old?.cleanup?.();
    runner.effects[i] = { deps };
    runner.effects[i]!.cleanup = fn();
  },
}));

import { useDark, useMedia, useReducedMotion } from '../../src/ui/colors.ts';

type Listener = (event: { matches: boolean }) => void;
let matches: boolean;
let byQuery: Record<string, boolean>;
let listeners: Set<Listener>;
let queries: string[];

beforeEach(() => {
  runner.states = [];
  runner.effects = [];
  matches = false;
  byQuery = {};
  listeners = new Set();
  queries = [];
  vi.stubGlobal('window', {
    matchMedia: (query: string) => {
      queries.push(query);
      return {
        get matches() {
          return query in byQuery ? byQuery[query]! : matches;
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

  it('a changed query unsubscribes the old list, subscribes the new one and reads its value (wave 93)', () => {
    // `useMedia` is public: an app may switch the query between renders. With an empty dependency list the
    // effect would keep listening to the first query and show its value.
    byQuery = { '(a)': false, '(b)': true };
    expect(render(() => useMedia('(a)'))).toBe(false);
    expect(listeners.size).toBe(1);
    queries.length = 0; // (the state initialiser and the effect both asked for `(a)`)
    render(() => useMedia('(b)')); // the effect runs for the new query and reads its value
    expect(queries).toEqual(['(b)']);
    expect(listeners.size).toBe(1); // the old listener is gone
    expect(render(() => useMedia('(b)'))).toBe(true);
    expect(queries).toEqual(['(b)']); // the same query again: no new subscription
  });

  it('without matchMedia nothing is subscribed and the value is false', () => {
    vi.stubGlobal('window', {});
    expect(render(() => useMedia('(x)'))).toBe(false);
    expect(listeners.size).toBe(0);
  });
});
