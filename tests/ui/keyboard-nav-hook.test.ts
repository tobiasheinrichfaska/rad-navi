// Behaviour of useKeyboardNav against a fake window: React's hooks are replaced by a tiny runner
// (effects with deps and cleanups), `window` by a stub that keeps the listeners. The key decision
// itself is tested in tests/logic/keys.test.ts; real-browser checks are in CLAUDE.md and MT-13.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Ref = { current: unknown };
const runner = {
  refs: [] as Ref[],
  effects: [] as Array<{ deps?: unknown[] | undefined; cleanup?: (() => void) | void | undefined }>,
  ri: 0,
  ei: 0,
  pending: [] as Array<() => void>,
};

vi.mock('react', () => ({
  useRef: (initial: unknown) => {
    const i = runner.ri++;
    return (runner.refs[i] ??= { current: initial });
  },
  useEffect: (fn: () => void | (() => void), deps?: unknown[]) => {
    const i = runner.ei++;
    const prev = runner.effects[i];
    const same =
      prev &&
      deps &&
      prev.deps &&
      deps.length === prev.deps.length &&
      deps.every((d, k) => Object.is(d, prev.deps![k]));
    if (same) return;
    runner.pending.push(() => {
      if (prev && typeof prev.cleanup === 'function') prev.cleanup();
      runner.effects[i] = { deps, cleanup: fn() };
    });
  },
}));

import { useKeyboardNav, type KeyboardNav } from '../../src/ui/useKeyboardNav.ts';
import type { KeyAction } from '../../src/logic/keys.ts';

type Listener = (e: unknown) => void;
const listeners: Array<{ type: string; fn: Listener }> = [];
const fakeWindow = {
  addEventListener: (type: string, fn: Listener) => listeners.push({ type, fn }),
  removeEventListener: (type: string, fn: Listener) => {
    const i = listeners.findIndex((l) => l.type === type && l.fn === fn);
    if (i >= 0) listeners.splice(i, 1);
  },
};

interface FakeKey {
  key: string;
  target?: unknown;
  repeat?: boolean;
  ctrlKey?: boolean;
  altKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
  /** What `composedPath()` answers (innermost first); omitted: the event has no `composedPath`. */
  path?: unknown[];
}
/** Sends a key to every keydown listener; returns how often preventDefault was called. */
function press(k: FakeKey): { prevented: number } {
  const out = { prevented: 0 };
  const event = {
    key: k.key,
    target: k.target ?? { closest: () => null },
    repeat: k.repeat ?? false,
    ctrlKey: k.ctrlKey ?? false,
    altKey: k.altKey ?? false,
    metaKey: k.metaKey ?? false,
    shiftKey: k.shiftKey ?? false,
    isComposing: k.isComposing ?? false,
    defaultPrevented: k.defaultPrevented ?? false,
    preventDefault: () => out.prevented++,
    ...(k.path ? { composedPath: () => k.path } : {}),
  };
  for (const l of [...listeners]) if (l.type === 'keydown') l.fn(event);
  return out;
}

function setup(initial: Partial<KeyboardNav> = {}) {
  const performed: KeyAction[] = [];
  let result = true;
  let options: KeyboardNav = {
    escape: true,
    arrows: true,
    view: 'wheel',
    perform: (a) => {
      performed.push(a);
      return result;
    },
    inScope: () => true,
    ...initial,
  };
  const render = () => {
    runner.ri = 0;
    runner.ei = 0;
    runner.pending = [];
    useKeyboardNav(options);
    runner.pending.forEach((f) => f());
  };
  render();
  return {
    performed,
    render,
    set(next: Partial<KeyboardNav>) {
      options = { ...options, ...next };
      render();
    },
    answer(v: boolean) {
      result = v;
    },
    unmount() {
      for (const e of runner.effects) if (typeof e.cleanup === 'function') e.cleanup();
      runner.effects = [];
    },
  };
}

beforeEach(() => {
  runner.refs = [];
  runner.effects = [];
  listeners.length = 0;
  vi.stubGlobal('window', fakeWindow);
});
afterEach(() => vi.unstubAllGlobals());

describe('useKeyboardNav: the listener', () => {
  it('registers nothing while both props are off', () => {
    const t = setup({ escape: false, arrows: false });
    expect(listeners).toHaveLength(0);
    expect(press({ key: 'Escape' }).prevented).toBe(0);
    expect(t.performed).toEqual([]);
  });

  it('registers one keydown listener on the window while one prop is on', () => {
    setup({ escape: true, arrows: false });
    expect(listeners.map((l) => l.type)).toEqual(['keydown']);
    listeners.length = 0;
    runner.refs = [];
    runner.effects = [];
    setup({ escape: false, arrows: true });
    expect(listeners.map((l) => l.type)).toEqual(['keydown']);
  });

  it('re-renders with new options do not add listeners', () => {
    const t = setup();
    t.render();
    t.render();
    t.set({ view: 'page' });
    expect(listeners).toHaveLength(1);
  });

  it('removes the listener on unmount: no reaction, no error afterwards', () => {
    const t = setup();
    t.unmount();
    expect(listeners).toHaveLength(0);
    expect(press({ key: 'Escape' }).prevented).toBe(0);
    expect(t.performed).toEqual([]);
  });

  it('removes it when both props go off and adds it again when one comes back', () => {
    const t = setup();
    t.set({ escape: false, arrows: false });
    expect(listeners).toHaveLength(0);
    t.set({ arrows: true });
    expect(listeners).toHaveLength(1);
    press({ key: 'ArrowLeft' });
    expect(t.performed).toEqual(['previous']);
  });

  it('a prop switched on later is honoured by the same listener (it is not replaced)', () => {
    const t = setup({ escape: true, arrows: false });
    const listener = listeners[0];
    press({ key: 'ArrowLeft' });
    expect(t.performed).toEqual([]);
    t.set({ arrows: true });
    expect(listeners).toHaveLength(1);
    expect(listeners[0]).toBe(listener);
    press({ key: 'ArrowLeft' });
    expect(t.performed).toEqual(['previous']);
    t.set({ escape: false });
    press({ key: 'Escape' });
    expect(t.performed).toEqual(['previous']);
  });
});

describe('useKeyboardNav: what a key does', () => {
  it('hands the action on and cancels the key when something happened', () => {
    const t = setup();
    expect(press({ key: 'Escape' }).prevented).toBe(1);
    expect(press({ key: 'ArrowRight' }).prevented).toBe(1);
    expect(press({ key: 'ArrowUp' }).prevented).toBe(1);
    expect(t.performed).toEqual(['back', 'next', 'areaPrevious']);
  });

  it('does not cancel the key when nothing happened', () => {
    const t = setup();
    t.answer(false);
    expect(press({ key: 'ArrowLeft' }).prevented).toBe(0);
    expect(t.performed).toEqual(['previous']);
  });

  // The hook reads every modifier off the event and hands it to `keyboardAction`: a field dropped there
  // would let Alt+Left (browser back), Cmd+Left, Shift+Left (text selection) or an IME key turn the
  // wheel and cancel the key.
  it('passes Alt, Meta, Shift and IME composition on: such an arrow turns nothing and is not cancelled', () => {
    const t = setup();
    for (const mod of ['altKey', 'metaKey', 'shiftKey', 'isComposing'] as const) {
      for (const key of ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Escape']) {
        expect(press({ key, [mod]: true }).prevented, `${mod} ${key}`).toBe(0);
      }
    }
    expect(t.performed).toEqual([]);
    expect(press({ key: 'ArrowLeft' }).prevented).toBe(1); // the control: the bare key still acts
    expect(t.performed).toEqual(['previous']);
  });

  it('does not even ask for keys that are not ours, nor for a key that is ours but held, modified, handled or aimed at a field', () => {
    const t = setup();
    for (const k of ['Enter', 'a', 'Tab', ' ']) press({ key: k });
    press({ key: 'Escape', repeat: true });
    press({ key: 'Escape', ctrlKey: true });
    press({ key: 'Escape', defaultPrevented: true });
    press({ key: 'Escape', target: { closest: (s: string) => (s.includes('input') ? {} : null) } });
    expect(t.performed).toEqual([]);
  });

  it('Up/Down are free on an open page', () => {
    const t = setup({ view: 'page' });
    expect(press({ key: 'ArrowDown' }).prevented).toBe(0);
    expect(press({ key: 'ArrowUp' }).prevented).toBe(0);
    expect(press({ key: 'ArrowLeft' }).prevented).toBe(1);
    expect(t.performed).toEqual(['previous']);
  });

  it('a target outside the navigation is ignored; the scope is asked with the event target', () => {
    const seen: unknown[] = [];
    const t = setup({
      inScope: (target) => {
        seen.push(target);
        return false;
      },
    });
    const target = { closest: () => null, id: 'elsewhere' };
    expect(press({ key: 'Escape', target }).prevented).toBe(0);
    expect(seen).toEqual([target]);
    expect(t.performed).toEqual([]);
  });

  it('the extra own-gesture check can keep a key, and gets the target', () => {
    const seen: unknown[] = [];
    const t = setup({
      ownGesture: (target) => {
        seen.push(target);
        return true;
      },
    });
    const target = { closest: () => null };
    expect(press({ key: 'ArrowLeft', target }).prevented).toBe(0);
    expect(seen).toEqual([target]);
    t.set({ ownGesture: () => false });
    expect(press({ key: 'ArrowLeft', target }).prevented).toBe(1);
  });

  it('reads the latest perform at every key', () => {
    const t = setup();
    const second: KeyAction[] = [];
    t.set({
      perform: (a) => {
        second.push(a);
        return true;
      },
    });
    press({ key: 'Escape' });
    expect(t.performed).toEqual([]);
    expect(second).toEqual(['back']);
  });
});

describe('useKeyboardNav: shadow DOM', () => {
  // a window listener sees the host as `target`; the composed path starts with the real element
  const host = { closest: () => null };
  const field = { closest: (s: string) => (s.includes('input') ? {} : null) };

  it('a field inside a shadow root is recognised through the composed path', () => {
    const t = setup();
    expect(press({ key: 'ArrowRight', target: host, path: [field, host] }).prevented).toBe(0);
    expect(press({ key: 'Escape', target: host, path: [field, host] }).prevented).toBe(0);
    expect(t.performed).toEqual([]);
    // the same host without a field inside still gets the keys
    expect(press({ key: 'ArrowRight', target: host, path: [host] }).prevented).toBe(1);
    expect(t.performed).toEqual(['next']);
  });

  it('inScope and ownGesture get the innermost element and the path', () => {
    const seen: unknown[][] = [];
    const inner = { closest: () => null };
    const path = [inner, host];
    setup({
      inScope: (target, p) => (seen.push(['scope', target, p]), true),
      ownGesture: (target, p) => (seen.push(['gesture', target, p]), false),
    });
    press({ key: 'ArrowLeft', target: host, path });
    expect(seen).toEqual([
      ['scope', inner, path],
      ['gesture', inner, path],
    ]);
  });

  it('without composedPath (or an empty path) it falls back to event.target', () => {
    const seen: unknown[][] = [];
    setup({ inScope: (target, p) => (seen.push([target, p]), true) });
    press({ key: 'ArrowLeft', target: host });
    press({ key: 'ArrowLeft', target: host, path: [] });
    expect(seen).toEqual([
      [host, []],
      [host, []],
    ]);
  });
});
