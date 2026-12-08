// useShortcuts (merge on write for several tabs, a changed storage key) with React's hooks replaced by
// a tiny runner that can hold several hook instances ("tabs") sharing one fake storage.
import { describe, expect, it, vi } from 'vitest';

interface Instance {
  states: unknown[];
  refs: Array<{ current: unknown }>;
  effects: Array<{ deps?: unknown[] | undefined }>;
  memos: Array<{ deps?: unknown[] | undefined; value: unknown }>;
  si: number;
  ri: number;
  ei: number;
  mi: number;
  pending: Array<() => void>;
  dirty: boolean;
}
const world: { cur: Instance | undefined } = { cur: undefined };
const fresh = (): Instance => ({
  states: [],
  refs: [],
  effects: [],
  memos: [],
  si: 0,
  ri: 0,
  ei: 0,
  mi: 0,
  pending: [],
  dirty: false,
});
const same = (a?: unknown[], b?: unknown[]) =>
  !!a && !!b && a.length === b.length && a.every((d, k) => Object.is(d, b[k]));

vi.mock('react', () => ({
  useState: (init: unknown) => {
    const inst = world.cur!;
    const i = inst.si++;
    if (!(i in inst.states))
      inst.states[i] = typeof init === 'function' ? (init as () => unknown)() : init;
    return [
      inst.states[i],
      (v: unknown) => {
        inst.states[i] = v;
        inst.dirty = true;
      },
    ];
  },
  useRef: (initial: unknown) => {
    const inst = world.cur!;
    return (inst.refs[inst.ri++] ??= { current: initial });
  },
  useEffect: (fn: () => void, deps?: unknown[]) => {
    const inst = world.cur!;
    const i = inst.ei++;
    if (inst.effects[i] && same(inst.effects[i]!.deps, deps)) return;
    inst.pending.push(() => {
      inst.effects[i] = { deps };
      fn();
    });
  },
  useCallback: (fn: unknown, deps: unknown[]) => {
    const inst = world.cur!;
    const i = inst.mi++;
    const m = inst.memos[i];
    if (m && same(m.deps, deps)) return m.value;
    inst.memos[i] = { deps, value: fn };
    return fn;
  },
}));

import { useShortcuts } from '../../src/ui/useShortcuts.ts';
import type { HubShortcuts, StorageLike } from '../../src/logic/shortcuts.ts';

function fakeStorage(): StorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
}

/** One tab: renders the hook with changing arguments. */
function tab(storage: StorageLike, initial?: HubShortcuts) {
  const inst = fresh();
  const changes: HubShortcuts[] = [];
  let key: string | undefined;
  let result!: ReturnType<typeof useShortcuts>;
  const render = () => {
    do {
      inst.dirty = false;
      world.cur = inst;
      inst.si = inst.ri = inst.ei = inst.mi = 0;
      inst.pending = [];
      result = useShortcuts(initial, key, (s) => changes.push(s), storage);
      inst.pending.forEach((f) => f());
    } while (inst.dirty);
  };
  return {
    changes,
    get shortcuts() {
      return result.shortcuts;
    },
    setKey(k: string | undefined) {
      key = k;
      render();
    },
    set(next: HubShortcuts) {
      result.set(next);
      render();
    },
  };
}

describe('useShortcuts: two tabs share one storage', () => {
  it('a hub set in tab A survives tab B setting the other hub', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    const b = tab(storage);
    a.setKey('k');
    b.setKey('k');
    a.set({ top: 'x' });
    b.set({ bottom: 'y' }); // tab B's state is stale: it never saw 'x'
    expect(storage.data.get('k')).toContain('"top":"x"');
    expect(storage.data.get('k')).toContain('"bottom":"y"');
    expect(b.shortcuts).toEqual({ top: 'x', bottom: 'y' });
    expect(b.changes.at(-1)).toEqual({ top: 'x', bottom: 'y' });
  });

  it('clearing a hub in one tab does not bring back or remove the other hub', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    const b = tab(storage);
    a.setKey('k');
    b.setKey('k');
    a.set({ top: 'x' });
    b.set({ top: 'x', bottom: 'y' }); // B reads x from storage; only 'bottom' changed
    a.set({}); // A (stale: knows only top) clears top
    expect(a.shortcuts).toEqual({ bottom: 'y' });
    expect(storage.data.get('k')).not.toContain('top');
    expect(storage.data.get('k')).toContain('"bottom":"y"');
  });

  it('without a key or with nothing stored the state itself is written', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x' });
    a.set({ top: 'x', bottom: 'y' });
    expect(a.shortcuts).toEqual({ top: 'x', bottom: 'y' });
    const n = tab(storage);
    n.setKey(undefined);
    n.set({ top: 'q' });
    expect(n.shortcuts).toEqual({ top: 'q' });
    expect(storage.data.get('k')).not.toContain('"q"');
  });

  it('a storage that throws on read does not break a change', () => {
    const storage = fakeStorage();
    storage.getItem = () => {
      throw new Error('blocked');
    };
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x' });
    expect(a.shortcuts).toEqual({ top: 'x' });
  });
});

describe('useShortcuts: the storage key changes at runtime', () => {
  it('a new key that holds nothing resets to empty (the old key shortcuts do not follow)', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    a.setKey('one');
    a.set({ top: 'x' });
    a.setKey('two');
    expect(a.shortcuts).toEqual({});
    expect(storage.data.has('two')).toBe(false);
    a.set({ bottom: 'y' });
    expect(storage.data.get('two')).not.toContain('top');
    expect(storage.data.get('one')).toContain('"top":"x"');
  });

  it('a new key that holds shortcuts loads them; going back loads the first key again', () => {
    const storage = fakeStorage();
    storage.data.set('two', JSON.stringify({ v: 1, bottom: 'z' }));
    const a = tab(storage);
    a.setKey('one');
    a.set({ top: 'x' });
    a.setKey('two');
    expect(a.shortcuts).toEqual({ bottom: 'z' });
    a.setKey('one');
    expect(a.shortcuts).toEqual({ top: 'x' });
  });

  it('a new key that holds nothing goes back to the start value of the app', () => {
    const storage = fakeStorage();
    const a = tab(storage, { top: 'start' });
    a.setKey('one');
    a.set({ top: 'other', bottom: 'y' });
    a.setKey('two');
    expect(a.shortcuts).toEqual({ top: 'start' });
  });

  it('the first mount with nothing stored keeps the start value and does not call onChange', () => {
    const storage = fakeStorage();
    const a = tab(storage, { top: 'start' });
    a.setKey('one');
    expect(a.shortcuts).toEqual({ top: 'start' });
    expect(a.changes).toEqual([]);
  });
});
