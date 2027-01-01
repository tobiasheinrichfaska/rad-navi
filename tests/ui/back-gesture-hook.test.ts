// Behaviour of useBackGesture against a fake window/history (no DOM library): React's hooks are
// replaced by a tiny runner, `history`, `location`, `window` and `navigation` by a stub that fires
// popstate like a browser does. Real-browser checks (Chromium) are listed in CLAUDE.md.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = {
  refs: [] as Ref[],
  effects: [] as Array<{
    deps?: unknown[] | undefined;
    fn?: () => void | (() => void);
    cleanup?: (() => void) | void | undefined;
  }>,
  ri: 0,
  ei: 0,
  pending: [] as Array<() => void>,
  /** The last render once more (the store of `useSyncExternalStore` has changed). */
  rerender: () => {},
};

vi.mock('react', () => {
  const useEffect = (fn: () => void | (() => void), deps?: unknown[]) => {
    const i = runner.ei++;
    const prev = runner.effects[i];
    const same =
      prev &&
      deps &&
      prev.deps &&
      deps.length === prev.deps.length &&
      deps.every((d, k) => d === prev.deps![k]);
    if (same) return;
    runner.pending.push(() => {
      if (prev && typeof prev.cleanup === 'function') prev.cleanup();
      runner.effects[i] = { deps, fn, cleanup: fn() };
    });
  };
  const useRef = (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  };
  return {
    useRef,
    useState: (initial: unknown) => [useRef(initial).current],
    useMemo: (make: () => unknown, [dep]: unknown[]) => {
      const last = useRef(undefined) as { current: { dep: unknown; value: unknown } | undefined };
      if (!last.current || last.current.dep !== dep) last.current = { dep, value: make() };
      return last.current.value;
    },
    useEffect,
    useLayoutEffect: useEffect, // the runner runs all kinds after a render, in call order
    useInsertionEffect: useEffect,
    useSyncExternalStore: (subscribe: (change: () => void) => () => void, read: () => unknown) => {
      const value = read();
      useEffect(() => {
        // like React: a change before the subscription (or while hidden) counts, too
        if (read() !== value) runner.rerender();
        return subscribe(() => runner.rerender());
      }, [subscribe]);
      return value;
    },
  };
});

import { useBackGesture } from '../../src/ui/useBackGesture.ts';
import { registerLevel, useInnerLevel } from '../../src/ui/innerLevels.ts';
import { ENTRY, stateAt } from '../../src/ui/backEntry.ts';

interface Entry {
  href: string;
  state: unknown;
  key: string;
}

type Listener = (e: Record<string, unknown>) => void;

class FakeBrowser {
  entries: Entry[] = [];
  idx = -1;
  listeners: Record<string, Listener[]> = {};
  n = 0;
  /** `document.prerendering`: the browser renders ahead of a visit and takes every `pushState` for a `replaceState`. */
  prerendering = false;
  onVisit: Array<() => void> = [];
  /** The types whose listeners come before those of the app (`capture`). */
  captured: string[] = [];
  /** Listeners that go with their first event (`once`). */
  once: Listener[] = [];
  /** The app cancels every step (a router that blocks, `navigate` with `preventDefault()`). */
  blocked = false;
  /** With `blocked`: the promises of the step stay open (Firefox, when the app has added an entry meanwhile). */
  silent = false;
  /** A step takes a while. */
  slow = false;
  /** The steps made just now are the user's (the browser's Back button), which the Navigation API tells before each. */
  byUser = true;
  navigate = (userInitiated: boolean, navigationType = 'traverse') =>
    this.of('navigate').forEach((l) => l({ userInitiated, navigationType }));
  /** The popstate comes a few microtasks after the promises are settled, in the same task. */
  later = async () => {
    for (let i = 0; i < 5; i++) await undefined;
    this.pop();
  };
  constructor(public withNavigation: boolean) {
    this.entries.push({ href: 'https://app.example/?r=prev', state: null, key: 'k' + this.n++ });
    this.idx = 0;
  }
  get cur() {
    return this.entries[this.idx]!;
  }
  of = (type: string) => (this.listeners[type] ??= []);
  pop = () => {
    const now = [...this.of('popstate')];
    this.listeners['popstate'] = now.filter((l) => !this.once.includes(l));
    const { state } = this.cur; // as it is before any listener
    now.forEach((l) => l({ isTrusted: true, state }));
  };
  /** An event of the user's. */
  send = (type: string, e: Record<string, unknown> = {}) =>
    this.of(type).forEach((l) => l({ type, isTrusted: true, ...e }));
  /** The user clicks somewhere or presses a key. */
  touch = (key?: string) =>
    key ? this.send('keydown', { key }) : this.send('pointerdown', { pointerType: 'mouse' });
  api() {
    const b = this;
    const history = {
      get state() {
        return b.cur.state;
      },
      get length() {
        return b.entries.length;
      },
      pushState(state: unknown, _t: string, url?: string) {
        if (b.prerendering) return history.replaceState(state, _t, url);
        b.entries.splice(b.idx + 1);
        b.entries.push({ href: url ?? b.cur.href, state, key: 'k' + b.n++ });
        b.idx++;
      },
      replaceState(state: unknown, _t: string, url?: string) {
        b.cur.state = state;
        if (url) b.cur.href = url;
      },
      back() {
        history.go(-1);
      },
      go(d: number) {
        // a traversal is asynchronous as a whole: until the browser processes it, the current entry
        // (and `history.state`) is still the old one; then the entry changes and popstate fires.
        // Traversals queue up and each one is relative to the entry the one before it left, so a
        // second `back()` in the same task goes one entry further (below the wheel's entry, to the
        // entry the app itself stood on: `b.entries[0]`, the `?r=prev` one) instead of to the same place
        const { byUser } = b;
        queueMicrotask(() => {
          const to = b.idx + d;
          if (to < 0 || to >= b.entries.length) return;
          b.navigate(byUser);
          b.idx = to;
          b.pop();
        });
      },
    };
    const location = {
      get href() {
        return b.cur.href;
      },
    };
    const navigation = b.withNavigation
      ? {
          get currentEntry() {
            return { key: b.cur.key, index: b.idx };
          },
          entries: () => b.entries.map((e, i) => ({ key: e.key, index: i, url: e.href })),
          // to that very entry, wherever the history stands by then; the promises are settled before the popstate
          traverseTo(key: string) {
            const step = async () => {
              await (b.slow ? tick() : Promise.resolve());
              const to = b.entries.findIndex((e) => e.key === key);
              if (b.blocked && b.silent) await new Promise(() => {});
              if (to < 0 || b.blocked) throw new Error('AbortError');
              const moved = to !== b.idx;
              b.navigate(false);
              b.idx = to;
              if (moved) void b.later();
            };
            const committed = step();
            return { committed, finished: committed.then(() => {}) };
          },
          addEventListener: (type: string, l: Listener) => void b.of(type).push(l),
          removeEventListener: (type: string, l: Listener) => {
            b.listeners[type] = b.of(type).filter((x) => x !== l);
          },
        }
      : undefined;
    return {
      history,
      location,
      navigation,
      window: {
        addEventListener: (type: string, l: Listener, how?: unknown) => {
          b.of(type).push(l);
          if (how === true) b.captured.push(type);
          else if ((how as { once?: boolean } | undefined)?.once) b.once.push(l);
        },
        removeEventListener: (type: string, l: Listener, how?: unknown) => {
          if (b.captured.includes(type) && how !== true) return; // another listener for the browser
          b.listeners[type] = b.of(type).filter((x) => x !== l);
        },
      },
    };
  }
  /** The user visits the prerendered document. */
  visit() {
    this.prerendering = false;
    this.onVisit.forEach((l) => l());
  }
  document() {
    const b = this;
    return {
      get prerendering() {
        return b.prerendering;
      },
      addEventListener: (type: string, l: () => void) =>
        type === 'prerenderingchange' && b.onVisit.push(l),
      removeEventListener: (type: string, l: () => void) => {
        if (type === 'prerenderingchange') b.onVisit = b.onVisit.filter((x) => x !== l);
      },
    };
  }
  /** a fragment link / `location.hash = …`: new entry, state null, popstate fires. */
  hash(h: string) {
    const base = this.cur.href.split('#')[0];
    this.entries.splice(this.idx + 1);
    this.entries.push({ href: `${base}#${h}`, state: null, key: 'k' + this.n++ });
    this.idx++;
    this.pop();
  }
  push(href: string) {
    this.entries.splice(this.idx + 1);
    this.entries.push({ href, state: null, key: 'k' + this.n++ });
    this.idx++;
  }
}

const later = () => new Promise<void>((r) => setTimeout(r, 0));
/** What a step has set off is done: its question comes one task after its popstate. */
const tick = () => later().then(later);

function setup(
  withNavigation: boolean,
  guard?: (go: () => void) => void,
  /** More entries of the same document below the page (urls that differ by the hash only). */
  below: string[] = [],
  /** The document is prerendered: the user has not visited it yet. */
  prerendering = false,
) {
  const b = new FakeBrowser(withNavigation);
  b.prerendering = prerendering;
  if (prerendering) b.cur.href = 'https://app.example/?r=app';
  else b.push('https://app.example/?r=app');
  for (const href of below) b.push(href);
  const api = b.api();
  vi.stubGlobal('history', api.history);
  vi.stubGlobal('location', api.location);
  vi.stubGlobal('window', api.window);
  vi.stubGlobal('navigation', api.navigation);
  vi.stubGlobal('document', b.document());
  const back = vi.fn();
  let backFn: () => void = back;
  let open: string | null = null;
  const render = () => {
    runner.ri = 0;
    runner.ei = 0;
    runner.pending = [];
    useBackGesture(open, backFn, guard);
    runner.pending.forEach((f) => f());
  };
  runner.rerender = render;
  const setOpen = (o: string | null) => {
    open = o;
    render();
  };
  render();
  // `<Activity mode="hidden">`: React cleans every effect up (the state and refs stay) and runs them
  // all again on show
  const setBack = (fn: () => void) => {
    backFn = fn;
    render();
  };
  const setGuard = (g: ((go: () => void) => void) | undefined) => {
    guard = g;
    render();
  };
  const hide = () => {
    for (const e of runner.effects) if (typeof e?.cleanup === 'function') e.cleanup();
  };
  const show = () => {
    for (const e of runner.effects) if (e?.fn) e.cleanup = e.fn();
  };
  return { b, back, setOpen, hide, show, setGuard, setBack };
}

beforeEach(() => {
  runner.refs = [];
  runner.effects = [];
});
afterEach(() => {
  // unmount: a hook of an earlier test must not hear of the views of a later one
  for (const e of runner.effects) if (typeof e?.cleanup === 'function') e.cleanup();
  vi.unstubAllGlobals();
});

describe.each([true, false])('useBackGesture (Navigation API: %s)', (nav) => {
  it('opens with one entry, a real back closes the page', async () => {
    const { b, back, setOpen } = setup(nav);
    const before = b.entries.length;
    setOpen('a');
    expect(b.entries.length).toBe(before + 1);
    expect(b.cur.state).toEqual(ENTRY);
    b.api().history.back();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('a fragment step and the way back keep the page, the next back closes it', async () => {
    const { b, back, setOpen } = setup(nav);
    setOpen('a');
    b.hash('x');
    expect(back).not.toHaveBeenCalled();
    b.api().history.back(); // onto the page entry
    await tick();
    expect(back).not.toHaveBeenCalled();
    b.api().history.back(); // out of the page
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('a popstate while no page is open does nothing: no back(), no guard question, no new entry', async () => {
    const guard = vi.fn();
    const { b, back } = setup(nav, guard);
    const len = b.entries.length;
    b.pop(); // the wheel is showing, the app navigates (a router, a fragment link)
    b.hash('x');
    await tick();
    expect(back).not.toHaveBeenCalled();
    expect(guard).not.toHaveBeenCalled();
    expect(b.entries.length).toBe(len + 1); // only the app's own hash entry: the hook pushed nothing
  });

  it('after the page closed by the back gesture a further popstate does not close again', async () => {
    const { b, back, setOpen } = setup(nav);
    setOpen('a');
    b.api().history.back();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
    setOpen(null); // the app closes the page for its part: the hook's own back is done here
    await tick();
    const len = b.entries.length;
    b.pop();
    b.pop();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
    expect(b.entries.length).toBe(len);
  });

  it('closing in the app takes the entry away and its popstate is ignored', async () => {
    const { b, back, setOpen } = setup(nav);
    const idx = b.idx;
    setOpen('a');
    setOpen(null);
    await tick();
    expect(b.idx).toBe(idx);
    expect(b.of('popstate').length).toBe(1);
    expect(back).not.toHaveBeenCalled();
  });

  it('a page opened before the popstate of our own back arrived still gets its entry', async () => {
    const { b, back, setOpen } = setup(nav);
    const idx = b.idx;
    setOpen('a');
    setOpen(null); // history.back() is on its way
    setOpen('b'); // ... and another page opens before its popstate: the browser still stands on the old entry
    expect(b.idx).toBe(idx + 1);
    await tick();
    // the back arrived, our entry was pushed after it: the page is open on exactly one entry above
    expect(b.idx).toBe(idx + 1);
    expect(b.cur.state).toEqual(ENTRY);
    expect(back).not.toHaveBeenCalled();
    b.api().history.back(); // one real back closes it
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
    expect(b.idx).toBe(idx);
  });

  it('a page opened before the popstate of our own back, then closed in the app, takes its entry away again', async () => {
    const { b, back, setOpen } = setup(nav);
    const idx = b.idx;
    setOpen('a');
    setOpen(null);
    setOpen('b');
    await tick();
    expect(b.idx).toBe(idx + 1);
    setOpen(null); // the "push when the back arrives" flag must be gone: this close is a normal one
    await tick();
    expect(b.idx).toBe(idx);
    expect(back).not.toHaveBeenCalled();
  });

  it('open, close, open, close before the first popstate leaves the wheel on the base entry', async () => {
    const { b, back, setOpen } = setup(nav);
    const idx = b.idx;
    setOpen('a');
    setOpen(null);
    setOpen('b');
    setOpen(null); // the pending back already takes the old entry away: no second one
    await tick();
    expect(b.idx).toBe(idx);
    // a stray second `history.back()` would have left the wheel's entry for the one below it
    expect(b.cur.href).toBe('https://app.example/?r=app');
    expect(b.idx).toBeGreaterThan(0);
    expect(back).not.toHaveBeenCalled();
    setOpen('c'); // and the next page works as ever
    expect(b.idx).toBe(idx + 1);
    expect(b.cur.state).toEqual(ENTRY);
  });

  it('page to page does not add an entry; a view that does not close takes the step, the page stays', async () => {
    const { b, back, setOpen } = setup(nav);
    setOpen('a');
    const len = b.entries.length;
    setOpen('b');
    expect(b.entries.length).toBe(len);
    const off = registerLevel(() => undefined);
    b.api().history.back();
    await tick();
    expect(back).not.toHaveBeenCalled();
    expect(b.cur.state).toEqual(ENTRY); // re-pushed
    off();
    b.api().history.back();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('F1: closed in the app after a hash step: down to the app entry where the browser can tell the way, else one step; the entry that survives is reused', async () => {
    const { b, setOpen } = setup(nav);
    const appIdx = b.idx;
    setOpen('a');
    b.hash('x');
    setOpen(null);
    await tick();
    if (!nav) {
      expect(b.cur.state).toEqual(ENTRY); // back onto the page entry, a dead one now
      const len = b.entries.length;
      setOpen('a'); // reuse, no push
      expect(b.entries.length).toBe(len);
      setOpen(null);
      await tick();
    }
    expect(b.idx).toBe(appIdx);
    expect(b.cur.href).toBe('https://app.example/?r=app');
  });
});

describe.each([true, false])(
  'useBackGesture hidden and shown again (Navigation API: %s)',
  (nav) => {
    it.runIf(nav)(
      'a Back while hidden took the entry: showing pushes it again, the next Back closes the page',
      async () => {
        const { b, back, setOpen, hide, show } = setup(nav);
        setOpen('a');
        const appIdx = b.idx - 1;
        hide();
        b.api().history.back(); // nobody listens: no popstate handler runs
        await tick();
        expect(b.idx).toBe(appIdx);
        expect(b.cur.state).toBeNull();
        show();
        expect(b.idx).toBe(appIdx + 1);
        expect(b.cur.state).toEqual(ENTRY);
        expect(back).not.toHaveBeenCalled();
        b.api().history.back(); // the real Back now closes the page and stays in the app
        await tick();
        expect(back).toHaveBeenCalledTimes(1);
        expect(b.cur.href).toBe('https://app.example/?r=app');
      },
    );

    it.runIf(!nav)(
      'a Back while hidden took the entry: without the Navigation API showing pushes nothing',
      async () => {
        const { b, back, setOpen, hide, show } = setup(nav);
        setOpen('a');
        const appIdx = b.idx - 1;
        hide();
        b.api().history.back();
        await tick();
        // a missing entry cannot be told from a replaced state: no push (a known limit)
        show();
        expect(b.idx).toBe(appIdx);
        expect(b.cur.state).toBeNull();
        expect(back).not.toHaveBeenCalled();
      },
    );

    it.runIf(nav)(
      'two rounds of hide, Back and show: the entry is pushed again each time',
      async () => {
        const { b, back, setOpen, hide, show } = setup(nav);
        setOpen('a');
        const idx = b.idx;
        for (let round = 0; round < 2; round++) {
          hide();
          b.api().history.back();
          await tick();
          expect(b.idx).toBe(idx - 1);
          show();
          // the second round finds the entry by the key of the first push (`entryKey`)
          expect(b.idx).toBe(idx);
          expect(b.cur.state).toEqual(ENTRY);
        }
        b.api().history.back();
        await tick();
        expect(back).toHaveBeenCalledTimes(1);
        expect(b.idx).toBe(idx - 1);
      },
    );

    it('the current entry still carries the page state (an old dead entry), the own one lies ahead: nothing is pushed', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      hide();
      // back on the app's entry, which holds a left-over page state (an earlier page that was
      // closed): the page's own entry is ahead of it, but an entry with that state is not missing
      b.idx -= 1;
      b.cur.state = ENTRY;
      const len = b.entries.length;
      show();
      expect(b.entries.length).toBe(len);
      expect(b.idx).toBe(1);
    });

    it('the own entry lies ahead but the entry reached has another url: nothing is pushed', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      hide();
      b.api().history.go(-2); // out of the wheel's url, onto the entry the app stood on before
      await tick();
      expect(b.cur.href).toBe('https://app.example/?r=prev');
      const len = b.entries.length;
      show();
      expect(b.entries.length).toBe(len);
      expect(b.idx).toBe(0);
      expect(b.cur.state).toBeNull();
      setOpen(null); // closed in the app: its entry is not below, there is nothing to go back over
      await tick();
      expect(b.idx).toBe(0);
    });

    it('the app replaced the entry state (router) while hidden: showing pushes no second entry', async () => {
      const { b, back, setOpen, hide, show } = setup(nav);
      setOpen('a');
      const idx = b.idx;
      const len = b.entries.length;
      b.api().history.replaceState({ router: 1 }, '');
      hide();
      show();
      hide();
      show();
      expect(b.idx).toBe(idx);
      expect(b.entries.length).toBe(len);
      expect(b.cur.state).toEqual({ router: 1 });
      b.api().history.back(); // one Back leaves the page's entry for the app's
      await tick();
      expect(b.idx).toBe(idx - 1);
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('the app replaced state and url (same entry) while hidden: showing pushes nothing', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      const idx = b.idx;
      const len = b.entries.length;
      b.api().history.replaceState(null, '', 'https://app.example/?r=app#r');
      hide();
      show();
      expect(b.idx).toBe(idx);
      expect(b.entries.length).toBe(len);
    });

    it('a fragment step while hidden and a Back onto the page entry pushes nothing', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      hide();
      b.hash('x'); // new entry on top, state null
      const idx = b.idx;
      b.api().history.back(); // back onto the page's own entry (state ENTRY)
      await tick();
      const at = b.idx;
      expect(at).toBe(idx - 1);
      show();
      expect(b.idx).toBe(at);
      expect(b.cur.state).toEqual(ENTRY);
    });

    it('hidden and shown without a Back pushes nothing', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      const len = b.entries.length;
      const idx = b.idx;
      const key = b.cur.key;
      hide();
      show();
      hide();
      show();
      expect(b.entries.length).toBe(len);
      expect(b.idx).toBe(idx);
      expect(b.cur.key).toBe(key);
      expect(b.cur.state).toEqual(ENTRY);
    });

    it('a second run of the effects with the entry in place (StrictMode) adds no entry', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      const len = b.entries.length;
      hide(); // StrictMode: cleanup, then setup again right after the first setup
      show();
      expect(b.entries.length).toBe(len);
    });

    it('hidden with the page closed in the app and shown again: nothing is pushed', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      setOpen(null);
      await tick();
      // the close's Back went to the app's entry; the page's entry lies ahead of it (the push of a
      // new entry would cut it off, so the length alone would not show a push)
      const idx = b.idx;
      const key = b.cur.key;
      expect(b.cur.state).toBeNull();
      hide();
      show();
      expect(b.idx).toBe(idx);
      expect(b.cur.key).toBe(key);
      expect(b.cur.state).toBeNull();
    });

    it('shown on another url (the app navigated, or a fragment step) pushes nothing', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      hide();
      b.hash('x'); // no listener: the step goes unnoticed
      const len = b.entries.length;
      show();
      expect(b.entries.length).toBe(len);
    });

    it('a pending own back that still owes the push is left to its popstate', async () => {
      const { b, setOpen, hide, show } = setup(nav);
      setOpen('a');
      setOpen(null);
      setOpen('b'); // opened before the popstate of the close
      const len = b.entries.length;
      hide();
      show();
      expect(b.entries.length).toBe(len);
    });
  },
);

describe('useBackGesture with the Navigation API', () => {
  it('F2: a jump over several entries onto an earlier hash entry of the same page is a real back', async () => {
    const b0 = new FakeBrowser(true);
    b0.push('https://app.example/?r=app#a');
    b0.push('https://app.example/?r=app#b');
    const api = b0.api();
    vi.stubGlobal('history', api.history);
    vi.stubGlobal('location', api.location);
    vi.stubGlobal('window', api.window);
    vi.stubGlobal('navigation', api.navigation);
    const back = vi.fn();
    runner.ri = 0;
    runner.ei = 0;
    runner.pending = [];
    useBackGesture('a', back);
    runner.pending.forEach((f) => f());
    api.history.go(-2);
    await tick();
    expect(b0.cur.href).toBe('https://app.example/?r=app#a');
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('F3: the app replacing the url (query, state) after opening does not turn a hash step into a close', async () => {
    const { b, back, setOpen } = setup(true);
    setOpen('a');
    b.api().history.replaceState(null, '', 'https://app.example/?r=app&q=2');
    b.hash('x');
    expect(back).not.toHaveBeenCalled();
    b.api().history.back();
    await tick();
    expect(back).not.toHaveBeenCalled(); // landed on the page entry (state wiped, same position)
    b.api().history.back();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe.each([true, false])('useBackGesture with a guard (Navigation API: %s)', (nav) => {
  it('a "no" leaves the page with an entry and the history as long as it was', async () => {
    const ask = vi.fn();
    const { b, back, setOpen } = setup(nav, ask);
    setOpen('a');
    const len = b.entries.length;
    const idx = b.idx;
    b.api().history.back();
    await tick();
    expect(ask).toHaveBeenCalledTimes(1);
    expect(back).not.toHaveBeenCalled();
    expect(b.entries.length).toBe(len);
    expect(b.idx).toBe(idx);
    expect(b.cur.state).toEqual(ENTRY);
    // the guard is still in force: the next back asks again, with the entry still there
    b.api().history.back();
    await tick();
    expect(ask).toHaveBeenCalledTimes(2);
    expect(b.cur.state).toEqual(ENTRY);
    expect(b.entries.length).toBe(len);
  });

  it('a "yes" closes through the usual path: the page closes, the entry goes, one real step back', async () => {
    let go: () => void = () => undefined;
    const ask = vi.fn((g: () => void) => {
      go = g;
    });
    const s = setup(nav, ask);
    const appIdx = s.b.idx;
    s.setOpen('a');
    s.b.api().history.back();
    await tick();
    // the app's answer arrives later (a dialog): the entry is already back
    expect(s.b.cur.state).toEqual(ENTRY);
    // closing is the app's own back (the wired callback), then the open page becomes null
    go();
    expect(s.back).toHaveBeenCalledTimes(1);
    s.setOpen(null);
    await tick();
    expect(s.b.idx).toBe(appIdx);
    expect(s.b.cur.href).toBe('https://app.example/?r=app');
  });

  it('a quick second back is asked again and the entry stays in place', async () => {
    const answers: Array<() => void> = [];
    const s = setup(nav, (go) => answers.push(go));
    s.setOpen('a');
    s.b.api().history.back();
    await tick();
    s.b.api().history.back(); // quick second back: asked again (the gate of the app drops it)
    await tick();
    expect(answers.length).toBe(2);
    expect(s.b.cur.state).toEqual(ENTRY);
    expect(s.back).not.toHaveBeenCalled();
  });

  it('an inner level still closes first and is not asked', async () => {
    const ask = vi.fn();
    const { b, back, setOpen } = setup(nav, ask);
    setOpen('a');
    const off = registerLevel(() => undefined);
    b.api().history.back();
    await tick();
    expect(ask).not.toHaveBeenCalled();
    expect(back).not.toHaveBeenCalled();
    off();
    b.api().history.back();
    await tick();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('a fragment step inside the page is not asked', async () => {
    const ask = vi.fn();
    const { b, setOpen } = setup(nav, ask);
    setOpen('a');
    b.hash('x');
    b.api().history.back(); // back onto the page entry
    await tick();
    expect(ask).not.toHaveBeenCalled();
  });

  it('closing in the app (no gesture) is not asked and takes the entry away', async () => {
    const ask = vi.fn();
    const { b, setOpen } = setup(nav, ask);
    const idx = b.idx;
    setOpen('a');
    setOpen(null);
    await tick();
    expect(ask).not.toHaveBeenCalled();
    expect(b.idx).toBe(idx);
  });
});

// Wave 198: the step back that asks is undone by a step forward to the entry it has left, so nothing is added.
describe('a guard and the Navigation API: the page stays on its own entry (wave 198)', () => {
  /** A page whose entry the app has given another address and state since. */
  function changed() {
    const asked: Array<() => void> = [];
    const at: Array<string | undefined> = [];
    const s = setup(true, (go) => {
      asked.push(go);
      at.push(s.b.cur.key);
    });
    s.setOpen('a');
    s.b.api().history.replaceState({ radNavi: 'page', tab: 2 }, '', 'https://app.example/?tab=2');
    const { key } = s.b.cur;
    const pushed = s.b.n;
    const goBack = async (steps = 1) => {
      s.b.api().history.go(-steps);
      await tick();
    };
    const stands = () => [s.b.cur.key, s.b.cur.href, s.b.cur.state, s.b.n];
    const own = [key, 'https://app.example/?tab=2', { radNavi: 'page', tab: 2 }, pushed];
    return { ...s, asked, at, key, goBack, stands, own };
  }

  it('a "no", again and again: address and state are as before, nothing is added, and it is asked on that entry', async () => {
    const { back, asked, at, key, goBack, stands, own } = changed();
    for (let i = 1; i <= 3; i++) {
      await goBack();
      expect(asked).toHaveLength(i);
      expect(stands()).toEqual(own);
    }
    expect(at).toEqual([key, key, key]);
    expect(back).not.toHaveBeenCalled();
  });

  it('a "yes" then goes to the entry of the wheel', async () => {
    const { b, setOpen, back, asked, goBack } = changed();
    const { idx } = b;
    await goBack();
    back.mockImplementation(() => setOpen(null));
    asked[0]!();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
    expect([b.idx, b.cur.href]).toEqual([idx - 1, 'https://app.example/?r=app']);
  });

  it('not asked before the step has arrived; a second Back meanwhile is one question, not two', async () => {
    const { b, asked, stands, own } = changed();
    b.slow = true;
    b.api().history.back();
    await Promise.resolve();
    expect(b.idx).toBe(1);
    expect(asked).toHaveLength(0);
    b.api().history.back();
    await tick();
    await tick();
    await tick();
    expect(asked).toHaveLength(1);
    expect(stands()).toEqual(own);
  });

  it('the app cancels the step: the page gets a new entry, and it is asked all the same, once', async () => {
    const { b, asked, goBack, back, setOpen } = changed();
    b.blocked = true;
    await goBack();
    await tick();
    expect(asked).toHaveLength(1);
    expect([b.idx, b.cur.state]).toEqual([2, ENTRY]);
    b.blocked = false;
    back.mockImplementation(() => setOpen(null));
    asked[0]!();
    await tick();
    expect(b.idx).toBe(1);
  });

  it('the browser tells nothing of a step cut short (Firefox): asked a second later, once', async () => {
    const timers = vi.spyOn(globalThis, 'setTimeout');
    const { b, asked, goBack } = changed();
    Object.assign(b, { blocked: true, silent: true });
    await goBack();
    await tick();
    expect(asked).toHaveLength(0);
    const [over] = timers.mock.calls.find(([, ms]) => ms === 1000)!;
    timers.mockRestore();
    over();
    over();
    await tick();
    expect(asked).toHaveLength(1);
    expect([b.idx, b.cur.state]).toEqual([2, ENTRY]);
  });

  it('the entry is gone, because the app adds one of its own first: the same', async () => {
    const { b, asked, goBack } = changed();
    b.slow = true;
    b.api().history.back();
    await Promise.resolve();
    b.push('https://app.example/?r=app&toast=1');
    await tick();
    await tick();
    expect(asked).toHaveLength(1);
    expect([b.idx, b.cur.state]).toEqual([3, ENTRY]);
    await goBack();
    await tick();
    expect(asked).toHaveLength(2);
    expect(b.idx).toBe(3);
  });

  it('the same with a fragment of the same address: the entry that is gone does not count', async () => {
    const { b, asked } = changed();
    b.slow = true;
    b.api().history.back();
    await Promise.resolve();
    b.push('https://app.example/?r=app#x');
    await tick();
    await tick();
    expect(asked).toHaveLength(1);
    expect([b.idx, b.cur.href, b.cur.state]).toEqual([3, 'https://app.example/?r=app#x', ENTRY]);
  });

  it('off an entry left over, the step cancelled and one more Back meanwhile: the page still gets an entry', async () => {
    const { b, asked, goBack } = changed();
    const off = registerLevel(() => {});
    await tick();
    off();
    await tick();
    Object.assign(b, { slow: true, blocked: true });
    await Promise.all([goBack(), Promise.resolve().then(() => goBack())]);
    await tick();
    await tick();
    expect(asked).toHaveLength(1);
    expect([b.idx, b.cur.state]).toEqual([2, ENTRY]);
  });

  it.each([false, true])(
    'hidden meanwhile: asked once it is shown again (cancelled: %s)',
    async (blocked) => {
      const { b, asked, hide, show } = changed();
      Object.assign(b, { slow: true, blocked });
      b.api().history.back();
      await Promise.resolve();
      hide();
      await tick();
      await tick();
      expect(asked).toHaveLength(0);
      const pushed = b.n;
      show();
      await tick();
      expect(asked).toHaveLength(1);
      expect([b.idx, b.n]).toEqual([2, pushed + Number(blocked)]);
      hide();
      show();
      await tick();
      expect(asked).toHaveLength(1);
    },
  );

  it('hidden, the step cancelled, and the app has gone to another address: nothing is added at the show', async () => {
    const { b, hide, show } = changed();
    Object.assign(b, { slow: true, blocked: true });
    b.api().history.back();
    await Promise.resolve();
    hide();
    await tick();
    await tick();
    b.api().history.replaceState(null, '', 'https://app.example/?r=elsewhere');
    const pushed = b.n;
    show();
    await tick();
    expect(b.n).toBe(pushed);
  });

  it('hidden and shown again before the step has arrived: asked after it, not at the show', async () => {
    const { b, asked, hide, show, stands, own } = changed();
    b.slow = true;
    b.api().history.back();
    await Promise.resolve();
    hide();
    show();
    expect(asked).toHaveLength(0);
    await tick();
    await tick();
    expect(asked).toHaveLength(1);
    expect(stands()).toEqual(own);
  });

  it.each([null, 'b'])('the page has changed meanwhile (to %s): not asked', async (next) => {
    const { b, asked, setOpen } = changed();
    b.slow = true;
    b.api().history.back();
    await Promise.resolve();
    setOpen(next);
    b.slow = false;
    await tick();
    await tick();
    await tick();
    expect(asked).toHaveLength(0);
    expect(b.idx).toBe(next ? 2 : 1);
  });

  it('a jump past the entry of the wheel: a new entry above the one that was chosen, as without the Navigation API', async () => {
    const { b, asked, goBack } = changed();
    await goBack(2);
    expect(asked).toHaveLength(1);
    expect([b.idx, b.cur.href]).toEqual([1, 'https://app.example/?r=prev']);
  });
});

// Wave 60: the page's entry key is read again after every push of the hook. A stale key makes the Navigation API forget
// where the page's entry is, so a jump back onto an earlier entry that differs from the page's url by the hash only
// (F2: `history.go(-2)`) would be taken for a fragment step and the page would not close.
describe('useBackGesture: the entry key follows every push of the hook (Navigation API)', () => {
  const BELOW = ['https://app.example/?r=app#a', 'https://app.example/?r=app#b'];

  it('after a view inside the page has closed (its own entry went, the page kept its one)', async () => {
    const { b, back, setOpen } = setup(true, undefined, BELOW);
    setOpen('a');
    const off = registerLevel(() => off());
    await tick();
    b.api().history.back();
    await tick();
    expect(back).not.toHaveBeenCalled(); // the view closed, the page stays
    expect(b.cur.state).toEqual(ENTRY);
    b.api().history.go(-2); // onto the entry '#a' below the page's entry
    await tick();
    expect(b.cur.href).toBe('https://app.example/?r=app#a');
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('after the guard said no and the history went forward to the entry again', async () => {
    const guard = vi.fn();
    const { b, back, setOpen } = setup(true, guard, BELOW);
    setOpen('a');
    b.api().history.back();
    await tick();
    expect(guard).toHaveBeenCalledTimes(1); // asked, no answer: the page stays
    b.api().history.go(-2);
    await tick();
    expect(guard).toHaveBeenCalledTimes(2); // a real step back again: asked again, not a fragment step
    expect(back).not.toHaveBeenCalled();
  });

  it('after a page opened before our own back arrived and got its entry then', async () => {
    const { b, back, setOpen } = setup(true, undefined, BELOW);
    setOpen('a');
    setOpen(null);
    setOpen('b');
    await tick();
    expect(b.cur.state).toEqual(ENTRY);
    b.api().history.go(-2);
    await tick();
    expect(b.cur.href).toBe('https://app.example/?r=app#a');
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('after the entry was pushed again when <Activity> showed the page again', async () => {
    const { b, back, setOpen, hide, show } = setup(true, undefined, BELOW);
    setOpen('a');
    hide();
    b.api().history.back(); // while the listener is gone: the page's entry goes
    await tick();
    expect(back).not.toHaveBeenCalled();
    show(); // the entry is pushed again, and its key is read again
    expect(b.cur.state).toEqual(ENTRY);
    b.api().history.go(-2);
    await tick();
    expect(b.cur.href).toBe('https://app.example/?r=app#a');
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe('useBackGesture: later renders replace the guard and the back function', () => {
  it.each([true, false])(
    'a guard that appears after the first render is asked (Navigation API: %s)',
    async (nav) => {
      const { b, back, setOpen, setGuard } = setup(nav);
      setOpen('a');
      const asked = vi.fn();
      setGuard(asked);
      b.api().history.back();
      await tick();
      expect(asked).toHaveBeenCalledTimes(1);
      expect(back).not.toHaveBeenCalled(); // the guard decides, nobody called `go`
      // and a guard that goes away again: the page closes at once
      setGuard(undefined);
      b.api().history.back();
      await tick();
      expect(asked).toHaveBeenCalledTimes(1);
      expect(back).toHaveBeenCalledTimes(1);
    },
  );

  it('a second guard replaces the first (the latest render counts)', async () => {
    const first = vi.fn();
    const second = vi.fn();
    const { b, setOpen, setGuard } = setup(true, first);
    setOpen('a');
    setGuard(second);
    b.api().history.back();
    await tick();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it.each([true, false])(
    'a back function of a later render is the one that closes (Navigation API: %s)',
    async (nav) => {
      const { b, back, setOpen, setBack } = setup(nav);
      setOpen('a');
      const later = vi.fn();
      setBack(later);
      b.api().history.back();
      await tick();
      expect(later).toHaveBeenCalledTimes(1);
      expect(back).not.toHaveBeenCalled();
    },
  );
});

describe('useBackGesture: the entry a page gets after our own back arrived (wave 75)', () => {
  // The url of the entry (`OwnEntry.href`) is that of the moment it is added, not that of the page open before. Without the Navigation API only that url tells a
  // hash step in the page from a real Back. The landing entry gets another url than the earlier page entry
  // had (modelled here by setting the fake entry's href: the app moved the wheel's own entry to another
  // url, e.g. a router rewriting the query, before the pending Back was processed), so the stale url would
  // call the hash step a Back and close the page. A marginal case in a real browser, but it is observable.
  it('a hash step in the page is no Back (no Navigation API)', async () => {
    const { b, back, setOpen } = setup(false);
    const landing = b.idx; // the wheel's entry: where the pending Back lands
    setOpen('a');
    setOpen(null); // history.back() is on its way
    setOpen('b'); // a page opens before its popstate: its entry is pushed when that arrives
    b.entries[landing]!.href = 'https://app.example/?r=moved';
    await tick();
    expect(b.cur.state).toEqual(ENTRY);
    expect(b.cur.href).toBe('https://app.example/?r=moved');
    b.hash('x'); // `<a href="#x">` inside the open page
    expect(back).not.toHaveBeenCalled();
  });
});

// Wave 190: Chromium renders a page ahead of the visit (speculation rules) and takes every `pushState` for a
// `replaceState` until then. A page open from the start (`rememberKey`, `startNode`) got no entry of its own, and Back or
// closing it in the app left the app. Checked with real prerendering outside the repository (a client of the DevTools
// protocol at the page, such as Playwright, turns it off); e2e/tests/back-gesture.spec.ts imitates it.
describe.each([true, false])(
  'useBackGesture while the browser prerenders (Navigation API: %s)',
  (nav) => {
    const prerendered = () => {
      const s = setup(nav, undefined, [], true);
      const start = s.b.idx;
      /** Nothing has touched the history so far. */
      const untouched = () => {
        expect(s.b.idx).toBe(start);
        expect(s.b.entries.length).toBe(1);
        expect(s.b.cur.state).toBeNull();
      };
      return { ...s, start, untouched };
    };

    it('a page open from the start gets its entry when the visit begins, and one Back closes it', async () => {
      const { b, back, setOpen, start, untouched } = prerendered();
      setOpen('a');
      untouched();
      b.visit();
      expect(b.idx).toBe(start + 1);
      expect(b.cur.state).toEqual(ENTRY);
      b.api().history.back();
      await tick();
      expect(back).toHaveBeenCalledTimes(1);
      expect(b.idx).toBe(start);
    });

    it('closed in the app after the visit has begun: its entry goes, not that of the app', async () => {
      const { b, back, setOpen, start } = prerendered();
      setOpen('a');
      b.visit();
      setOpen(null);
      await tick();
      expect(b.idx).toBe(start);
      expect(b.cur.state).toBeNull();
      expect(back).not.toHaveBeenCalled();
    });

    it('closed before the visit: no step back, no entry; the next page gets one', async () => {
      const { b, setOpen, start, untouched } = prerendered();
      setOpen('a');
      setOpen(null);
      await tick();
      untouched();
      b.visit();
      await tick();
      untouched();
      setOpen('b');
      expect(b.idx).toBe(start + 1);
      expect(b.cur.state).toEqual(ENTRY);
    });

    it('another page opened before the visit: one entry, for the page open then', async () => {
      const { b, back, setOpen, start, untouched } = prerendered();
      setOpen('a');
      setOpen(null);
      setOpen('b');
      setOpen('c');
      untouched();
      b.visit();
      expect(b.idx).toBe(start + 1);
      expect(b.entries.length).toBe(2);
      b.api().history.back();
      await tick();
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('unmounted before the visit: nothing listens and nothing is pushed', () => {
      const { b, setOpen, hide, untouched } = prerendered();
      setOpen('a');
      expect(b.onVisit).toHaveLength(1);
      hide();
      expect(b.onVisit).toHaveLength(0);
      b.visit();
      untouched();
    });

    it('hidden in an <Activity> when the visit begins: the entry comes with the show', async () => {
      const { b, back, setOpen, hide, show, start, untouched } = prerendered();
      setOpen('a');
      hide();
      b.visit();
      untouched();
      show();
      expect(b.idx).toBe(start + 1);
      expect(b.entries.length).toBe(2);
      expect(b.cur.state).toEqual(ENTRY);
      b.api().history.back();
      await tick();
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('the effects run twice (StrictMode): one listener, one entry', () => {
      const { b, setOpen, hide, show, start } = prerendered();
      setOpen('a');
      hide();
      show();
      expect(b.onVisit).toHaveLength(1);
      b.visit();
      expect(b.idx).toBe(start + 1);
      expect(b.entries.length).toBe(2);
    });
  },
);

it('useBackGesture in a document that is not prerendered listens to nothing', () => {
  const { b, setOpen } = setup(true);
  setOpen('a');
  expect(b.onVisit).toHaveLength(0);
});

// Wave 192: every view open inside the page has a history entry of its own, added when it opens. Before, the page's one
// entry was added again in the popstate of a step that had closed a view, without any input of the user, and Chromium's
// Back button then skips every entry of the document: the second Back in a row left the app.
describe.each([true, false])('views inside the page (Navigation API: %s)', (nav) => {
  const undo: Array<() => void> = [];
  afterEach(() => undo.splice(0).forEach((off) => off()));

  /** The page 'a' with a list of views that the test opens and closes as an app does. */
  async function views(guard?: (go: () => void) => void, below: string[] = []) {
    const s = setup(nav, guard, below);
    const base = s.b.idx;
    const shown = new Map<string, () => void>();
    const closed: string[] = [];
    /** What Back calls: the app closes the view. */
    const close = (name: string) => {
      closed.push(name);
      gone(name);
    };
    const gone = (name: string) => {
      shown.get(name)?.();
      shown.delete(name);
    };
    const show = (name: string, back = () => close(name)) => {
      const off = registerLevel(back);
      shown.set(name, off);
      undo.push(off);
    };
    const back = async (steps = 1) => {
      s.b.api().history.go(-steps);
      await tick();
    };
    s.back.mockImplementation(() => {
      for (const name of [...shown.keys()]) gone(name); // React unmounts the page with all its views
      s.setOpen(null);
    });
    s.setOpen('a');
    return {
      ...s,
      showAgain: s.show,
      base,
      shown,
      closed,
      show,
      gone,
      goBack: back,
      depth: () => s.b.idx - base,
    };
  }

  it('the page, a view, a view inside it: three steps back close one level each, and the history is where it began', async () => {
    const { b, back, base, show, closed, goBack, depth } = await views();
    show('list');
    await tick();
    show('chat');
    await tick();
    expect(depth()).toBe(3);
    expect(b.entries.slice(base + 1).map((e) => e.state)).toEqual([1, 2, 3].map(stateAt));
    const len = b.entries.length;
    await goBack();
    expect(closed).toEqual(['chat']);
    await goBack();
    expect(closed).toEqual(['chat', 'list']);
    expect(back).not.toHaveBeenCalled();
    await goBack();
    expect(back).toHaveBeenCalledTimes(1);
    expect(depth()).toBe(0);
    expect(b.entries.length).toBe(len); // nothing was added on the way
    expect(b.cur.state).toBeNull();
    b.api().history.go(1); // the browser's Forward: nothing opens and nothing is added
    b.api().history.go(1);
    await tick();
    expect(depth()).toBe(2);
    expect(b.entries.length).toBe(len);
  });

  it('two views opened in one commit: an entry each', async () => {
    const { show, closed, goBack, depth } = await views();
    show('list');
    show('chat');
    await tick();
    expect(depth()).toBe(3);
    await goBack();
    expect(closed).toEqual(['chat']);
    expect(depth()).toBe(2);
  });

  it('closed in the app: the history is not touched; its entry stays and is there for the next view', async () => {
    const { b, back, show, gone, closed, goBack, depth } = await views();
    show('list');
    show('chat');
    await tick();
    const keys = b.entries.map((e) => e.key);
    let steps = 0;
    b.pop = ((pop) => () => (steps++, pop()))(b.pop);
    for (const name of ['chat', 'another', 'a third']) {
      gone(name === 'chat' ? 'chat' : name);
      await tick();
      show(name + ' again');
      await tick();
      gone(name + ' again');
    }
    await tick();
    expect([steps, depth()]).toEqual([0, 3]);
    expect(b.entries.map((e) => e.key)).toEqual(keys);
    await goBack(); // the entry left over goes, and the list with it: no step back does nothing
    expect(closed).toEqual(['list']);
    expect(back).not.toHaveBeenCalled();
    await goBack();
    expect(back).toHaveBeenCalledTimes(1);
    expect(depth()).toBe(0);
  });

  it('all views closed in the app: one step back closes the page, and the entries left over go with it', async () => {
    const { back, show, gone, closed, goBack, depth } = await views();
    for (const name of ['one', 'two', 'three']) show(name);
    await tick();
    gone('one');
    await tick();
    gone('two');
    gone('three');
    await tick();
    expect(depth()).toBe(4);
    await goBack();
    expect(closed).toEqual([]);
    expect(back).toHaveBeenCalledTimes(1);
    expect(depth()).toBe(0);
  });

  it('two steps back at once over an entry left over: one level closes, not the page', async () => {
    const { b, back, show, gone, closed, goBack, depth } = await views();
    show('list');
    show('chat');
    await tick();
    gone('chat');
    await tick();
    await goBack(2);
    expect(closed).toEqual(['list']);
    expect(back).not.toHaveBeenCalled();
    expect(depth()).toBe(1);
    b.touch();
    expect(depth()).toBe(1);
  });

  it('a view opened over several entries left over takes the lowest: two steps back at once close it alone', async () => {
    const { back, show, gone, closed, goBack, depth } = await views();
    for (const name of ['one', 'two']) show(name);
    await tick();
    for (const name of ['one', 'two']) gone(name);
    await tick();
    show('three');
    await tick();
    expect(depth()).toBe(3);
    await goBack(2);
    expect(closed).toEqual(['three']);
    expect(back).not.toHaveBeenCalled();
    expect(depth()).toBe(1);
  });

  it('a view replaced by another one in the same commit touches the history not at all', async () => {
    const { b, show, gone, closed, goBack } = await views();
    show('one');
    await tick();
    const { idx } = b;
    const { key } = b.cur;
    let steps = 0;
    b.pop = ((pop) => () => (steps++, pop()))(b.pop);
    gone('one');
    show('two');
    await tick();
    expect([b.idx, b.cur.key, steps]).toEqual([idx, key, 0]);
    await goBack();
    expect(closed).toEqual(['two']);
  });

  it('the page closed and opened with views faster than our own step back arrives: one entry each in the end', async () => {
    const { b, setOpen, show, gone, closed, goBack, depth } = await views();
    show('one');
    await tick();
    gone('one');
    setOpen(null); // the step back is on its way
    setOpen('b');
    show('two');
    show('three');
    gone('three');
    await tick();
    expect(depth()).toBe(2);
    expect(b.cur.state).toEqual(stateAt(2));
    expect(closed).toEqual([]);
    await goBack();
    expect(closed).toEqual(['two']);
    expect(depth()).toBe(1);
  });

  it('a view closed in the app and a step back of the user in the same task: the next level closes', async () => {
    const { b, back, show, gone, closed, depth } = await views();
    show('list');
    show('chat');
    await tick();
    b.api().history.back();
    gone('chat');
    await tick();
    expect(closed).toEqual(['list']);
    expect(back).not.toHaveBeenCalled();
    expect(depth()).toBe(2);
  });

  it('the page left with views open: all their entries go with it; to another page: they stay for its views', async () => {
    const { b, setOpen, show, gone, back, goBack, depth } = await views();
    show('list');
    show('chat');
    await tick();
    const len = b.entries.length;
    gone('chat');
    gone('list');
    setOpen('b');
    await tick();
    expect(depth()).toBe(3);
    show('other');
    await tick();
    expect([depth(), b.entries.length]).toEqual([3, len]);
    gone('other');
    setOpen(null);
    await tick();
    expect(depth()).toBe(0);
    setOpen('c');
    await goBack();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('several steps back at once close as many levels, the page last', async () => {
    const { back, show, closed, goBack, depth } = await views();
    for (const name of ['one', 'two', 'three']) show(name);
    await tick();
    await goBack(2);
    expect(closed).toEqual(['three', 'two']);
    expect(back).not.toHaveBeenCalled();
    expect(depth()).toBe(2);
    await goBack(2);
    expect(closed).toEqual(['three', 'two', 'one']);
    expect(back).toHaveBeenCalledTimes(1);
    expect(depth()).toBe(0);
  });

  it('a view that has closed the one below it as well: that one is not asked again', async () => {
    const { show, shown, gone, closed, goBack } = await views();
    show('one');
    show('two', () => {
      closed.push('two');
      gone('two');
      gone('one');
    });
    await tick();
    await goBack(2);
    expect(closed).toEqual(['two']);
    expect(shown.size).toBe(0);
  });

  it('a hash link in the page and one in the view are no steps back', async () => {
    const { b, back, show, closed, goBack, depth } = await views();
    b.hash('x');
    show('list');
    await tick();
    b.hash('y');
    expect(depth()).toBe(4);
    await goBack(); // off '#y'
    expect(closed).toEqual([]);
    await goBack(); // off the view, onto '#x'
    expect(closed).toEqual(['list']);
    expect(b.cur.href).toContain('#x');
    await goBack(); // onto the page's entry
    expect(back).not.toHaveBeenCalled();
    await goBack();
    expect(back).toHaveBeenCalledTimes(1);
    expect(depth()).toBe(0);
  });

  it.runIf(nav)(
    'a view closed in the app above a hash entry: the step of the link stays; closing the page takes all of it',
    async () => {
      const { b, show, gone, setOpen, depth } = await views();
      show('list');
      await tick();
      b.hash('x');
      gone('list');
      await tick();
      expect(depth()).toBe(3);
      expect(b.cur.href).toContain('#x');
      b.hash('y');
      setOpen(null);
      await tick();
      expect(depth()).toBe(0);
    },
  );

  it.runIf(nav)(
    'an entry left over above that of a link: one step back undoes the link, the page and the view below stay',
    async () => {
      const { b, back, show, gone, closed, goBack, depth } = await views();
      show('list');
      await tick();
      b.hash('x');
      show('one');
      show('two');
      await tick();
      gone('one');
      gone('two');
      await tick();
      expect(depth()).toBe(5);
      await goBack(); // over the two that were left over and the one of the link
      expect(depth()).toBe(2);
      expect(b.cur.href).not.toContain('#x');
      expect(closed).toEqual([]);
      expect(back).not.toHaveBeenCalled();
      await goBack();
      expect(closed).toEqual(['list']);
      await goBack();
      expect(back).toHaveBeenCalledTimes(1);
      expect(depth()).toBe(0);
    },
  );

  it.runIf(nav)(
    'the same with a view that has no entry yet: that view closes, the link stays',
    async () => {
      const { b, back, show, gone, closed, goBack, depth } = await views();
      b.hash('x');
      show('one');
      await tick();
      b.hash('y');
      show('two');
      await tick();
      gone('one');
      gone('two');
      await goBack(); // off the entry left over by 'two', and on over '#y'
      expect(depth()).toBe(3);
      b.push(b.cur.href); // an entry of the app's: the one left over below it is not taken over
      show('by itself');
      await tick();
      expect(depth()).toBe(4);
      await goBack();
      expect(closed).toEqual([]);
      expect(back).not.toHaveBeenCalled();
      await goBack();
      expect(closed).toEqual(['by itself']);
      expect(depth()).toBe(2);
    },
  );

  it.runIf(nav)('a router that replaces the state of our entries does not matter', async () => {
    const { b, back, show, closed, goBack, depth } = await views();
    b.api().history.replaceState({ router: 1 }, '');
    show('list');
    await tick();
    b.api().history.replaceState({ router: 2 }, '');
    show('chat');
    await tick();
    b.api().history.replaceState({ router: 3 }, '');
    await goBack();
    expect(closed).toEqual(['chat']);
    await goBack();
    expect(closed).toEqual(['chat', 'list']);
    expect(back).not.toHaveBeenCalled();
    await goBack();
    expect(back).toHaveBeenCalledTimes(1);
    expect(depth()).toBe(0);
  });

  describe('after a step back nothing is added before the user has touched the page', () => {
    it('a view that asks before it closes: the entries wait for the click', async () => {
      const { b, back, show, gone, closed, goBack, depth } = await views();
      show('editor', () => {
        closed.push('asked');
        show('question');
      });
      await tick();
      const len = b.entries.length;
      await goBack();
      expect(closed).toEqual(['asked']);
      expect(depth()).toBe(1); // the page, the editor and the question are open, on the page's entry
      expect(b.entries.length).toBe(len);
      b.touch('Escape'); // does not count for the browser
      expect(depth()).toBe(1);
      b.touch();
      expect(depth()).toBe(3);
      gone('question');
      gone('editor');
      await goBack();
      expect(back).toHaveBeenCalledTimes(1);
      expect(depth()).toBe(0);
    });

    it('a step back off the entry of a fragment link counts, too; following the link and our own steps do not', async () => {
      const { b, show, gone, goBack, depth } = await views();
      b.hash('x');
      show('by the link'); // opened by the app as it hears of the new fragment
      await tick();
      expect(depth()).toBe(3);
      gone('by the link');
      await tick();
      show('later');
      await tick();
      expect(depth()).toBe(3);
      gone('later');
      await tick();
      await goBack(); // over the entry left over and off '#x', onto the entry of the page
      show('by itself');
      await tick();
      expect(depth()).toBe(1);
      b.touch();
      expect(depth()).toBe(2);
    });

    it('a key counts like a click, and only the first one', async () => {
      const { b, show, goBack, depth } = await views();
      show('stubborn', () => undefined);
      await tick();
      await goBack();
      b.touch('a');
      expect(depth()).toBe(2);
      const { key } = b.cur;
      b.touch('b');
      expect(b.cur.key).toBe(key);
    });

    it('a second step back meanwhile closes the view opened last; the page stays open and keeps one entry', async () => {
      const { b, back, show, closed, goBack, depth } = await views();
      show('editor', () => show('question'));
      await tick();
      await goBack();
      await goBack();
      expect(closed).toEqual(['question']);
      expect(back).not.toHaveBeenCalled();
      expect(depth()).toBe(1); // none was left, so one is added all the same
      expect(b.cur.state).toEqual(ENTRY);
      b.touch();
      expect(depth()).toBe(2);
    });

    it('a view whose `back` throws: it and the page stay open, and the page keeps its entry', async () => {
      const { b, back, show, depth } = await views();
      show('broken', () => {
        throw new Error('broken');
      });
      await tick();
      // the errors shall reach the test and not the runner
      const errors: unknown[] = [];
      const caught = (f: () => void) => {
        try {
          f();
        } catch (e) {
          errors.push(e);
        }
      };
      const real = globalThis.setTimeout;
      const timers = vi.spyOn(globalThis, 'setTimeout');
      timers.mockImplementation(((f: () => void, ms?: number) =>
        real(() => caught(f), ms)) as typeof setTimeout);
      const pushed = b.n;
      for (let i = 1; i <= 3; i++) {
        b.navigate(true);
        b.idx--; // the step itself, the user's
        caught(() => b.pop());
        await tick();
        expect(errors.map(String)).toEqual(Array(i).fill('Error: broken'));
        expect(depth()).toBe(1);
        expect(back).not.toHaveBeenCalled();
      }
      if (nav) expect(b.n).toBe(pushed); // nothing that Chromium's button could skip
      timers.mockRestore();
    });

    describe('Back closes a view that has no entry yet: the page keeps one (wave 200)', () => {
      const TAB = 'https://app.example/?tab=2';
      /** A page with an address of its own, and views that open by themselves after a step back. */
      async function withoutEntry(guard?: (go: () => void) => void) {
        const v = await views(guard);
        if (nav) v.b.api().history.replaceState({ radNavi: 'page', tab: 2 }, '', TAB);
        v.show('list');
        await tick();
        await v.goBack();
        v.show('question');
        await tick();
        expect([v.closed, v.depth()]).toEqual([['list'], 1]);
        v.closed.length = 0;
        const { key } = v.b.cur;
        const pushed = v.b.n;
        /** The page stands on its entry; with the Navigation API it is the old one and nothing was added. */
        const kept = () => {
          expect(v.back).not.toHaveBeenCalled();
          expect(v.depth()).toBe(1);
          if (nav) expect([v.b.cur.key, v.b.cur.href, v.b.n]).toEqual([key, TAB, pushed]);
          else expect(v.b.cur.state).toEqual(ENTRY);
        };
        return { ...v, kept };
      }

      it('again and again; the last Back closes the page', async () => {
        const { back, show, closed, goBack, depth, kept } = await withoutEntry();
        for (let i = 1; i <= 3; i++) {
          await goBack();
          expect(closed).toHaveLength(i);
          kept();
          show('question');
          await tick();
        }
        await goBack();
        kept();
        await goBack();
        expect(back).toHaveBeenCalledTimes(1);
        expect(depth()).toBe(0);
      });

      it('it closes on the entry of the page, not on that of the wheel, and the guard is not asked', async () => {
        const guard = vi.fn();
        const { b, show, gone, goBack, kept } = await withoutEntry(guard);
        gone('question');
        const at: number[] = [];
        show('dialog', () => {
          at.push(b.idx);
          gone('dialog');
        });
        await tick();
        const { idx } = b;
        await goBack();
        expect(at).toEqual([idx]);
        kept();
        expect(guard).not.toHaveBeenCalled();
      });

      it.runIf(nav)(
        'its state stands in the address, so it goes with the one step and comes with the other: it closes all the same, and no other view',
        async () => {
          const { b, show, gone, goBack, closed, kept } = await withoutEntry();
          show('dialog');
          await tick();
          const follow = () => {
            if (b.cur.href !== TAB) gone('dialog');
            else show('dialog');
          };
          b.api().window.addEventListener('popstate', follow);
          await goBack();
          expect(closed).toEqual(['dialog']);
          kept();
          b.api().window.removeEventListener('popstate', follow);
        },
      );

      it.runIf(nav)('it has gone with the step: the view below it stays', async () => {
        const { b, show, gone, goBack, closed, kept } = await withoutEntry();
        show('dialog');
        await tick();
        b.api().window.addEventListener('popstate', () => gone('dialog'));
        await goBack();
        expect(closed).toEqual([]);
        kept();
      });

      it.runIf(nav)('another page has opened meanwhile: its view stays', async () => {
        const { b, setOpen, show, gone, closed, depth } = await withoutEntry();
        b.slow = true;
        b.api().history.back();
        await Promise.resolve();
        gone('question');
        setOpen('b');
        show('of b');
        for (let i = 0; i < 4; i++) await tick();
        expect(closed).toEqual([]);
        expect(depth()).toBe(1);
      });

      it.runIf(nav)('hidden meanwhile: it closes once the wheel is shown again', async () => {
        const { b, hide, showAgain, closed, kept } = await withoutEntry();
        b.slow = true;
        b.api().history.back();
        await Promise.resolve();
        hide();
        for (let i = 0; i < 3; i++) await tick();
        expect(closed).toEqual([]);
        showAgain();
        await tick();
        expect(closed).toEqual(['question']);
        kept();
      });

      it('a view that has an entry closes with one step, none of ours follows', async () => {
        const { b, show, gone, goBack, closed } = await withoutEntry();
        gone('question');
        b.touch();
        show('list');
        await tick();
        const steps = vi.spyOn(b, 'pop');
        await goBack();
        await tick();
        expect(closed).toEqual(['list']);
        expect(steps).toHaveBeenCalledTimes(1);
      });
    });
  });

  it('with a guard: several steps back close the views without asking, then the page is asked about, on an entry of its own', async () => {
    const states: unknown[] = [];
    let go = () => {};
    const { b, back, show, closed, goBack, depth } = await views((g) => {
      go = g;
      states.push(b.cur.state);
    });
    show('list');
    await tick();
    await goBack();
    expect(states).toEqual([]);
    show('list');
    b.touch();
    await tick();
    expect(depth()).toBe(2);
    await goBack(2);
    expect(closed).toEqual(['list', 'list']);
    const at = nav ? 2 : 1; // forward again to where the history stood, or on a new entry
    expect(states).toEqual([stateAt(at)]);
    expect(depth()).toBe(at);
    expect(back).not.toHaveBeenCalled();
    go();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
    expect(depth()).toBe(0);
  });

  it('hidden and shown again with a view open: nothing is added', async () => {
    const { b, show, gone, hide, showAgain, depth, closed, goBack } = await views();
    show('list');
    await tick();
    const len = b.entries.length;
    hide(); // the effects of the view are cleaned up with those of the hook
    gone('list');
    await tick();
    expect(depth()).toBe(2);
    show('list');
    showAgain();
    await tick();
    expect(depth()).toBe(2);
    expect(b.entries.length).toBe(len);
    await goBack();
    expect(closed).toEqual(['list']);
  });

  it.runIf(nav)(
    'a step back while hidden, with a view open: nothing closes, its entry waits for the click',
    async () => {
      const { b, show, gone, hide, showAgain, depth, closed, goBack, back } = await views();
      show('list');
      await tick();
      hide();
      gone('list');
      await goBack();
      expect(depth()).toBe(1);
      show('list');
      showAgain();
      await tick();
      expect(depth()).toBe(1);
      b.touch();
      expect(depth()).toBe(2);
      await goBack();
      expect(closed).toEqual(['list']);
      await goBack();
      expect(back).toHaveBeenCalledTimes(1);
    },
  );

  it.runIf(nav)(
    'the user goes back while our own step is on its way, and a page opens: its entry lies right above that of the app',
    async () => {
      const { b, setOpen, show, gone, depth } = await views(undefined, [
        'https://app.example/?r=0',
      ]);
      show('list');
      await tick();
      b.api().history.back();
      gone('list');
      setOpen(null); // closed in the app: our step, after the user's
      setOpen('b');
      await tick();
      expect(depth()).toBe(1);
      expect(b.cur.state).toEqual(ENTRY);
    },
  );

  it('unmounted: nothing listens any more, not to the browser and not to the views', async () => {
    const { b, hide, show } = await views();
    hide();
    for (const type of ['popstate', 'navigate', 'pointerdown', 'pointerup', 'click', 'keydown'])
      expect(b.of(type), type).toHaveLength(0);
    const tasks = vi.spyOn(globalThis, 'queueMicrotask');
    show('elsewhere');
    expect(tasks).toHaveBeenCalledTimes(1); // the one of the view itself
    tasks.mockRestore();
  });

  it('a stand-in for `navigation` that takes no listeners does not stop the wheel (wave 206)', () => {
    const { b, hide, show, setOpen } = setup(true);
    hide();
    const api = (globalThis as unknown as { navigation: object }).navigation;
    Object.assign(api, { addEventListener: undefined, removeEventListener: undefined });
    show();
    setOpen('a');
    expect(b.idx).toBe(2);
    hide();
    expect(b.of('popstate')).toHaveLength(0);
  });

  it('unmounted, the views before the hook: what they have told is not acted on any more', async () => {
    const { show, gone, hide, depth } = await views();
    show('list');
    await tick();
    gone('list');
    hide();
    await tick();
    expect(depth()).toBe(2);
  });

  it.each([1, 2])(
    'our own step back arrives while hidden: the page opened after the show has its entry (%i entries of the app added meanwhile)',
    async (more) => {
      const { b, base, setOpen, hide, showAgain, show, goBack, back, depth } = await views();
      show('list');
      await tick();
      setOpen(null); // the step is on its way
      hide();
      await tick();
      expect(depth()).toBe(0);
      for (let i = 0; i < more; i++) b.push('https://app.example/?r=' + i);
      showAgain();
      await tick();
      setOpen('b');
      expect(b.idx).toBe(base + more + 2); // the page and the view, still open
      await goBack(2);
      expect(back).toHaveBeenCalledTimes(1);
      expect(b.idx).toBe(base + more);
    },
  );

  it('unmounted with a view open: the history is left alone, and later views do not move it', async () => {
    const { show, gone, hide, depth } = await views();
    show('list');
    await tick();
    hide();
    gone('list');
    await tick();
    show('elsewhere');
    await tick();
    expect(depth()).toBe(2);
  });

  describe('wave 194: closing a view leaves the history alone, and what the browser counts as an input', () => {
    it('the state of the page entry replaced by a router: a view opened and closed in the app leaves the page open', async () => {
      const { b, back, show, gone, goBack, depth } = await views();
      b.api().history.replaceState({ router: 1 }, '');
      show('list');
      await tick();
      gone('list');
      await tick();
      expect(back).not.toHaveBeenCalled();
      await goBack();
      expect(back).toHaveBeenCalledTimes(1);
      expect(depth()).toBe(0);
    });

    it('the app moves on as it closes a view: its entry stays, before and after', async () => {
      const { b, show, gone, goBack, closed, back, depth } = await views();
      const push = (q: string) =>
        b.api().history.pushState({ router: q }, '', `https://app.example/?r=${q}`);
      show('list');
      await tick();
      gone('list');
      push('one');
      await tick();
      expect(b.cur.href).toContain('r=one');
      b.touch();
      show('list');
      await tick();
      push('two');
      gone('list');
      await tick();
      expect(b.cur.href).toContain('r=two');
      expect(depth()).toBe(5);
      expect([closed, back.mock.calls]).toEqual([[], []]);
      await goBack(); // undoes 'two'
      expect(b.cur.href).toContain('r=one');
      expect([closed, back.mock.calls]).toEqual([[], []]);
      if (!nav) return;
      await goBack(); // over the entry left over, undoes 'one'
      expect(b.cur.href).toContain('r=app');
      expect(back).not.toHaveBeenCalled();
      await goBack();
      expect(back).toHaveBeenCalledTimes(1);
      expect(depth()).toBe(0);
    });

    it('after a step back a view that opens by itself takes an entry left over, without a touch', async () => {
      const { b, show, gone, goBack, closed, depth } = await views();
      show('list');
      show('chat');
      await tick();
      gone('chat');
      await goBack();
      expect(closed).toEqual(['list']);
      const len = b.entries.length;
      show('by itself');
      await tick();
      expect([depth(), b.entries.length]).toEqual([2, len]);
      await goBack();
      expect(closed).toEqual(['list', 'by itself']);
      expect(depth()).toBe(1);
    });

    it('with a guard: off an entry left over the page keeps an entry, nothing is added', async () => {
      let go = () => {};
      const { b, back, show, gone, goBack, depth } = await views((g) => (go = g));
      show('list');
      await tick();
      gone('list');
      await tick();
      const at = nav ? 2 : 1; // forward again to the one left over, or on that of the page
      const { key } = b.entries[b.idx - 2 + at]!;
      const pushed = b.n;
      await goBack();
      expect([depth(), b.cur.key, b.n]).toEqual([at, key, pushed]);
      go();
      await tick();
      expect(back).toHaveBeenCalledTimes(1);
      expect(depth()).toBe(0);
    });

    it.runIf(nav)(
      'a step back onto an entry of the app or of a link: a view that opens then waits',
      async () => {
        const { b, show, goBack, depth } = await views();
        b.hash('x');
        b.hash('y');
        await goBack(); // onto '#x', which has no state
        show('by itself');
        await tick();
        expect(depth()).toBe(2);
        b.touch();
        expect(depth()).toBe(3);
      },
    );

    it('a step onto an entry of a router: the same, but not for a popstate that the router dispatches', async () => {
      const { b, show, goBack, depth } = await views();
      for (const router of [1, 2]) {
        b.push(b.cur.href + '#' + router);
        b.cur.state = { router };
      }
      b.of('popstate').forEach((l) => l({ isTrusted: false }));
      show('one');
      await tick();
      expect(depth()).toBe(4);
      await goBack(2);
      show('two');
      await tick();
      expect(depth()).toBe(2);
    });

    it('the listeners come before those of the app, and all go with the wheel', () => {
      const { b, hide } = setup(nav);
      const types = ['click', 'keydown', 'pointerdown', 'pointerup'];
      expect(b.captured.sort()).toEqual(types);
      expect(types.map((type) => b.of(type).length)).toEqual([1, 1, 1, 1]);
      hide();
      expect(types.map((type) => b.of(type).length)).toEqual([0, 0, 0, 0]);
    });

    it('a view opened in the very task in which the wheel goes: nothing is added after it', async () => {
      const { b, show, hide } = await views();
      const len = b.entries.length;
      show('list');
      hide();
      await tick();
      expect(b.entries.length).toBe(len);
    });

    it('two entries left over: two views that open one after the other take both', async () => {
      const { b, show, gone, goBack, closed, depth } = await views();
      const len = b.entries.length;
      for (let round = 0; round < 2; round++) {
        show('list');
        await tick();
        show('chat');
        await tick();
        expect([depth(), b.entries.length]).toEqual([3, len + 2]);
        gone('chat');
        gone('list');
        await tick();
      }
      show('list');
      await tick();
      await goBack();
      expect(closed).toEqual(['list']);
    });

    it('left over on either side of a link: a view that opens takes the upper one, and Back closes it before the link', async () => {
      const { b, back, show, gone, goBack, closed, depth } = await views();
      show('list');
      await tick();
      gone('list');
      await tick();
      b.hash('x');
      for (let round = 0; round < 2; round++) {
        show('chat');
        await tick();
        expect(depth()).toBe(4);
        if (round === 0) gone('chat');
        await tick();
      }
      await goBack();
      expect([closed, b.cur.href.endsWith('#x')]).toEqual([['chat'], true]);
      expect(back).not.toHaveBeenCalled();
    });

    it('two left over above a link: one Back undoes the link, the next closes the page', async () => {
      const { b, back, show, gone, goBack, depth } = await views();
      if (nav) b.api().history.replaceState({ router: 1 }, '');
      b.hash('x');
      show('list');
      show('chat');
      await tick();
      gone('chat');
      gone('list');
      await tick();
      expect(depth()).toBe(4);
      await goBack();
      expect([depth(), b.cur.href]).toEqual([1, 'https://app.example/?r=app']);
      expect(back).not.toHaveBeenCalled();
      b.touch();
      show('list');
      await tick();
      expect(b.cur.state).toEqual(stateAt(2, nav && { router: 1 })); // counted anew
      gone('list');
      await tick();
      await goBack();
      expect(back).toHaveBeenCalledTimes(1);
      expect(depth()).toBe(0);
    });

    it.runIf(nav)(
      'two steps back at once, over an entry left over, onto a link: a view that has no entry yet closes',
      async () => {
        const { b, back, show, gone, goBack, closed, depth } = await views();
        b.hash('x');
        show('list');
        await tick();
        gone('list');
        await tick();
        b.hash('y');
        b.hash('z');
        await goBack();
        show('by itself');
        await tick();
        expect(depth()).toBe(4); // it waits
        await goBack(2);
        expect([closed, depth()]).toEqual([['by itself'], 3]); // forward again to our topmost entry, below the links
        expect(back).not.toHaveBeenCalled();
      },
    );

    it('a step forward onto the entry of a view that Back has closed: the next Back closes the page, none does nothing', async () => {
      const { b, back, show, goBack, closed, depth } = await views();
      show('list');
      await tick();
      await goBack();
      expect(closed).toEqual(['list']);
      b.api().history.go(1);
      await tick();
      expect(depth()).toBe(2);
      expect(back).not.toHaveBeenCalled();
      await goBack();
      expect(back).toHaveBeenCalledTimes(1);
      expect(depth()).toBe(0);
    });

    it('the page closed and another one opened with a view in it, all after one touch: both get their entry', async () => {
      const { b, setOpen, show, depth } = await views();
      b.touch();
      setOpen(null);
      await tick();
      setOpen('b');
      show('list');
      await tick();
      expect(depth()).toBe(2);
    });

    it.runIf(nav)(
      'three pages quickly one after the other, the steps slow: the last one has its entry',
      async () => {
        const { b, setOpen, depth } = await views();
        const { length } = b.entries;
        setOpen(null);
        for (let i = 0; i < 20; i++) await undefined; // our step is done, its timer is not
        expect(depth()).toBe(0);
        b.slow = true;
        setOpen('b');
        setOpen(null);
        setOpen('c');
        for (let i = 0; i < 5; i++) await tick();
        expect([depth(), b.entries.length]).toEqual([1, length]);
      },
    );

    it.runIf(nav)('a step back by the user while ours is under way: the page stays', async () => {
      const { b, back, show, gone, depth } = await views();
      const wheel = b.idx - 1;
      b.hash('x');
      show('list');
      await tick();
      gone('list');
      await tick();
      const faster = () => {
        b.listeners['popstate'] = b.of('popstate').filter((l) => l !== faster);
        b.idx = wheel;
        b.pop();
      };
      b.of('popstate').push(faster); // comes right after the hook has begun its own
      b.api().history.go(-1);
      await tick();
      expect([back.mock.calls.length, depth()]).toEqual([0, 1]);
    });

    /** The page after a step back, with a view that has no entry yet. */
    async function waiting() {
      const v = await views();
      v.show('list');
      await tick();
      await v.goBack();
      v.show('by itself');
      await tick();
      expect(v.depth()).toBe(1);
      return v;
    }

    it.each([
      ['pointerdown', { pointerType: 'mouse', button: 2 }],
      ['pointerup', { pointerType: 'touch' }],
      ['click', {}],
      ['keydown', { key: 'a' }],
    ] as const)('%s of the user: the entry is added', async (type, e) => {
      const { b, depth } = await waiting();
      b.of(type).forEach((l) => l({ type, isTrusted: false, ...e }));
      expect(depth()).toBe(1);
      b.send(type, e);
      expect(depth()).toBe(2);
    });

    it('Shift, Esc and a finger that touches down do not count', async () => {
      const { b, depth } = await waiting();
      b.touch('Shift');
      b.touch('Escape');
      b.send('pointerdown', { pointerType: 'touch' });
      expect(depth()).toBe(1);
    });

    it.each(['altKey', 'metaKey'])(
      'a key with %s may be the step back itself: the entry waits for the next change',
      async (modifier) => {
        const { b, show, depth } = await waiting();
        b.send('keydown', { key: 'ArrowLeft', [modifier]: true });
        expect(depth()).toBe(1);
        show('another');
        await tick();
        expect(depth()).toBe(3);
      },
    );

    it('a touch in an iframe sends no event: the activation tells of it, once that of before the step is over', async () => {
      const userActivation = { isActive: true };
      vi.stubGlobal('navigator', { userActivation });
      const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
      const { show, depth } = await waiting(); // the step back came within the 5 s of an input before it
      now.mockReturnValue(5999);
      show('two');
      await tick();
      expect(depth()).toBe(1);
      now.mockReturnValue(6000);
      show('three');
      await tick();
      expect(depth()).toBe(4);
      now.mockRestore();
    });

    it('a browser that tells nothing of an activation: only the events count', async () => {
      vi.stubGlobal('navigator', {});
      const { show, depth } = await waiting();
      const now = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 6000);
      show('two');
      await tick();
      expect(depth()).toBe(1);
      now.mockRestore();
    });

    it('the same with no input before the step: any activation is a new one', async () => {
      const userActivation = { isActive: false };
      vi.stubGlobal('navigator', { userActivation });
      const { show, depth } = await waiting();
      show('two');
      await tick();
      expect(depth()).toBe(1);
      userActivation.isActive = true;
      show('three');
      await tick();
      expect(depth()).toBe(4);
    });

    it.runIf(nav)(
      'our step cancelled by the app: the entry stays, and the next page takes it over',
      async () => {
        const { b, setOpen, back, goBack, depth } = await views();
        b.blocked = true;
        setOpen(null);
        await tick();
        expect(depth()).toBe(1);
        b.blocked = false;
        const len = b.entries.length;
        setOpen('b');
        await tick();
        expect([depth(), b.entries.length]).toEqual([1, len]);
        await goBack();
        expect(back).toHaveBeenCalledTimes(1);
        expect(depth()).toBe(0);
      },
    );

    describe('the app changes the address while an entry is left over (wave 198)', () => {
      const tab = (b: FakeBrowser, n: number) =>
        b.api().history.replaceState(b.cur.state, '', `https://app.example/?tab=${n}`);

      it('the next view gets an entry of its own: Back closes the view and leaves the address alone', async () => {
        const { b, back, show, gone, goBack, closed, depth } = await views();
        show('list');
        await tick();
        gone('list');
        await tick();
        tab(b, 2);
        show('chat');
        await tick();
        expect(depth()).toBe(3);
        await goBack();
        expect([closed, b.cur.href]).toEqual([['chat'], 'https://app.example/?tab=2']);
        expect(back).not.toHaveBeenCalled();
        await goBack(); // over the one left over
        expect(back).toHaveBeenCalledTimes(1);
        expect(depth()).toBe(0);
      });

      it('changed and changed back, the entry is used again', async () => {
        const { b, show, gone, goBack, depth } = await views();
        const { href } = b.cur;
        show('list');
        await tick();
        gone('list');
        await tick();
        tab(b, 2);
        b.api().history.replaceState(b.cur.state, '', href);
        const pushed = b.n;
        show('chat');
        await tick();
        expect([depth(), b.n]).toEqual([2, pushed]);
        await goBack();
        expect(b.cur.href).toBe(href);
      });

      it('changed between two views: of the entries left over only the one above the change is used', async () => {
        const { b, show, gone, goBack, closed, depth } = await views();
        show('list');
        await tick();
        tab(b, 2);
        show('chat');
        await tick();
        gone('chat');
        gone('list');
        await tick();
        show('second chat');
        await tick();
        expect(depth()).toBe(3);
        show('third chat');
        await tick();
        expect(depth()).toBe(4);
        for (const names of [['third chat'], ['third chat', 'second chat']]) {
          await goBack();
          expect([closed, b.cur.href]).toEqual([names, 'https://app.example/?tab=2']);
        }
      });

      it.each([
        ['another address', tab],
        // (without the Navigation API our state tells our entry)
        ...(nav
          ? [
              [
                'a state of its own (wave 202)',
                (b: FakeBrowser, app: number) => b.api().history.replaceState({ app }, ''),
              ] as const,
            ]
          : []),
      ] as const)(
        'at most 40 entries for that, or the browser would drop that of the wheel: %s',
        async (_, replace) => {
          const { b, back, setOpen, show, gone, depth } = await views();
          for (let i = 0; i < 60; i++) {
            show('list');
            await tick();
            gone('list');
            await tick();
            replace(b, i);
          }
          expect(depth()).toBe(40);
          setOpen(null);
          await tick();
          expect(depth()).toBe(0);
          expect(back).not.toHaveBeenCalled();
        },
      );
    });

    // Wave 196: `{ ...history.state, … }` in the app's own `pushState` (nuqs does it)
    it.each([['another address', '&tab=2'], ...(nav ? [['the same address', '']] : [])])(
      'an entry of the app with a copy of our state (%s) is not taken for one of ours',
      async (_what, tab) => {
        const { b, back, show, gone, goBack, closed, depth } = await views();
        show('list');
        await tick();
        gone('list');
        await tick();
        const { history } = b.api();
        history.pushState({ ...stateAt(2), app: 1 }, '', b.cur.href + tab);
        const { key } = b.cur;
        for (let round = 0; round < 2; round++) {
          show('chat');
          await tick();
          expect(depth()).toBe(4);
          if (round === 0) gone('chat');
          await tick();
        }
        await goBack();
        expect([closed, b.cur.key]).toEqual([['chat'], key]);
        await goBack(); // undoes that of the app
        expect(depth()).toBe(2);
        expect(back).not.toHaveBeenCalled();
        await goBack();
        expect(back).toHaveBeenCalledTimes(1);
        expect(depth()).toBe(0);
      },
    );

    it.each(['BrowserBack', 'BrowserForward'])(
      'the key %s is itself a step in the history: the entry waits for the next change',
      async (key) => {
        const { b, show, depth } = await waiting();
        b.touch(key);
        expect(depth()).toBe(1);
        show('another');
        await tick();
        expect(depth()).toBe(3);
      },
    );
  });
});

// Routers keep their own fields in the state of an entry and read them when the history comes to it.
describe.each([true, false])('the state of a router (wave 196, Navigation API: %s)', (nav) => {
  it("written into the object given to pushState (Next.js): no entry of ours carries another route's", async () => {
    const { b, setOpen } = setup(nav);
    const { pushState } = history;
    history.pushState = (state: { route?: unknown }, title, url) => {
      if (state.route === undefined) state.route = history.state?.route;
      pushState(structuredClone(state), title, url);
    };
    const offs: Array<() => void> = [];
    for (const route of [1, 2]) {
      history.pushState({ route }, '', `https://app.example/team/${route}`);
      b.touch();
      setOpen('a');
      offs.push(registerLevel(() => offs.pop()!()));
      await tick();
      expect(b.cur.state).toEqual({ radNavi: 'page', level: 1, route });
      history.back();
      await tick();
      expect(b.cur.state).toEqual({ radNavi: 'page', route });
      setOpen(null);
      await tick();
      expect(b.cur.state).toEqual({ route });
    }
  });

  it('kept by every entry of ours, also by that of the page when a guard is asked', async () => {
    let go = () => {};
    const { b, back, setOpen } = setup(nav, (yes) => (go = yes));
    const router = { key: 'x', idx: 3, usr: null };
    b.cur.state = { ...router, level: 7 }; // (one of the app's own that has the name of ours)
    const base = b.idx;
    setOpen('a');
    const off = registerLevel(() => off());
    await tick();
    const states = () => b.entries.slice(base + 1).map((e) => e.state);
    expect(states()).toEqual([1, 2].map((depth) => stateAt(depth, router)));
    history.back();
    await tick();
    history.back();
    await tick();
    expect(back).not.toHaveBeenCalled();
    expect([b.idx, b.cur.state]).toEqual([base + 1, stateAt(1, router)]);
    go();
    expect(back).toHaveBeenCalledTimes(1);
  });
});

describe.each([true, false])(
  'what others do with the history (wave 204, Navigation API: %s)',
  (nav) => {
    // nuqs 2 leaves its name in the history. In the App Router of Next.js it wraps `pushState` and drops at an entry of
    // another one what it has not written yet (from 2.9.0 on not when the title is its own mark). Anywhere else ours goes
    // the usual way: wouter wraps `pushState` as well, to read the state of the entry.
    it.each([
      ['next/app', 'goes past its wrapper', 0],
      ['react,next/app,testing', 'goes past its wrapper', 0],
      ['react', 'is seen by the wrappers of others', 1],
    ])('nuqs (%s): our entry %s (wave 206)', async (adapters, _, seen) => {
      const { b, setOpen } = setup(nav);
      setOpen('a');
      const titles: string[] = [];
      const real = history.pushState;
      const pushState = (...entry: Parameters<History['pushState']>) => {
        titles.push(entry[1]);
        real(...entry);
      };
      vi.stubGlobal('History', {
        prototype: {
          pushState(this: History, ...entry: Parameters<History['pushState']>) {
            expect(this).toBe(history); // a browser throws for any other object
            pushState(...entry);
          },
        },
      });
      const wrapper = vi.fn(pushState);
      Object.assign(history, { nuqs: { adapters: adapters.split(',') }, pushState: wrapper });
      const off = registerLevel(() => off());
      try {
        await tick();
        expect([b.cur.state, wrapper.mock.calls.length]).toEqual([stateAt(2), seen]);
        // no title: Safari shows one in its list of entries
        expect(titles).toEqual(['']);
      } finally {
        off(); // a view left open would be one of every later test
      }
    });

    it('a router that dispatches a popstate of its own after its `pushState`: the page and its view stay, one Back undoes that', async () => {
      const { b, back, setOpen } = setup(nav);
      const closed = vi.fn(() => off());
      setOpen('a');
      const off = registerLevel(closed);
      await tick();
      b.push('https://app.example/?r=app&tab=2');
      b.of('popstate').forEach((l) => l({ isTrusted: false }));
      await tick();
      expect(closed).not.toHaveBeenCalled();
      history.back();
      await tick();
      expect(closed).not.toHaveBeenCalled();
      history.back();
      await tick();
      expect([closed.mock.calls.length, back.mock.calls.length]).toEqual([1, 0]);
      history.back();
      await tick();
      expect(back).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['no `isTrusted` at all (happy-dom)', undefined, 1],
      ['one that says a script has dispatched it', false, 0],
    ])('a step back whose popstate has %s (wave 206)', async (_, isTrusted, times) => {
      const { b, back, setOpen } = setup(nav);
      setOpen('a');
      await tick();
      b.pop = () => b.of('popstate').forEach((l) => l({ isTrusted }));
      history.back();
      await tick();
      expect(back).toHaveBeenCalledTimes(times);
    });
  },
);

describe('views without a page of the wheel (wave 192)', () => {
  it('no page open: no entry; one that opens then gets one for itself and for each of them', async () => {
    const { b, setOpen } = setup(true);
    const { idx } = b;
    const offs = [registerLevel(() => undefined), registerLevel(() => undefined)];
    await tick();
    expect(b.idx).toBe(idx);
    setOpen('a');
    expect(b.idx).toBe(idx + 3);
    offs.forEach((off) => off());
    setOpen(null);
    await tick();
    expect(b.idx).toBe(idx);
  });
});

// A reload keeps the entries and forgets the page: what is left of them is taken over when a page is open again.
describe.each([true, false])(
  'entries that have survived a reload (wave 192, Navigation API: %s)',
  (nav) => {
    /** The app's entry, then the page's and that of a view; the document has just been loaded on the last one. */
    const reloaded = () => {
      const s = setup(nav);
      const base = s.b.idx;
      s.b.push(s.b.cur.href);
      s.b.cur.state = stateAt(1);
      s.b.push(s.b.cur.href);
      s.b.cur.state = stateAt(2);
      return { ...s, base };
    };

    it('the page is open again without the view: the entry of the view is left over, one Back closes the page and takes both', async () => {
      const { b, base, back, setOpen } = reloaded();
      const len = b.entries.length;
      setOpen('a');
      await tick();
      expect(b.idx).toBe(base + 2);
      expect(b.entries.length).toBe(len);
      expect(back).not.toHaveBeenCalled();
      b.api().history.back();
      await tick();
      expect(back).toHaveBeenCalledTimes(1);
      expect(b.idx).toBe(base);
    });

    it('the effects run twice (StrictMode): the same', async () => {
      const { b, base, back, setOpen, hide, show } = reloaded();
      setOpen('a');
      hide();
      show();
      await tick();
      expect(b.idx).toBe(base + 2);
      b.api().history.back();
      await tick();
      expect(back).toHaveBeenCalledTimes(1);
      expect(b.idx).toBe(base);
    });

    it('the page is open again with the view: both entries are taken over, two Backs close them', async () => {
      const { b, base, back, setOpen } = reloaded();
      const closed = vi.fn(() => off());
      const off = registerLevel(closed);
      setOpen('a');
      await tick();
      expect(b.idx).toBe(base + 2);
      b.api().history.back();
      await tick();
      expect(closed).toHaveBeenCalledTimes(1);
      expect(back).not.toHaveBeenCalled();
      b.api().history.back();
      await tick();
      expect(back).toHaveBeenCalledTimes(1);
      expect(b.idx).toBe(base);
    });

    it('both taken over, two steps back at once: both close', async () => {
      const { b, base, back, setOpen } = reloaded();
      const closed = vi.fn(() => off());
      const off = registerLevel(closed);
      setOpen('a');
      await tick();
      b.api().history.go(-2);
      await tick();
      expect(closed).toHaveBeenCalledTimes(1);
      expect(back).toHaveBeenCalledTimes(1);
      expect(b.idx).toBe(base);
    });

    it('a view that opens takes the entry left over (StrictMode)', async () => {
      const { b, base, setOpen, hide, show } = reloaded();
      setOpen('a');
      hide();
      show();
      const len = b.entries.length;
      const closed = vi.fn(() => off());
      const off = registerLevel(closed);
      hide();
      show();
      await tick();
      expect([b.idx, b.entries.length]).toEqual([base + 2, len]);
      b.api().history.back();
      await tick();
      expect(closed).toHaveBeenCalledTimes(1);
      expect(b.idx).toBe(base + 1);
    });

    it('two entries left over: a view takes the lower one again after a Back', async () => {
      const { b, base, setOpen } = reloaded();
      b.push(b.cur.href);
      b.cur.state = stateAt(3);
      setOpen('a');
      const list = () => {
        const off = registerLevel(() => off());
      };
      list();
      await tick();
      expect(b.idx).toBe(base + 3);
      b.api().history.back(); // closes the list; its entry is left over
      await tick();
      b.touch();
      list();
      await tick();
      expect(b.idx).toBe(base + 2);
      b.api().history.back();
      await tick();
      expect(b.idx).toBe(base + 1);
    });

    // (without the Navigation API nothing tells the address of the entry below)
    it.runIf(nav)(
      'the app changed the address on the entry left over: the next view gets one of its own (wave 198)',
      async () => {
        const { b, base, setOpen } = reloaded();
        const href = (b.cur.href = 'https://app.example/?tab=2');
        setOpen('a');
        const closed = vi.fn(() => off());
        const off = registerLevel(closed);
        await tick();
        expect(b.idx).toBe(base + 3);
        b.api().history.back();
        await tick();
        expect(closed).toHaveBeenCalledTimes(1);
        expect(b.cur.href).toBe(href);
      },
    );

    it.runIf(nav)(
      'the app had changed the address of the page before the view opened: the entry left over is used again (wave 198)',
      async () => {
        const { b, base, setOpen } = reloaded();
        for (const e of b.entries.slice(-2)) e.href = 'https://app.example/?tab=2';
        setOpen('a');
        const off = registerLevel(() => {});
        await tick();
        expect(b.idx).toBe(base + 2);
        off();
      },
    );

    it('no page open again: nothing is touched', async () => {
      const { b, base } = reloaded();
      b.pop();
      await tick();
      expect(b.idx).toBe(base + 2);
    });
  },
);

it('a page and a view open from the start of a prerendered document: both get their entry when the visit begins (wave 192)', async () => {
  const { b, setOpen } = setup(true, undefined, [], true);
  const off = registerLevel(() => off());
  setOpen('a');
  await tick();
  expect(b.entries.length).toBe(1);
  expect(b.cur.state).toBeNull();
  b.visit();
  expect(b.entries.map((e) => e.state)).toEqual([null, stateAt(1), stateAt(2)]);
  off();
  setOpen(null);
  await tick();
  expect(b.idx).toBe(0);
});

/**
 * An app that keeps the open state of its views in React, in the address or in the state of the entry (as `replace` of a
 * router does; 'entry with ours': the router keeps the other fields of that state; 'address alone': the app leaves the state). `hears`: its router is told of a step
 * before the wheel or after it; `tasks`: so long it takes to render.
 */
type Place =
  'React' | 'address' | 'address alone' | 'entry' | 'entry with ours' | 'entry of its own';
/** With an entry of its own a view closes with a step back, or with `replace`. One place for all views, or for each its own. */
type Router = [Place | Record<string, Place | 'replaced entry'>, 'before' | 'after', number];
const inReactOnly = ['editor', 'dialog'];
let leaveApp = () => {};
afterEach(() => {
  leaveApp();
  vi.useRealTimers();
});
async function routed(
  [where, hears, tasks]: Router,
  /**
   * The views of the page, in the order of its components: what Back calls. The state of an editor and of a dialog is
   * always in React, unless each view has its place.
   */
  backs: (set: (name: string, on: boolean) => void) => Record<string, () => void>,
  /** Each view has a component that is always there, or one that is mounted anew whenever the view opens. */
  stays = true,
  /** 'untold': it does not tell the user's steps from those of a script (Firefox). */
  nav: boolean | 'untold' = true,
  /** With an entry of its own: so long after its `back` a view goes back in the history. */
  slowly = 0,
) {
  const guard = {
    ask: undefined as ((go: () => void) => void) | undefined,
    /** An effect of the app on the open state of a view that has gone, whoever closed it. */
    vanished: (_name: string) => {},
  };
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  const s = setup(!!nav, (go) => (guard.ask ? guard.ask(go) : go()));
  const { b } = s;
  b.slow = true; // a step of ours takes longer than a quick router
  b.byUser = false;
  const { history } = b.api();
  let popped = 0;
  const inReact = new Set<string>();
  const placeOf = (name: string) =>
    typeof where === 'object' ? where[name]! : inReactOnly.includes(name) ? 'React' : where;
  const stored = (name: string) => {
    const place = placeOf(name);
    if (place === 'React') return inReact.has(name);
    if (place === 'entry' || place === 'entry with ours')
      return !!(b.cur.state as Record<string, unknown> | null)?.[name];
    return b.cur.href.includes(`&${name}`);
  };
  const shown = new Map<string, () => void>();
  /** Views that the app does not show any more. */
  const lost = new Set<string>();
  const render = () => {
    for (const [name, back] of Object.entries(views)) {
      if ((stored(name) && !lost.has(name)) === shown.has(name)) continue;
      shown.get(name)?.();
      if (shown.delete(name)) {
        guard.vanished(name);
        continue;
      }
      const component = (components[name] ??= mounted(back));
      shown.set(name, stays ? component() : registerLevel(back));
    }
  };
  const set = (name: string, on: boolean) => {
    queueMicrotask(render);
    const place = placeOf(name);
    if (place === 'React') return void inReact[on ? 'add' : 'delete'](name);
    if (on && (place === 'entry of its own' || place === 'replaced entry'))
      return history.pushState(b.cur.state, '', `${b.cur.href}&${name}`);
    if (place === 'entry of its own') return void setTimeout(() => history.back(), slowly);
    if (place === 'entry with ours') {
      const { [name]: _, ...others } = b.cur.state as Record<string, unknown>;
      return history.replaceState(on ? { ...others, [name]: 1 } : others, '');
    }
    if (place === 'entry') {
      // the state is the router's own, the mark of ours is gone from it
      const names = Object.keys(views).filter((n) => (n === name ? on : stored(n)));
      return history.replaceState(Object.fromEntries(names.map((n) => [n, 1])), '');
    }
    const to = b.cur.href.replace(`&${name}`, '') + (on ? `&${name}` : '');
    if (place === 'address alone') return history.replaceState(b.cur.state, '', to);
    // a route passes the state of the app on
    const {
      radNavi: _,
      level: _1,
      radNaviOwn: _2,
      ...kept
    } = stateAt(1, b.cur.state) as Record<string, unknown>;
    const state = place === 'replaced entry' && Object.keys(kept).length > 0 ? kept : null;
    history.replaceState(state, '', to);
  };
  const views = backs(set);
  const components: Record<string, () => () => void> = {};
  const router = async () => {
    for (let i = 0; i < tasks; i++) await later();
    render();
  };
  const listen = () => {
    b.listeners['popstate'] = b.of('popstate').filter((l) => l !== router);
    b.of('popstate')[hears === 'before' ? 'unshift' : 'push'](router);
  };
  listen();
  leaveApp = () => shown.forEach((gone) => gone());
  // like a browser: `window.event`, and the microtasks of one listener, in which React renders, before the next listener
  b.pop = async () => {
    if (++popped > 600) return; // the test shall fail and not hang
    const event = { type: 'popstate', isTrusted: true, state: b.cur.state };
    for (const l of [...b.of('popstate')]) {
      Object.assign(window, { event });
      l(event);
      for (let i = 0; i < 9; i++) await undefined;
    }
    Object.assign(window, { event: undefined });
  };
  const settled = async () => void (await vi.advanceTimersByTimeAsync(50));
  s.back.mockImplementation(() => {
    inReact.clear();
    queueMicrotask(() => s.setOpen(null));
  });
  s.setOpen('a');
  await settled();
  return {
    ...s,
    showAgain: s.show,
    guard,
    lost,
    set,
    /** How many `popstate` there have been. */
    pops: () => popped,
    settled,
    shown: () => [...shown.keys()].join('+'),
    /**
     * The page opens again by itself (`rememberKey`) after a reload of the document, or after the user has gone to another
     * route and back; `kept`: views that the app opens again although their state stands in React; `tapped`: the wheel shows,
     * and the user opens the page.
     */
    again: async (how: 'reload' | 'another route', kept: string[] = [], tapped = false) => {
      s.hide();
      for (const name of [...shown.keys()]) {
        shown.get(name)!();
        shown.delete(name);
      }
      for (const name of Object.keys(components)) delete components[name];
      runner.refs = [];
      runner.effects = [];
      inReact.clear();
      kept.forEach((name) => inReact.add(name));
      if (how === 'another route') {
        b.push('https://app.example/?r=other');
        b.idx--;
      }
      if (tapped) {
        s.setOpen(null);
        b.touch();
      }
      render();
      s.setOpen('a');
      listen();
      await settled();
    },
    /** The user opens or closes a view. */
    press: async (name: string, on = true) => {
      b.touch();
      set(name, on);
      await settled();
    },
    /** What is open after every one of these steps in the history; '-': not even the page. */
    steps: async (...steps: number[]) => {
      const seen: string[] = [];
      for (const d of steps) {
        b.byUser = nav === true;
        history.go(d);
        b.byUser = false;
        await settled();
        seen.push(s.back.mock.calls.length > 0 ? '-' : [...shown.keys()].join('+'));
      }
      return seen;
    },
  };
}

/** What is open after each of so many Backs, with a touch before every one of them. */
const touched = async ({ b, steps }: Awaited<ReturnType<typeof routed>>, times: number) => {
  const seen: string[] = [];
  for (let i = 0; i < times; i++) {
    b.touch();
    seen.push(...(await steps(-1)));
  }
  return seen;
};

/** Two views mounted in one commit, the second inside the first; what it returns closes both. */
function nested(outer: () => void, inner: () => void) {
  const both = [outer, inner].map((back) => {
    const own: typeof runner = { ...runner, refs: [], effects: [], pending: [] };
    const others = { ...runner };
    Object.assign(runner, own, { ri: 0, ei: 0 });
    useInnerLevel(true, back);
    Object.assign(runner, others);
    return own;
  });
  both.reverse(); // the effects of each kind run in the inner one first
  for (const i of [0, 1, 2])
    for (const own of both) {
      const others = { ...runner };
      Object.assign(runner, own);
      own.pending[i]!();
      Object.assign(runner, others);
    }
  return () => both.forEach((own) => own.effects.forEach((e) => e.cleanup?.()));
}

/** A mounted component with one view; the call opens that, and what it returns closes it again. */
function mounted(back: () => void) {
  const own = { ...runner, refs: [], effects: [] };
  const render = (isOpen: boolean) => {
    const others = { ...runner };
    Object.assign(runner, own, { ri: 0, ei: 0, pending: [] });
    useInnerLevel(isOpen, back);
    runner.pending.forEach((effect) => effect());
    Object.assign(runner, others);
  };
  render(false);
  return () => {
    render(true);
    return () => render(false);
  };
}

/** The question of `canLeave`: it is not asked again before its answer, and what Back closes is a "no". */
async function asking(router: Router, name = 'question', stays = false, nav = true) {
  let waiting = false;
  const backs = (set: (name: string, on: boolean) => void) => ({
    list: () => set('list', false),
    [name]: () => {
      waiting = false;
      set(name, false);
    },
  });
  const app = await routed(router, backs, stays, nav);
  app.guard.ask = () => {
    if (!waiting) app.set(name, true);
    waiting = true;
  };
  return app;
}

// Real routers differ in the three points, and every one of them has once been wrong while the others were right.
const ROUTERS: Router[] = [
  ['React', 'before', 0],
  ...(['address', 'entry', 'entry with ours'] as const).flatMap((where) =>
    (['before', 'after'] as const).flatMap((hears) =>
      [0, 1, 2, 30].map((tasks): Router => [where, hears, tasks]),
    ),
  ),
];
// ... and so do the two forms of a view: its component is always there, or mounted whenever the view opens.
describe.each(ROUTERS.flatMap((r) => [true, false].map((stays) => [...r, stays] as const)))(
  'the state of the views in the %s, a router that hears a step %s the wheel and renders %i tasks later (wave 202), components always there: %s',
  (...[where, hears, tasks, stays]) => {
    const router: Router = [where, hears, tasks];
    it('a list: Back closes it, then the page', async () => {
      const { press, steps } = await routed(
        router,
        (set) => ({ list: () => set('list', false) }),
        stays,
      );
      await press('list');
      expect(await steps(-1, -1)).toEqual(['', '-']);
    });

    if (router[0] !== 'React')
      it('a list above a chat: Back, Forward and Back close the list alone', async () => {
        const { press, steps } = await routed(
          router,
          (set) => ({
            chat: () => set('chat', false),
            list: () => set('list', false),
          }),
          stays,
        );
        await press('chat');
        await press('list');
        expect(await steps(-1, 1, -1, -1, -1)).toEqual(['chat', 'chat+list', 'chat', '', '-']);
      });

    if (router[0] !== 'React')
      it('a list: Back, Forward and Back close it, not the page', async () => {
        const { press, steps } = await routed(
          router,
          (set) => ({
            list: () => set('list', false),
          }),
          stays,
        );
        await press('list');
        expect(await steps(-1, 1, -1, -1)).toEqual(['', 'list', '', '-']);
      });

    it('a list closed with its own button does not come back: Back closes the page', async () => {
      const { press, steps } = await routed(
        router,
        (set) => ({ list: () => set('list', false) }),
        stays,
      );
      await press('list');
      await press('list', false);
      expect(await steps(-1)).toEqual(['-']);
    });

    it('a list closed with its own button above a chat: Back closes the chat (one that renders later or hears the step after the wheel shows both once more: up to two Backs more)', async () => {
      const { press, steps } = await routed(
        router,
        (set) => ({
          chat: () => set('chat', false),
          list: () => set('list', false),
        }),
        stays,
      );
      await press('chat');
      await press('list');
      await press('list', false);
      const atOnce = router[0] === 'React' || (router[1] === 'before' && router[2] === 0);
      expect(await steps(-1, -1, -1)).toEqual(atOnce ? ['', '-', '-'] : ['list', 'chat', '']);
    });

    it('the question of a guard: every other Back closes it, nothing is added to the history', async () => {
      const { steps, b } = await asking(router, 'question', stays);
      const before = [b.cur.key, b.n];
      expect(await steps(-1, -1, -1, -1, -1)).toEqual(['question', '', 'question', '', 'question']);
      expect([b.cur.key, b.n]).toEqual(before);
    });

    it('the app takes a question that vanishes for a "no": after one with its button the next question is there for a "yes"', async () => {
      const { guard, set, press, steps, settled, back } = await routed(
        router,
        (set) => ({ question: () => set('question', false) }),
        stays,
      );
      let yes: (() => void) | undefined;
      guard.ask = async (go) => {
        yes = go;
        for (let i = 0; i <= tasks; i++) await later(); // as long as the step before it takes to be rendered
        set('question', true);
      };
      guard.vanished = () => (yes = undefined);
      expect(await steps(-1)).toEqual(['question']);
      await press('question', false);
      expect(await steps(-1)).toEqual(['question']);
      yes!();
      await settled();
      expect(back).toHaveBeenCalledTimes(1);
    });

    it('a list closed with its own button, then the question of a guard, a dialog in React: every other Back closes that', async () => {
      const { press, steps } = await asking(router, 'dialog', stays);
      await press('list');
      await press('list', false);
      expect(await steps(-1, -1, -1, -1)).toEqual(['dialog', '', 'dialog', '']);
    });

    it('a list closed with its own button, then an editor that asks: Back closes the question, not the editor', async () => {
      const { press, steps } = await routed(
        router,
        (set) => ({
          list: () => set('list', false),
          editor: () => set('question', true),
          question: () => set('question', false),
        }),
        stays,
      );
      await press('list');
      await press('list', false);
      await press('editor');
      const [asks, open] = ['editor+question', 'editor'];
      expect(await steps(-1, -1, -1, -1)).toEqual([asks, open, asks, open]);
    });

    it('an editor whose `back` opens a question: every other Back closes the question, never the editor', async () => {
      const { press, steps, b } = await routed(
        router,
        (set) => ({
          editor: () => set('question', true),
          question: () => set('question', false),
        }),
        stays,
      );
      await press('editor');
      const [asks, open] = ['editor+question', 'editor'];
      const { n } = b;
      expect(await steps(-1, -1, 1, -1, -1)).toEqual([asks, open, open, asks, open]);
      expect(b.n).toBe(n);
      await steps(-1);
      await press('question', false); // its own button; the entry below still has it in its address or its state
      expect(await steps(-1, -1, -1)).toEqual([asks, open, asks]);
    });

    it('a question whose `back` leads elsewhere: one Back goes there', async () => {
      const { guard, set, steps, b, hide } = await routed(
        router,
        (set) => ({
          question: () => {
            set('question', false);
            b.push('https://app.example/?r=other');
            hide(); // the other route takes the wheel off
          },
        }),
        stays,
      );
      guard.ask = () => set('question', true);
      const { idx } = b;
      await steps(-1, -1);
      expect([b.cur.href, b.idx]).toEqual(['https://app.example/?r=other', idx + 1]);
    });
  },
);

// The link of a dialog adds an entry (`push`), and closing it goes back over that one: until wave 206 the wheel answered
// that step with one forward to its own entry, the `back` of the dialog with the next one back, and so on for ever.
describe.each(
  ([true, 'untold', false] as const).flatMap((nav) =>
    (['before', 'after'] as const).flatMap((hears) =>
      [0, 1, 2, 30].flatMap((tasks) =>
        [true, false].map((stays) => [nav, hears, tasks, stays] as const),
      ),
    ),
  ),
)(
  'views with an entry of their own, closed with a step back (wave 206, Navigation API: %s, a router that hears a step %s the wheel and renders %i tasks later, components always there: %s)',
  (nav, hears, tasks, stays) => {
    const router: Router = ['entry of its own', hears, tasks];

    it('a list: Back closes it, then the page', async () => {
      const { press, steps } = await routed(
        router,
        (set) => ({ list: () => set('list', false) }),
        stays,
        nav,
      );
      await press('list');
      expect(await steps(-1, -1)).toEqual(['', '-']);
    });

    it('a list closed with its own button: Back closes the page', async () => {
      const { press, steps, shown } = await routed(
        router,
        (set) => ({ list: () => set('list', false) }),
        stays,
        nav,
      );
      await press('list');
      await press('list', false);
      expect(shown()).toBe('');
      expect(await steps(-1)).toEqual(['-']);
    });

    it.each(['editor', 'page'])('a question about the %s, closed with its button', async (of) => {
      const { guard, press, steps, set, shown, pops } = await routed(
        router,
        (set) => ({
          editor: () => set('question', true),
          question: () => set('question', false),
        }),
        stays,
        nav,
      );
      guard.ask = () => set('question', true);
      const open = of === 'editor' ? 'editor' : '';
      if (open) await press('editor');
      for (let i = 0; i < 3; i++) {
        expect(await steps(-1)).toEqual([open ? 'editor+question' : 'question']);
        await press('question', false);
        expect(shown()).toBe(open);
      }
      // from the user's step on ours answers that of the `back`; Chromium has told whose it was, so the second one ends it
      const editor = nav === 'untold' ? 44 : nav ? 14 : 12;
      expect(pops()).toBe(open ? editor : nav ? 12 : 9);
    });

    // What the README recommends. Without `sure` the step of the button would ask once more: it is one like the user's.
    it.each([
      ['a step back', ['-']],
      ['`replace`', ['', '-']], // one Back does nothing visible
    ])('a form asks, and its button "Discard" closes it with %s', async (how, after) => {
      let sure = false;
      const close = (set: (name: string, on: boolean) => void) => {
        if (how === 'a step back') return set('form', false);
        history.replaceState(null, '', 'https://app.example/?r=app');
        set('dialog', false); // renders
      };
      const { press, steps, set, shown, settled, b } = await routed(
        router,
        (set) => ({
          form: () => (sure ? close(set) : set('dialog', true)),
          dialog: () => set('dialog', false),
        }),
        stays,
        nav,
      );
      await press('form');
      expect(await steps(-1)).toEqual(['form+dialog']);
      b.touch();
      sure = true;
      set('dialog', false);
      close(set);
      await settled();
      expect(shown()).toBe('');
      expect(await steps(...after.map(() => -1))).toEqual(after);
    });
  },
);

// The entry of a dialog that a link has opened looks like one of ours once the wheel has forgotten which are its own.
describe.each(
  ([true, 'untold', false] as const).flatMap((nav) =>
    [true, false].map((stays) => [nav, stays] as const),
  ),
)(
  'the page opens again by itself with a view that has an entry of its own (wave 210, Navigation API: %s, components always there: %s)',
  (nav, stays) => {
    const open = (slowly = 0) =>
      routed(
        ['entry of its own', 'before', 0],
        (set) => ({
          chat: () => set('chat', false),
          list: () => set('list', false),
        }),
        stays,
        nav,
        slowly,
      );

    it.each([
      ['at once', 'reload', 0, false],
      ['after 300 ms', 'reload', 300, false],
      ['at once', 'reload', 0, true],
      ['at once', 'another route', 0, false],
      ['after 300 ms', 'another route', 300, false],
      ['at once', 'another route', 0, true],
    ] as const)(
      'its `back` goes back %s (%s, %i, touched: %s): one Back closes it with one step more, the next one the page',
      async (_, how, slowly, touched) => {
        const { b, back, press, steps, pops, settled, shown, again } = await open(slowly);
        const base = b.idx - 1;
        await press('list');
        await again(how);
        expect(shown()).toBe('list');
        if (touched) b.touch();
        const before = pops();
        await steps(-1);
        for (let i = 0; i < 20; i++) await settled();
        expect([shown(), pops() - before]).toEqual(['', 2]);
        expect(back).not.toHaveBeenCalled();
        expect(await steps(-1)).toEqual(['-']);
        expect(b.idx).toBe(base);
      },
    );

    // As after a reload on the second step of a form with a route for every step: the page and its view get new entries there.
    it.each([
      [0, false],
      [300, false],
      [0, true],
    ])(
      'the document is loaded on the entry of the view, above which none is ours yet (its `back` goes back after %i ms, the user opens the page: %s)',
      async (slowly, tapped) => {
        const { b, back, steps, pops, settled, shown, again } = await open(slowly);
        b.push('https://app.example/?r=app&list');
        await again('reload', [], tapped);
        b.touch(); // with the view open: that does not tell whose the entry below is
        expect(shown()).toBe('list');
        const before = pops();
        await steps(-1);
        for (let i = 0; i < 400; i++) await settled();
        expect([shown(), back.mock.calls.length]).toEqual(['', 0]);
        // known limit: with nobody to tell the user's steps it takes longer to be sure
        expect(pops() - before).toBe({ true: 5, untold: 43, false: 23 }[`${nav}`]);
      },
    );

    it('a link on the wheel leads to a page and its view at once, after another page has been open', async () => {
      const { b, back, set, setOpen, steps, pops, settled, shown } = await open();
      b.touch();
      expect(await steps(-1)).toEqual(['-']);
      back.mockClear();
      b.touch();
      set('list', true);
      setOpen('b');
      await settled();
      expect(shown()).toBe('list');
      const before = pops();
      await steps(-1);
      for (let i = 0; i < 20; i++) await settled();
      expect([shown(), back.mock.calls.length]).toEqual(['', 0]);
      expect(pops() - before).toBe({ true: 5, untold: 43, false: 23 }[`${nav}`]); // as above
    });
  },
);

it.each(
  ([true, 'untold', false] as const).flatMap((nav) =>
    (['reload', 'another route'] as const).map((how) => [nav, how] as const),
  ),
)(
  'a view of many stages that opens again with the page: each Back goes one back (wave 210, Navigation API: %s, %s)',
  async (nav, how) => {
    let stage = 21;
    const { b, press, steps, again } = await routed(
      ['React', 'before', 0],
      (set) => ({ wizard: () => void (--stage === 0 && set('wizard', false)) }),
      true,
      nav,
    );
    await press('wizard');
    await again(how, ['wizard']);
    const seen: Array<[string, number]> = [];
    while (seen.length < 21) seen.push([(await steps(-1))[0]!, stage]);
    expect(seen).toEqual(Array.from({ length: 21 }, (_, i) => [i < 20 ? 'wizard' : '', 20 - i]));
    expect(await steps(-1)).toEqual(['-']);
    expect(b.cur.href).toBe('https://app.example/?r=app');
  },
);

// A view closed with its own button leaves its entry, and the form on a route of its own lies above that: until wave 212 the
// wheel took the entry of the app's between them for one of its own after a reload, and the second Back closed the form.
describe.each(
  ([true, 'untold', false] as const).flatMap((nav) =>
    (['reload', 'another route'] as const).flatMap((how) =>
      [true, false].map((stays) => [nav, how, stays] as const),
    ),
  ),
)(
  'entries of the app between ours when the page opens again (wave 212, Navigation API: %s, %s, components always there: %s)',
  (nav, how, stays) => {
    it.each([0, 1, 2])(
      'a form of three stages over %i views that were closed in the app: each Back goes one stage back, the last one closes the page',
      async (closed) => {
        let stage = 3;
        const app = await routed(
          ['entry of its own', 'before', 0],
          (set) => ({
            form: () => void (--stage === 0 && set('form', false)),
            editor: () => set('editor', false),
            dialog: () => set('dialog', false),
          }),
          stays,
          nav,
        );
        const base = app.b.idx - 1;
        const views = ['editor', 'dialog'].slice(0, closed);
        for (const name of views) await app.press(name);
        for (const name of views) await app.press(name, false);
        await app.press('form');
        await app.again(how);
        expect(await touched(app, 2)).toEqual(['form', 'form']);
        expect(stage).toBe(1);
        expect(await touched(app, 2)).toEqual(['', '-']);
        expect([app.b.idx, app.b.cur.href]).toEqual([base, 'https://app.example/?r=app']);
      },
    );

    it.each([
      ['', []],
      [' and a dialog that was closed in the app', ['dialog']],
    ])(
      'a form on a route of its own over an editor that is gone with the reload%s: the form asks at every Back',
      async (_, closed) => {
        const app = await routed(
          ['entry of its own', 'before', 0],
          (set) => ({
            editor: () => set('editor', false),
            form: () => set('dialog', true),
            dialog: () => set('dialog', false),
          }),
          stays,
          nav,
        );
        await app.press('editor');
        for (const name of closed) for (const on of [true, false]) await app.press(name, on);
        await app.press('form');
        await app.again(how);
        expect(app.shown()).toBe('form');
        const seen = [];
        for (let i = 0; i < 3; i++) {
          seen.push(...(await touched(app, 1)));
          await app.press('dialog', false);
        }
        expect(seen).toEqual(Array(3).fill('form+dialog'));
      },
    );

    it('a route for each of two stages and a dialog over them, gone with the reload: no Back passes a stage', async () => {
      const app = await routed(
        ['entry of its own', 'before', 0],
        (set) => ({
          one: () => set('one', false),
          two: () => set('two', false),
          dialog: () => set('dialog', false),
        }),
        stays,
        nav,
      );
      for (const name of ['one', 'two', 'dialog']) await app.press(name);
      await app.again(how);
      expect(await touched(app, 3)).toEqual(['one', '', '-']);
    });

    /** A list in React, a form of two stages on a route of its own over it, and a view inside that which opens with it. */
    const form = async () => {
      const app = await routed(
        ['entry of its own', 'before', 0],
        (set) => {
          let stage = 2;
          return {
            editor: () => set('editor', false),
            form: () => void (--stage === 0 && set('form', false)),
            dialog: () => set('dialog', false),
          };
        },
        stays,
        nav,
      );
      await app.press('editor');
      app.set('form', true);
      await app.press('dialog');
      expect(app.shown()).toBe('editor+form+dialog');
      return app;
    };

    it('a view in the form that is open from its start: each Back closes that or goes one stage back (wave 214)', async () => {
      const app = await form();
      await app.again(how, ['dialog']);
      expect(app.shown()).toBe('form+dialog');
      expect(await touched(app, 4)).toEqual(['form', 'form', '', '-']);
    });

    it('the same when a Back had closed that view before: as many entries as views, but not theirs (wave 214)', async () => {
      const app = await form();
      expect(await touched(app, 1)).toEqual(['editor+form']);
      await app.again(how, ['dialog']);
      expect(await touched(app, 4)).toEqual(['form', 'form', '', '-']);
    });

    it('a list that opens with the page under the form, and again after: its entry is used again, so one step of ours follows at most (wave 214)', async () => {
      const app = await routed(
        ['entry of its own', 'before', 0],
        (set) => ({
          editor: () => set('editor', false),
          form: () => set('form', false),
        }),
        stays,
        nav,
      );
      app.setOpen(null);
      await app.settled();
      app.b.touch();
      app.set('editor', true);
      await Promise.resolve();
      app.setOpen('a'); // in one commit
      await app.settled();
      await app.press('form');
      await app.again(how, ['editor']);
      expect(app.shown()).toBe('editor+form');
      const before = app.pops();
      expect(await touched(app, 1)).toEqual(['editor']);
      expect(app.pops() - before).toBe(2);
      expect(await touched(app, 2)).toEqual(['', '-']);
    });
  },
);

describe.each([true, false])(
  'the entries after a reload with one of the app between ours (wave 214, Navigation API: %s)',
  (nav) => {
    /** A list in React, closed or not at the reload, and a form on a route of its own over it with a view inside that. */
    const views = (on: (name: string, open: boolean) => void) => ({
      editor: () => on('editor', false),
      form: () => on('form', false),
      dialog: () => on('dialog', false),
    });
    it.each([
      ['a view inside the form, whose entry a Back has taken', ['dialog'], ['form']],
      ['that and the list', ['editor', 'dialog'], ['editor+form']],
    ])(
      'what is missing waits for a touch, a Back closes a view without: %s',
      async (_, open, then) => {
        // an entry added now, without an input since the reload, would make Chromium's Back button leave the app
        const { b, press, again, steps, shown, set } = await routed(
          ['entry of its own', 'before', 0],
          views,
          true,
          nav,
        );
        await press('editor');
        set('form', true);
        await press('dialog');
        b.touch();
        await steps(-1);
        const added = b.n;
        await again('reload', open);
        expect(shown()).toBe(`${then[0]}+dialog`);
        expect(b.n - added).toBe(nav ? 0 : open.length); // other browsers skip nothing
        expect(await steps(-1)).toEqual(then);
      },
    );

    it.each(['has closed with an earlier reload', 'has opened with the page and was closed'])(
      'the entry of a list that %s is left over when the next list, which used it, has gone as well',
      async (how) => {
        let stage = 2;
        const app = await routed(
          ['entry of its own', 'before', 0],
          (on) => ({ ...views(on), form: () => void (--stage === 0 && on('form', false)) }),
          true,
          nav,
        );
        app.setOpen(null);
        await app.settled();
        app.b.touch();
        app.set('editor', true);
        await Promise.resolve();
        app.setOpen('a');
        await app.settled();
        if (how.includes('reload')) await app.again('reload');
        else await app.press('editor', false);
        await app.press('editor');
        await app.press('form');
        await app.press('dialog');
        await app.again('reload', ['dialog']);
        expect(await touched(app, 4)).toEqual(['form', 'form', '', '-']);
      },
    );

    it('a view that waited for its entry after a reload was there before the next one', async () => {
      const app = await routed(
        ['entry of its own', 'before', 0],
        (on) => ({ ...views(on), second: () => on('second', false) }),
        true,
        nav,
      );
      await app.press('form');
      await app.press('dialog');
      app.b.touch();
      await app.steps(-1);
      await app.again('reload', ['dialog']);
      await app.press('second'); // the touch brings the entry of the dialog
      await app.again('reload', ['dialog']);
      const before = app.pops();
      expect(await app.steps(-1)).toEqual(['form+dialog']);
      expect(app.pops() - before).toBe(2);
    });

    it('a jump over the entry of a view that has gone with the reload closes the form only, also with a list closed before', async () => {
      const app = await routed(['entry of its own', 'before', 0], views, true, nav);
      await app.press('editor');
      await app.press('editor', false);
      await app.press('form');
      await app.press('dialog');
      await app.again('reload');
      // over the entry of the dialog, which is left over, and that of the form
      expect(await app.steps(-2)).toEqual(['']);
    });

    it('a list that has opened with the page and is not there again keeps its entry to itself', async () => {
      const { b, press, again, steps, set, setOpen, settled } = await routed(
        ['entry of its own', 'before', 0],
        views,
        true,
        nav,
      );
      setOpen(null);
      await settled();
      b.touch();
      set('editor', true);
      await Promise.resolve();
      setOpen('a');
      await settled();
      await press('form');
      await again('reload');
      const added = b.n;
      await press('dialog');
      expect(b.n - added).toBe(1);
      expect(await steps(-1)).toEqual(['form']);
    });
  },
);

/** The first stage of a form stands in the address already when the page opens; each stage has an entry of its own. */
describe.each([
  [true, true],
  [true, false],
  [false, true],
  [false, false],
])(
  'the entries of stages with routes, the first one loaded by its address (wave 214, Navigation API: %s, touched: %s)',
  (nav, touched) => {
    const start = async () => {
      const app = await routed(
        ['entry of its own', 'before', 0],
        (set) => ({
          first: () => set('first', false),
          second: () => set('second', false),
          dialog: () => set('dialog', false),
        }),
        true,
        nav,
      );
      app.setOpen(null);
      await app.settled();
      if (touched) app.b.touch();
      app.set('first', true);
      await Promise.resolve();
      app.setOpen('a');
      await app.settled();
      if (!touched) app.b.touch();
      await app.settled();
      return app;
    };
    /** What a Back closes after a reload, and how many `popstate` it takes: one step, and one of the view itself. */
    const back = async ({ b, steps, pops }: Awaited<ReturnType<typeof start>>) => {
      b.touch();
      const before = pops();
      return [...(await steps(-1)), pops() - before];
    };

    it('the entry of the first one is its own after a reload, too', async () => {
      const app = await start();
      await app.press('second');
      await app.again('reload');
      expect(await back(app)).toEqual(['first', 2]);
      const added = app.b.n;
      await app.press('dialog');
      expect(app.b.n - added).toBe(1); // it has found none left over
    });

    it('also when the page was loaded anew on the first one before', async () => {
      const app = await start();
      await app.again('reload');
      await app.press('second');
      await app.again('reload');
      expect(await back(app)).toEqual(['first', 2]);
      const added = app.b.n;
      await app.press('dialog');
      expect(app.b.n - added).toBe(1);
    });

    it('also with a dialog in React over the second one, which has gone: it is the entry of that which is left over', async () => {
      const app = await start();
      await app.press('second');
      await app.press('dialog');
      await app.again('reload');
      const added = app.b.n;
      await app.press('dialog');
      expect(app.b.n - added).toBe(0);
      expect(await back(app)).toEqual(['first+second', 1]);
      expect(await back(app)).toEqual(['first', 2]);
    });
  },
);

it.each([true, false])(
  'a list that has opened with the page is closed, and the app adds an entry: the next view gets one of its own above that (wave 214, Navigation API: %s)',
  async (nav) => {
    const { b, setOpen } = setup(nav);
    b.touch();
    const list = registerLevel(() => {});
    setOpen('a');
    await tick();
    expect(b.cur.state).toMatchObject({ level: 1 });
    list();
    await tick();
    b.push('https://app.example/?r=app&tab=2');
    b.touch();
    const added = b.n;
    const chat = registerLevel(() => chat());
    await tick();
    expect(b.n - added).toBe(1);
    chat();
  },
);

it.each([true, false])(
  'the state of an entry tells the addresses of ours only without the Navigation API (wave 214, %s)',
  async (nav) => {
    const { b, press } = await routed(
      ['entry of its own', 'before', 0],
      (set) => ({ form: () => set('form', false) }),
      true,
      nav,
    );
    await press('form');
    const { radNaviOwn } = b.cur.state as { radNaviOwn: object[] };
    expect(radNaviOwn).toHaveLength(2);
    expect(JSON.stringify(radNaviOwn).includes('https:')).toBe(!nav);
    for (const e of radNaviOwn) expect('href' in e).toBe(!nav);
  },
);

// The hook reads the open views when it is mounted, before they are in their order: those inside a view come first.
it.each([true, false])(
  'a form and a view inside it open from the start, and the first step takes a list in the address away: the inner one closes (wave 214, Navigation API: %s)',
  async (nav) => {
    const closed: string[] = [];
    const list = registerLevel(() => closed.push('list'));
    leaveApp = nested(
      () => closed.push('form'),
      () => closed.push('inner'),
    );
    const { b, setOpen } = setup(nav);
    setOpen('a');
    await tick();
    b.of('popstate').unshift(list);
    b.pop = () => {
      const event = { type: 'popstate', isTrusted: true, state: b.cur.state };
      for (const l of [...b.of('popstate')]) (Object.assign(window, { event }), l(event));
      Object.assign(window, { event: undefined });
    };
    b.touch();
    b.api().history.back();
    await tick();
    expect(closed).toEqual(['inner']);
  },
);

// One view of many stages in the address, each set with `replace`; the page opens again with it (a reload).
it.each([true, false])(
  'a folder in the address, Back after a reload without a touch (wave 214, Navigation API: %s)',
  async (nav) => {
    const { b, press, again, steps } = await routed(
      ['address', 'before', 0],
      (set) => ({
        'dir=': () => {
          const { href } = b.cur;
          if (href.endsWith('=a')) set('dir=a', false);
          else b.api().history.replaceState(null, '', href.slice(0, -1));
        },
      }),
      true,
      nav,
    );
    const dir = () => b.cur.href.split('dir=')[1] ?? '';
    await press('dir=');
    for (const name of 'abc') b.api().history.replaceState(null, '', b.cur.href + name);
    await again('reload');
    const back = async () => (await steps(-1), dir());
    expect(dir()).toBe('abc');
    // known limit without it: `back` changes the address of the new entry, and the next step shows that of the one below
    expect([await back(), await back(), await back()]).toEqual(
      nav ? ['ab', 'a', ''] : ['ab', 'ab', 'ab'],
    );
    if (nav) return;
    b.touch();
    expect(await back()).toBe('a');
  },
);

it('entries whose keys are others by now: what the state tells of ours does not count (wave 212)', async () => {
  const app = await routed(['entry of its own', 'before', 0], (set) => ({
    form: () => set('form', false),
  }));
  await app.press('form');
  app.b.entries.forEach((e) => (e.key = `new ${e.key}`));
  await app.again('reload');
  expect(await app.steps(-1, -1)).toEqual(['', '-']);
});

// Known limit: Chromium loads the document again at every step onto an entry of a restored session, without a popstate, and
// tells of these entries the same as when the user comes back from another site, where they have to be taken over.
it('a restored session: the page opens again at every Back, what stood in React is gone and nobody is asked (wave 214)', async () => {
  const { b, press, again, guard, shown, back } = await routed(['React', 'before', 0], (set) => ({
    dialog: () => set('dialog', false),
  }));
  guard.ask = vi.fn();
  await press('dialog');
  await again('reload', ['dialog']);
  expect([shown(), b.n, b.idx]).toEqual(['dialog', 4, 3]);
  b.idx--;
  await again('reload');
  expect([shown(), b.n, b.idx]).toEqual(['', 4, 2]);
  expect(back).not.toHaveBeenCalled();
  expect(guard.ask).not.toHaveBeenCalled();
});

// WebKit throws a `SecurityError` at too many calls in a short time; thrown on from an effect, React took the whole tree down.
it.each([true, false])(
  'a `pushState` that throws: the page and its view stay, their entries come with the next input (wave 216, Navigation API: %s)',
  async (nav) => {
    const { b, setOpen, back } = setup(nav);
    const base = b.idx;
    const { pushState } = history;
    history.pushState = () => {
      throw new DOMException(
        'Attempt to use history.pushState() more than 100 times',
        'SecurityError',
      );
    };
    expect(() => setOpen('a')).not.toThrow();
    const closed = vi.fn(() => off());
    const off = registerLevel(closed);
    await tick();
    expect(b.idx).toBe(base);
    history.pushState = pushState;
    b.touch();
    await tick();
    expect(b.idx).toBe(base + 2);
    history.back();
    await tick();
    expect([closed, back].map((f) => f.mock.calls.length)).toEqual([1, 0]);
    history.back();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
  },
);

// Known limit, also in `v0.2.0`: as many views as before, so nobody notices that it is another one.
it('a form with a route of its own that takes the place of a list in React: it has no entry of its own and closes unasked (wave 216)', async () => {
  const { press, set, shown, settled, steps, b } = await routed(
    [{ list: 'React', form: 'entry of its own', question: 'React' }, 'before', 0],
    (set) => ({
      list: () => set('list', false),
      form: () => set('question', true),
      question: () => set('question', false),
    }),
  );
  await press('list');
  b.touch();
  set('form', true);
  set('list', false); // in one commit
  await settled();
  expect(shown()).toBe('form');
  b.touch();
  expect(await steps(-1)).toEqual(['']);
});

it('a wizard that opens again with the page: a step of a script between two of the user, none with a touch, goes one stage back like them (wave 212)', async () => {
  let stage = 5;
  const { b, press, steps, again, settled, shown } = await routed(
    ['React', 'before', 0],
    (set) => ({
      wizard: () => void (--stage === 0 && set('wizard', false)),
    }),
  );
  await press('wizard');
  await again('reload', ['wizard']);
  const seen: Array<[string, number]> = [];
  for (const byUser of [true, false, true, false, true]) {
    if (byUser) await steps(-1);
    else b.api().history.back();
    await settled();
    seen.push([shown(), stage]);
  }
  expect(seen).toEqual([
    ['wizard', 4],
    ['wizard', 3],
    ['wizard', 2],
    ['wizard', 1],
    ['', 0],
  ]);
});

// React Router's `useBlocker` goes forward again after every step to another route; without the Navigation API that had no end.
it.each(['untold', false] as const)(
  'a blocker of the app takes back every step that the `back` of a view makes: it comes to an end (wave 212, Navigation API: %s)',
  async (nav) => {
    const form = vi.fn(() => void setTimeout(() => b.api().history.back()));
    // the blocked steps render nothing: the view stands in React as long as they are
    const { b, press, steps, pops, settled } = await routed(
      ['React', 'before', 0],
      () => ({ form }),
      true,
      nav,
    );
    b.push('https://app.example/form');
    b.of('popstate').unshift(() => {
      if (!b.cur.href.endsWith('/form')) setTimeout(() => b.api().history.go(1));
    });
    await press('form');
    await steps(-1);
    for (let i = 0; i < 700; i++) await settled();
    expect(pops()).toBeLessThan(500); // the stand-in stops at 600
    const calls = form.mock.calls.length;
    b.touch();
    await steps(-1);
    expect(form.mock.calls.length).toBeGreaterThan(calls); // a touch starts it anew
  },
);

// happy-dom does not tell whose an event is: until wave 212 one that a test of the app's dispatches with `state: null` was a Back.
it.each(
  [true, false].flatMap((nav) =>
    [null, undefined, { key: 'router' }].map((state) => [nav, state] as const),
  ),
)(
  'a popstate without `isTrusted` tells nothing by its state (wave 212, Navigation API: %s, state %j)',
  async (nav, state) => {
    const { b, back, setOpen } = setup(nav);
    setOpen('a');
    await tick();
    b.of('popstate').forEach((l) => l({ type: 'popstate', state }));
    await tick();
    expect(back).not.toHaveBeenCalled();
    b.pop = () => b.of('popstate').forEach((l) => l({ type: 'popstate', state: b.cur.state }));
    b.api().history.back();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
  },
);

// The Pages Router of Next.js takes an entry with its fields for its own and writes its state anew, before the wheel hears.
it.each([true, false].flatMap((nav) => [true, false].map((stays) => [nav, stays] as const)))(
  'a router that replaces the state of our entries at every step: Back closes a list again and again, then the page (wave 210, Navigation API: %s, components always there: %s)',
  async (nav, stays) => {
    const { b, press, steps } = await routed(
      ['React', 'after', 0],
      (set) => ({ list: () => set('list', false) }),
      stays,
      nav,
    );
    b.of('popstate').unshift(() => {
      if (b.cur.state) b.cur.state = { url: '/', as: '/', options: {} };
    });
    for (let i = 0; i < 4; i++) {
      await press('list');
      expect(await steps(-1)).toEqual(['']);
    }
    expect(await steps(-1)).toEqual(['-']);
  },
);

it('a jump from the page past an entry of the app to one of ours that a reload has left dead closes the page', async () => {
  const { b, back, setOpen } = setup(true);
  b.push(b.cur.href);
  b.cur.state = stateAt(1);
  const dead = b.idx;
  b.push('https://app.example/?r=app&tab=2');
  setOpen('a');
  await tick();
  expect(b.idx).toBe(dead + 2);
  b.api().history.go(-2);
  await tick();
  expect([b.idx, back.mock.calls.length]).toEqual([dead, 1]);
});

it.each([true, false])(
  'a router that gives the entry of a fragment link a state before the wheel hears of it: no step back, a view gets its entry at once (Navigation API: %s)',
  async (nav) => {
    const { b, setOpen } = setup(nav);
    setOpen('a');
    b.of('popstate').unshift(() => (b.cur.state ??= { key: 'router' }));
    b.hash('x');
    const { idx } = b;
    const off = registerLevel(() => undefined);
    await tick();
    const now = b.idx;
    off();
    expect(now).toBe(idx + 1);
  },
);

it.each([true, false])(
  'a popstate that does not hand over the state (Navigation API: %s): it is read from the history',
  async (nav) => {
    const { b, back, setOpen } = setup(nav);
    setOpen('a');
    const list = vi.fn(() => off());
    const off = registerLevel(list);
    await tick();
    b.pop = () => b.of('popstate').forEach((l) => l({ isTrusted: true }));
    b.api().history.back();
    await tick();
    expect([list.mock.calls.length, back.mock.calls.length]).toEqual([1, 0]);
    b.api().history.back();
    await tick();
    expect(back).toHaveBeenCalledTimes(1);
  },
);

// Two limits, both without a touch: so many steps, whatever they do, and so many that find the same view open once more.
it.each(['untold', false] as const)(
  'an editor that asks: Back opens and closes the question a hundred times, and it starts again with a touch (Navigation API: %s)',
  async (nav) => {
    const backs: Parameters<typeof routed>[1] = (set) => ({
      editor: () => set('question', true),
      question: () => set('question', false),
    });
    const { b, press, steps } = await routed(['React', 'before', 0], backs, true, nav);
    await press('editor');
    const { idx } = b;
    const asks = ['editor+question', 'editor'];
    expect(await steps(...Array(98).fill(-1))).toEqual(Array(49).fill(asks).flat());
    expect(b.idx).toBe(idx - 1); // the entry of the page; that of the view comes with the next touch
    b.touch();
    // the hundredth is the first that nothing follows: it stays on the entry below that of the page
    await steps(...Array(99).fill(-1));
    expect(b.idx).toBe(idx - 1);
    await steps(-1);
    expect(b.idx).toBe(idx - 2);
  },
);

it.each(['untold', false] as const)(
  'a "no" of `canLeave` holds a hundred steps back without a touch, and as many again after one (Navigation API: %s)',
  async (nav) => {
    const { b, back, guard, steps } = await routed(['React', 'before', 0], () => ({}), true, nav);
    guard.ask = vi.fn();
    const { idx } = b;
    await steps(...Array(98).fill(-1));
    b.touch();
    await steps(...Array(99).fill(-1));
    b.touch();
    expect(b.idx).toBe(idx); // so the count has not come to its end
    await steps(...Array(100).fill(-1));
    expect([b.idx, back.mock.calls.length]).toEqual([idx - 1, 0]);
    expect(guard.ask).toHaveBeenCalledTimes(297);
    await steps(-1);
    expect(b.idx).toBe(idx - 2);
  },
);

// A known limit (README, "A view with a route of its own"): the entry of the app's went with the first Back.
it.each(
  [true, 'untold', false].flatMap((nav) => ['asks', 'has stages'].map((what) => [nav, what])),
)(
  'a view with a route of its own that asks or has stages: the second Back without a touch closes it altogether (Navigation API: %s, it %s)',
  async (nav, what) => {
    const form = vi.fn();
    const { b, guard, press, set, steps } = await routed(
      ['entry of its own', 'before', 0],
      (set) => ({
        form: () => (form(), what === 'asks' && set('dialog', true)),
        dialog: () => set('dialog', false),
      }),
      true,
      nav as boolean | 'untold',
    );
    guard.vanished = (name) => name === 'form' && set('dialog', false); // the question stands in it
    await press('form');
    const first = what === 'asks' ? 'form+dialog' : 'form';
    expect(await steps(-1, -1, -1)).toEqual([first, '', '-']);
    expect(form).toHaveBeenCalledTimes(1);
    expect(b.cur.href).toBe('https://app.example/?r=app');
  },
);

describe.each([true, 'untold', false] as const)(
  'a view that is open after its `back` as before (wave 208, Navigation API: %s)',
  (nav) => {
    /** A view with so many stages (folders, a wizard): its `back` goes one back in it. */
    const tree = (stages: number) => {
      let stage = stages;
      const back = (set: (name: string, on: boolean) => void) => () => {
        if (--stage === 0) set('tree', false);
      };
      return { back, stage: () => stage };
    };
    const down = (from: number) => Array.from({ length: from }, (_, i) => from - 1 - i);

    it.each([
      ['alone', 2, false],
      ['alone', 21, false],
      ['over a chat', 21, false],
      ['alone, after a click of the user on Back', 21, true],
      ['alone, on the page beside the first, after a click of the user on Back', 21, true],
      ['over a chat, after a click of the user on Back', 21, true],
    ] as const)('many stages, %s (%i): each Back goes one back', async (where, stages, clicked) => {
      const { back, stage } = tree(stages);
      const { b, press, steps, settled, setOpen } = await routed(
        ['React', 'before', 0],
        (set) => ({ chat: () => set('chat', false), tree: back(set) }),
        true,
        nav,
      );
      if (where.includes('beside')) {
        b.touch();
        setOpen('b');
      }
      const chat = where.startsWith('over') ? ['chat'] : [];
      if (chat[0]) await press('chat');
      await press('tree');
      const seen: Array<[string, number]> = [];
      const step = async () => seen.push([(await steps(-1))[0]!, stage()]);
      if (clicked) await step();
      // the steps of a script from now on
      const user = b.navigate;
      b.navigate = (_, type) => user(false, type);
      while (seen.length < stages) await step();
      const closed = chat[0] ?? '';
      const open = [...chat, 'tree'].join('+');
      expect(seen).toEqual(down(stages).map((n) => [n ? open : closed, n]));
      expect(await steps(...chat.map(() => -1), -1)).toEqual([...chat.map(() => ''), '-']);
      await settled();
      expect(b.cur.href).toBe('https://app.example/?r=app');
    });

    it('one that refuses: the page stays for 22 steps of a script, the next one leaves the app; those of the user it always does', async () => {
      const { b, press, steps } = await routed(
        ['React', 'before', 0],
        () => ({ editor: () => {} }),
        true,
        nav,
      );
      await press('editor');
      const { idx } = b;
      if (nav === true)
        expect(await steps(...Array(110).fill(-1))).toEqual(Array(110).fill('editor'));
      b.touch();
      const user = b.navigate;
      b.navigate = (_, type) => user(false, type);
      await steps(...Array(21).fill(-1));
      expect(b.idx).toBe(idx - 1);
      await steps(-1);
      expect(b.idx).toBe(idx - 2);
    });

    it.each([
      ['', false],
      [', after a click on a link, which Firefox does tell', true],
    ])('over a list that a link has opened%s: seven stages, then the list', async (_, told) => {
      const { back } = tree(7);
      const { b, press, steps } = await routed(
        ['entry of its own', 'before', 0],
        (set) => ({
          list: () => set('list', false),
          dialog: () => back((_, on) => set('dialog', on))(),
        }),
        true,
        nav,
      );
      if (told) b.navigate(true, 'push');
      await press('list');
      await press('dialog');
      const open = 'list+dialog';
      const seen = await steps(...Array(9).fill(-1));
      if (nav) return expect(seen).toEqual([...Array(6).fill(open), 'list', '', '-']);
      // without the Navigation API no step goes forward: the third Back takes the entry of the list, as in wave 198
      expect(seen).toEqual([open, open, ...Array(5).fill('dialog'), '', '-']);
    });

    it.each([
      ['by itself', () => {}, 20],
      [
        'with a click that a script makes',
        (b: FakeBrowser) => b.send('click', { isTrusted: false }),
        20,
      ],
      ['with a key that is no touch for the browser', (b: FakeBrowser) => b.touch('Escape'), 30],
      [
        'with a click in happy-dom, which does not say whose it is',
        (b: FakeBrowser) => b.send('click', { isTrusted: undefined }),
        30,
      ],
    ])(
      'closed by Back and opened again %s, again and again: each Back closes it',
      async (_, how, times) => {
        const { b, press, steps, set, settled } = await routed(
          ['React', 'before', 0],
          (set) => ({ list: () => set('list', false) }),
          true,
          nav,
        );
        await press('list');
        for (let i = 0; i < times; i++) {
          expect(await steps(-1)).toEqual(['']);
          how(b);
          set('list', true);
          await settled();
        }
        expect(await steps(-1, -1)).toEqual(['', '-']);
      },
    );
  },
);

it.each([
  ['untold', ''],
  ['untold', ', after a click on a link, which Firefox does tell'],
  [false, ''],
] as const)(
  'an editor that refuses: twenty Backs after every touch leave the page on its own entry (waves 206 and 208, Navigation API: %s%s)',
  async (nav, link) => {
    const refuses = () => ({ editor: () => {} });
    const { b, press, steps } = await routed(['React', 'before', 0], refuses, true, nav);
    if (link) for (const type of ['push', 'replace']) b.navigate(true, type);
    await press('editor');
    const { idx } = b;
    for (let i = 0; i < 5; i++) {
      expect(await steps(...Array(20).fill(-1))).toEqual(Array(20).fill('editor'));
      expect(b.idx).toBe(idx - 1);
      b.touch();
      expect(b.idx).toBe(idx);
    }
  },
);

// The question goes with the entry of its state, or the wheel closes it: its Back is no step of the editor's `back`.
describe.each(ROUTERS)(
  'an editor that asks, Back again and again without a touch (wave 206, the state of its question in the %s, a router that hears a step %s the wheel and renders %i tasks later)',
  (...router) => {
    it.each(
      (['untold', false] as const).flatMap((nav) =>
        [true, false].map((stays) => [nav, stays] as const),
      ),
    )(
      'Navigation API: %s, components always there: %s: the question opens and closes, the editor stays',
      async (nav, stays) => {
        const { b, press, steps } = await routed(
          router,
          (set) => ({
            editor: () => set('question', true),
            question: () => set('question', false),
            dialog: () => set('dialog', false),
          }),
          stays,
          nav,
        );
        const href = 'https://app.example/?r=before';
        b.entries.unshift(
          ...Array.from({ length: 9 }, (_, i) => ({ href, state: null, key: `b${i}` })),
        );
        b.idx += 9;
        await press('editor');
        await steps(-1);
        await press('dialog'); // over the question
        expect(await steps(-1)).toEqual(['editor+question']);
        expect(await steps(...Array(12).fill(-1))).toEqual(
          Array(6).fill(['editor', 'editor+question']).flat(),
        );
      },
    );
  },
);

// Whatever the `back` of a view does: it never keeps the history going, and the user is not held on the page for ever.
describe.each(
  ([true, 'untold', false] as const).flatMap((nav) =>
    [true, false].flatMap((stays) => [true, false].map((asks) => [nav, stays, asks] as const)),
  ),
)(
  'a `back` that goes back itself comes to an end (wave 206, Navigation API: %s, components always there: %s, a guard that does the same: %s)',
  (nav, stays, asks) => {
    const goBack = () => history.back();
    let app: Awaited<ReturnType<typeof routed>>;
    type Backs = Parameters<typeof routed>[1];
    it.each<[string, Backs, number, number]>([
      ['goes back and closes nothing', () => ({ editor: goBack }), 43, 23],
      ['does so late', () => ({ editor: () => void setTimeout(goBack, 300) }), 43, 23],
      [
        'clicks its own button, which goes back',
        () => ({
          editor: () => {
            app.b.send('pointerdown', { pointerType: 'mouse', isTrusted: false });
            app.b.send('click', { isTrusted: false });
            goBack();
          },
        }),
        43,
        23,
      ],
      [
        'clicks its own button, which goes back, in happy-dom, which does not say whose the click is',
        () => ({
          editor: () => {
            app.b.send('click', { isTrusted: undefined });
            goBack();
          },
        }),
        199,
        101,
      ],
      ['goes back twice', () => ({ editor: () => [1, 2].forEach(goBack) }), 45, 45],
      [
        'opens another view that opens this one again',
        (set) => ({
          editor: () => (set('editor', false), set('dialog', true), goBack()),
          dialog: () => (set('dialog', false), set('editor', true), goBack()),
        }),
        199,
        101,
      ],
    ])('one that %s', async (_, backs, most, without) => {
      app = await routed(['React', 'before', 0], backs, stays, nav);
      const { b, guard, press, settled, pops } = app;
      if (asks) guard.ask = goBack;
      // enough entries below for a run that leaves the page to go on
      const href = 'https://app.example/?r=before';
      b.entries.unshift(
        ...Array.from({ length: 300 }, (_, i) => ({ href, state: null, key: `b${i}` })),
      );
      b.idx += 300;
      await press('editor');
      b.byUser = nav === true;
      history.back();
      b.byUser = false;
      for (let i = 0; i < 200; i++) await settled();
      const n = pops();
      expect(n).toBe(nav ? most : without);
      for (let i = 0; i < 20; i++) await settled();
      expect(pops()).toBe(n);
    });
  },
);

describe('a view that has gone with the address closes when it is there again, and no other one (wave 202)', () => {
  const ROUTER: Router = ['address', 'before', 1];

  /** Back takes the question off, and the app does not show it again although its address is back. */
  async function waiting(stays = false) {
    const closed: string[] = [];
    const app = await routed(
      ROUTER,
      (set) => {
        const back = (name: string) => () => {
          closed.push(name);
          set(name, false);
        };
        return { question: back('question'), list: back('list'), editor: back('editor') };
      },
      stays,
    );
    if (stays) for (const on of [true, false]) await app.press('list', on); // its component is there from now on
    app.guard.ask = () => app.set('question', true);
    expect(await app.steps(-1)).toEqual(['question']);
    app.lost.add('question');
    expect(await app.steps(-1)).toEqual(['']);
    expect(closed).toEqual([]);
    const again = async () => {
      app.lost.clear();
      app.set('question', true); // as it still is: the app renders
      await app.settled();
    };
    return { ...app, closed, again };
  }

  it('however long the router takes', async () => {
    const { again, closed, shown } = await waiting();
    await again();
    expect([closed, shown()]).toEqual([['question'], '']);
  });

  it('also when the app opens and closes another view by itself before that (wave 204)', async () => {
    const { again, closed, set, settled, shown } = await waiting(true);
    for (const on of [true, false]) {
      set('list', on);
      await settled();
    }
    expect(closed).toEqual([]);
    await again();
    expect([closed, shown()]).toEqual([['question'], '']);
  });

  it('only once', async () => {
    const { again, closed, shown } = await waiting();
    await again();
    await again();
    expect([closed, shown()]).toEqual([['question'], 'question']);
  });

  it.each<[string, (app: Awaited<ReturnType<typeof waiting>>) => unknown]>([
    ['the user has touched the page', ({ b }) => b.touch()],
    [
      'the user has gone back and forward',
      ({ guard, steps }) => {
        guard.ask = () => {};
        return steps(-1);
      },
    ],
    [
      'another page was open meanwhile',
      ({ setOpen }) => {
        setOpen('b');
        setOpen('a');
      },
    ],
    [
      'the wheel was hidden meanwhile',
      ({ hide, showAgain }) => {
        hide();
        showAgain();
      },
    ],
  ])('not once %s', async (_, meanwhile) => {
    const app = await waiting();
    await meanwhile(app);
    await app.again();
    expect([app.closed, app.shown()]).toEqual([[], 'question']);
  });

  it('the views that are open when the wheel is shown again count, too', async () => {
    const { press, steps, hide, showAgain } = await routed(['address', 'before', 0], (set) => ({
      list: () => set('list', false),
    }));
    await press('list');
    expect(await steps(-1, 1)).toEqual(['', 'list']); // the entry below has not the address of the list any more
    hide();
    showAgain();
    expect(await steps(-1, -1)).toEqual(['', '-']);
  });

  it.each([
    ['one step', false, -1],
    ['a jump past the entry of the wheel', true, -2],
  ])('not a view that the app opens by itself after %s', async (_, asks, jump) => {
    const { guard, press, set, steps, settled, shown } = await routed(
      ['address', 'before', 0],
      (set) => ({
        list: () => set('list', false),
        question: () => set('question', false),
      }),
    );
    guard.ask = () => set('question', true);
    if (asks) expect(await steps(-1)).toEqual(['question']);
    else {
      await press('question');
      expect(await steps(-1, 1)).toEqual(['', 'question']);
    }
    expect(await steps(jump)).toEqual(['']);
    set('list', true);
    await settled();
    expect(shown()).toBe('list');
  });

  it('not a view that the app opens while the history goes forward to the page that asks: it is asked once that has gone', async () => {
    const { guard, b, set, settled, steps } = await routed(
      ['React', 'before', 0],
      (set) => ({
        list: () => set('list', false),
      }),
      false,
    );
    guard.ask = vi.fn();
    b.api().history.back();
    await vi.advanceTimersByTimeAsync(0); // the popstate; the step forward is under way
    set('list', true);
    await settled();
    expect(guard.ask).not.toHaveBeenCalled();
    expect(await steps(-1)).toEqual(['']);
    expect(guard.ask).not.toHaveBeenCalled();
    await steps(-1);
    expect(guard.ask).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['dialog', true],
    ['question', false],
  ])(
    'not one that is there again with the step forward: Back closes the %s of the editor above it (components always there: %s)',
    async (asks, stays) => {
      const { b, press, steps } = await routed(
        ['address', 'before', 0],
        (set) => ({
          list: () => set('list', false),
          editor: () => set(asks, true),
          [asks]: () => set(asks, false),
        }),
        stays,
      );
      await press('list');
      // nuqs writes the address only after the view has opened, so the entry below does not have it
      for (const e of b.entries.slice(0, b.idx)) e.href = e.href.replace('&list', '');
      await press('editor');
      const open = (await steps(-1, -1)).map((names) => names.split('+').sort());
      expect(open).toEqual([['editor', 'list', asks].sort(), ['editor', 'list']]);
    },
  );

  it('two routers close one each in the same step: both levels are done, the page stays', async () => {
    const { b, press, steps, set } = await routed(['React', 'before', 0], () => ({
      chat: () => {},
      list: () => {},
    }));
    await press('chat');
    await press('list');
    for (const name of ['chat', 'list'])
      b.of('popstate').unshift(() => (b.idx < 3 ? set(name, false) : undefined));
    expect(await steps(-2)).toEqual(['']);
  });

  it('without the Navigation API the history stays on the entry whose address brings a closed list back: that closes, too, and the guard is asked', async () => {
    const { press, steps } = await asking(['address', 'before', 0], 'dialog', false, false);
    await press('list');
    await press('list', false);
    expect(await steps(-1)).toEqual(['dialog']);
  });

  it('a jump over two views and the page: both close, then the guard is asked once', async () => {
    const { guard, press, steps, shown } = await routed(['React', 'before', 0], (set) => ({
      list: () => set('list', false),
      question: () => set('question', false),
    }));
    guard.ask = vi.fn();
    await press('list');
    await press('question');
    await steps(-3);
    expect(shown()).toBe('');
    expect(guard.ask).toHaveBeenCalledTimes(1);
  });

  it.each([
    [false, false],
    [true, true],
  ])(
    'a view that the app opens while the history goes forward: nothing closes under it (it could be one of the entry below, still shown by a router), then each Back closes one (components always there: %s, the one below closes meanwhile: %s)',
    async (stays, away) => {
      const closed: string[] = [];
      const { press, steps, b, set, settled } = await routed(
        ['React', 'before', 0],
        (set) => ({
          editor: () => set('question', true),
          question: () => closed.push('question') && set('question', false),
          list: () => closed.push('list') && set('list', false),
        }),
        stays,
      );
      await press('editor');
      await steps(-1);
      b.api().history.back();
      await Promise.resolve();
      await Promise.resolve();
      set('list', true);
      if (away) set('editor', false);
      await settled();
      expect(closed).toEqual([]);
      await steps(-1);
      expect(closed).toEqual(['list']);
      await steps(-1);
      expect(closed).toEqual(['list', 'question']);
    },
  );
});

it.each<Router>([
  ['React', 'before', 0],
  ['address', 'before', 0],
  ['address', 'after', 0],
  ['entry', 'before', 0],
  ['entry', 'after', 0],
])(
  'state in the %s, a router that hears a step %s the wheel, %i tasks: a question has not the entry left over by a list, so Back closes it (wave 202)',
  async (...router) => {
    const { press, steps } = await asking(router);
    await press('list');
    expect(await steps(-2, -1, -1, -1)).toEqual(['question', '', 'question', '']);
    await press('list');
    await press('list', false);
    expect(await steps(-1, -1, -1)).toEqual(['question', '', 'question']);
  },
);

it('the page keeps its entry when the app changes the address together with the answer to the question of a guard (wave 202)', async () => {
  const { b, set, settled, steps } = await asking(['address', 'before', 0]);
  const { n } = b;
  expect(await steps(-1)).toEqual(['question']);
  b.api().history.replaceState(null, '', `${b.cur.href}&tab=2`);
  set('question', false);
  await settled();
  b.touch();
  await settled();
  expect(b.n).toBe(n);
});

describe.each(
  [true, 'untold' as const, false].flatMap((nav) =>
    (['reload', 'another route'] as const).map((how) => [nav, how] as const),
  ),
)(
  'which view lies on which entry when the page opens again (wave 216, Navigation API: %s, %s)',
  (nav, how) => {
    type Places = Extract<Router[0], object>;
    type App = Awaited<ReturnType<typeof routed>>;
    /** The views in the order of the page; one that asks opens `question`. `opened`: what opens with the page. */
    const page = async (places: Places, opened: string[] = [], asks: string[] = []) => {
      const app = await routed(
        [{ ...places, question: 'React' }, 'before', 0],
        (set) =>
          Object.fromEntries(
            [...Object.keys(places), 'question'].map((name) => [
              name,
              () => (asks.includes(name) ? set('question', true) : set(name, false)),
            ]),
          ),
        true,
        nav,
      );
      if (opened.length > 0) {
        app.setOpen(null);
        await app.settled();
        app.b.touch();
        for (const name of opened) app.set(name, true);
        await Promise.resolve();
        app.setOpen('a'); // in one commit
        await app.settled();
      }
      return app;
    };
    /** The route of the form stands in the path, as a router has it. */
    const inPath = ({ b }: App) => {
      for (const e of b.entries)
        Object.assign(e, JSON.parse(JSON.stringify(e).replace(/\/\?([^"]*&form)/g, '/form?$1')));
    };
    const routes = ['entry of its own', 'replaced entry'] as const;

    describe.each(routes)('a form with a route of its own (%s)', (form) => {
      it('that asks, and a tip after it in the page, open from the start: Back closes the tip, the next one asks', async () => {
        const app = await page({ form, tip: 'React' }, ['tip'], ['form']);
        await app.press('form');
        await app.again(how, ['tip']);
        expect(app.shown()).toBe('form+tip');
        expect(await touched(app, 2)).toEqual(['form', 'form+question']);
      });

      it('the same when the tip is closed with its own button', async () => {
        for (const order of [
          { form, tip: 'React' },
          { tip: 'React', form },
        ] satisfies Places[]) {
          const app = await page(order, ['tip'], ['form']);
          await app.press('form');
          await app.again(how, ['tip']);
          await app.press('tip', false);
          expect(await touched(app, 1)).toEqual(['form+question']);
          leaveApp();
        }
      });

      it('two tips after it: each Back closes one, the third asks', async () => {
        const app = await page({ form, tip: 'React', hint: 'React' }, ['tip', 'hint'], ['form']);
        await app.press('form');
        await app.again(how, ['tip', 'hint']);
        expect(await touched(app, 3)).toEqual(['form+tip', 'form', 'form+question']);
      });

      it('two tips after it, the first one closed with its own button, the other one by a Back: a menu opened then and the form have an entry each', async () => {
        const app = await page(
          { form, tip: 'React', hint: 'React', menu: 'React' },
          ['tip', 'hint'],
          ['form'],
        );
        await app.press('form');
        await app.again(how, ['tip', 'hint']);
        await app.press('tip', false);
        expect(await touched(app, 1)).toEqual(['form']);
        await app.press('menu');
        for (const then of ['form', 'form+question']) {
          app.b.api().history.back(); // no touch between them
          await app.settled();
          expect(app.shown()).toBe(then);
        }
      });

      it('a second one inside it that asks, and a hint of the first after that: Back closes the hint, the next one asks', async () => {
        const app = await page({ form, editor: form, hint: 'React' }, [], ['editor']);
        app.set('form', true);
        await app.press('hint');
        await app.press('editor');
        await app.again(how, ['hint']);
        expect(app.shown()).toBe('form+editor+hint');
        expect(await touched(app, 2)).toEqual(['form+editor', 'form+editor+question']);
      });

      it('a menu in React between two of them, gone, and a hint in the second whose entry a Back has taken: the second asks', async () => {
        const app = await page(
          { form, menu: 'React', editor: form, hint: 'React' },
          [],
          ['editor'],
        );
        await app.press('form');
        await app.press('menu');
        app.set('editor', true);
        await app.press('hint');
        expect(await touched(app, 1)).toEqual(['form+menu+editor']);
        await app.again(how, ['hint']);
        expect(app.shown()).toBe('form+editor+hint');
        expect(await touched(app, 2)).toEqual(['form+editor', 'form+editor+question']);
      });
    });

    describe.each(['address', 'address alone', 'entry with ours'] as const)(
      'a list whose state stands in the %s',
      (list) => {
        it('under a form that closes with `replace`: nothing opens again, one Back does nothing', async () => {
          const app = await page({ list, form: 'replaced entry' });
          await app.press('list');
          await app.press('form');
          await app.again(how);
          expect(app.shown()).toBe('list+form');
          expect(await touched(app, 4)).toEqual(['list', 'list', '', '-']);
        });

        it('the same, and the form asks', async () => {
          const app = await page({ list, form: 'replaced entry' }, [], ['form']);
          await app.press('list');
          await app.press('form');
          await app.again(how);
          expect(await touched(app, 1)).toEqual(['list+form+question']);
          app.set('question', false);
          await app.press('form', false);
          expect(await touched(app, 3)).toEqual(['list', '', '-']);
        });

        it('under a tab of the app and a form above that: Back undoes the tab before it closes the list', async () => {
          const app = await page({ list, form: 'entry of its own' });
          await app.press('list');
          app.b.touch();
          app.b.api().history.pushState(app.b.cur.state, '', `${app.b.cur.href}&tab=2`);
          await app.press('form');
          await app.again(how);
          expect(await touched(app, 2)).toEqual(['list', 'list']);
          expect(app.b.cur.href).not.toContain('tab');
          expect(await touched(app, 2)).toEqual(['', '-']);
        });

        it('over a tip that is there again and a view in React that is not: nothing opens again', async () => {
          const app = await page({ tip: 'React', dialog: 'React', list, form: 'replaced entry' }, [
            'tip',
          ]);
          for (const name of ['dialog', 'list', 'form']) await app.press(name);
          await app.again(how, ['tip']);
          expect(app.shown()).toBe('tip+list+form');
          expect(await touched(app, 5)).toEqual(['tip+list', 'tip+list', 'tip', '', '-']);
        });
      },
    );

    it('known limit: a menu that a step forward has brought back goes with its entry, and the tip with the same Back', async () => {
      const app = await page({ form: 'replaced entry', menu: 'entry', tip: 'React' }, ['tip']);
      await app.press('form');
      await app.press('menu');
      await app.press('menu', false);
      await app.again(how, ['tip']);
      await app.press('tip', false);
      await app.press('menu');
      expect(await app.steps(-1, 1)).toEqual(['form', 'form+menu']); // now only its own entry has it
      await app.again(how, ['tip']);
      expect(app.shown()).toBe('form+menu+tip');
      expect(await touched(app, 2)).toEqual(['form', '']);
    });

    it('the form changes its address after that: it still asks once the tip is closed', async () => {
      for (const path of [false, true]) {
        const app = await page({ form: 'entry of its own', tip: 'React' }, ['tip'], ['form']);
        const { b, press } = app;
        await press('form');
        if (path) inPath(app);
        await app.again(how, ['tip']);
        b.api().history.replaceState(b.cur.state, '', `${b.cur.href}&step=2`);
        // a route in the parameters: without the Navigation API nobody tells those of the address below, known limit
        const then = nav || path ? 'form+question' : '';
        expect(await touched(app, 2)).toEqual(['form', then]);
        leaveApp();
      }
    });

    // As many entries as views, and one touch for two Backs: only an entry that is known to be left over helps.
    it.each([
      ['a list in React', async (app: App) => app.press('list')],
      [
        'a list in React, opened after the app has changed the address',
        async (app: App) => {
          app.b.api().history.replaceState(app.b.cur.state, '', `${app.b.cur.href}&tab=2`);
          await app.press('list');
        },
      ],
      [
        'a list in React that a reload has closed before, opened again,',
        async (app: App) => {
          await app.press('list');
          await app.again(how);
          const { length } = app.b.entries;
          await app.press('list');
          expect(app.b.entries.length).toBe(length); // in the entry it had
        },
      ],
      [
        'a list in React that opens a chat later by itself',
        async (app: App) => {
          await app.press('list');
          app.set('chat', true);
          await app.settled();
        },
      ],
      [
        'a list in React and a chat that opens with it',
        async (app: App) => {
          app.set('chat', true);
          await app.press('list');
        },
      ],
    ])(
      '%s has gone from under a form whose hint has no entry: the second Back asks',
      async (_, open) => {
        const app = await page(
          { list: 'React', chat: 'React', form: 'entry of its own', hint: 'React' },
          [],
          ['form'],
        );
        await open(app);
        await app.press('form');
        await app.press('hint');
        const below = app.shown().replace('+hint', '');
        expect(await touched(app, 1)).toEqual([below]);
        await app.again(how, ['hint']);
        expect(app.shown()).toBe('form+hint');
        app.b.touch();
        await app.settled();
        for (const then of ['form', 'form+question']) {
          app.b.api().history.back();
          await app.settled();
          expect(app.shown()).toBe(then);
        }
      },
    );

    it('a list in the address after the form in the page, the form in the path: each Back closes one, and the form asks', async () => {
      const app = await page({ form: 'replaced entry', list: 'address alone' }, [], ['form']);
      await app.press('list');
      await app.press('form');
      inPath(app);
      await app.again(how);
      expect(app.shown()).toBe('form+list');
      expect(await touched(app, 2)).toEqual(['form', 'form+question']);
    });

    it('known limit: a list in the address after the form in the page closes first, and the entry below the form brings it back once', async () => {
      const app = await page({ form: 'replaced entry', list: 'address' }, [], ['form']);
      await app.press('list');
      await app.press('form');
      await app.again(how);
      expect(app.shown()).toBe('form+list');
      // without the Navigation API the router's `null` in the state of our entry (the list closes) looks like a step below it
      if (!nav) return expect(await touched(app, 2)).toEqual(['form', 'list']);
      expect(await touched(app, 2)).toEqual(['form', 'form+question']);
      app.b.touch();
      app.set('question', false);
      await app.press('form', false);
      expect(app.shown()).toBe('');
      expect(await touched(app, 2)).toEqual(['list', '']);
    });

    it('the form leads to another address than it came from, over a tip and a list in React: it stays closed', async () => {
      const app = await page({ list: 'React', tip: 'React', form: 'replaced entry' }, ['tip']);
      await app.press('list');
      await app.press('form');
      await app.again(how, ['tip']);
      expect(app.shown()).toBe('tip+form');
      app.b.touch();
      app.set('form', false);
      app.b.api().history.replaceState(app.b.cur.state, '', `${app.b.cur.href}&saved`);
      await app.settled();
      expect(app.shown()).toBe('tip');
      // without the Navigation API the entry counts as the app's then, and nothing is left over
      expect(await touched(app, 2)).toEqual([nav ? 'tip' : '', '']);
    });

    it('two forms after each other, both closed with `replace`, the first one after a reload: the second asks as well', async () => {
      const form = 'replaced entry';
      const app = await page({ form, editor: form }, [], ['form', 'editor']);
      await app.press('form');
      await app.again(how);
      expect(await touched(app, 2)).toEqual(['form+question', 'form']);
      app.b.touch();
      app.set('form', false);
      await app.settled();
      await app.press('editor');
      await app.again(how);
      expect(await touched(app, 1)).toEqual(['editor+question']);
    });

    it('a list in React that a reload has closed, opened again, then gone with the next one: the form with a question of its own asks', async () => {
      const app = await page({ list: 'React', form: 'replaced entry' }, [], ['form']);
      await app.press('list');
      await app.again(how);
      await app.press('list');
      await app.press('form');
      await app.again(how);
      await app.press('question');
      await app.again(how);
      expect(app.shown()).toBe('form');
      expect(await touched(app, 1)).toEqual(['form+question']);
    });

    it('the entry of a list in the address, closed in the app, is used again by the same list: it is still there under a form after a reload', async () => {
      const app = await page({ list: 'address alone', form: 'replaced entry' });
      await app.press('list');
      await app.press('list', false);
      const { length } = app.b.entries;
      await app.press('list');
      expect(app.b.entries.length).toBe(length);
      await app.press('form');
      await app.again(how);
      expect(app.shown()).toBe('list+form');
      expect(await touched(app, 4)).toEqual(['list', 'list', '', '-']);
    });

    it('a form with a hint is open at the reload, closes and opens again: what it had then is left over after the next one', async () => {
      const app = await page({ form: 'replaced entry', menu: 'React', hint: 'React' });
      const { history } = app.b.api();
      const open = async () => {
        app.set('hint', true);
        await app.press('form');
      };
      await open();
      history.replaceState({}, '', app.b.cur.href); // a router: none of our entries is known after this reload
      await app.again(how, ['hint']);
      app.b.touch();
      app.set('hint', false);
      await app.press('form', false);
      await open();
      await app.again(how, ['hint']);
      app.b.touch();
      history.replaceState({ ...(app.b.cur.state as object), x: 1 }, '', app.b.cur.href);
      await app.press('menu');
      expect(app.shown()).toBe('form+hint+menu');
      expect(await touched(app, 3)).toEqual(['form+hint', 'form', '']);
    });

    it('a menu in the form opened after that and closed with its own button: its entry is the one left over', async () => {
      const app = await page({ list: 'address', form: 'entry of its own', menu: 'React' });
      await app.press('list');
      await app.press('form');
      await app.again(how);
      await app.press('menu');
      await app.press('menu', false);
      const before = app.pops();
      expect(await touched(app, 1)).toEqual(['list']);
      expect(app.pops() - before).toBeLessThanOrEqual(3);
      expect(await touched(app, 2)).toEqual(['', '-']);
    });

    it('a menu in React inside the form is gone, a list in the address under it is not: one step back for each', async () => {
      const app = await page({ list: 'address', form: 'entry of its own', menu: 'React' });
      for (const name of ['list', 'form', 'menu']) await app.press(name);
      await app.again(how);
      expect(app.shown()).toBe('list+form');
      expect(await touched(app, 3)).toEqual(['list', '', '-']);
    });

    it('a route for each of two stages, `replace` leads back: a view that has opened with the first one is no reason to go on to it again', async () => {
      const app = await page({ form: 'replaced entry', tip: 'React', menu: 'React' });
      app.set('form', true);
      await app.press('tip');
      app.b.touch();
      const { history } = app.b.api();
      history.pushState(app.b.cur.state, '', `${app.b.cur.href}&step=2`);
      await app.press('menu');
      await app.again(how, ['tip']);
      const { length } = app.b.entries;
      expect(await touched(app, 1)).toEqual(['form']);
      expect(app.b.entries.length).toBe(length);
    });

    it('a tip that was closed is there again under a form that closes with `replace`: the form stays closed', async () => {
      const app = await page({ tip: 'React', form: 'replaced entry' }, ['tip']);
      await app.press('tip', false);
      await app.press('form');
      await app.again(how, ['tip']);
      expect(app.shown()).toBe('tip+form');
      expect(await touched(app, 4)).toEqual(['tip', 'tip', '', '-']);
    });
  },
);
