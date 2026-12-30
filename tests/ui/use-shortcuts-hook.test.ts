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
function tab(firstStorage: StorageLike, firstInitial?: HubShortcuts) {
  let initial = firstInitial;
  let storage = firstStorage;
  const inst = fresh();
  const changes: HubShortcuts[] = [];
  let key: string | undefined;
  let onChange: (s: HubShortcuts) => void = (s) => void changes.push(s);
  let result!: ReturnType<typeof useShortcuts>;
  const render = () => {
    do {
      inst.dirty = false;
      world.cur = inst;
      inst.si = inst.ri = inst.ei = inst.mi = 0;
      inst.pending = [];
      result = useShortcuts(initial, key, onChange, storage);
      inst.pending.forEach((f) => f());
    } while (inst.dirty);
  };
  return {
    changes,
    get shortcuts() {
      return result.shortcuts;
    },
    /** The ref `WheelNav` reads when it assigns, clears or resolves a shortcut (not the rendered state). */
    get current() {
      return result.current.current;
    },
    /** The app passes another `shortcuts` prop (or none) on a later render. */
    setInitial(i: HubShortcuts | undefined) {
      initial = i;
      render();
    },
    /** `<Activity>` hide then show (or StrictMode's simulated cleanup and setup): every effect runs again. */
    remount() {
      inst.effects = [];
      render();
    },
    /** The app passes another `onShortcutsChange` function on a later render. */
    setOnChange(fn: (s: HubShortcuts) => void) {
      onChange = fn;
      render();
    },
    /** The app passes another `storage` object (the 4th argument) on a later render. */
    setStorage(next: StorageLike) {
      storage = next;
      render();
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

  it('with nothing stored the state itself is written; without a key only the state changes', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x' });
    storage.data.clear(); // nothing stored any more, but the state still has `top`
    a.set({ top: 'x', bottom: 'y' });
    expect(a.shortcuts).toEqual({ top: 'x', bottom: 'y' });
    expect([...storage.data]).toEqual([['k', '{"v":1,"top":"x","bottom":"y"}']]);
    const n = tab(storage);
    n.setKey(undefined);
    n.set({ top: 'q' });
    expect(n.shortcuts).toEqual({ top: 'q' });
    expect([...storage.data]).toEqual([['k', '{"v":1,"top":"x","bottom":"y"}']]);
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

describe('useShortcuts: the storage object changes at runtime', () => {
  it('a change that cannot be stored is not lost with the next one; stored again, the tabs are merged as before (wave 198)', () => {
    const storage = fakeStorage();
    const { setItem } = storage;
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x', bottom: 'y' });
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    a.set({ ...a.shortcuts, top: 'x2' });
    a.set({ ...a.shortcuts, bottom: 'y2' });
    expect(a.shortcuts).toEqual({ top: 'x2', bottom: 'y2' });
    expect(a.changes.at(-1)).toEqual({ top: 'x2', bottom: 'y2' });
    storage.setItem = setItem;
    a.set({ ...a.shortcuts, bottom: 'y3' });
    const b = tab(storage);
    b.setKey('k');
    expect(b.shortcuts).toEqual({ top: 'x2', bottom: 'y3' });
    b.set({ ...b.shortcuts, top: 'x3' });
    a.set({ ...a.shortcuts, bottom: 'y4' });
    expect(a.shortcuts).toEqual({ top: 'x3', bottom: 'y4' });
  });

  it('a change that could not be stored survives a hide and show, too, and what comes after it (wave 200)', () => {
    const storage = fakeStorage();
    const { setItem } = storage;
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x' });
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    a.set({ top: 'x2' });
    a.remount();
    expect(a.shortcuts).toEqual({ top: 'x2' });
    a.set({ ...a.shortcuts, bottom: 'y' });
    a.remount();
    expect(a.shortcuts).toEqual({ top: 'x2', bottom: 'y' });
    storage.setItem = setItem;
    a.set({ ...a.shortcuts, bottom: 'y2' });
    storage.data.set('k', JSON.stringify({ v: 1, top: 'other tab' }));
    a.remount(); // stored: what is stored counts again
    expect(a.shortcuts).toEqual({ top: 'other tab' });
  });

  it('a change that could not be stored does not count for another key (wave 198)', () => {
    const storage = fakeStorage();
    const { setItem } = storage;
    const [a, b] = [tab(storage), tab(storage)];
    b.setKey('new');
    b.set({ top: 'n' });
    a.setKey('k');
    storage.setItem = () => {
      throw new Error('QuotaExceededError');
    };
    a.set({ top: 'x' });
    storage.setItem = setItem;
    a.setKey('new');
    b.set({ top: 'n2' });
    a.set({ ...a.shortcuts, bottom: 'y' });
    expect(a.shortcuts).toEqual({ top: 'n2', bottom: 'y' });
  });

  it('a change after the app passed another storage is written to the new one only (wave 93)', () => {
    const first = fakeStorage();
    const second = fakeStorage();
    const writes = (s: ReturnType<typeof fakeStorage>) => (s.data.get('k') ? 1 : 0);
    const a = tab(first);
    a.setKey('k');
    a.setStorage(second); // same key, another storage: `set` must follow it
    a.set({ top: 'x' });
    expect([writes(first), writes(second)]).toEqual([0, 1]);
    expect(second.data.get('k')).toContain('"top":"x"');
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
    expect(a.current).toEqual({}); // the ref the wheel reads, not only the rendered state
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
    expect(a.current).toEqual({ top: 'start' });
  });

  it('the first mount with nothing stored keeps the start value and does not call onChange', () => {
    const storage = fakeStorage();
    const a = tab(storage, { top: 'start' });
    a.setKey('one');
    expect(a.shortcuts).toEqual({ top: 'start' });
    expect(a.changes).toEqual([]);
  });
});

describe('useShortcuts: the stored value is unusable, or gone', () => {
  for (const [name, text] of [
    ['garbage', 'not json {'],
    ['another version', JSON.stringify({ v: 2, top: 'foreign' })],
    ['a list', '[1,2]'],
  ] as const) {
    it(`${name} under the key: the untouched hub keeps this tab's value`, () => {
      const storage = fakeStorage();
      const a = tab(storage);
      a.setKey('k');
      a.set({ top: 'x' });
      storage.data.set('k', text);
      a.set({ top: 'x', bottom: 'y' }); // only `bottom` changed: `top` must not be lost
      expect(a.shortcuts).toEqual({ top: 'x', bottom: 'y' });
      expect(storage.data.get('k')).toContain('"top":"x"');
      expect(storage.data.get('k')).toContain('"bottom":"y"');
      expect(a.changes.at(-1)).toEqual({ top: 'x', bottom: 'y' });
    });
  }

  it('nothing stored but this tab has state: the state is kept, only the changed hub is replaced', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x' });
    storage.data.delete('k'); // e.g. storage cleared meanwhile
    a.set({ top: 'x', bottom: 'y' });
    expect(a.shortcuts).toEqual({ top: 'x', bottom: 'y' });
    expect(storage.data.get('k')).toContain('"top":"x"');
  });

  it('a key that goes away (undefined) empties the state, nothing is saved, the old key stays', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    a.setKey('one');
    a.set({ top: 'x' });
    const before = storage.data.get('one');
    a.setKey(undefined);
    expect(a.shortcuts).toEqual({});
    expect(a.current).toEqual({}); // the wheel reads this ref: the old key's hub must not come back
    a.set({ bottom: 'y' });
    expect(a.shortcuts).toEqual({ bottom: 'y' });
    expect(storage.data.get('one')).toBe(before);
    a.setKey('one'); // the old key is loaded again
    expect(a.shortcuts).toEqual({ top: 'x' });
  });

  it('no key for a while, then the same key again, empty by now: the hub set without a key does not stay (wave 186)', () => {
    // mutant: `seen.current` written only with a key: the key that comes back looks unchanged
    const storage = fakeStorage();
    const t = tab(storage);
    t.setKey('k');
    t.set({ top: 'a/1' });
    t.setKey(undefined);
    t.set({ bottom: 'guest/1' });
    storage.data.delete('k');
    t.setKey('k');
    expect(t.shortcuts).toEqual({});
    expect(t.current).toEqual({});
    expect(storage.data.size).toBe(0);
  });

  it('a key that goes away goes back to the start value of the app', () => {
    const storage = fakeStorage();
    const a = tab(storage, { top: 'start' });
    a.setKey('one');
    a.set({ top: 'other' });
    a.setKey(undefined);
    expect(a.shortcuts).toEqual({ top: 'start' });
    expect(a.current).toEqual({ top: 'start' });
  });

  it('the wheel builds its next value from the ref: after a key change the old hub does not come back', () => {
    // WheelNav assigns with `{ ...result.current.current, bottom }`: the ref must follow the reset, or the
    // hub of the old key returns with the next assignment (the repro of audit wave 91, A-B1)
    for (const next of [undefined, 'two']) {
      const storage = fakeStorage();
      const a = tab(storage);
      a.setKey('one');
      a.set({ top: 'x' });
      a.setKey(next);
      a.set({ ...a.current, bottom: 'y' });
      expect(a.shortcuts).toEqual({ bottom: 'y' });
    }
  });

  it('no key from the start: no reset on mount', () => {
    const storage = fakeStorage();
    const a = tab(storage, { top: 'start' });
    a.setKey(undefined);
    expect(a.shortcuts).toEqual({ top: 'start' });
  });
});

describe("useShortcuts: an app-given `shortcuts` value is the app's own (no loading, no merge)", () => {
  it('does not load what is stored', () => {
    const storage = fakeStorage();
    storage.data.set('k', JSON.stringify({ v: 1, bottom: 'stored' }));
    const a = tab(storage, { top: 'app' });
    a.setKey('k');
    expect(a.shortcuts).toEqual({ top: 'app' });
  });

  it('does not merge a change into what is stored: the app value is written as it is', () => {
    const storage = fakeStorage();
    storage.data.set('k', JSON.stringify({ v: 1, bottom: 'stored' }));
    const a = tab(storage, { top: 'app' });
    a.setKey('k');
    a.set({ top: 'changed' });
    expect(a.shortcuts).toEqual({ top: 'changed' });
    expect(storage.data.get('k')).toContain('"top":"changed"');
    expect(storage.data.get('k')).not.toContain('stored');
    expect(a.changes.at(-1)).toEqual({ top: 'changed' });
  });

  it('follows the prop of the latest render: given later, a change is no longer merged', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x' });
    storage.data.set('k', JSON.stringify({ v: 1, top: 'x', bottom: 'other tab' }));
    a.setInitial({ top: 'x' }); // the app starts owning the value
    a.set({ top: 'y' });
    expect(storage.data.get('k')).not.toContain('other tab');
  });
});

describe('useShortcuts: effects run again with an unchanged key (<Activity> hide then show, StrictMode)', () => {
  it('without a key: shortcuts set at runtime survive', () => {
    const a = tab(fakeStorage());
    a.setKey(undefined);
    a.set({ bottom: 'y' });
    a.remount();
    expect(a.shortcuts).toEqual({ bottom: 'y' });
    expect(a.changes).toEqual([{ bottom: 'y' }]); // no extra onChange
  });

  it('without a key, with an app start value: the runtime value survives, not the start value', () => {
    const a = tab(fakeStorage(), { top: 'start' });
    a.setKey(undefined);
    a.set({ top: 'start', bottom: 'y' });
    a.remount();
    expect(a.shortcuts).toEqual({ top: 'start', bottom: 'y' });
  });

  it('with a key and an app start value over an empty storage: the runtime value survives', () => {
    const a = tab(fakeStorage(), { top: 'start' });
    a.setKey('k');
    a.set({ top: 'other' });
    a.remount();
    expect(a.shortcuts).toEqual({ top: 'other' });
  });

  it('with a key and a storage that refuses to read: the runtime value survives', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x' });
    storage.getItem = () => {
      throw new Error('blocked');
    };
    a.remount();
    expect(a.shortcuts).toEqual({ top: 'x' });
  });

  it('with a key: the storage is the truth and is loaded again', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    a.setKey('k');
    a.set({ top: 'x' });
    storage.data.set('k', JSON.stringify({ v: 1, top: 'x', bottom: 'other tab' }));
    a.remount();
    expect(a.shortcuts).toEqual({ top: 'x', bottom: 'other tab' });
    expect(a.changes).toHaveLength(1);
  });

  it('a key change after a remount still resets (the remount does not swallow it)', () => {
    const a = tab(fakeStorage());
    a.setKey('one');
    a.set({ top: 'x' });
    a.remount();
    a.setKey('two');
    expect(a.shortcuts).toEqual({});
    a.setKey(undefined);
    a.remount();
    a.set({ top: 'q' });
    a.setKey('one');
    expect(a.shortcuts).toEqual({ top: 'x' });
  });
});

// Wave 60: mutants of the callback ref, of the write without a key and of the key change that survived.
describe('useShortcuts: wave 60', () => {
  it('a later onShortcutsChange function is the one that is called', () => {
    const storage = fakeStorage();
    const a = tab(storage);
    const later: HubShortcuts[] = [];
    a.setKey('k');
    a.set({ top: 'x' });
    expect(a.changes).toEqual([{ top: 'x' }]);
    a.setOnChange((s) => void later.push(s));
    a.set({ top: 'x', bottom: 'y' });
    expect(later).toEqual([{ top: 'x', bottom: 'y' }]);
    expect(a.changes).toHaveLength(1); // the first function is not called any more
    a.set({ bottom: 'y' });
    expect(later).toHaveLength(2);
  });

  it('without a key nothing is written to the storage, not even under the key "undefined"', () => {
    const storage = fakeStorage();
    const writes: string[] = [];
    const setItem = storage.setItem.bind(storage);
    storage.setItem = (k, v) => {
      writes.push(k);
      setItem(k, v);
    };
    const a = tab(storage);
    a.setKey(undefined);
    a.set({ top: 'x' });
    a.set({ top: 'x', bottom: 'y' });
    expect(a.shortcuts).toEqual({ top: 'x', bottom: 'y' });
    expect(writes).toEqual([]);
    expect(storage.data.size).toBe(0);
    expect(storage.data.has('undefined')).toBe(false);
    // and a key that goes away stops the writes again
    a.setKey('k');
    a.set({ top: 'z' });
    expect(writes).toEqual(['k']);
    a.setKey(undefined);
    a.set({ top: 'w' });
    expect(writes).toEqual(['k']);
  });

  it('loading the shortcuts of a new key is no change for the app (onShortcutsChange stays silent)', () => {
    const storage = fakeStorage();
    storage.data.set('two', JSON.stringify({ v: 1, bottom: 'z' }));
    const a = tab(storage);
    a.setKey('one');
    a.setKey('two');
    expect(a.shortcuts).toEqual({ bottom: 'z' });
    expect(a.changes).toEqual([]);
  });

  it('a set after a key change is written under the new key only, merged into what that key holds', () => {
    const storage = fakeStorage();
    storage.data.set('two', JSON.stringify({ v: 1, bottom: 'z' }));
    const a = tab(storage);
    a.setKey('one');
    a.set({ top: 'x' });
    a.setKey('two');
    a.set({ top: 'q', bottom: 'z' });
    expect(storage.data.get('two')).toContain('"top":"q"');
    expect(storage.data.get('two')).toContain('"bottom":"z"');
    expect(storage.data.get('one')).toContain('"top":"x"');
    expect(storage.data.get('one')).not.toContain('"q"');
  });

  it('an app start value stays the reset target when a key changes, and a key never loads over it', () => {
    const storage = fakeStorage();
    storage.data.set('two', JSON.stringify({ v: 1, bottom: 'stored' }));
    const a = tab(storage, { top: 'app' });
    a.setKey('one');
    a.set({ top: 'later' });
    a.setKey('two');
    expect(a.shortcuts).toEqual({ top: 'app' });
  });
});
